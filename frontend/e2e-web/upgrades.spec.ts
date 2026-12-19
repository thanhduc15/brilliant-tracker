import {test,expect} from '@playwright/test'
import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {positionMotifs} from '../src/web/tactics'
import {validateCollection,type PublishedCollection} from '../src/web/published'

const source=fileURLToPath(new URL('../public-web/collections/dlok000000.json',import.meta.url))
test('advanced filters combine, survive replay/reload and download matching games on mobile',async({page})=>{
  const data=JSON.parse(await readFile(source,'utf8')) as PublishedCollection,row=data.moves.find(row=>row.label==='brilliant'&&data.games[row.gameId].opponent_rating!=null)!,game=data.games[row.gameId],date=new Date(game.end_time*1000).toISOString().slice(0,10)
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
  await page.setViewportSize({width:390,height:844});if(!(await page.locator('.published-advanced').getAttribute('open')!==null))await page.locator('.published-advanced summary').click()
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
  await page.screenshot({path:'test-results/upgraded-filters-mobile.png',fullPage:true})
})

test('plain-language fork explanation opens its exact position with purple arrows',async({page})=>{
  const data=JSON.parse(await readFile(source,'utf8')) as PublishedCollection,row=data.moves.find(row=>row.variations!.find(line=>line.id==='played')!.moves.length>2&&positionMotifs(row.fen_before,row.uci).some(fact=>fact.id==='fork'))!,fact=positionMotifs(row.fen_before,row.uci).find(fact=>fact.id==='fork')!
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message))
  await page.goto(`./?results=dlok000000&move=${encodeURIComponent(row.id)}`)
  const panel=page.getByRole('region',{name:'Giải thích và biến Stockfish'}),board=page.getByRole('region',{name:'Replay ván cờ'})
  await expect(panel.getByText('Ý tưởng dễ hiểu',{exact:true})).toBeVisible({timeout:45000})
  const pgn=await page.getByLabel('PGN ván đấu').inputValue()
  await panel.getByRole('button',{name:'Xem tấn công kép trên bàn cờ',exact:true}).click()
  await expect(board.locator('g[data-kind="tactic"]')).toHaveCount(fact.arrows.length)
  for(const arrow of fact.arrows)await expect(board.locator(`g[data-kind="tactic"][data-from="${arrow.from}"][data-to="${arrow.to}"]`)).toHaveCount(1)
  const first=board.locator('g[data-kind="tactic"] path').first(),path=await first.getAttribute('d')
  await page.getByRole('button',{name:'Đảo bàn cờ',exact:true}).click();expect(await first.getAttribute('d')).not.toBe(path)
  await board.getByRole('button',{name:'Tiến biến trên bàn cờ',exact:true}).click();await expect(board.locator('g[data-kind="tactic"]')).toHaveCount(0)
  await expect(page.getByLabel('PGN ván đấu')).toHaveValue(pgn)
  await board.getByRole('button',{name:'Trở lại ván đấu',exact:true}).click()
  await page.setViewportSize({width:390,height:844});await panel.getByRole('button',{name:'Xem tấn công kép trên bàn cờ',exact:true}).click()
  await expect(board.getByRole('button',{name:'Tiến biến trên bàn cờ',exact:true})).toBeInViewport()
  await expect(board.locator('g[data-kind="tactic"]')).toHaveCount(fact.arrows.length)
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
  await page.screenshot({path:'test-results/upgraded-tactics-mobile.png',fullPage:true});expect(errors).toEqual([])
})
