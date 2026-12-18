import {useEffect,useMemo,useRef,useState} from 'react'
import {ChevronLeft,ChevronRight,Download,ExternalLink,Gem,LoaderCircle,Search} from 'lucide-react'
import {labels} from '../api'
import {collectionId,publishedNotation,replayPublished,validateCollection,validateEntry,type PublishedCollection,type PublishedEntry,type PublishedMove,type PublishedReplay} from './published'

type Props={visible:boolean;busy:boolean;onOpen:(value:PublishedReplay)=>void}
const PAGE=24
const errorText=(value:unknown)=>value instanceof Error?value.message:String(value)
export default function PublishedResults({visible,busy,onOpen}:Props){
  const [entries,setEntries]=useState<PublishedEntry[]|null>(null),[selected,setSelected]=useState(()=>new URLSearchParams(location.search).get('results')||''),[collection,setCollection]=useState<PublishedCollection|null>(null)
  const [loading,setLoading]=useState(false),[error,setError]=useState(''),[attempt,setAttempt]=useState(0),[filter,setFilter]=useState(''),[color,setColor]=useState(''),[query,setQuery]=useState(''),[page,setPage]=useState(0)
  const pendingMove=useRef(new URLSearchParams(location.search).get('move'))
  useEffect(()=>{
    if(!visible||entries)return
    const abort=new AbortController()
    fetch(`${import.meta.env.BASE_URL}collections/index.json`,{signal:abort.signal,cache:'no-cache'}).then(async response=>{if(!response.ok)throw Error('Chưa tải được danh sách kết quả công bố.');const data:unknown=await response.json();if(!Array.isArray(data))throw Error('Danh sách bộ kết quả không hợp lệ.');const parsed=data.map(validateEntry);setEntries(parsed);setSelected(previous=>previous||parsed[0]?.id||'')}).catch(error=>{if(!abort.signal.aborted)setError(errorText(error))})
    return()=>abort.abort()
  },[visible,entries,attempt])
  useEffect(()=>{
    if(!visible||!selected||!entries||collection?.id===selected)return
    if(!collectionId(selected)||!entries.some(entry=>entry.id===selected)){setError('Không tìm thấy bộ kết quả này.');return}
    const abort=new AbortController();setLoading(true);setError('')
    const revision=entries.find(entry=>entry.id===selected)?.revision
    fetch(`${import.meta.env.BASE_URL}collections/${selected}.json${revision?`?v=${revision}`:''}`,{signal:abort.signal}).then(async response=>{if(!response.ok)throw Error('Chưa tải được dữ liệu kết quả. Hãy thử lại.');const parsed=validateCollection(await response.json());if(parsed.id!==selected)throw Error('Bộ kết quả không khớp với tài khoản được chọn.');if(!abort.signal.aborted){setCollection(parsed);setPage(0);setLoading(false)}}).catch(error=>{if(!abort.signal.aborted)setError(errorText(error))}).finally(()=>{if(!abort.signal.aborted)setLoading(false)})
    return()=>abort.abort()
  },[visible,selected,entries,collection,attempt])
  function open(row:PublishedMove){
    if(!collection||busy)return
    try{const replay=replayPublished(collection,row),url=new URL(location.href);url.searchParams.set('results',collection.id);url.searchParams.set('move',row.id);history.replaceState(null,'',url);setError('');onOpen(replay)}catch(error){setError(errorText(error))}
  }
  useEffect(()=>{
    if(!collection||busy||!pendingMove.current)return
    const id=pendingMove.current;pendingMove.current=null
    const row=collection.moves.find(move=>move.id===id)
    if(row)open(row);else setError('Không tìm thấy nước đi trong liên kết này.')
  },[collection,busy])
  const matched=useMemo(()=>{
    if(!collection)return []
    const needle=query.trim().toLocaleLowerCase('vi')
    return collection.moves.filter(row=>{const game=collection.games[row.gameId];return (!filter||row.label===filter)&&(!color||game.player_color===color)&&(!needle||`${publishedNotation(row)} ${game.white} ${game.black} ${game.opening} ${game.eco} ${new Date(game.end_time*1000).toLocaleDateString('vi-VN')}`.toLocaleLowerCase('vi').includes(needle))})
  },[collection,filter,color,query])
  const pages=Math.max(1,Math.ceil(matched.length/PAGE)),currentPage=Math.min(page,pages-1),rows=matched.slice(currentPage*PAGE,(currentPage+1)*PAGE)
  function changeFilter(value:string){setFilter(value);setPage(0)}
  return <section hidden={!visible} className="published-results" aria-label="Kết quả đã công bố">
    <section className="panel"><div className="section-heading"><div><span className="eyebrow">BRILLIANT &amp; GREAT · KẾT QUẢ ĐÃ PHÂN TÍCH</span><h2>Xem lại những nước cờ đáng nhớ.</h2></div><Gem size={25}/></div>
      <p className="web-muted">Chọn một nước để mở toàn bộ ván ở đúng vị trí. Bạn có thể đi trước/sau, phát lại, đảo bàn cờ hoặc mở ván gốc trên Chess.com.</p>
      {error&&<div className="web-message error" role="alert"><span>{error}</span><button className="text-button" onClick={()=>{setError('');setCollection(null);setEntries(null);setAttempt(value=>value+1)}}>Thử tải lại</button></div>}
      {entries&&entries.length>1&&<label className="published-select">Bộ kết quả<select aria-label="Bộ kết quả đã công bố" value={selected} onChange={event=>{pendingMove.current=null;setSelected(event.target.value);setCollection(null);setFilter('');setQuery('');setPage(0)}}>{entries.map(entry=><option key={entry.id} value={entry.id}>{entry.title}</option>)}</select></label>}
      {(loading||(!entries&&!error))&&<div className="web-progress" role="status"><LoaderCircle className="spin" size={18}/> Đang tải bộ kết quả…</div>}
      {entries?.length===0&&<p className="web-muted">Chưa có bộ kết quả công bố.</p>}
      {collection&&!loading&&<><div className="published-heading"><div><h3>{collection.username}</h3><p>{collection.engine} · xác minh từ {(collection.moves.length?Math.min(...collection.moves.map(row=>row.requestedDepth)):18)} ply</p></div><a className="text-button" href={`${import.meta.env.BASE_URL}collections/${collection.id}.json${entries?.find(entry=>entry.id===collection.id)?.revision?`?v=${entries.find(entry=>entry.id===collection.id)!.revision}`:''}`} download><Download size={16}/>Tải dữ liệu và PGN</a></div>
        <div className="published-counts" aria-label="Số lượng kết quả công bố"><button className={!filter?'selected':''} onClick={()=>changeFilter('')}><strong>{collection.moves.length.toLocaleString('vi-VN')}</strong><span>Tất cả nước đã xác minh</span></button><button className={filter==='brilliant'?'selected brilliant':'brilliant'} onClick={()=>changeFilter('brilliant')}><strong>{collection.counts.brilliant.toLocaleString('vi-VN')}</strong><span>Brilliant ước tính</span></button><button className={filter==='great'?'selected great':'great'} onClick={()=>changeFilter('great')}><strong>{collection.counts.great.toLocaleString('vi-VN')}</strong><span>Great ước tính</span></button></div>
        <p className="web-muted">Độ phủ: {collection.coverage.games.toLocaleString('vi-VN')} ván · {collection.coverage.analyzed.toLocaleString('vi-VN')} ván đã phân tích · {collection.coverage.skipped} ván bỏ qua · {collection.coverage.analyzedMoves.toLocaleString('vi-VN')} nước. Bản kết quả ngày {new Date(collection.publishedAt).toLocaleDateString('vi-VN')}.</p>
        <p className="published-provenance">Đây là kết quả đã xác minh bằng Stockfish bản cục bộ, độc lập với lượt quét Lite trên trình duyệt. Nhãn là ước tính của Brilliant Tracker, không phải nhãn chính thức Chess.com. Các ứng viên chưa xác minh không nằm trong danh sách này.</p>
      </>}
    </section>
    {collection&&!loading&&<section className="panel" aria-label="Danh sách Brilliant và Great"><div className="published-filters"><label><span>Tìm nước đi, đối thủ, khai cuộc</span><div className="published-search"><Search size={17}/><input aria-label="Tìm trong kết quả công bố" value={query} placeholder="Ví dụ: Rxc5, tên đối thủ…" onChange={event=>{setQuery(event.target.value);setPage(0)}}/></div></label><label>Phân loại<select aria-label="Lọc nhãn kết quả công bố" value={filter} onChange={event=>changeFilter(event.target.value)}><option value="">Brilliant và Great</option><option value="brilliant">Brilliant</option><option value="great">Great</option></select></label><label>Màu quân<select aria-label="Lọc màu quân kết quả công bố" value={color} onChange={event=>{setColor(event.target.value);setPage(0)}}><option value="">Cả hai màu</option><option value="white">Trắng</option><option value="black">Đen</option></select></label></div>
      <div className="published-list-summary"><p role="status">{matched.length.toLocaleString('vi-VN')} nước phù hợp</p><span>Trang {currentPage+1} / {pages}</span></div>
      <div className="published-grid">{rows.map(row=>{const game=collection.games[row.gameId],notation=publishedNotation(row),opponent=game.player_color==='white'?game.black:game.white;return <article key={row.id} aria-label={`${labels[row.label]} ${notation}`}><div className="published-row-top"><span className={`badge ${row.label}`}>{labels[row.label]}</span><span>{new Date(game.end_time*1000).toLocaleDateString('vi-VN')}</span></div><button className="published-move" disabled={busy} onClick={()=>open(row)} aria-label={`Xem lại ${notation} gặp ${opponent}`}><strong>{notation}</strong><ChevronRight size={21}/></button><p><b>{collection.username}</b> vs {opponent}</p><p className="web-muted">{game.player_color==='white'?'Quân trắng':'Quân đen'} · {game.time_class} · {row.verificationDepth} ply</p><p className="published-opening" title={game.opening}>{game.opening}</p><div className="published-row-bottom"><button className="text-button" disabled={busy} onClick={()=>open(row)}>Xem lại nước đi</button><a href={game.url} target="_blank" rel="noreferrer" aria-label={`Ván gốc của ${notation} gặp ${opponent}`}><ExternalLink size={14}/>Ván gốc</a></div></article>})}</div>
      {!rows.length&&<p className="empty">Không có nước phù hợp. Hãy thay đổi bộ lọc hoặc từ khóa.</p>}
      <div className="history-pagination"><button className="secondary" disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}><ChevronLeft size={17}/>Kết quả trước</button><span>Trang {currentPage+1} / {pages}</span><button className="secondary" disabled={currentPage+1>=pages} onClick={()=>setPage(currentPage+1)}>Kết quả sau<ChevronRight size={17}/></button></div>
    </section>}
  </section>
}
