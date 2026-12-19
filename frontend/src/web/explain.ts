import {Chess,type Square} from 'chess.js'
import type {BoardArrow} from '../Board'
import {uci,type AnalysisVariation,type WebAnalysis,type WebFrame} from './chess'

export type PreparedVariation=AnalysisVariation&{frames:WebFrame[];notation:string[];startIndex:number}
export type VariationPreview={anchorFen:string;source:string;line:PreparedVariation;index:number;highlights?:{index:number;arrows:BoardArrow[]}}
export const analysisSource=(row:WebAnalysis)=>`${row.fen_before}|${row.uci}|${row.engine}|${row.cp_after}|${row.depth}|${JSON.stringify(row.variations||row.pv)}`
const number=(value:number)=>value.toLocaleString('vi-VN',{minimumFractionDigits:2,maximumFractionDigits:2})
const pieceNames:Record<string,string>={p:'tốt',n:'mã',b:'tượng',r:'xe',q:'hậu',k:'vua'}
function moveFacts(fen:string,move:string){try{const board=new Chess(fen),played=board.move(move),facts:string[]=[];if(played.captured)facts.push(`bắt ${pieceNames[played.captured]} ở ${played.to}`);if(played.promotion)facts.push(`phong ${pieceNames[played.promotion]}`);if(board.isCheckmate())facts.push('chiếu hết ngay');else if(board.isCheck())facts.push('chiếu vua đối phương');return facts.join(' và ')}catch{return ''}}
export function evaluationText(cp:number,mate:number|null=null){
  const forced=mate!==null?mate:Math.abs(cp)>=90000?Math.sign(cp)*(100000-Math.abs(cp)):null
  if(forced!==null)return forced===0?'chiếu hết':forced>0?`có chiếu hết sau ${forced} nước`:`bị chiếu hết sau ${Math.abs(forced)} nước`
  return `${cp>=0?'+':''}${number(cp/100)} tốt`
}
function fromSan(row:WebAnalysis):AnalysisVariation|null{
  try{const board=new Chess(row.fen_before),moves:string[]=[];for(const san of row.pv)moves.push(uci(board.move(san)));if(moves[0]!==row.uci)return null;return {id:'played',title:'Biến chính Stockfish',rootFen:row.fen_before,moves,cp:row.cp_after,mate:row.mate,depth:row.depth}}catch{return null}
}
export function prepareVariation(line:AnalysisVariation,row:WebAnalysis):PreparedVariation{
  const expectedRoot=line.id==='acceptance'?row.fen_after:row.fen_before
  if(line.rootFen!==expectedRoot||!line.moves.length||line.moves.length>256)throw Error('Gốc biến Stockfish không khớp với nước đang xem.')
  const board=new Chess(line.rootFen),frames:WebFrame[]=[{fen:board.fen(),san:'Vị trí gốc',uci:''}],notation:string[]=[]
  for(const move of line.moves){const before=board.fen().split(' '),played=board.move(move);frames.push({fen:board.fen(),san:played.san,uci:uci(played)});notation.push(`${before[5]}${before[1]==='w'?'.':'...'}${played.san}`)}
  if(line.id==='played'&&frames[1].uci!==row.uci)throw Error('Biến chính không bắt đầu bằng nước đã phân tích.')
  if(line.id==='acceptance'&&frames[1].uci!==row.acceptance?.uci)throw Error('Biến nhận quân không khớp với bằng chứng đã lưu.')
  return {...line,frames,notation,startIndex:line.id==='played'?1:0}
}
export function analysisVariations(row:WebAnalysis){
  const source=row.variations?.length?row.variations:[fromSan(row)].filter((line):line is AnalysisVariation=>!!line),lines:PreparedVariation[]=[],errors:string[]=[]
  for(const line of source){try{lines.push(prepareVariation(line,row))}catch{errors.push(line.title)}}
  return {lines,errors}
}
export function variationPreview(row:WebAnalysis,line:PreparedVariation,index:number):VariationPreview{return {anchorFen:row.fen_after,source:analysisSource(row),line,index:Math.max(0,Math.min(line.frames.length-1,index))}}
export function analysisArrows(row:WebAnalysis,preview:VariationPreview|null):BoardArrow[]{
  const {lines}=analysisVariations(row),active=preview?.source===analysisSource(row)?preview:null,line=active?.line||lines.find(line=>line.id==='played'),index=active?.index??line?.startIndex??0,next=line?.frames[index+1],arrows:BoardArrow[]=[]
  if(active?.highlights?.index===index)return active.highlights.arrows
  if(next)arrows.push({from:next.uci.slice(0,2),to:next.uci.slice(2,4),kind:line?.id==='acceptance'?'sacrifice':'engine',label:`${line?.title}: ${next.san}`})
  if(!active&&['brilliant','candidate_brilliant'].includes(row.label)&&row.acceptance){
    try{const board=new Chess(row.fen_after),accepted=board.move(row.acceptance.uci);if(!arrows.some(arrow=>arrow.from===accepted.from&&arrow.to===accepted.to))arrows.push({from:accepted.from,to:accepted.to,kind:'sacrifice',label:`Nhận quân thí: ${accepted.san}`})}catch{/* An unavailable saved line never produces a misleading arrow. */}
  }
  return arrows
}
export function explainMove(row:WebAnalysis){
  const points:string[]=[],{lines}=analysisVariations(row),played=lines.find(line=>line.id==='played'),other=lines.find(line=>line.id==='alternative'),acceptance=lines.find(line=>line.id==='acceptance')
  const brilliant=['brilliant','candidate_brilliant'].includes(row.label),great=['great','candidate_great'].includes(row.label)
  let headline='Đánh giá nước đi theo Stockfish'
  if(brilliant){
    headline=`Vì sao ${row.san} được đánh giá Brilliant?`
    try{const before=new Chess(row.fen_before);if(before.moves().length===1)points.push(`${before.isCheck()?'Vị trí đang bị chiếu và chỉ':'Ở vị trí này chỉ'} có một nước hợp lệ: ${row.san}. Đây là nước bắt buộc. Nhãn Brilliant ở đây đến từ kiểm tra thí quân và bù đắp của bộ nhận diện.`)}catch{/* The replay validator reports malformed source positions separately. */}
    let capture='đối thủ nhận quân thí'
    try{if(row.acceptance){const board=new Chess(row.fen_after),piece=board.get(row.acceptance.uci.slice(2,4) as Square),move=board.move(row.acceptance.uci);capture=`${move.san}${piece?` để bắt ${pieceNames[piece.type]} ở ${move.to}`:''}`}}catch{/* Keep the numerical evidence if an older export lacks a legal capture. */}
    points.push(`Nước này cho phép ${capture}. Mức thiệt vật chất ước tính là ${number(row.sacrifice/100)} tốt, sau khi tính các nước ăn lại trực tiếp.`)
    points.push(`Engine đánh giá nước đã đi ${evaluationText(row.cp_after,row.mate)}, chỉ kém lựa chọn tốt nhất ${number(row.loss/100)} tốt; mức chấp nhận của bộ nhận diện là tối đa 0,80 tốt.`)
    if(row.acceptance){const answer=acceptance?.notation[1],facts=acceptance?.frames[2]?moveFacts(acceptance.frames[1].fen,acceptance.frames[2].uci):'';points.push(`Trong nhánh nhận quân,${answer?` Stockfish tiếp tục bằng ${answer}${facts?` (${facts})`:''} và`:''} đánh giá còn ${evaluationText(row.acceptance.cp,acceptance?.mate??null)} cho người thí quân ở độ sâu ${row.acceptance.depth}. Đây là bằng chứng bù đắp theo engine, dù đối thủ có nhận quân.`)}
  }else if(great){
    headline=`Vì sao ${row.san} được đánh giá Great?`
    const facts=moveFacts(row.fen_before,row.uci);if(facts)points.push(`Nước ${row.san} ${facts}.`)
    points.push(`Đây là lựa chọn đứng đầu lần tìm kiếm đã lưu, được đánh giá ${evaluationText(row.cp_after,row.mate)} cho người thực hiện nước đi.`)
    const second=other?evaluationText(other.cp,other.mate):evaluationText(row.cp_before-row.gap)
    const otherMove=other?.frames[1].san
    if(row.mate!==null||Math.abs(row.cp_after)>=90000||Math.abs(row.cp_before-row.gap)>=90000)points.push(`Nước đã đi ${evaluationText(row.cp_after,row.mate)}, trong khi phương án thứ hai${otherMove?` ${otherMove}`:''} được đánh giá ${second}. Không quy đổi chênh lệch điểm chiếu hết thành số tốt vật chất.`)
    else points.push(`Phương án thứ hai${otherMove?` ${otherMove}`:''} chỉ được đánh giá ${second}, kém ${number(row.gap/100)} tốt; vượt ngưỡng nổi bật 1,50 tốt của bộ nhận diện.`)
    points.push(other?'Nhánh chính và phương án cạnh tranh được so sánh ở cùng vị trí trước nước đi. Dùng các nút biến bên dưới để xem sự khác biệt trên bàn cờ.':'Chênh lệch điểm được lưu từ lần so sánh hai phương án. Bản xuất cũ này chưa lưu chuỗi nước của phương án thứ hai; chỉ có thể phát lại biến chính.')
  }else points.push(row.explanation)
  points.push(row.verified?`Nhãn đã đạt độ sâu xác minh ${row.requestedDepth}; độ sâu bằng chứng tối thiểu ${row.verificationDepth||row.depth}. Đạt độ sâu không bảo đảm mọi phương án dài hạn đã được xét.`:`Chưa đạt đủ độ sâu xác minh ${row.requestedDepth}; nhãn đặc biệt, nếu có, vẫn là ứng viên.`)
  if(played&&played.frames.length>2)points.push(`Tiếp diễn engine dự kiến: ${played.notation.slice(1,5).join(' · ')}. Đây là biến phân tích, có thể khác các nước thực tế trong ván.`)
  return {headline,points}
}
