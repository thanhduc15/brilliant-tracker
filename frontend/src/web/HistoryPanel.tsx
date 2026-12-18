import {useEffect,useMemo,useRef,useState} from 'react'
import {Download,ExternalLink,LoaderCircle,Pause,Play,RefreshCw,Search,Square} from 'lucide-react'
import {BrowserEngine} from './engine'
import type {Limits,WebAnalysis} from './chess'
import {labels} from '../api'
import {HistoryStore,analysisKey,historyLock,normalizeUsername,scanHistory,settingsKey,syncHistory,type Account,type GameAnalysis,type HistoryProgress,type JobState,type PublicGame,type StoredMove} from './history'

type Props={visible:boolean;busy:boolean;limits:Limits;onLimits:(value:Limits)=>void;onBusy:(value:boolean)=>void;onOpen:(game:PublicGame,ply:number,results:Record<number,WebAnalysis>)=>void}
const PAGE=25,FINDINGS_PAGE=20
const jobLabel=(state?:JobState)=>!state?'Chưa chạy':state.status==='running'||state.status==='paused'?'Đang tạm dừng':state.status==='complete'?'Hoàn tất':state.status==='cancelled'?'Đã hủy tác vụ':'Cần thử lại'
const reason=(error:unknown)=>error instanceof Error?error.message:String(error)
function lastUser(){try{return localStorage.getItem('brilliant.web.history.user')||''}catch{return ''}}

