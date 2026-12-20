import {test,expect,type Page,type Locator} from '@playwright/test'
import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {Chess} from 'chess.js'
import {initialTacticalFact} from '../src/web/tactics'
import {defaultFilters,filterPublished} from '../src/web/publishedFilters'
import {publishedNotation,type PublishedCollection,type PublishedMove} from '../src/web/published'

let data:PublishedCollection,all:PublishedMove[]
const source=fileURLToPath(new URL('../public-web/collections/dlok000000.json',import.meta.url)),names:Record<string,string>={p:'tốt',n:'mã',b:'tượng',r:'xe',q:'hậu',k:'vua'}
test.beforeAll(async()=>{data=JSON.parse(await readFile(source,'utf8'));all=[...data.moves].sort((a,b)=>data.games[b.gameId].end_time-data.games[a.gameId].end_time||a.ply-b.ply)})
function link(row:PublishedMove,filters:Record<string,string>={}){return './?'+new URLSearchParams({results:'dlok000000',move:row.id,...filters})}
const navigator=(page:Page)=>page.getByRole('navigation',{name:'Chuyển Brilliant/Great',exact:true})
async function selected(page:Page,row:PublishedMove,position:number,total:number){
  expect(new URL(page.url()).searchParams.get('move')).toBe(row.id)
  const nav=navigator(page),board=page.getByRole('region',{name:'Replay ván cờ'}),chess=new Chess(row.fen_after),expected:Record<string,string>={}
  await expect(nav).toHaveAttribute('data-current-move',row.id);await expect(nav).toContainText(`Kết quả ${position.toLocaleString('vi-VN')} / ${total.toLocaleString('vi-VN')}`)
  for(const file of 'abcdefgh')for(const rank of '12345678'){const square=file+rank,piece=chess.get(square as never);expected[square]=square+(piece?` ${piece.color==='w'?'trắng':'đen'} ${names[piece.type]}`:'')}
  expect(await board.locator('.chessboard>button').evaluateAll(items=>Object.fromEntries(items.map(item=>{const label=item.getAttribute('aria-label')!;return [label.slice(0,2),label]})))).toEqual(expected)
  await expect(page.getByLabel('PGN ván đấu')).toHaveValue(data.games[row.gameId].pgn.replace(/\r\n/g,'\n'))
  await expect(board.locator('.board-variation-notice')).toHaveCount(0)
  const fact=initialTacticalFact(row);await expect(board.locator('g[data-kind="tactic"]')).toHaveCount(fact?.arrows.length||0)
}

