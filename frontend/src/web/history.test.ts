import 'fake-indexeddb/auto'
import {afterEach,describe,expect,it,vi} from 'vitest'
import {webcrypto} from 'node:crypto'
import {Chess} from 'chess.js'
import {HistoryStore,analysisKey,publicJson,scanHistory,settingsKey,syncHistory,type PublicGame} from './history'
import type {Evaluator,Limits,WebAnalysis} from './chess'
import type {Position} from './engine'

// jsdom supplies a different Crypto object without digest; IndexedDB itself uses
// the structured-clone implementation supplied by fake-indexeddb.
Object.defineProperty(globalThis,'crypto',{value:webcrypto,configurable:true})
const limits:Limits={fastDepth:8,verifyDepth:10,fastTime:500,verifyTime:2000}
const settings=settingsKey(limits),base='https://api.chess.com/pub/player/tester/games/'
const pgn='[White "tester"]\n[Black "opponent"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 *'
const raw=(id:number,extra={})=>({url:`https://www.chess.com/game/live/${id}`,pgn,white:{username:'tester'},black:{username:'opponent'},end_time:1700000000+id,time_class:'rapid',rules:'chess',...extra})
const newStore=()=>new HistoryStore(`test-history-${crypto.randomUUID()}`)
class QuietEngine implements Evaluator{
  calls=0
  async evaluate(value:Position,depth:number,_time:number,_multipv=2,roots:string[]=[],signal?:AbortSignal){signal?.throwIfAborted();this.calls++;const board=new Chess(value.rootFen);value.moves.forEach(move=>board.move(move));const moves=board.moves({verbose:true}).map(move=>move.from+move.to+(move.promotion||''));return (roots.length?roots:moves.slice(0,2)).map((move,index)=>({depth,cp:30-index*20,mate:null,pv:[move]}))}
}
afterEach(()=>vi.unstubAllGlobals())
function network(months:Record<string,unknown[]>){const calls:string[]=[];vi.stubGlobal('fetch',vi.fn(async(url:string)=>{calls.push(url);return new Response(JSON.stringify(url.endsWith('/archives')?{archives:Object.keys(months).map(month=>base+month)}:{games:months[url.slice(-7)]}),{status:200,headers:{'Content-Type':'application/json'}})}));return calls}