export default function HistoryPanel({visible,busy,limits,onLimits,onBusy,onOpen}:Props){
  const store=useMemo(()=>new HistoryStore(),[]),engine=useRef<BrowserEngine|null>(null),abort=useRef<AbortController|null>(null),stopMode=useRef<'paused'|'cancelled'>('paused')
  const [input,setInput]=useState(lastUser),[username,setUsername]=useState(lastUser),[accounts,setAccounts]=useState<Account[]>([]),[account,setAccount]=useState<Account>(),[running,setRunning]=useState<'sync'|'scan'|null>(null)
  const [count,setCount]=useState(0),[games,setGames]=useState<PublicGame[]>([]),[summaries,setSummaries]=useState<Record<string,GameAnalysis>>({}),[page,setPage]=useState(0),[findingPage,setFindingPage]=useState(0),[filter,setFilter]=useState(''),[findings,setFindings]=useState<{rows:StoredMove[];total:number}>({rows:[],total:0})
  const [stats,setStats]=useState({done:0,skipped:0,moves:0}),[progress,setProgress]=useState<HistoryProgress|null>(null),[progressKind,setProgressKind]=useState<'sync'|'scan'>('sync'),[error,setError]=useState(''),[notice,setNotice]=useState(''),[revision,setRevision]=useState(0),[exporting,setExporting]=useState(false)
  const settings=settingsKey(limits)
  useEffect(()=>{setFindingPage(0)},[settings])
  useEffect(()=>()=>{abort.current?.abort();engine.current?.dispose()},[])
  useEffect(()=>{
    let live=true
    async function refresh(){
      const all=await store.accounts();if(!live)return;setAccounts(all)
      if(!username)return
      const [total,rows,summary,found,user]=await Promise.all([store.countGames(username),store.games(username,page*PAGE,PAGE),store.stats(username,settings),store.findings(username,settings,filter,findingPage*FINDINGS_PAGE,FINDINGS_PAGE),store.account(username)])
      const statuses=await Promise.all(rows.map(game=>store.analysis(analysisKey(game.key,settings))))
      if(live){setCount(total);setGames(rows);setStats(summary);setFindings(found);setAccount(user);setSummaries(Object.fromEntries(statuses.filter((value):value is GameAnalysis=>!!value).map(value=>[value.gameKey,value])))}
    }
    refresh().catch(error=>{if(live)setError(reason(error))});return()=>{live=false}
  },[store,username,page,findingPage,settings,filter,revision])
  function selectUser(value:string){setUsername(value);setInput(value);setPage(0);setFindingPage(0);setProgress(null);setNotice('');setError('');try{localStorage.setItem('brilliant.web.history.user',value)}catch{/* IndexedDB remains the source of truth. */}}
  function stop(mode:'paused'|'cancelled'){stopMode.current=mode;abort.current?.abort()}
  async function run(kind:'sync'|'scan'){
    if(busy||abort.current)return
    let user:string
    try{user=normalizeUsername(kind==='sync'?input:username)}catch(error){setError(reason(error));return}
    selectUser(user);const controller=new AbortController();abort.current=controller;stopMode.current='paused';setRunning(kind);setProgressKind(kind);onBusy(true);setProgress({message:kind==='sync'?'Đang lấy danh sách toàn bộ kho ván…':'Đang mở tiến độ đã lưu…',done:0,total:0})
    let acquired=false
    try{
      await historyLock(async()=>{
        acquired=true
        await store.job(user,kind,{status:'running',message:'Bắt đầu',updated:Date.now()})
        let lastRefresh=0
        const update=(value:HistoryProgress)=>{setProgress(value);if(Date.now()-lastRefresh>1500){lastRefresh=Date.now();setRevision(n=>n+1)}}
        if(kind==='sync'){
          const total=await syncHistory(store,user,controller.signal,update)
          setNotice(`Đã đồng bộ toàn bộ lịch sử: ${total.toLocaleString('vi-VN')} ván. Không giới hạn số ván hoặc số tháng.`)
        }else{
          if(!engine.current)engine.current=new BrowserEngine()
          await scanHistory(store,user,engine.current,limits,controller.signal,update)
          setNotice('Đã quét xong thư viện với thiết lập hiện tại. Kết quả và các phát hiện đã được lưu.')
        }
        controller.signal.throwIfAborted()
        await store.job(user,kind,{status:'complete',message:'Đã hoàn tất',updated:Date.now()})
      })
    }catch(error){
      const paused=controller.signal.aborted,message=paused?(stopMode.current==='paused'?'Đã tạm dừng. Chọn tiếp tục để chạy từ kết quả đã lưu.':'Đã hủy tác vụ. Dữ liệu và kết quả hoàn tất vẫn được giữ.'):reason(error)
      if(!paused&&engine.current){engine.current.dispose();engine.current=null}
      setProgress(value=>value?{...value,message}:value)
      if(paused)setNotice(message);else setError(message)
      if(acquired)try{await store.job(user,kind,{status:paused?stopMode.current:'error',message,updated:Date.now()})}catch(storageError){setError(`Không lưu được tiến độ: ${reason(storageError)}`)}
    }finally{abort.current=null;setRunning(null);onBusy(false);setRevision(n=>n+1)}
  }
  async function open(game:PublicGame,ply=0){try{const rows=await store.moves(game.key,settings);onOpen(game,ply,Object.fromEntries(rows.filter(row=>row.revision===game.revision).map(row=>[row.ply,row.result])))}catch(error){setError(reason(error))}}
  async function openFinding(row:StoredMove){try{const game=await store.game(row.gameKey);if(!game)throw Error('Không còn ván gốc trong thư viện.');await open(game,row.ply)}catch(error){setError(reason(error))}}
  async function exportFindings(){
    setExporting(true);setError('')
    try{
      const chunks:BlobPart[]=[`{"username":${JSON.stringify(username)},"limits":${JSON.stringify(limits)},"independentEstimates":true,"findings":[`];let offset=0,first=true
      while(true){const batch=await store.findings(username,settings,'',offset,1000);for(const row of batch.rows){const game=await store.game(row.gameKey);chunks.push((first?'':',')+JSON.stringify({...row,sourceUrl:game?.url,white:game?.white,black:game?.black}));first=false}offset+=batch.rows.length;if(offset>=batch.total)break}
      chunks.push(']}');const url=URL.createObjectURL(new Blob(chunks,{type:'application/json;charset=utf-8'})),link=document.createElement('a');link.href=url;link.download=`brilliant-tracker-${username}-history.json`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
    }catch(error){setError(reason(error))}finally{setExporting(false)}
  }
  return <section hidden={!visible} className="web-history" aria-label="Toàn bộ lịch sử Chess.com">
    <section className="panel"><div className="section-heading"><div><span className="eyebrow">THƯ VIỆN CHESS.COM · TOÀN BỘ CÁC THÁNG CÔNG KHAI</span><h2>Quét toàn bộ lịch sử</h2></div><span className="subtle-chip">Lưu trên thiết bị của bạn</span></div>
      <p className="web-muted">Tải tất cả các tháng công khai rồi phân tích lần lượt các nước của tài khoản. Đồng bộ và quét là hai bước riêng; bạn có thể bắt đầu quét phần đã tải ngay khi tạm dừng đồng bộ.</p>
      {error&&<div className="web-message error" role="alert">{error}<button onClick={()=>setError('')} aria-label="Đóng lỗi thư viện">×</button></div>}
      {notice&&<p className="web-message success" role="status">{notice}</p>}
      <div className="history-import"><label htmlFor="history-username">Tên tài khoản công khai<input id="history-username" value={input} maxLength={25} disabled={busy} onChange={event=>setInput(event.target.value)} placeholder="Tên Chess.com"/></label><button className="primary" disabled={busy||!input.trim()} onClick={()=>run('sync')}><RefreshCw size={17}/>Đồng bộ toàn bộ lịch sử</button>
        {accounts.length>0&&<label>Thư viện đã lưu<select aria-label="Thư viện đã lưu" value={username} disabled={busy} onChange={event=>selectUser(event.target.value)}><option value="" disabled>Chọn tài khoản</option>{accounts.map(value=><option key={value.username} value={value.username}>{value.username}</option>)}</select></label>}
      </div>
      <p className="web-muted">Các tháng đã lưu gần đây được dùng lại: tối đa 24 giờ cho tháng cũ, 5 phút cho tháng hiện tại. Đồng bộ lại sẽ thêm ván mới và giữ kết quả của những ván không đổi.</p>
      {username&&<><div className="history-stats" aria-label="Thống kê thư viện"><div><b>{count.toLocaleString('vi-VN')}</b><span>Ván đã nhập</span></div><div><b>{stats.done.toLocaleString('vi-VN')}</b><span>Ván đã quét</span></div><div><b>{stats.moves.toLocaleString('vi-VN')}</b><span>Nước đã lưu</span></div><div><b>{stats.skipped.toLocaleString('vi-VN')}</b><span>Ván bỏ qua</span></div><div><b>{findings.total.toLocaleString('vi-VN')}</b><span>Phát hiện phù hợp</span></div></div>
        <div className="history-job-states"><p>Đồng bộ: <b>{running==='sync'?'Đang chạy':jobLabel(account?.sync)}</b></p><p>Phân tích: <b>{running==='scan'?'Đang chạy':jobLabel(account?.scan)}</b></p></div>
        <div className="history-scan-settings"><label>Độ sâu xác minh<select aria-label="Độ sâu quét lịch sử" disabled={busy} value={limits.verifyDepth} onChange={event=>onLimits({...limits,verifyDepth:Number(event.target.value),fastDepth:Math.min(12,Number(event.target.value)-2)})}>{[10,12,14,16,18,20].map(depth=><option key={depth} value={depth}>{depth} ply</option>)}</select></label><label>Thời gian mỗi lượt engine<select aria-label="Thời gian quét lịch sử" disabled={busy} value={limits.verifyTime} onChange={event=>onLimits({...limits,verifyTime:Number(event.target.value)})}>{[2000,5000,10000,15000].map(time=><option key={time} value={time}>{time/1000} giây</option>)}</select></label><button className="secondary" disabled={busy||!count} onClick={()=>run('scan')}><Play size={17}/>{stats.moves?'Tiếp tục quét toàn bộ':'Quét toàn bộ lịch sử'}</button></div>
        <p className="web-muted">Tiến độ được tính theo thiết lập hiện tại. Thay đổi độ sâu/thời gian sẽ tạo một lượt phân tích riêng. Cờ biến thể, PGN lỗi hoặc ván không có nước đi được giữ lại kèm lý do bỏ qua.</p>
      </>}
      {progress&&<div className="web-progress" aria-label="Tiến độ lịch sử" role="status"><div>{running&&<LoaderCircle className="spin" size={17}/>}<span>{progress.message}</span></div>{progress.gameTotal!==undefined&&<p>{progress.games} / {progress.gameTotal} ván đã duyệt</p>}{progress.total>0&&<><div className="progress-track"><div style={{width:`${progress.done/progress.total*100}%`}}/></div><small>{progress.done} / {progress.total} {progressKind==='sync'?'tháng':'nước trong ván'}</small></>}{running&&<div className="history-actions"><button className="secondary" onClick={()=>stop('paused')}><Pause size={16}/>Tạm dừng tác vụ</button><button className="text-button" onClick={()=>stop('cancelled')}><Square size={15}/>Hủy tác vụ</button></div>}</div>}
      <p className="web-muted">Giữ tab mở và máy thức trong lúc quét. Trình duyệt có thể làm chậm tab nền; đóng tab hoặc máy ngủ sẽ dừng tính toán. Khi mở lại, nhập/chọn tài khoản và bấm tiếp tục. Kết quả đã ghi sau mỗi nước vẫn còn. Dung lượng phụ thuộc thiết bị; xóa dữ liệu trang sẽ xóa thư viện.</p>
    </section>
    {!!count&&<section className="panel"><div className="section-heading"><h2>Ván trong thư viện · {username}</h2><span>{count.toLocaleString('vi-VN')} ván</span></div><div className="history-table-wrap"><table className="history-table"><thead><tr><th>Ngày</th><th>Ván đấu</th><th>Loại</th><th>Phân tích</th><th>Mở</th></tr></thead><tbody>{games.map(game=>{const status=summaries[game.key];return <tr key={game.key}><td>{new Date(game.end_time*1000).toLocaleDateString('vi-VN')}</td><td>{game.white} vs {game.black}</td><td>{game.time_class} · {game.rules}</td><td>{status?.status==='skipped'?<span title={status.reason}>{status.reason}</span>:status?`${status.done}/${status.total} nước${status.status==='complete'?' · xong':''}`:'Chưa quét'}</td><td><button className="text-button" disabled={busy||game.rules!=='chess'||!game.pgn} onClick={()=>open(game)} aria-label={`Xem ván ${game.url.split('/').filter(Boolean).pop()}`}><Search size={16}/>Xem</button><a href={game.url} target="_blank" rel="noreferrer" aria-label={`Ván gốc ${game.url.split('/').filter(Boolean).pop()}`}><ExternalLink size={15}/></a></td></tr>})}</tbody></table></div><div className="history-pagination"><button className="secondary" disabled={!page} onClick={()=>setPage(value=>value-1)}>Trang trước</button><span>Trang {page+1} / {Math.max(1,Math.ceil(count/PAGE))}</span><button className="secondary" disabled={(page+1)*PAGE>=count} onClick={()=>setPage(value=>value+1)}>Trang sau</button></div></section>}
    {username&&<section className="panel" aria-label="Phát hiện toàn bộ lịch sử"><div className="section-heading"><div><h2>Brilliant &amp; Great trong lịch sử</h2><p className="web-muted">Tự động lưu mọi phát hiện và ứng viên, không bị giới hạn 100 mục của bộ sưu tập thủ công. Nhãn là ước tính độc lập.</p></div><button className="secondary" disabled={exporting||busy} onClick={exportFindings}><Download size={16}/>{exporting?'Đang xuất…':'Tải phát hiện JSON'}</button></div><select aria-label="Lọc phát hiện lịch sử" value={filter} onChange={event=>{setFilter(event.target.value);setFindingPage(0)}}><option value="">Tất cả Brilliant, Great và ứng viên</option>{['brilliant','great','candidate_brilliant','candidate_great'].map(label=><option value={label} key={label}>{labels[label]}</option>)}</select><div className="history-findings">{findings.rows.map(row=><article key={row.key}><span className={`badge ${row.result.label}`}>{labels[row.result.label]}</span><strong>{row.result.san}</strong><span>{row.result.depth} ply · {row.result.verified?'Đã xác minh':'Ứng viên'}</span><button className="text-button" disabled={busy} onClick={()=>openFinding(row)}>Xem lại nước đi</button></article>)}</div>{!findings.total&&<p className="web-muted">Chưa có phát hiện với thiết lập và bộ lọc hiện tại. Kết quả sẽ xuất hiện trong khi quét.</p>}<div className="history-pagination"><button className="secondary" disabled={!findingPage} onClick={()=>setFindingPage(value=>value-1)}>Phát hiện trước</button><span>{findings.total.toLocaleString('vi-VN')} phát hiện · trang {findingPage+1}</span><button className="secondary" disabled={(findingPage+1)*FINDINGS_PAGE>=findings.total} onClick={()=>setFindingPage(value=>value+1)}>Phát hiện sau</button></div></section>}
  </section>
}
