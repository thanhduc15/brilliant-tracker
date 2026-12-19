import {test,expect,type Page} from '@playwright/test'
import {readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {Chess} from 'chess.js'
import {positionMotifs,type TacticalFact} from '../src/web/tactics'
import {validateCollection,type PublishedCollection,type PublishedMove} from '../src/web/published'

let data:PublishedCollection
let patterns:Array<{row:PublishedMove;fact:TacticalFact}>
const errors=new WeakMap<Page,string[]>()
test.beforeAll(async({request,baseURL},info)=>{
  const response=await request.get(new URL('collections/index.json',baseURL).href,{headers:{'Cache-Control':'no-cache'}})
  expect(response.ok()).toBe(true)
  const entry=(await response.json()).find((entry:{id:string})=>entry.id==='dlok000000')
  const dataset=await request.get(new URL(`collections/dlok000000.json?v=${entry.revision}`,baseURL).href)
  expect(dataset.ok()).toBe(true)
  const raw=await dataset.body();expect(createHash('sha256').update(raw).digest('hex')).toBe(entry.revision)
  data=validateCollection(JSON.parse(raw.toString('utf8')))
  const wanted=['pin','discovered','capture','promotion','mate'],found=new Map<string,{row:PublishedMove;fact:TacticalFact}>()
  for(const row of data.moves){
    for(const fact of positionMotifs(row.fen_before,row.uci).slice(0,4))if(wanted.includes(fact.id)&&!found.has(fact.id))found.set(fact.id,{row,fact})
    if(found.size===wanted.length)break
  }
  patterns=[...found.values()]
  expect(['pin','discovered','capture'].every(id=>found.has(id))).toBe(true)
  await info.attach('live-dataset',{body:Buffer.from(JSON.stringify({revision:entry.revision,moves:data.moves.length,counts:data.counts,patterns:[...found.keys()],missingPatterns:wanted.filter(id=>!found.has(id))})),contentType:'application/json'})
})
test.beforeEach(({page})=>{const messages:string[]=[];errors.set(page,messages);page.on('pageerror',error=>messages.push(error.message))})
test.afterEach(({page})=>{expect(errors.get(page)).toEqual([])})

const names:Record<string,string>={p:'tốt',n:'mã',b:'tượng',r:'xe',q:'hậu',k:'vua'}
async function checkPosition(page:Page,fen:string){
  const expected:Record<string,string>={},chess=new Chess(fen)
  for(const file of 'abcdefgh')for(const rank of '12345678'){
    const square=file+rank,piece=chess.get(square as never)
    expected[square]=`${square}${piece?` ${piece.color==='w'?'trắng':'đen'} ${names[piece.type]}`:''}`
  }
  const actual=await page.getByRole('region',{name:'Replay ván cờ'}).locator('.chessboard>button').evaluateAll(squares=>Object.fromEntries(squares.map(square=>{const name=square.getAttribute('aria-label')!;return [name.slice(0,2),name]})))
  expect(actual).toEqual(expected)
}
async function checkPurple(page:Page,arrows:Array<{from:string;to:string}>,flipped=false){
  const board=page.getByRole('region',{name:'Replay ván cờ'})
  const actual=await board.locator('g[data-kind="tactic"]').evaluateAll(groups=>groups.map(group=>({from:group.getAttribute('data-from')!,to:group.getAttribute('data-to')!,path:group.querySelector('path')!.getAttribute('d')!,color:group.querySelectorAll('path')[1].getAttribute('stroke')})))
  expect(actual.map(({from,to})=>({from,to}))).toEqual(arrows.map(({from,to})=>({from,to})))
  const point=(square:string)=>{const file=square.charCodeAt(0)-97,rank=Number(square[1])-1;return [(flipped?7-file:file)*100+50,(flipped?rank:7-rank)*100+50]}
  for(const arrow of actual){
    const coords=arrow.path.match(/-?\d+(?:\.\d+)?/g)!.map(Number),to=point(arrow.to)
    expect(coords.slice(0,2)).toEqual(point(arrow.from))
    expect(Math.hypot(coords[2]-to[0],coords[3]-to[1])).toBeCloseTo(14,3)
    expect(arrow.color).toBe('#c4a1ff')
  }
  if(arrows.length){
    const rects=await board.evaluate(element=>{
      const a=element.querySelector('.chessboard')!.getBoundingClientRect(),b=element.querySelector('svg.board-arrows')!.getBoundingClientRect()
      return {board:{x:a.x,y:a.y,width:a.width,height:a.height},overlay:{x:b.x,y:b.y,width:b.width,height:b.height}}
    })
    for(const key of ['x','y','width','height'] as const)expect(Math.abs(rects.board[key]-rects.overlay[key])).toBeLessThan(1)
  }
}

const profiles=[
  {name:'desktop',viewport:{width:1440,height:1000},isMobile:false,hasTouch:false},
  {name:'mobile-touch',viewport:{width:390,height:844},isMobile:true,hasTouch:true},
]
for(const profile of profiles)test.describe(profile.name,()=>{
  test.use({viewport:profile.viewport,isMobile:profile.isMobile,hasTouch:profile.hasTouch})

  test('advanced filters combine, survive replay/reload and download matching games',async({page})=>{
    const row=data.moves.find(row=>row.label==='brilliant'&&data.games[row.gameId].opponent_rating!=null)!,game=data.games[row.gameId],date=new Date(game.end_time*1000).toISOString().slice(0,10)
    await page.goto('./?results=dlok000000');await expect(page.getByLabel('Số lượng kết quả công bố')).toBeVisible({timeout:45000})
    await page.getByLabel('Lọc nhãn kết quả công bố').selectOption('brilliant');await page.getByLabel('Lọc màu quân kết quả công bố').selectOption(game.player_color)
    await page.locator('.published-advanced summary').click()
    await page.getByLabel('Lọc thể loại thời gian').selectOption(game.time_class);await page.getByLabel('Lọc kết quả ván',{exact:true}).selectOption(game.result!)
    await page.getByLabel('Lọc khai cuộc',{exact:true}).fill(game.eco||game.opening)
    await page.getByLabel('Lọc từ ngày',{exact:true}).fill(date);await page.getByLabel('Lọc đến ngày',{exact:true}).fill(date)
    await page.getByLabel('Rating đối thủ thấp nhất',{exact:true}).fill(String(game.opponent_rating));await page.getByLabel('Rating đối thủ cao nhất',{exact:true}).fill(String(game.opponent_rating))
    const expected=data.moves.filter(move=>{const g=data.games[move.gameId];return move.label==='brilliant'&&g.player_color===game.player_color&&g.time_class===game.time_class&&g.result===game.result&&g.opponent_rating===game.opponent_rating&&new Date(g.end_time*1000).toISOString().slice(0,10)===date&&(g.opening+' '+g.eco).toLowerCase().includes((game.eco||game.opening).toLowerCase())})
    await expect(page.getByRole('status').filter({hasText:`${expected.length.toLocaleString('vi-VN')} nước phù hợp`})).toBeVisible()
    expect(new URL(page.url()).searchParams.get('f_from')).toBe(date)
    await page.reload();await expect(page.getByLabel('Lọc từ ngày',{exact:true})).toHaveValue(date)
    const card=page.locator(`article[data-move-id="${row.id}"]`);await expect(card).toContainText(`Rating đối thủ ${game.opponent_rating}`)
    await card.locator('.published-move').click();await expect(page.getByRole('region',{name:'Replay ván cờ'})).toBeVisible()
    await checkPosition(page,row.fen_after)
    await page.getByRole('button',{name:'← Danh sách Brilliant & Great',exact:true}).click();await expect(page.getByLabel('Lọc từ ngày',{exact:true})).toHaveValue(date)
    const downloading=page.waitForEvent('download');await page.getByRole('button',{name:'Tải kết quả đang lọc',exact:true}).click();const download=await downloading
    const filtered=validateCollection(JSON.parse(await readFile((await download.path())!,'utf8')))
    expect(filtered.moves.map(move=>move.id).sort()).toEqual(expected.map(move=>move.id).sort())
    expect(Object.keys(filtered.games).sort()).toEqual([...new Set(expected.map(move=>move.gameId))].sort())
    await page.getByLabel('Lọc đến ngày',{exact:true}).fill('2020-01-01');await expect(page.getByRole('alert')).toContainText('Ngày bắt đầu')
    await page.getByRole('button',{name:/^Xóa bộ lọc/}).click();expect(new URL(page.url()).searchParams.has('f_from')).toBe(false)
    await page.getByLabel('Sắp xếp kết quả công bố').selectOption('sacrifice')
    const ids=await page.locator('article[data-move-id]').evaluateAll(cards=>cards.map(card=>card.getAttribute('data-move-id'))),values=ids.map(id=>data.moves.find(move=>move.id===id)!.sacrifice)
    expect(values).toEqual([...values].sort((a,b)=>b-a))
    if(await page.locator('.published-advanced').getAttribute('open')===null)await page.locator('.published-advanced summary').click()
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
    await page.locator('.published-advanced').screenshot({path:`test-results/recheck-filters-${profile.name}.png`})
    await page.locator('article[data-move-id]').first().screenshot({path:`test-results/recheck-list-${profile.name}.png`})
  })

  test('plain-language fork opens the exact position with purple arrows',async({page})=>{
    const row=data.moves.find(row=>row.variations!.find(line=>line.id==='played')!.moves.length>2&&positionMotifs(row.fen_before,row.uci).some(fact=>fact.id==='fork'))!,fact=positionMotifs(row.fen_before,row.uci).find(fact=>fact.id==='fork')!
    await page.goto(`./?results=dlok000000&move=${encodeURIComponent(row.id)}`)
    const panel=page.getByRole('region',{name:'Giải thích và biến Stockfish'}),board=page.getByRole('region',{name:'Replay ván cờ'})
    await expect(panel.getByText('Ý tưởng dễ hiểu',{exact:true})).toBeVisible({timeout:45000})
    const pgn=await page.getByLabel('PGN ván đấu').inputValue(),button=panel.getByRole('button',{name:'Xem tấn công kép trên bàn cờ',exact:true}).first()
    await button.click();await checkPosition(page,row.fen_after);await checkPurple(page,fact.arrows)
    await page.getByRole('button',{name:'Đảo bàn cờ',exact:true}).click();await checkPurple(page,fact.arrows,true)
    await panel.getByLabel('Hiện mũi tên Stockfish',{exact:true}).uncheck();await expect(board.locator('svg.board-arrows')).toHaveCount(0)
    await panel.getByLabel('Hiện mũi tên Stockfish',{exact:true}).check();await checkPurple(page,fact.arrows,true)
    await board.getByRole('button',{name:'Tiến biến trên bàn cờ',exact:true}).click();await expect(board.locator('g[data-kind="tactic"]')).toHaveCount(0)
    const afterStep=new Chess(row.fen_after);afterStep.move(row.variations!.find(line=>line.id==='played')!.moves[1]);await checkPosition(page,afterStep.fen())
    await expect(page.getByLabel('PGN ván đấu')).toHaveValue(pgn)
    await board.getByRole('button',{name:'Trở lại ván đấu',exact:true}).click();await checkPosition(page,row.fen_after)
    await button.click();await expect(board.getByRole('button',{name:'Tiến biến trên bàn cờ',exact:true})).toBeInViewport()
    await checkPurple(page,fact.arrows,true)
    await board.screenshot({path:`test-results/recheck-tactics-${profile.name}.png`})
  })

  test('other tactical patterns use the exact saved board position',async({page})=>{
    for(const {row,fact} of patterns)await test.step(fact.id,async()=>{
      await page.goto(`./?results=dlok000000&move=${encodeURIComponent(row.id)}`)
      const panel=page.getByRole('region',{name:'Giải thích và biến Stockfish'}),board=page.getByRole('region',{name:'Replay ván cờ'})
      await expect(panel.getByText('Ý tưởng dễ hiểu',{exact:true})).toBeVisible({timeout:45000})
      const idea=panel.locator('.tactical-explanation article').filter({has:page.getByRole('heading',{name:fact.title,exact:true})}).first()
      await expect(idea).toContainText(fact.text);const pgn=await page.getByLabel('PGN ván đấu').inputValue()
      await idea.getByRole('button').click();await checkPosition(page,row.fen_after);await checkPurple(page,fact.arrows)
      await expect(page.getByLabel('PGN ván đấu')).toHaveValue(pgn)
      await board.getByRole('button',{name:'Trở lại ván đấu',exact:true}).click();await checkPosition(page,row.fen_after)
      await expect(board.locator('g[data-kind="tactic"]')).toHaveCount(0)
    })
  })

  test('move-property filters, sort, pagination and narrow viewports work',async({page})=>{
    await page.goto('./?results=dlok000000');await expect(page.getByLabel('Số lượng kết quả công bố')).toBeVisible({timeout:45000})
    const count=async(n:number)=>{await expect(page.locator('.published-list-summary [role="status"]')).toHaveText(`${n.toLocaleString('vi-VN')} nước phù hợp`)}
    await page.getByLabel('Tìm trong kết quả công bố').fill('DLOK000000 rxc5');await count(data.moves.filter(row=>row.san.toLowerCase().includes('rxc5')).length)
    await page.getByRole('button',{name:/^Xóa bộ lọc/}).click();await count(data.moves.length)
    await page.locator('.published-advanced summary').click()
    const checks:Array<[string,(row:PublishedMove)=>boolean]>=[
      ['sacrifice',row=>row.sacrifice>0],['check',row=>/[+#]/.test(row.san)],['capture',row=>row.san.includes('x')],
      ['mate',row=>row.mate!==null||Math.abs(row.cp_after)>=90000],['quiet',row=>!/[x+#=]/.test(row.san)],
    ]
    for(const [value,predicate] of checks){await page.getByLabel('Lọc đặc điểm nước đi').selectOption(value);await count(data.moves.filter(predicate).length)}
    await page.getByLabel('Lọc đặc điểm nước đi').selectOption('')
    await page.getByLabel('Vật chất thí tối thiểu',{exact:true}).fill('3');await count(data.moves.filter(row=>row.sacrifice>=300).length)
    await page.getByLabel('Độ sâu tối thiểu kết quả công bố').fill('19');await count(data.moves.filter(row=>row.sacrifice>=300&&row.verificationDepth>=19).length)
    await page.getByLabel('Rating đối thủ thấp nhất').fill('2000');await page.getByLabel('Rating đối thủ cao nhất').fill('1000');await expect(page.getByRole('alert')).toContainText('Rating')
    await page.getByRole('button',{name:/^Xóa bộ lọc/}).click();await count(data.moves.length)
    for(const sort of ['oldest','depth'] as const){
      await page.getByLabel('Sắp xếp kết quả công bố').selectOption(sort)
      const ids=await page.locator('article[data-move-id]').evaluateAll(cards=>cards.map(card=>card.getAttribute('data-move-id'))),values=ids.map(id=>{const row=data.moves.find(row=>row.id===id)!;return sort==='depth'?row.verificationDepth:data.games[row.gameId].end_time})
      expect(values).toEqual([...values].sort((a,b)=>sort==='depth'?b-a:a-b))
    }
    const first=await page.locator('article[data-move-id]').first().getAttribute('data-move-id')
    await page.getByRole('button',{name:'Kết quả sau',exact:true}).click();expect(await page.locator('article[data-move-id]').first().getAttribute('data-move-id')).not.toBe(first)
    await page.getByLabel('Lọc nhãn kết quả công bố').selectOption('great');await expect(page.getByRole('button',{name:'Kết quả trước',exact:true})).toBeDisabled();await count(data.counts.great)
    for(const width of profile.isMobile?[320,390,430,844]:[1024,1440]){
      await page.setViewportSize({width,height:profile.isMobile&&width===844?390:900})
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
      expect(await page.evaluate(()=>navigator.maxTouchPoints>0)).toBe(profile.hasTouch)
    }
  })
})

test.describe('mobile real touch events',()=>{
  test.use({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
  test('touch gestures operate filters, downloads and tactical board controls',async({page})=>{
    await page.goto('./?results=dlok000000');await expect(page.getByLabel('Số lượng kết quả công bố')).toBeVisible({timeout:45000})
    expect(await page.evaluate(()=>navigator.maxTouchPoints>0&&matchMedia('(pointer:coarse)').matches)).toBe(true)
    await page.locator('.published-advanced summary').tap()
    await page.getByLabel('Lọc nhãn kết quả công bố').selectOption('brilliant')
    await page.getByRole('button',{name:/^Xóa bộ lọc/}).tap()
    const query=page.getByLabel('Tìm trong kết quả công bố');await query.tap();await query.fill('rxc5')
    const matched=data.moves.filter(row=>row.san.toLowerCase().includes('rxc5'))
    await expect(page.getByRole('status').filter({hasText:`${matched.length.toLocaleString('vi-VN')} nước phù hợp`})).toBeVisible()
    const downloading=page.waitForEvent('download');await page.getByRole('button',{name:'Tải kết quả đang lọc',exact:true}).tap()
    const downloaded=validateCollection(JSON.parse(await readFile((await (await downloading).path())!,'utf8')))
    expect(downloaded.moves.map(row=>row.id).sort()).toEqual(matched.map(row=>row.id).sort())
    await page.locator('article[data-move-id] .published-move').first().tap()
    await expect(page.getByRole('region',{name:'Replay ván cờ'})).toBeVisible()
    await page.getByRole('button',{name:'← Danh sách Brilliant & Great',exact:true}).tap();await expect(query).toHaveValue('rxc5')
    const row=data.moves.find(row=>row.variations!.find(line=>line.id==='played')!.moves.length>2&&positionMotifs(row.fen_before,row.uci).some(fact=>fact.id==='fork'))!,fact=positionMotifs(row.fen_before,row.uci).find(fact=>fact.id==='fork')!
    await page.goto(`./?results=dlok000000&move=${encodeURIComponent(row.id)}`)
    const panel=page.getByRole('region',{name:'Giải thích và biến Stockfish'}),board=page.getByRole('region',{name:'Replay ván cờ'})
    await expect(panel.getByText('Ý tưởng dễ hiểu',{exact:true})).toBeVisible({timeout:45000})
    const pgn=await page.getByLabel('PGN ván đấu').inputValue()
    await panel.getByRole('button',{name:'Xem tấn công kép trên bàn cờ',exact:true}).first().tap();await checkPurple(page,fact.arrows)
    for(const width of [320,430,844,390]){
      await page.setViewportSize({width,height:width===844?390:844});await checkPurple(page,fact.arrows)
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
    }
    await panel.getByLabel('Hiện mũi tên Stockfish',{exact:true}).tap();await expect(board.locator('svg.board-arrows')).toHaveCount(0)
    await panel.getByLabel('Hiện mũi tên Stockfish',{exact:true}).tap();await checkPurple(page,fact.arrows)
    await board.getByRole('button',{name:'Tiến biến trên bàn cờ',exact:true}).tap();await expect(board.locator('g[data-kind="tactic"]')).toHaveCount(0)
    await board.getByRole('button',{name:'Lùi biến trên bàn cờ',exact:true}).tap();await checkPosition(page,row.fen_after);await checkPurple(page,fact.arrows)
    await board.getByRole('button',{name:'Trở lại ván đấu',exact:true}).tap();await expect(board.locator('g[data-kind="tactic"]')).toHaveCount(0)
    await expect(page.getByLabel('PGN ván đấu')).toHaveValue(pgn)
    await board.screenshot({path:'test-results/recheck-touch-mobile.png'})
  })
})