for(const mobile of [false,true])test.describe(mobile?'result navigation mobile touch':'result navigation desktop',()=>{
  test.use({viewport:mobile?{width:390,height:844}:{width:1440,height:1000},isMobile:mobile,hasTouch:mobile})
  const activate=(target:Locator)=>mobile?target.tap():target.click()

  test('previous and next switch verified results across games, preserve links and reset previews',async({page})=>{
    const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message))
    const index=all.findIndex((row,i)=>i>0&&i<all.length-1&&all[i+1].gameId!==row.gameId&&!!initialTacticalFact(all[i+1])),first=all[index],next=all[index+1]
    await page.goto(link(first));await expect(navigator(page)).toBeVisible({timeout:45000});await selected(page,first,index+1,all.length)
    if(mobile)await expect(navigator(page)).toBeInViewport({ratio:1})
    await activate(page.getByRole('button',{name:'Nước trước',exact:true}));expect(new URL(page.url()).searchParams.get('move')).toBe(first.id)
    await expect(navigator(page)).toHaveAttribute('data-current-move',first.id)
    await activate(page.getByRole('button',{name:'Nước tiếp',exact:true}));await selected(page,first,index+1,all.length)
    await page.getByLabel('Hiện mũi tên Stockfish',{exact:true}).uncheck()
    await activate(page.getByRole('button',{name:'Biến chính Stockfish',exact:true}));await expect(page.locator('.board-variation-notice')).toBeVisible()
    await activate(navigator(page).getByRole('button',{name:'Brilliant/Great tiếp theo',exact:true}));await selected(page,next,index+2,all.length)
    await expect(page.getByLabel('Hiện mũi tên Stockfish',{exact:true})).toBeChecked()
    if(mobile)await expect(navigator(page)).toBeInViewport({ratio:1})
    await activate(navigator(page).getByRole('button',{name:'Brilliant/Great trước',exact:true}));await selected(page,first,index+1,all.length)
    await activate(navigator(page).getByRole('button',{name:'Brilliant/Great tiếp theo',exact:true}));await page.reload();await expect(navigator(page)).toBeVisible({timeout:45000});await selected(page,next,index+2,all.length)
    await activate(navigator(page).getByRole('button',{name:'Brilliant/Great trước',exact:true}));await selected(page,first,index+1,all.length)
    for(const width of mobile?[320,390,430,844]:[1024,1440]){await page.setViewportSize({width,height:width===844?390:900});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)}
    await page.setViewportSize(mobile?{width:390,height:844}:{width:1440,height:1000})
    await page.getByRole('region',{name:'Replay ván cờ'}).screenshot({path:`test-results/result-navigation-${mobile?'mobile':'desktop'}.png`})
    expect(errors).toEqual([])
  })

  test('navigation follows filtered order, boundaries, pagination and a single result',async({page})=>{
    const filtered=data.moves.filter(row=>row.label==='brilliant').sort((a,b)=>data.games[a.gameId].end_time-data.games[b.gameId].end_time||a.ply-b.ply),filters={f_label:'brilliant',f_sort:'oldest'}
    await page.goto(link(filtered[0],filters));await expect(navigator(page)).toBeVisible({timeout:45000});await selected(page,filtered[0],1,filtered.length)
    await expect(navigator(page).getByRole('button',{name:'Brilliant/Great trước',exact:true})).toBeDisabled()
    await activate(navigator(page).getByRole('button',{name:'Brilliant/Great tiếp theo',exact:true}));await selected(page,filtered[1],2,filtered.length)
    expect(new URL(page.url()).searchParams.get('f_sort')).toBe('oldest');expect(new URL(page.url()).searchParams.get('f_label')).toBe('brilliant')
    await page.reload();await expect(navigator(page)).toBeVisible({timeout:45000});await selected(page,filtered[1],2,filtered.length)
    await page.goto(link(filtered.at(-1)!,filters));await expect(navigator(page)).toBeVisible({timeout:45000});await selected(page,filtered.at(-1)!,filtered.length,filtered.length)
    await expect(navigator(page).getByRole('button',{name:'Brilliant/Great tiếp theo',exact:true})).toBeDisabled()
    await page.goto(link(filtered[23],filters));await expect(navigator(page)).toBeVisible({timeout:45000});await activate(navigator(page).getByRole('button',{name:'Brilliant/Great tiếp theo',exact:true}));await selected(page,filtered[24],25,filtered.length)
    await activate(page.getByRole('button',{name:'← Danh sách Brilliant & Great',exact:true}));await expect(page.locator(`article[data-move-id="${filtered[24].id}"]`)).toBeVisible()
    await expect(page.getByText(`Trang 2 / ${Math.ceil(filtered.length/24)}`,{exact:true})).toHaveCount(2)
    const unique=data.moves.find(row=>{const game=data.games[row.gameId],query=(game.player_color==='white'?game.black:game.white)+' '+publishedNotation(row);return filterPublished(data,{...defaultFilters,query}).length===1})!,game=data.games[unique.gameId],query=(game.player_color==='white'?game.black:game.white)+' '+publishedNotation(unique)
    await page.goto(link(unique,{f_query:query}));await expect(navigator(page)).toBeVisible({timeout:45000});await selected(page,unique,1,1)
    await expect(navigator(page).getByRole('button',{name:'Brilliant/Great trước',exact:true})).toBeDisabled();await expect(navigator(page).getByRole('button',{name:'Brilliant/Great tiếp theo',exact:true})).toBeDisabled()
    const excludedIndex=all.findIndex((row,i)=>i>0&&row.label==='great'&&all[i+1]?.label==='brilliant')
    await page.goto(link(all[excludedIndex],{f_label:'brilliant'}));await expect(navigator(page)).toBeVisible({timeout:45000});await selected(page,all[excludedIndex],excludedIndex+1,all.length)
    await activate(navigator(page).getByRole('button',{name:'Brilliant/Great tiếp theo',exact:true}));await selected(page,all[excludedIndex+1],excludedIndex+2,all.length)
    await expect(navigator(page)).toContainText('Toàn bộ Brilliant/Great')
  })

  test('an invalid neighboring PGN reports an error without moving the board or URL',async({page})=>{
    const index=all.findIndex((row,i)=>i>0&&i<all.length-1&&all[i+1].gameId!==row.gameId&&all[i+1].ply>2),first=all[index],bad=all[index+1],corrupted=structuredClone(data)
    corrupted.games[bad.gameId].pgn='1. e4 e5 *'
    await page.route('**/collections/dlok000000.json*',route=>route.fulfill({json:corrupted}))
    await page.goto(link(first));await expect(navigator(page)).toBeVisible({timeout:45000});await selected(page,first,index+1,all.length)
    await activate(navigator(page).getByRole('button',{name:'Brilliant/Great tiếp theo',exact:true}))
    await expect(navigator(page).getByRole('alert')).toContainText('không khớp với PGN gốc');await selected(page,first,index+1,all.length)
  })
})

test.describe('mobile focus for repeated chess positions',()=>{
  test.use({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
  test('a different result with identical position and engine evidence still focuses the board',async({page})=>{
    const original=data.moves.find(row=>row.id==='ae0d4fc60497a14d09937e6a:31')!,duplicateId='repeated-position-game',second={...original,gameId:duplicateId,id:`${duplicateId}:${original.ply}`}
    const fixture={...data,counts:{brilliant:0,great:2},moves:[original,second],games:{[original.gameId]:data.games[original.gameId],[duplicateId]:{...data.games[original.gameId],id:duplicateId,url:'https://www.chess.com/game/live/999999999999'}}}
    await page.route('**/collections/dlok000000.json*',route=>route.fulfill({json:fixture}))
    await page.goto(link(original));await expect(navigator(page)).toBeVisible({timeout:45000})
    const squares=page.getByRole('region',{name:'Replay ván cờ'}).locator('.chessboard')
    await expect(squares).toBeInViewport({ratio:.95})
    await page.evaluate(()=>{const board=document.querySelector('.chessboard')!.getBoundingClientRect();window.scrollTo({top:scrollY+board.bottom+1,behavior:'instant'})})
    await expect(squares).not.toBeInViewport()
    await navigator(page).getByRole('button',{name:'Brilliant/Great tiếp theo',exact:true}).tap()
    await expect(navigator(page)).toHaveAttribute('data-current-move',second.id)
    await expect(squares).toBeInViewport({ratio:.95})
    await expect(page.getByLabel('Chiến thuật tự động',{exact:true})).toContainText('Tấn công kép')
  })
})
