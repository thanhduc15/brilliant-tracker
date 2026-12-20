import {test,expect,type Page} from '@playwright/test'
import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {Chess} from 'chess.js'
import {initialTacticalFact} from '../src/web/tactics'
import type {PublishedCollection,PublishedMove} from '../src/web/published'

const source=fileURLToPath(new URL('../public-web/collections/dlok000000.json',import.meta.url))
const examples=['3b0cf2ef34dfe1288dbb85a4:25','96bffc1604ea2264bd376b36:19','ae0d4fc60497a14d09937e6a:31','807584a2bd99f1f63b96ae7e:65']
const pieceNames:Record<string,string>={p:'tốt',n:'mã',b:'tượng',r:'xe',q:'hậu',k:'vua'}
let data:PublishedCollection
test.beforeAll(async()=>{data=JSON.parse(await readFile(source,'utf8'))})
async function originalPosition(page:Page,row:PublishedMove){
  const chess=new Chess(row.fen_after),expected:Record<string,string>={}
  for(const file of 'abcdefgh')for(const rank of '12345678'){const square=file+rank,piece=chess.get(square as never);expected[square]=square+(piece?` ${piece.color==='w'?'trắng':'đen'} ${pieceNames[piece.type]}`:'')}
  const board=page.getByRole('region',{name:'Replay ván cờ'})
  expect(await board.locator('.chessboard>button').evaluateAll(squares=>Object.fromEntries(squares.map(square=>{const text=square.getAttribute('aria-label')!;return [text.slice(0,2),text]})))).toEqual(expected)
  await expect(board.locator('.board-variation-notice')).toHaveCount(0)
  await expect(page.getByLabel('PGN ván đấu')).toHaveValue(data.games[row.gameId].pgn.replace(/\r\n/g,'\n'))
}
async function automaticArrows(page:Page,row:PublishedMove){
  const fact=initialTacticalFact(row)!,board=page.getByRole('region',{name:'Replay ván cờ'})
  await expect(board.getByLabel('Chiến thuật tự động',{exact:true})).toContainText(fact.title)
  await expect(board.locator('g[data-kind="tactic"]')).toHaveCount(fact.arrows.length)
  for(const arrow of fact.arrows)await expect(board.locator(`g[data-kind="tactic"][data-from="${arrow.from}"][data-to="${arrow.to}"]`)).toHaveCount(1)
  await expect(page.getByRole('button',{name:'Phân tích vị trí',exact:true})).toBeEnabled()
}

for(const mobile of [false,true])test.describe(mobile?'automatic mobile touch':'automatic desktop',()=>{
  test.use({viewport:mobile?{width:390,height:844}:{width:1440,height:1000},isMobile:mobile,hasTouch:mobile})
  test('shared links show purple arrows immediately on the original game',async({page})=>{
    const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message))
    for(const id of examples)await test.step(id,async()=>{
      const row=data.moves.find(row=>row.id===id)!
      await page.goto(`./?results=dlok000000&move=${encodeURIComponent(id)}`)
      await expect(page.getByLabel('Chiến thuật tự động',{exact:true})).toBeVisible({timeout:45000})
      await automaticArrows(page,row);await originalPosition(page,row)
      if(mobile)await expect(page.getByRole('region',{name:'Replay ván cờ'}).locator('.chessboard')).toBeInViewport({ratio:.95})
      if(id===examples[2])await page.screenshot({path:`test-results/automatic-first-screen-${mobile?'mobile':'desktop'}.png`})
      await page.getByLabel('Hiện mũi tên Stockfish',{exact:true}).uncheck()
      await expect(page.locator('g[data-kind="tactic"]')).toHaveCount(0)
      await page.reload();await expect(page.getByLabel('Chiến thuật tự động',{exact:true})).toBeVisible({timeout:45000})
      await automaticArrows(page,row);await originalPosition(page,row)
    })
    expect(errors).toEqual([])
  })
  test('automatic highlights follow replay, toggles and card opens without leaking into engine branches',async({page})=>{
    const first=data.moves.find(row=>row.id===examples[2])!,second=data.moves.find(row=>row.id===examples[0])!
    await page.goto(`./?results=dlok000000&move=${encodeURIComponent(first.id)}`)
    await expect(page.getByLabel('Chiến thuật tự động',{exact:true})).toBeVisible({timeout:45000});await automaticArrows(page,first)
    const before=await page.locator('g[data-kind="tactic"] path').first().getAttribute('d')
    await page.getByRole('button',{name:'Đảo bàn cờ',exact:true}).click();expect(await page.locator('g[data-kind="tactic"] path').first().getAttribute('d')).not.toBe(before)
    await page.getByLabel('Hiện mũi tên Stockfish',{exact:true}).uncheck();await expect(page.getByLabel('Chiến thuật tự động',{exact:true})).toHaveCount(0)
    await page.getByRole('button',{name:'← Danh sách Brilliant & Great',exact:true}).click()
    const game=data.games[second.gameId],opponent=game.player_color==='white'?game.black:game.white
    await page.getByLabel('Tìm trong kết quả công bố').fill(opponent+' '+second.san)
    await page.locator(`article[data-move-id="${second.id}"] .published-move`).click()
    await expect(page.getByLabel('Hiện mũi tên Stockfish',{exact:true})).toBeChecked();await automaticArrows(page,second)
    await page.getByRole('button',{name:'Biến chính Stockfish',exact:true}).click()
    await expect(page.locator('g[data-kind="tactic"]')).toHaveCount(0)
    await page.getByRole('region',{name:'Replay ván cờ'}).getByRole('button',{name:'Trở lại ván đấu',exact:true}).click()
    await automaticArrows(page,second);await originalPosition(page,second)
    await page.getByRole('button',{name:'Nước trước',exact:true}).click();await expect(page.locator('g[data-kind="tactic"]')).toHaveCount(0)
    await page.getByRole('button',{name:'Nước tiếp',exact:true}).click();await automaticArrows(page,second)
    const fallback=data.moves.find(row=>row.id==='f1a0506646308cd161963a4b:36')!
    await page.goto(`./?results=dlok000000&move=${encodeURIComponent(fallback.id)}`)
    await expect(page.getByRole('region',{name:'Kết quả kiểm tra nước đi'})).toBeVisible({timeout:45000})
    await expect(page.locator('g[data-kind="tactic"]')).toHaveCount(0);await expect(page.getByLabel('Chiến thuật tự động',{exact:true})).toHaveCount(0)
    await originalPosition(page,fallback)
  })
})
