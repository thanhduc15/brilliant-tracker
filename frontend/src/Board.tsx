import { useId, useMemo, useState } from 'react'
import { Chess, type Square } from 'chess.js'

const pieces:Record<string,string> = {wk:'♔',wq:'♕',wr:'♖',wb:'♗',wn:'♘',wp:'♙',bk:'♚',bq:'♛',br:'♜',bb:'♝',bn:'♞',bp:'♟'}
const names:Record<string,string> = {k:'vua',q:'hậu',r:'xe',b:'tượng',n:'mã',p:'tốt'}
export const START_FEN = new Chess().fen()
export type BoardArrow={from:string;to:string;kind?:'engine'|'sacrifice'|'tactic';label:string}
const arrowColor=(kind:BoardArrow['kind'])=>kind==='tactic'?'#c4a1ff':kind==='sacrifice'?'#f6ad55':'#38d9a9'
export function squarePoint(square:string,flipped=false):[number,number]{
  const file=square.charCodeAt(0)-97,rank=Number(square[1])-1
  return [(flipped?7-file:file)*100+50,(flipped?rank:7-rank)*100+50]
}

export function Board({fen,flipped=false,lastMove='',interactive=false,onMove,mini=false,arrows=[]}:{fen:string;flipped?:boolean;lastMove?:string;interactive?:boolean;onMove?:(fen:string)=>void;mini?:boolean;arrows?:BoardArrow[]}) {
  const markerId=useId().replace(/[^a-zA-Z0-9_-]/g,'_')
  const [selected,setSelected] = useState<Square|null>(null)
  const [promotion,setPromotion] = useState<{from:Square;to:Square}|null>(null)
  const board = useMemo(()=>new Chess(fen),[fen])
  const [selectedFen,setSelectedFen] = useState(fen)
  if(selectedFen!==fen) { setSelectedFen(fen); setSelected(null); setPromotion(null) }
  const files = flipped ? 'hgfedcba' : 'abcdefgh'
  const ranks = flipped ? '12345678' : '87654321'
  const legal = selected ? board.moves({square:selected,verbose:true}) : []
  function play(from:Square,to:Square,promote='q') {
    try { board.move({from,to,promotion:promote});setSelected(null);setPromotion(null);onMove?.(board.fen()) } catch { setSelected(null) }
  }
  function click(square:Square) {
    if(!interactive)return
    if(selected && legal.some(move=>move.to===square)) {
      if(legal.some(move=>move.to===square&&move.promotion))setPromotion({from:selected,to:square})
      else play(selected,square)
    } else setSelected(board.get(square)?.color===board.turn()?square:null)
  }
  return <div className={`board-wrap ${mini?'mini':''}`}>
    <div className="chessboard" role={mini?'img':'group'} aria-label={mini?'Vị trí nước cờ':'Bàn cờ tương tác'}>
      {[...ranks].flatMap((rank,ri)=>[...files].map((file,fi)=>{
        const square = `${file}${rank}` as Square, piece=board.get(square)
        const highlighted = lastMove.slice(0,2)===square||lastMove.slice(2,4)===square
        const className = `square ${(file.charCodeAt(0)-97+Number(rank))%2===0?'light':'dark'} ${highlighted?'last-move':''} ${selected===square?'selected':''}`
        const content = <>{fi===0&&!mini&&<span className="rank-label">{rank}</span>}{ri===7&&!mini&&<span className="file-label">{file}</span>}{piece&&<span className={`piece ${piece.color==='w'?'white-piece':'black-piece'}`}>{pieces[piece.color+piece.type]}</span>}{legal.some(move=>move.to===square)&&<span className={piece?'legal-capture':'legal-dot'}/>}</>
        return mini ? <div className={className} key={square}>{content}</div> : <button type="button" className={className} key={square} onClick={()=>click(square)} aria-label={`${square}${piece?` ${piece.color==='w'?'trắng':'đen'} ${names[piece.type]}`:''}`} aria-pressed={selected===square} aria-disabled={!interactive}>{content}</button>
      }))}
    </div>
    {!mini&&arrows.length>0&&<svg className="board-arrows" viewBox="0 0 800 800" role="img" aria-label="Mũi tên phân tích Stockfish">
      <defs>{(['engine','sacrifice','tactic'] as const).map(kind=><marker key={kind} id={`${markerId}-${kind}`} markerWidth="40" markerHeight="40" refX="30" refY="20" orient="auto" markerUnits="userSpaceOnUse"><path d="M 0 0 L 38 20 L 0 40 L 8 20 Z" fill={arrowColor(kind)}/></marker>)}</defs>
      {arrows.filter(arrow=>/^[a-h][1-8]$/.test(arrow.from)&&/^[a-h][1-8]$/.test(arrow.to)&&arrow.from!==arrow.to).map((arrow,index)=>{
        const [x1,y1]=squarePoint(arrow.from,flipped),[targetX,targetY]=squarePoint(arrow.to,flipped),distance=Math.hypot(targetX-x1,targetY-y1),x2=targetX-(targetX-x1)/distance*14,y2=targetY-(targetY-y1)/distance*14,kind=arrow.kind||'engine'
        return <g key={index} data-from={arrow.from} data-to={arrow.to} data-kind={kind}><title>{arrow.label}</title><path d={`M ${x1} ${y1} L ${x2} ${y2}`} stroke="#10241f" strokeWidth="20" strokeLinecap="round" opacity=".4"/><path d={`M ${x1} ${y1} L ${x2} ${y2}`} stroke={arrowColor(kind)} strokeWidth="13" strokeLinecap="round" markerEnd={`url(#${markerId}-${kind})`} opacity=".9"/></g>
      })}
    </svg>}
    {promotion&&<div className="promotion" role="dialog" aria-label="Chọn quân phong cấp">{['q','r','b','n'].map(p=><button key={p} onClick={()=>play(promotion.from,promotion.to,p)} aria-label={`Phong cấp ${names[p]}`}>{pieces[board.turn()+p]}</button>)}<button onClick={()=>setPromotion(null)}>Hủy</button></div>}
  </div>
}
