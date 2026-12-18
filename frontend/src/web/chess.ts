import {Chess,type Color,type Move} from 'chess.js'
import type {EngineLine,Position} from './engine'

export type WebFrame={fen:string;san:string;uci:string}
export type Limits={fastDepth:number;verifyDepth:number;fastTime:number;verifyTime:number}
export type AnalysisVariation={id:'played'|'acceptance'|'alternative';title:string;rootFen:string;moves:string[];cp:number;mate:number|null;depth:number}
export type WebAnalysis={san:string;uci:string;label:string;verified:boolean;cp_before:number;cp_after:number;mate:number|null;loss:number;gap:number;sacrifice:number;depth:number;verificationDepth:number;requestedDepth:number;pv:string[];explanation:string;fen_before:string;fen_after:string;engine:string;limits:Limits|null;acceptance?:{uci:string;cp:number;depth:number};variations?:AnalysisVariation[]}
export interface Evaluator{evaluate(position:Position,depth:number,milliseconds:number,multipv?:number,rootMoves?:string[],signal?:AbortSignal):Promise<EngineLine[]>}
export const VALUES={p:100,n:320,b:330,r:500,q:900,k:0}
export const opposite=(color:Color):Color=>color==='w'?'b':'w'
export function uci(move:Move){return move.from+move.to+(move.promotion||'')}
export function position(board:Chess):Position{const history=board.history({verbose:true});return {fen:board.fen(),rootFen:history[0]?.before||board.fen(),moves:history.map(uci)}}
export function clone(board:Chess){const p=position(board),copy=new Chess(p.rootFen);p.moves.forEach(m=>copy.move(m));return copy}
export function fromFrames(frames:WebFrame[],index:number){const board=new Chess(frames[0].fen);for(let i=1;i<=index;i++)board.move(frames[i].uci);return board}
export function framesFromBoard(board:Chess):WebFrame[]{const moves=board.history({verbose:true});return [{fen:moves[0]?.before||board.fen(),san:'Bắt đầu',uci:''},...moves.map(m=>({fen:m.after,san:m.san,uci:uci(m)}))]}
export function parsePgn(text:string){if(text.length>250000)throw new Error('PGN quá lớn. Hãy nhập một ván dưới 250 KB.');const board=new Chess();board.loadPgn(text,{strict:false});if(board.history().length>1000)throw new Error('Hỗ trợ tối đa 1.000 ply trong một ván.');const headers=board.getHeaders();if(headers.Variant&&!['standard','chess'].includes(headers.Variant.toLowerCase()))throw new Error('Bản web hỗ trợ cờ tiêu chuẩn.');return {frames:framesFromBoard(board),headers}}
export function material(board:Chess,color:Color){return board.board().flat().reduce((sum,p)=>sum+(p?VALUES[p.type]*(p.color===color?1:-1):0),0)}
export function sacrificeOffers(board:Chess,played:string){
  const color=board.turn(),baseline=material(board,color),after=clone(board),move=after.move(played)
  const offers:{uci:string;material:number}[]=[]
  for(const reply of after.moves({verbose:true})){
    const captured=after.get(reply.to)
    if(!reply.captured||!captured||captured.color!==color)continue
    if(reply.to!==move.to&&board.isAttacked(reply.to,opposite(color)))continue
    const accepted=clone(after);accepted.move(uci(reply));let best=material(accepted,color)
    for(const recapture of accepted.moves({verbose:true}))if(recapture.to===reply.to&&recapture.captured){const test=clone(accepted);test.move(uci(recapture));best=Math.max(best,material(test,color))}
    if(baseline-best>=100)offers.push({uci:uci(reply),material:baseline-best})
  }
  return offers.sort((a,b)=>b.material-a.material)
}
export function sanLine(board:Chess,line:string[]){const copy=clone(board),result:string[]=[];for(const move of line){try{result.push(copy.move(move).san)}catch{break}}return result}
export function quality(best:boolean,loss:number){return best?'best':loss<=50?'good':loss<=150?'inaccuracy':loss<=300?'mistake':'blunder'}
async function actualLine(engine:Evaluator,board:Chess,move:string,lines:EngineLine[],depth:number,time:number,signal?:AbortSignal){return lines[0].pv[0]===move?lines[0]:(await engine.evaluate(position(board),depth,time,1,[move],signal))[0]}
export async function classify(engine:Evaluator,board:Chess,move:string,limits:Limits,signal?:AbortSignal,onStage=(text:string)=>{void text}):Promise<WebAnalysis>{
  signal?.throwIfAborted();onStage('Đang so sánh nước đã đi với các phương án tốt nhất…')
  const quick=await engine.evaluate(position(board),limits.fastDepth,limits.fastTime,2,[],signal)
  let rootLines=quick,acceptanceVariation:AnalysisVariation|undefined
  let actual=await actualLine(engine,board,move,quick,limits.fastDepth,limits.fastTime,signal),before=quick[0].cp,loss=Math.max(0,before-actual.cp),best=quick[0].pv[0]===move,gap=best&&quick[1]?before-quick[1].cp:0
  const offers=sacrificeOffers(board,move),sacrifice=offers[0]?.material||0,nontrivial=before<600||(quick[1]?.cp??100000)<200
  const sacCandidate=!!offers.length&&loss<=100&&actual.cp>=-150&&nontrivial,greatCandidate=best&&gap>=120&&!!quick[1]&&actual.cp>=-150&&nontrivial
  let label=quality(best,loss),verified=false,verificationDepth=0,acceptance:WebAnalysis['acceptance'],explanation=best?'Nước tốt nhất theo lần tìm kiếm này.':`Mất khoảng ${(loss/100).toFixed(2)} tốt so với phương án tốt nhất.`
  if(sacCandidate||greatCandidate){
    onStage('Đã tìm thấy ứng viên. Đang kiểm tra sâu…')
    const deep=await engine.evaluate(position(board),limits.verifyDepth,limits.verifyTime,2,[],signal)
    rootLines=deep
    actual=await actualLine(engine,board,move,deep,limits.verifyDepth,limits.verifyTime,signal);before=deep[0].cp;loss=Math.max(0,before-actual.cp);best=deep[0].pv[0]===move;gap=best&&deep[1]?before-deep[1].cp:0
    verificationDepth=Math.min(actual.depth,deep[0].depth);let reached=verificationDepth>=limits.verifyDepth,acceptedSound=false
    if(sacCandidate){onStage('Đang xác minh nhánh đối thủ nhận quân thí…');const after=clone(board);after.move(move);const line=(await engine.evaluate(position(after),limits.verifyDepth,limits.verifyTime,1,[offers[0].uci],signal))[0];acceptance={uci:offers[0].uci,cp:-line.cp,depth:line.depth};acceptanceVariation={id:'acceptance',title:'Nếu đối thủ nhận quân',rootFen:after.fen(),moves:line.pv,cp:-line.cp,mate:line.mate===null?null:-line.mate,depth:line.depth};acceptedSound=acceptance.cp>=-80;reached=reached&&line.depth>=limits.verifyDepth;verificationDepth=Math.min(verificationDepth,line.depth)}
    const meaningful=before<600||(deep[1]?.cp??100000)<200
    if(sacCandidate&&loss<=80&&actual.cp>=-80&&meaningful&&acceptedSound){verified=reached;label=verified?'brilliant':'candidate_brilliant';explanation=`Thí khoảng ${sacrifice/100} tốt, mất ${(loss/100).toFixed(2)} tốt so với phương án tốt nhất. ${verified?'Nước đi và nhánh nhận quân đã đạt độ sâu xác minh.':'Chưa đạt độ sâu yêu cầu; kết quả vẫn là ứng viên.'}`}
    else if(best&&deep[1]&&gap>=150&&actual.cp>=-80&&meaningful&&loss<=30){verified=reached&&deep[1].depth>=limits.verifyDepth;verificationDepth=Math.min(verificationDepth,deep[1].depth);label=verified?'great':'candidate_great';explanation=`Hơn phương án thứ hai ${(gap/100).toFixed(2)} tốt. ${verified?'Đã đạt độ sâu xác minh.':'Chưa đạt độ sâu yêu cầu.'}`}
    else{label=quality(best,loss);explanation=`Kiểm tra sâu không xác nhận ứng viên; mất ${(loss/100).toFixed(2)} tốt.`}
  }
  signal?.throwIfAborted()
  const after=clone(board),played=after.move(move)
  const variations:AnalysisVariation[]=[{id:'played',title:'Biến chính Stockfish',rootFen:board.fen(),moves:actual.pv,cp:actual.cp,mate:actual.mate,depth:actual.depth}]
  const other=rootLines.find(line=>line.pv[0]!==move)
  if(other)variations.push({id:'alternative',title:best?'Phương án thứ hai':'Phương án khác',rootFen:board.fen(),moves:other.pv,cp:other.cp,mate:other.mate,depth:other.depth})
  if(acceptanceVariation)variations.push(acceptanceVariation)
  return {san:played.san,uci:move,label,verified,cp_before:before,cp_after:actual.cp,mate:actual.mate,loss,gap,sacrifice,depth:actual.depth,verificationDepth,requestedDepth:limits.verifyDepth,pv:sanLine(board,actual.pv),explanation,fen_before:board.fen(),fen_after:after.fen(),engine:'Stockfish 19 Lite (WASM)',limits,acceptance,variations}
}
