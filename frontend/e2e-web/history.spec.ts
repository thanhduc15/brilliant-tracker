import {test,expect,type Page} from '@playwright/test'
import {readFile} from 'node:fs/promises'

const base='https://api.chess.com/pub/player/tester/games/'
const pgn='[White "tester"]\n[Black "opponent"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3 O-O *'
const game=(id:number,extra={})=>({url:`https://www.chess.com/game/live/${id}`,rules:'chess',pgn,white:{username:'tester'},black:{username:'opponent'},end_time:1700000000+id,time_class:'rapid',...extra})
async function enter(page:Page){await page.getByRole('button',{name:'Lịch sử Chess.com',exact:true}).click()}
async function importAll(page:Page){await enter(page);await page.getByLabel('Tên tài khoản công khai',{exact:true}).fill('tester');await page.getByRole('button',{name:'Đồng bộ toàn bộ lịch sử',exact:true}).click()}
async function savedMoves(page:Page){return page.evaluate(()=>new Promise<Array<{ply:number;result:{san:string}}>>((resolve,reject)=>{const db=indexedDB.open('brilliant.web.history',1);db.onerror=()=>reject(db.error);db.onsuccess=()=>{const handle=db.result,query=handle.transaction('moves').objectStore('moves').getAll();query.onsuccess=()=>{resolve(query.result);handle.close()};query.onerror=()=>reject(query.error)}}))}

test('imports more than 30 games across all months, paginates, restores and syncs incrementally',async({page})=>{
  const calls:string[]=[],errors:string[]=[];let active=0,maxActive=0
  page.on('pageerror',error=>errors.push(error.message))
  await page.route(base+'**',async route=>{
    active++;maxActive=Math.max(maxActive,active);const url=route.request().url();calls.push(url)
    if(url.endsWith('/archives'))await route.fulfill({json:{archives:[1,2,3,4].map(month=>base+`2020/0${month}`)}})
    else{const month=Number(url.slice(-2));await route.fulfill({json:{games:[...Array.from({length:12},(_,index)=>game(month*100+index)),game(100)]}})}
    active--
  })
  await page.goto('./');await importAll(page)
  await expect(page.getByRole('status').filter({hasText:'Đã đồng bộ toàn bộ lịch sử:'})).toContainText('48 ván',{timeout:30000})
  await expect(page.getByRole('heading',{name:'Ván trong thư viện · tester',exact:true})).toBeVisible()
  await expect(page.getByRole('row')).toHaveCount(26)
  await page.getByRole('button',{name:'Trang sau',exact:true}).click()
  await expect(page.getByRole('row')).toHaveCount(24)
  await expect(page.getByRole('button',{name:'Trang sau',exact:true})).toBeDisabled()
  expect(calls).toEqual([base+'archives',...['01','02','03','04'].map(month=>base+`2020/${month}`)])
  expect(maxActive).toBe(1)
  await page.reload();await enter(page)
  await expect(page.getByLabel('Thư viện đã lưu')).toHaveValue('tester')
  await expect(page.getByRole('heading',{name:'Ván trong thư viện · tester',exact:true})).toBeVisible()
  await page.getByRole('button',{name:'Đồng bộ toàn bộ lịch sử',exact:true}).click()
  await expect(page.getByRole('status').filter({hasText:'Đã đồng bộ toàn bộ lịch sử:'})).toContainText('48 ván')
  expect(calls.slice(5)).toEqual([base+'archives'])
  await page.getByRole('button',{name:'Xem ván 411',exact:true}).click()
  await expect(page.getByRole('link',{name:'Ván gốc',exact:true})).toHaveAttribute('href','https://www.chess.com/game/live/411')
  await enter(page)
  await page.setViewportSize({width:390,height:844})
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
  await page.screenshot({path:'test-results/history-mobile.png',fullPage:true})
  expect(errors).toEqual([])
})

