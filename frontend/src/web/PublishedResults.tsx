import {useEffect,useMemo,useRef,useState} from 'react'
import {ChevronLeft,ChevronRight,Download,ExternalLink,Gem,LoaderCircle,Search} from 'lucide-react'
import {labels} from '../api'
import {collectionId,publishedNeighbors,publishedNotation,replayPublished,validateCollection,validateEntry,type PublishedCollection,type PublishedEntry,type PublishedMove,type PublishedNavigation,type PublishedReplay} from './published'

import {defaultFilters,filterKeys,filterPublished,filteredCollection,filtersError,readFilters,writeFilters,type PublishedFilters} from './publishedFilters'

const resultNames:Record<string,string>={win:'Thắng',draw:'Hòa',loss:'Thua',unknown:'Chưa rõ'}
const timeNames:Record<string,string>={bullet:'Siêu chớp',blitz:'Cờ chớp',rapid:'Cờ nhanh',daily:'Cờ ngày'}
type Props={visible:boolean;busy:boolean;onOpen:(value:PublishedReplay,navigation:PublishedNavigation)=>void;onError?:(message:string)=>void}
const PAGE=24
const errorText=(value:unknown)=>value instanceof Error?value.message:String(value)
export default function PublishedResults({visible,busy,onOpen,onError}:Props){
  const [entries,setEntries]=useState<PublishedEntry[]|null>(null),[selected,setSelected]=useState(()=>new URLSearchParams(location.search).get('results')||''),[collection,setCollection]=useState<PublishedCollection|null>(null)
  const [loading,setLoading]=useState(false),[error,setError]=useState(''),[attempt,setAttempt]=useState(0),[filters,setFilters]=useState(()=>readFilters(new URLSearchParams(location.search))),[page,setPage]=useState(0)
  const {label:filter,color,query}=filters
  const [advanced,setAdvanced]=useState(()=>filterKeys.some(key=>!['query','label','color','sort'].includes(key)&&!!filters[key]))
  function updateFilters(patch:Partial<PublishedFilters>){setFilters(previous=>({...previous,...patch}));setPage(0)}
  useEffect(()=>{const url=new URL(location.href);url.search=writeFilters(url.searchParams,filters).toString();history.replaceState(null,'',url)},[filters])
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
  function open(row:PublishedMove,sequence?:{rows:PublishedMove[];filtered:boolean}){
    if(!collection||busy)return
    try{
      const replay=replayPublished(collection,row),matchedIndex=matched.findIndex(move=>move.id===row.id)
      const currentSequence=sequence||{rows:matchedIndex>=0?matched:collection.moves,filtered:matchedIndex>=0&&activeFilters>0}
      const neighbors=publishedNeighbors(currentSequence.rows,row.id)
      if(!neighbors)throw Error('Không tìm thấy nước trong danh sách chuyển tiếp.')
      const url=new URL(location.href);url.searchParams.set('results',collection.id);url.searchParams.set('move',row.id);history.replaceState(null,'',url)
      if(matchedIndex>=0)setPage(Math.floor(matchedIndex/PAGE))
      setError('');onOpen(replay,{...neighbors,gameUrl:replay.game.url,filtered:currentSequence.filtered,go:direction=>{const target=direction<0?neighbors.previous:neighbors.next;if(target)open(target,currentSequence)}})
    }catch(error){const message=errorText(error);setError(message);onError?.(message)}
  }
  useEffect(()=>{
    if(!collection||busy||!pendingMove.current)return
    const id=pendingMove.current;pendingMove.current=null
    const row=collection.moves.find(move=>move.id===id)
    if(row)open(row);else setError('Không tìm thấy nước đi trong liên kết này.')
  },[collection,busy])
  const matched=useMemo(()=>collection?filterPublished(collection,filters):[],[collection,filters])
  const activeFilters=filterKeys.filter(key=>filters[key]!==defaultFilters[key]).length,rangeError=filtersError(filters)
  const openings=useMemo(()=>collection?[...new Set(Object.values(collection.games).map(game=>game.opening))].sort():[],[collection])
  function downloadMatched(){if(!collection)return;const blob=new Blob([JSON.stringify(filteredCollection(collection,matched),null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=`brilliant-tracker-${collection.id}-da-loc.json`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
  const pages=Math.max(1,Math.ceil(matched.length/PAGE)),currentPage=Math.min(page,pages-1),rows=matched.slice(currentPage*PAGE,(currentPage+1)*PAGE)
  function changeFilter(value:string){updateFilters({label:value})}
  return <section hidden={!visible} className="published-results" aria-label="Kết quả đã công bố">
    <section className="panel"><div className="section-heading"><div><span className="eyebrow">BRILLIANT &amp; GREAT · KẾT QUẢ ĐÃ PHÂN TÍCH</span><h2>Xem lại những nước cờ đáng nhớ.</h2></div><Gem size={25}/></div>
      <p className="web-muted">Chọn một nước để mở toàn bộ ván ở đúng vị trí. Bạn có thể đi trước/sau, phát lại, đảo bàn cờ hoặc mở ván gốc trên Chess.com.</p>
      {error&&<div className="web-message error" role="alert"><span>{error}</span><button className="text-button" onClick={()=>{setError('');setCollection(null);setEntries(null);setAttempt(value=>value+1)}}>Thử tải lại</button></div>}
      {entries&&entries.length>1&&<label className="published-select">Bộ kết quả<select aria-label="Bộ kết quả đã công bố" value={selected} onChange={event=>{pendingMove.current=null;setSelected(event.target.value);setCollection(null);updateFilters({...defaultFilters})}}>{entries.map(entry=><option key={entry.id} value={entry.id}>{entry.title}</option>)}</select></label>}
      {(loading||(!entries&&!error))&&<div className="web-progress" role="status"><LoaderCircle className="spin" size={18}/> Đang tải bộ kết quả…</div>}
      {entries?.length===0&&<p className="web-muted">Chưa có bộ kết quả công bố.</p>}
      {collection&&!loading&&<><div className="published-heading"><div><h3>{collection.username}</h3><p>{collection.engine} · xác minh từ {(collection.moves.length?Math.min(...collection.moves.map(row=>row.requestedDepth)):18)} ply</p></div><a className="text-button" href={`${import.meta.env.BASE_URL}collections/${collection.id}.json${entries?.find(entry=>entry.id===collection.id)?.revision?`?v=${entries.find(entry=>entry.id===collection.id)!.revision}`:''}`} download><Download size={16}/>Tải dữ liệu và PGN</a></div>
        <div className="published-counts" aria-label="Số lượng kết quả công bố"><button className={!filter?'selected':''} onClick={()=>changeFilter('')}><strong>{collection.moves.length.toLocaleString('vi-VN')}</strong><span>Tất cả nước đã xác minh</span></button><button className={filter==='brilliant'?'selected brilliant':'brilliant'} onClick={()=>changeFilter('brilliant')}><strong>{collection.counts.brilliant.toLocaleString('vi-VN')}</strong><span>Brilliant ước tính</span></button><button className={filter==='great'?'selected great':'great'} onClick={()=>changeFilter('great')}><strong>{collection.counts.great.toLocaleString('vi-VN')}</strong><span>Great ước tính</span></button></div>
        <p className="web-muted">Độ phủ: {collection.coverage.games.toLocaleString('vi-VN')} ván · {collection.coverage.analyzed.toLocaleString('vi-VN')} ván đã phân tích · {collection.coverage.skipped} ván bỏ qua · {collection.coverage.analyzedMoves.toLocaleString('vi-VN')} nước. Bản kết quả ngày {new Date(collection.publishedAt).toLocaleDateString('vi-VN')}.</p>
        <p className="published-provenance">Đây là kết quả đã xác minh bằng Stockfish bản cục bộ, độc lập với lượt quét Lite trên trình duyệt. Nhãn là ước tính của Brilliant Tracker, không phải nhãn chính thức Chess.com. Các ứng viên chưa xác minh không nằm trong danh sách này.</p>
      </>}
    </section>
    {collection&&!loading&&<section className="panel" aria-label="Danh sách Brilliant và Great"><div className="published-filters">
      <label><span>Tìm nước đi, đối thủ, khai cuộc</span><div className="published-search"><Search size={17}/><input aria-label="Tìm trong kết quả công bố" value={query} placeholder="Tìm nhiều từ, không cần gõ dấu…" onChange={event=>updateFilters({query:event.target.value})}/></div></label>
      <label>Phân loại<select aria-label="Lọc nhãn kết quả công bố" value={filter} onChange={event=>changeFilter(event.target.value)}><option value="">Brilliant và Great</option><option value="brilliant">Brilliant</option><option value="great">Great</option></select></label>
      <label>Màu quân<select aria-label="Lọc màu quân kết quả công bố" value={color} onChange={event=>updateFilters({color:event.target.value})}><option value="">Cả hai màu</option><option value="white">Trắng</option><option value="black">Đen</option></select></label>
      <label>Sắp xếp<select aria-label="Sắp xếp kết quả công bố" value={filters.sort} onChange={event=>updateFilters({sort:event.target.value})}><option value="newest">Mới nhất</option><option value="oldest">Cũ nhất</option><option value="sacrifice">Thí nhiều vật chất nhất</option><option value="depth">Xác minh sâu nhất</option></select></label>
      </div>
      <details className="published-advanced" open={advanced} onToggle={event=>setAdvanced(event.currentTarget.open)}><summary>Bộ lọc nâng cao</summary><div className="published-advanced-grid">
      <label>Thể loại thời gian<select aria-label="Lọc thể loại thời gian" value={filters.time} onChange={event=>updateFilters({time:event.target.value})}><option value="">Tất cả thể loại</option>{[...new Set(Object.values(collection.games).map(game=>game.time_class))].sort().map(time=><option key={time} value={time}>{timeNames[time]||time}</option>)}</select></label>
      <label>Kết quả ván<select aria-label="Lọc kết quả ván" value={filters.result} onChange={event=>updateFilters({result:event.target.value})}><option value="">Thắng, hòa và thua</option>{Object.entries(resultNames).map(([value,title])=><option key={value} value={value}>{title}</option>)}</select></label>
      <label>Khai cuộc / ECO<input aria-label="Lọc khai cuộc" list="published-openings" value={filters.opening} placeholder="Ví dụ: Sicilian, B20…" onChange={event=>updateFilters({opening:event.target.value})}/><datalist id="published-openings">{openings.map(name=><option key={name} value={name}/>)}</datalist></label>
      <label>Đặc điểm nước đi<select aria-label="Lọc đặc điểm nước đi" value={filters.motif} onChange={event=>updateFilters({motif:event.target.value})}><option value="">Tất cả đặc điểm</option><option value="sacrifice">Có thí vật chất</option><option value="check">Nước chiếu / chiếu hết</option><option value="capture">Nước bắt quân</option><option value="mate">Engine có điểm chiếu hết</option><option value="quiet">Nước yên lặng</option></select></label>
      <label>Từ ngày (UTC)<input aria-label="Lọc từ ngày" type="date" value={filters.from} onChange={event=>updateFilters({from:event.target.value})}/></label>
      <label>Đến ngày (UTC)<input aria-label="Lọc đến ngày" type="date" value={filters.to} onChange={event=>updateFilters({to:event.target.value})}/></label>
      <label>Rating đối thủ từ<input aria-label="Rating đối thủ thấp nhất" type="number" min="0" max="10000" value={filters.ratingMin} placeholder="Không giới hạn" onChange={event=>updateFilters({ratingMin:event.target.value})}/></label>
      <label>Rating đối thủ đến<input aria-label="Rating đối thủ cao nhất" type="number" min="0" max="10000" value={filters.ratingMax} placeholder="Không giới hạn" onChange={event=>updateFilters({ratingMax:event.target.value})}/></label>
      <label>Vật chất thí tối thiểu (tốt)<input aria-label="Vật chất thí tối thiểu" type="number" min="0" step="0.1" value={filters.sacrifice} placeholder="0" onChange={event=>updateFilters({sacrifice:event.target.value})}/></label>
      <label>Độ sâu xác minh tối thiểu (ply)<input aria-label="Độ sâu tối thiểu kết quả công bố" type="number" min="0" max="64" value={filters.depth} placeholder="0" onChange={event=>updateFilters({depth:event.target.value})}/></label>
      </div><p className="web-muted">Ngày tính theo UTC và bao gồm cả ngày kết thúc. Rating là rating đối thủ tại thời điểm chơi; ván thiếu rating không khớp khi đặt giới hạn.</p></details>
      <div className="published-filter-actions"><button className="text-button" disabled={!activeFilters} onClick={()=>updateFilters({...defaultFilters})}>Xóa bộ lọc{activeFilters?` (${activeFilters})`:''}</button><button className="text-button" disabled={!matched.length} onClick={downloadMatched}><Download size={16}/>Tải kết quả đang lọc</button><span>Bộ lọc được giữ trong liên kết trang.</span></div>
      {rangeError&&<p className="error-text" role="alert">{rangeError}</p>}
      <div className="published-list-summary"><p role="status">{matched.length.toLocaleString('vi-VN')} nước phù hợp</p><span>Trang {currentPage+1} / {pages}</span></div>
      <div className="published-grid">{rows.map(row=>{const game=collection.games[row.gameId],notation=publishedNotation(row),opponent=game.player_color==='white'?game.black:game.white;return <article key={row.id} data-move-id={row.id} aria-label={`${labels[row.label]} ${notation}`}><div className="published-row-top"><span className={`badge ${row.label}`}>{labels[row.label]}</span><span>{new Date(game.end_time*1000).toLocaleDateString('vi-VN')}</span></div><button className="published-move" disabled={busy} onClick={()=>open(row)} aria-label={`Xem lại ${notation} gặp ${opponent}`}><strong>{notation}</strong><ChevronRight size={21}/></button><p><b>{collection.username}</b> vs {opponent}</p><p className="web-muted">{game.player_color==='white'?'Quân trắng':'Quân đen'} · {timeNames[game.time_class]||game.time_class} · {row.verificationDepth} ply</p><p className="published-game-result">{game.result?resultNames[game.result]:'Chưa rõ kết quả'}{game.opponent_rating!=null?` · Rating đối thủ ${game.opponent_rating}`:''}</p><p className="published-opening" title={game.opening}>{game.opening}</p><div className="published-row-bottom"><button className="text-button" disabled={busy} onClick={()=>open(row)}>Xem lại nước đi</button><a href={game.url} target="_blank" rel="noreferrer" aria-label={`Ván gốc của ${notation} gặp ${opponent}`}><ExternalLink size={14}/>Ván gốc</a></div></article>})}</div>
      {!rows.length&&<p className="empty">Không có nước phù hợp. Hãy thay đổi bộ lọc hoặc từ khóa.</p>}
      <div className="history-pagination"><button className="secondary" disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}><ChevronLeft size={17}/>Kết quả trước</button><span>Trang {currentPage+1} / {pages}</span><button className="secondary" disabled={currentPage+1>=pages} onClick={()=>setPage(currentPage+1)}>Kết quả sau<ChevronRight size={17}/></button></div>
    </section>}
  </section>
}
