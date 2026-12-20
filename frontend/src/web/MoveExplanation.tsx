import {useMemo} from 'react'
import {ChevronLeft,ChevronRight,ChevronsLeft,ChevronsRight,CornerUpLeft} from 'lucide-react'
import type {WebAnalysis} from './chess'
import {analysisSource,analysisVariations,evaluationText,explainMove,variationPreview,type VariationPreview} from './explain'
import {tacticalExplanation} from './tactics'

type Props={row:WebAnalysis;preview:VariationPreview|null;onPreview:(value:VariationPreview|null)=>void;showArrows:boolean;onArrows:(value:boolean)=>void}
export default function MoveExplanation({row,preview,onPreview,showArrows,onArrows}:Props){
  const explanation=useMemo(()=>explainMove(row),[row]),prepared=useMemo(()=>analysisVariations(row),[row])
  const tactics=useMemo(()=>tacticalExplanation(row,prepared.lines),[row,prepared])
  const active=preview?.source===analysisSource(row)?preview:null,line=active?.line||prepared.lines.find(line=>line.id==='played')||prepared.lines[0],index=active?.index??line?.startIndex??0
  function go(step:number){if(line)onPreview(variationPreview(row,line,step))}
  return <section className="move-explanation" aria-label="Giải thích và biến Stockfish"><h3>{explanation.headline}</h3>
    <div className="tactical-explanation" aria-label="Giải thích dễ hiểu"><h4>Ý tưởng dễ hiểu</h4><p>{tactics.summary}</p>{tactics.ideas.map((idea,index)=><article key={`${idea.id}-${index}`}><h4>{idea.title}</h4><small>{idea.context}</small><p>{idea.text}</p><button className="text-button" onClick={()=>{const value=variationPreview(row,idea.line,idea.index);if(idea.arrows.length){value.highlights={index:idea.index,arrows:idea.arrows};onArrows(true)}onPreview(value)}}>Xem {idea.title.toLocaleLowerCase('vi')} trên bàn cờ</button></article>)}{!tactics.ideas.length&&<p className="web-muted">Chưa nhận diện được một đòn hình học rõ ràng. Hãy so sánh biến chính với phương án khác để xem cách giữ thế theo engine.</p>}</div>
    <h4 className="evidence-heading">Số liệu xác minh</h4><ul>{explanation.points.map((point,index)=><li key={index}>{point}</li>)}</ul>
    <div className="variation-heading"><h3>Biến Stockfish trên bàn cờ</h3><label><input type="checkbox" checked={showArrows} onChange={event=>onArrows(event.target.checked)}/>Hiện mũi tên Stockfish</label></div>
    <p className="web-muted">Xanh: nước tiếp theo của biến. Cam: nhánh nhận quân thí. Tím: mục tiêu chiến thuật, tự hiện khi mở kết quả có đòn tương ứng hoặc khi chọn lời giải thích. Điểm luôn tính theo phía người thực hiện nước đang xét.</p>
    <div className="variation-tabs" aria-label="Chọn biến Stockfish">{prepared.lines.map(item=><button key={item.id} aria-pressed={line?.id===item.id} onClick={()=>onPreview(variationPreview(row,item,item.startIndex))}>{item.title}</button>)}</div>
    {prepared.errors.length>0&&<p className="error-text" role="alert">Không mở biến không hợp lệ: {prepared.errors.join(', ')}.</p>}
    {line?<><p className="variation-evaluation">{line.title} · Tại gốc biến: {evaluationText(line.cp,line.mate)} · {line.depth} ply</p><div className="variation-moves" aria-label="Các nước trong biến Stockfish"><button className={index===0?'active':''} onClick={()=>go(0)}>Vị trí gốc</button>{line.notation.map((notation,step)=><button key={step} className={index===step+1?'active':''} aria-current={index===step+1?'step':undefined} aria-label={`Xem biến: ${notation}`} onClick={()=>go(step+1)}>{notation}</button>)}</div><div className="variation-controls"><button className="icon-button" aria-label="Đầu biến Stockfish" disabled={index===0} onClick={()=>go(0)}><ChevronsLeft size={18}/></button><button className="icon-button" aria-label="Lùi trong biến Stockfish" disabled={index===0} onClick={()=>go(index-1)}><ChevronLeft size={18}/></button><span>{index} / {line.frames.length-1} nước</span><button className="icon-button" aria-label="Tiến trong biến Stockfish" disabled={index===line.frames.length-1} onClick={()=>go(index+1)}><ChevronRight size={18}/></button><button className="icon-button" aria-label="Cuối biến Stockfish" disabled={index===line.frames.length-1} onClick={()=>go(line.frames.length-1)}><ChevronsRight size={18}/></button></div></>:<p className="web-muted">Kết quả cũ chưa lưu đủ biến hợp lệ để phát lại.</p>}
    {active&&<button className="secondary" onClick={()=>onPreview(null)}><CornerUpLeft size={16}/>Trở về ván gốc</button>}
    <p className="web-muted">Giải thích dựa trên số liệu và biến đã lưu. Đây là phân loại độc lập của Brilliant Tracker, không phải nhãn chính thức Chess.com.</p>
  </section>
}