test('real engine checkpoints survive pause, reload, resume and a second scan',async({page})=>{
  test.setTimeout(120000)
  await page.addInitScript(()=>{
    const NativeWorker=window.Worker,log:string[]=[]
    Object.assign(window,{engineTrace:log})
    window.Worker=class extends NativeWorker{
      constructor(url:string|URL,options?:WorkerOptions){super(url,options);this.addEventListener('message',event=>{const line=String(event.data);if(/bestmove|error|readyok|uciok|Unknown|already|info depth/.test(line)){log.push('< '+line);if(log.length>60)log.shift()}})}
      postMessage(message:unknown){log.push('> '+String(message));super.postMessage(message)}
    }
  })
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message))
  await page.route(base+'**',async route=>{await route.fulfill({json:route.request().url().endsWith('/archives')?{archives:[base+'2020/01']}:{games:[game(1),game(2,{rules:'chess960'}),game(3,{pgn:'1. e4 e5 2. Qh8 *'})]}})})
  await page.goto('./');await importAll(page)
  await expect(page.getByRole('status').filter({hasText:'Đã đồng bộ toàn bộ lịch sử:'})).toContainText('3 ván')
  await page.getByLabel('Độ sâu quét lịch sử',{exact:true}).selectOption('10')
  await page.getByRole('button',{name:'Quét toàn bộ lịch sử',exact:true}).click()
  await expect.poll(async()=>(await savedMoves(page)).length,{timeout:30000,intervals:[50,100]}).toBeGreaterThanOrEqual(1)
  await page.getByRole('button',{name:'Tạm dừng tác vụ',exact:true}).click()
  await expect(page.locator('.web-history .web-message.success').filter({hasText:'Đã tạm dừng.'})).toBeVisible({timeout:30000})
  const checkpoint=await savedMoves(page);expect(checkpoint.length).toBeGreaterThan(0);expect(checkpoint.length).toBeLessThan(8)
  await page.reload();await enter(page)
  await expect(page.getByLabel('Độ sâu quét lịch sử',{exact:true})).toHaveValue('10')
  await expect(page.getByRole('button',{name:'Tiếp tục quét toàn bộ',exact:true})).toBeEnabled()
  expect(await savedMoves(page)).toEqual(checkpoint)
  await page.getByRole('button',{name:'Tiếp tục quét toàn bộ',exact:true}).click()
  await expect.poll(async()=>{const error=await page.getByRole('alert').allTextContents();if(error.length)throw Error(error.join('\n')+'\n'+await page.evaluate(()=>JSON.stringify((window as unknown as {engineTrace:string[]}).engineTrace)));return page.locator('.web-history .web-message.success').filter({hasText:'Đã quét xong thư viện'}).isVisible()},{timeout:45000}).toBe(true)
  const completed=await savedMoves(page);expect(completed.map(row=>row.ply).sort((a,b)=>a-b)).toEqual([1,3,5,7,9,11,13,15])
  await expect(page.getByRole('table')).toContainText('Bỏ qua biến thể chess960')
  await expect(page.getByRole('table')).toContainText('Invalid move')
  await page.getByRole('button',{name:'Tiếp tục quét toàn bộ',exact:true}).click()
  await expect(page.getByRole('button',{name:'Tiếp tục quét toàn bộ',exact:true})).toBeEnabled()
  expect(await savedMoves(page)).toEqual(completed)
  await page.getByRole('button',{name:'Xem ván 1',exact:true}).click()
  await page.getByRole('button',{name:'Nước tiếp',exact:true}).click()
  await expect(page.getByRole('region',{name:'Kết quả kiểm tra nước đi'})).toBeVisible()
  expect(errors).toEqual([])
})

test('cancels an import in flight and resumes without losing committed months',async({page})=>{
  let attempts=0
  await page.route(base+'**',async route=>{
    const url=route.request().url()
    if(url.endsWith('/archives'))await route.fulfill({json:{archives:[base+'2020/01',base+'2020/02']}})
    else if(url.endsWith('/01'))await route.fulfill({json:{games:[game(1)]}})
    else if(++attempts===1){await new Promise(resolve=>setTimeout(resolve,1500));try{await route.fulfill({json:{games:[game(2)]}})}catch{/* Request may already be aborted. */}}
    else await route.fulfill({json:{games:[game(2)]}})
  })
  await page.goto('./');await importAll(page)
  await expect(page.getByLabel('Tiến độ lịch sử')).toContainText('Đồng bộ tháng 2020/02')
  await page.getByRole('button',{name:'Hủy tác vụ',exact:true}).click()
  await expect(page.locator('.web-history .web-message.success').filter({hasText:'Đã hủy tác vụ.'})).toBeVisible()
  await expect(page.getByRole('row')).toHaveCount(2)
  await page.getByRole('button',{name:'Đồng bộ toàn bộ lịch sử',exact:true}).click()
  await expect(page.getByRole('status').filter({hasText:'2 ván'})).toBeVisible()
  await expect(page.getByRole('row')).toHaveCount(3)
})

