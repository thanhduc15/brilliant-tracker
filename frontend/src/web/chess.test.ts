import {describe,it,expect} from 'vitest'
import {Chess} from 'chess.js'
import {classify,parsePgn,position,sacrificeOffers,type Evaluator,type Limits} from './chess'
import {parseInfo,type Position} from './engine'

const GIFT='r1bq1rk1/ppp2ppp/2nbpn2/3p4/3P4/2NBPN2/PPP2PPP/R1BQ1RK1 w - - 0 7'
const limits:Limits={fastDepth:8,verifyDepth:12,fastTime:100,verifyTime:500}
class Stub implements Evaluator{
  constructor(private move='d3h7',private depthCap=99,private gap=20,private unsafe=false){}
  async evaluate(p:Position,depth:number,time:number,multipv=2,roots:string[]=[]){void p;void time;void multipv;if(roots[0]==='g8h7')return [{cp:this.unsafe?200:-30,mate:null,depth,pv:['g8h7']}];return [{cp:30,mate:null,depth:Math.min(depth,this.depthCap),pv:[this.move]},{cp:30-this.gap,mate:null,depth:Math.min(depth,this.depthCap),pv:['d2d4']}]}
}
describe('browser engine protocol and classification',()=>{
  it('parses exact multi-PV scores and mates but ignores search bounds',()=>{expect(parseInfo('info depth 18 multipv 2 score cp -67 nodes 200 pv e2e4 e7e5')).toEqual({index:2,line:{depth:18,cp:-67,mate:null,pv:['e2e4','e7e5']}});expect(parseInfo('info depth 12 score mate -3 pv e2e4')?.line.cp).toBe(-99997);expect(parseInfo('info depth 18 score cp 200 lowerbound pv e2e4')).toBeNull()})
  it('keeps complete history in engine positions',()=>{const board=new Chess();board.move('e4');board.move('e5');expect(position(board).moves).toEqual(['e2e4','e7e5']);expect(position(board).rootFen).toBe(new Chess().fen())})
  it('distinguishes material offers and ordinary development',()=>{expect(sacrificeOffers(new Chess(GIFT),'d3h7')[0]).toEqual({uci:'g8h7',material:230});expect(sacrificeOffers(new Chess(),'e2e4')).toEqual([])})
  it('verifies a sound sacrifice, but preserves insufficient-depth candidates',async()=>{const row=await classify(new Stub(),new Chess(GIFT),'d3h7',limits);expect(row.label).toBe('brilliant');expect(row.verified).toBe(true);expect(row.acceptance?.cp).toBe(30);const shallow=await classify(new Stub('d3h7',8),new Chess(GIFT),'d3h7',limits);expect(shallow.label).toBe('candidate_brilliant');expect(shallow.verified).toBe(false)})
  it('rejects unsound acceptance and identifies a uniquely good move',async()=>{expect((await classify(new Stub('d3h7',99,20,true),new Chess(GIFT),'d3h7',limits)).label).toBe('best');const great=await classify(new Stub('e2e4',99,200),new Chess(),'e2e4',limits);expect(great.label).toBe('great');expect(great.verified).toBe(true)})
  it('preserves FEN setup and rejects broken PGN',()=>{const parsed=parsePgn(`[SetUp "1"]\n[FEN "${GIFT}"]\n\n7. Bxh7+ Kxh7 *`);expect(parsed.frames[0].fen).toBe(GIFT);expect(parsed.frames[1].san).toBe('Bxh7+');expect(()=>parsePgn('1. e4 e5 2. Qh8')).toThrow()})
  it('honors cancellation before issuing a search',async()=>{const abort=new AbortController();abort.abort();await expect(classify(new Stub(),new Chess(GIFT),'d3h7',limits,abort.signal)).rejects.toThrow()})
})