describe('complete browser history and durable checkpoints',()=>{
  it('imports every month and more than 30 games, deduplicates URLs, and reuses saved archives',async()=>{
    const store=newStore(),months=Object.fromEntries([1,2,3,4].map(month=>[`2020/0${month}`,Array.from({length:12},(_,i)=>raw(month*100+i,{pgn:'1. e4 *'}))]));months['2020/04'].push(raw(100,{pgn:'1. e4 *'}))
    const calls=network(months),progress:number[]=[]
    expect(await syncHistory(store,' Tester ',new AbortController().signal,value=>progress.push(value.done))).toBe(48)
    expect(calls).toEqual([base+'archives',...Object.keys(months).map(month=>base+month)])
    expect(progress.at(-1)).toBe(4)
    expect(await store.games('tester',25,25)).toHaveLength(23)
    await scanHistory(store,'tester',new QuietEngine(),limits,new AbortController().signal,()=>{})
    const before=await store.stats('tester',settings);expect(before).toEqual({done:48,skipped:0,moves:48})
    expect(await syncHistory(store,'tester',new AbortController().signal,()=>{})).toBe(48)
    expect(calls.slice(5)).toEqual([base+'archives'])
    expect(await store.stats('tester',settings)).toEqual(before)
    await store.close()
  })
  it('resumes a partially downloaded library from committed months',async()=>{
    const store=newStore(),calls=network({'2020/01':[raw(1)],'2020/02':[raw(2)]}),abort=new AbortController()
    await expect(syncHistory(store,'tester',abort.signal,value=>{if(value.done===1)abort.abort()})).rejects.toThrow()
    expect(await store.countGames('tester')).toBe(1)
    await syncHistory(store,'tester',new AbortController().signal,()=>{})
    expect(calls).toEqual([base+'archives',base+'2020/01',base+'archives',base+'2020/02'])
    expect(await store.countGames('tester')).toBe(2)
    await store.close()
  })
  it('persists each own move, resumes without rerunning it, and keeps settings separate',async()=>{
    const name=`test-history-${crypto.randomUUID()}`;let store=new HistoryStore(name)
    network({'2020/01':[raw(1),raw(2,{rules:'chess960'}),raw(3,{pgn:'broken PGN'}),raw(4,{pgn:'[White "tester"]\n[Black "opponent"]\n\n*'})]})
    await syncHistory(store,'tester',new AbortController().signal,()=>{})
    const abort=new AbortController(),engine=new QuietEngine()
    await expect(scanHistory(store,'tester',engine,limits,abort.signal,value=>{if(value.message.includes('Đã lưu kết quả nước đi'))abort.abort()})).rejects.toThrow()
    expect((await store.stats('tester',settings)).moves).toBe(1)
    await store.close();store=new HistoryStore(name)
    const resumed=new QuietEngine();await scanHistory(store,'tester',resumed,limits,new AbortController().signal,()=>{})
    expect(await store.stats('tester',settings)).toEqual({done:1,skipped:3,moves:3})
    const keys=await store.gameKeys('tester'),first=String(keys[0]),rows=await store.moves(first,settings)
    expect(rows.map(row=>row.ply).sort()).toEqual([1,3,5])
    expect(resumed.calls).toBeLessThan(6)
    const cachedCalls=resumed.calls;await scanHistory(store,'tester',resumed,limits,new AbortController().signal,()=>{});expect(resumed.calls).toBe(cachedCalls)
    await scanHistory(store,'tester',resumed,{...limits,verifyDepth:12},new AbortController().signal,()=>{})
    expect((await store.stats('tester',settingsKey({...limits,verifyDepth:12}))).moves).toBe(3)
    expect((await store.stats('tester',settings)).moves).toBe(3)
    const game=(await store.game(first))!
    await store.importMonth('tester',base+'2020/01',[{...game,pgn:game.pgn.replace('Bb5','Bc4'),revision:'changed'}],Date.now())
    expect(await store.moves(first,settings)).toEqual([])
    expect(await store.analysis(analysisKey(first,settings))).toBeUndefined()
    await store.close()
  })
  it('scans black moves and records unsupported or missing data with reasons',async()=>{
    const store=newStore();network({'2020/01':[raw(1,{white:{username:'opponent'},black:{username:'TESTER'}})]})
    await syncHistory(store,'tester',new AbortController().signal,()=>{});await scanHistory(store,'tester',new QuietEngine(),limits,new AbortController().signal,()=>{})
    const key=String((await store.gameKeys('tester'))[0]);expect((await store.moves(key,settings)).map(row=>row.ply).sort()).toEqual([2,4,6]);await store.close()
  })
  it('preserves and migrates cached analysis when only links or clock comments change',async()=>{
    const store=newStore();network({'2020/01':[raw(1)]});await syncHistory(store,'tester',new AbortController().signal,()=>{})
    const engine=new QuietEngine();await scanHistory(store,'tester',engine,limits,new AbortController().signal,()=>{})
    const game=(await store.games('tester'))[0],before=await store.stats('tester',settings),calls=engine.calls
    const metadata={...game,pgn:'[Link "https://www.chess.com/game/live/new-link"]\n'+game.pgn.replace('e4','e4 {[%clk 0:09:59]}'),revision:'migrated-semantic-revision'}
    await store.importMonth('tester',base+'2020/01',[metadata],Date.now())
    expect(await store.stats('tester',settings)).toEqual(before)
    expect((await store.analysis(analysisKey(game.key,settings)))?.revision).toBe(metadata.revision)
    expect((await store.moves(game.key,settings)).every(move=>move.revision===metadata.revision)).toBe(true)
    await scanHistory(store,'tester',engine,limits,new AbortController().signal,()=>{});expect(engine.calls).toBe(calls)
    await store.importMonth('tester',base+'2020/01',[{...metadata,rules:'chess960',revision:'variant-change'}],Date.now())
    expect(await store.moves(game.key,settings)).toEqual([])
    await store.close()
  })
  it('does not cap automatic findings at the manual collection limit',async()=>{
    const store=newStore();network({'2020/01':[raw(1)]});await syncHistory(store,'tester',new AbortController().signal,()=>{})
    const game=(await store.games('tester'))[0] as PublicGame
    const result={label:'brilliant',limits,san:'Nxe5',verified:true} as WebAnalysis
    for(let ply=1;ply<=105;ply++)await store.saveMove(game,settings,ply,result,{key:analysisKey(game.key,settings),username:'tester',gameKey:game.key,revision:game.revision,settings,done:ply,total:105,status:'partial'})
    expect(await store.findings('tester',settings,'brilliant',100,20)).toMatchObject({total:105,rows:Array.from({length:5},()=>expect.anything())})
    expect((await store.findings('tester',settings,'great')).total).toBe(0);await store.close()
  })
  it('can interrupt rate-limit backoff and rejects untrusted archives without marking them complete',async()=>{
    const abort=new AbortController();vi.stubGlobal('fetch',vi.fn(async()=>new Response('',{status:429,headers:{'Retry-After':'60'}})))
    await expect(publicJson(base+'archives',abort.signal,()=>abort.abort())).rejects.toThrow()
    expect(fetch).toHaveBeenCalledTimes(1)
    const store=newStore();vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({archives:['https://example.com/games/2020/01']}))))
    await expect(syncHistory(store,'tester',new AbortController().signal,()=>{})).rejects.toThrow('Địa chỉ kho')
    expect(await store.countGames('tester')).toBe(0);await store.close()
  })
})