test('automatically saves verified findings, exports original links and replays their game',async({page})=>{
  const sacrifice='[White "tester"]\n[Black "opponent"]\n\n1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 Bxd1 6. Bxf7+ Ke7 7. Nd5# 1-0'
  await page.route(base+'**',route=>route.fulfill({json:route.request().url().endsWith('/archives')?{archives:[base+'2020/01']}:{games:[game(7,{pgn:sacrifice})]}}))
  await page.goto('./');await importAll(page)
  await expect(page.locator('.web-history .web-message.success')).toContainText('1 ván')
  await page.getByLabel('Độ sâu quét lịch sử',{exact:true}).selectOption('14')
  await page.getByRole('button',{name:'Quét toàn bộ lịch sử',exact:true}).click()
  await expect(page.locator('.web-history .web-message.success')).toContainText('Đã quét xong thư viện',{timeout:60000})
  await page.getByLabel('Lọc phát hiện lịch sử').selectOption('brilliant')
  const found=page.locator('.history-findings article').filter({hasText:'Nxe5'})
  await expect(found).toContainText('Đã xác minh')
  const downloading=page.waitForEvent('download');await page.getByRole('button',{name:'Tải phát hiện JSON',exact:true}).click()
  const file=await downloading,payload=JSON.parse(await readFile((await file.path())!,'utf-8'))
  expect(payload.independentEstimates).toBe(true)
  expect(payload.findings).toEqual(expect.arrayContaining([expect.objectContaining({ply:9,sourceUrl:'https://www.chess.com/game/live/7',result:expect.objectContaining({label:'brilliant',san:'Nxe5',verified:true})})]))
  await found.getByRole('button',{name:'Xem lại nước đi',exact:true}).click()
  await expect(page.getByRole('region',{name:'Replay ván cờ'}).getByRole('heading',{name:'5. Nxe5',exact:true})).toBeVisible()
  await expect(page.getByRole('region',{name:'Kết quả kiểm tra nước đi'})).toContainText('Brilliant')
  await expect(page.getByRole('link',{name:'Ván gốc',exact:true})).toHaveAttribute('href','https://www.chess.com/game/live/7')
})

test('another tab cannot start a competing task or overwrite its active checkpoint',async({page,context})=>{
  let release!:()=>void;const pending=new Promise<void>(resolve=>{release=resolve})
  await page.route(base+'**',async route=>{
    const url=route.request().url()
    if(url.endsWith('/archives'))await route.fulfill({json:{archives:[base+'2020/01',base+'2020/02']}})
    else if(url.endsWith('/01'))await route.fulfill({json:{games:[game(1)]}})
    else{await pending;try{await route.fulfill({json:{games:[game(2)]}})}catch{/* Aborted by the owner tab. */}}
  })
  try{
    await page.goto('./');await importAll(page)
    await expect(page.getByLabel('Tiến độ lịch sử')).toContainText('Đồng bộ tháng 2020/02')
    const sibling=await context.newPage();await sibling.goto('./');await enter(sibling)
    await sibling.getByRole('button',{name:'Đồng bộ toàn bộ lịch sử',exact:true}).click()
    await expect(sibling.getByRole('alert')).toContainText('Một tab Brilliant Tracker khác')
    expect(await sibling.evaluate(()=>new Promise<string>((resolve,reject)=>{const opening=indexedDB.open('brilliant.web.history',1);opening.onerror=()=>reject(opening.error);opening.onsuccess=()=>{const db=opening.result,query=db.transaction('accounts').objectStore('accounts').get('tester');query.onsuccess=()=>{resolve(query.result.sync.status);db.close()}}}))).toBe('running')
    await page.getByRole('button',{name:'Tạm dừng tác vụ',exact:true}).click()
    await expect(page.locator('.web-history .web-message.success')).toContainText('Đã tạm dừng.')
    await sibling.close()
  }finally{release()}
})
