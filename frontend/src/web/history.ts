import {Chess} from 'chess.js'
import {classify,parsePgn,type Evaluator,type Limits,type WebAnalysis} from './chess'

export type PublicGame={key:string;username:string;url:string;pgn:string;white:string;black:string;end_time:number;time_class:string;rules:string;revision:string}
export type JobState={status:'running'|'paused'|'cancelled'|'complete'|'error';message:string;updated:number}
export type Account={username:string;sync?:JobState;scan?:JobState}
type Archive={url:string;username:string;checked:number}
export type GameAnalysis={key:string;username:string;gameKey:string;revision:string;settings:string;done:number;total:number;status:'partial'|'complete'|'skipped';reason?:string}
export type StoredMove={key:string;username:string;gameKey:string;revision:string;settings:string;ply:number;special:number;result:WebAnalysis}
export type HistoryProgress={message:string;done:number;total:number;games?:number;gameTotal?:number}
export const settingsKey=(limits:Limits)=>JSON.stringify([limits.fastDepth,limits.verifyDepth,limits.fastTime,limits.verifyTime])
export const analysisKey=(gameKey:string,settings:string)=>`${gameKey}|${settings}`
const special=(label:string)=>['brilliant','great','candidate_brilliant','candidate_great'].includes(label)
export function gameAnalysisSignature(pgn:string){try{const parsed=parsePgn(pgn);return JSON.stringify([parsed.frames[0].fen,parsed.frames.slice(1).map(frame=>frame.uci)])}catch{return null}}
export function normalizeUsername(value:string){const name=value.trim().toLowerCase();if(!/^[a-z0-9_-]{1,25}$/.test(name))throw Error('Tên Chess.com phải gồm 1–25 chữ cái, số, dấu - hoặc _.');return name}

function request<T>(value:IDBRequest<T>){return new Promise<T>((resolve,reject)=>{value.onsuccess=()=>resolve(value.result);value.onerror=()=>reject(value.error)})}
function completion(tx:IDBTransaction){return new Promise<void>((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error||Error('Không lưu được dữ liệu. Hãy kiểm tra dung lượng trình duyệt.'));tx.onerror=()=>{/* onabort reports the transaction failure. */}})}

export class HistoryStore{
  private database:Promise<IDBDatabase>
  constructor(name='brilliant.web.history'){
    this.database=new Promise((resolve,reject)=>{
      const opening=indexedDB.open(name,1)
      opening.onupgradeneeded=()=>{
        const db=opening.result
        db.createObjectStore('accounts',{keyPath:'username'})
        const archives=db.createObjectStore('archives',{keyPath:'url'});archives.createIndex('username','username')
        const games=db.createObjectStore('games',{keyPath:'key'});games.createIndex('username','username');games.createIndex('date',['username','end_time','key'])
        const analyses=db.createObjectStore('analyses',{keyPath:'key'});analyses.createIndex('username','username');analyses.createIndex('gameKey','gameKey')
        const moves=db.createObjectStore('moves',{keyPath:'key'});moves.createIndex('username','username');moves.createIndex('gameKey','gameKey');moves.createIndex('analysis','analysisKey');moves.createIndex('special',['username','special'])
      }
      opening.onsuccess=()=>{const db=opening.result;db.onversionchange=()=>db.close();resolve(db)}
      opening.onerror=()=>reject(opening.error||Error('Không mở được IndexedDB. Hãy cho phép trang lưu dữ liệu.'))
      opening.onblocked=()=>reject(Error('Đóng các tab Brilliant Tracker khác rồi tải lại để mở thư viện.'))
    })
  }
  async close(){(await this.database).close()}
  private async get<T>(store:string,key:IDBValidKey){const db=await this.database;return request<T|undefined>(db.transaction(store).objectStore(store).get(key))}
  async accounts(){const db=await this.database;return request<Account[]>(db.transaction('accounts').objectStore('accounts').getAll())}
  account(username:string){return this.get<Account>('accounts',username)}
  game(key:string){return this.get<PublicGame>('games',key)}
  analysis(key:string){return this.get<GameAnalysis>('analyses',key)}
  archive(url:string){return this.get<Archive>('archives',url)}
  async job(username:string,kind:'sync'|'scan',state:JobState){const db=await this.database,tx=db.transaction('accounts','readwrite'),done=completion(tx),store=tx.objectStore('accounts');const current=await request<Account|undefined>(store.get(username));store.put({...current,username,[kind]:state});await done}
  async importMonth(username:string,url:string,games:PublicGame[],checked:number){
    const db=await this.database,tx=db.transaction(['games','archives','analyses','moves'],'readwrite'),done=completion(tx)
    for(const game of games){
      const getting=tx.objectStore('games').get(game.key)
      getting.onsuccess=()=>{
        const previous=getting.result as PublicGame|undefined
        if(previous&&previous.revision!==game.revision){
          const signature=gameAnalysisSignature(previous.pgn),sameAnalysis=previous.rules===game.rules&&previous.white.toLowerCase()===game.white.toLowerCase()&&previous.black.toLowerCase()===game.black.toLowerCase()&&signature!==null&&signature===gameAnalysisSignature(game.pgn)
          for(const name of ['analyses','moves']){
            const cursor=tx.objectStore(name).index('gameKey').openCursor(IDBKeyRange.only(game.key))
            cursor.onsuccess=()=>{const row=cursor.result;if(row){if(sameAnalysis)row.update({...row.value,revision:game.revision});else row.delete();row.continue()}}
          }
        }
        tx.objectStore('games').put(game)
      }
    }
    tx.objectStore('archives').put({username,url,checked} satisfies Archive)
    await done
  }
  async countGames(username:string){const db=await this.database;return request(db.transaction('games').objectStore('games').index('username').count(username))}
  async gameKeys(username:string){const db=await this.database;return request<IDBValidKey[]>(db.transaction('games').objectStore('games').index('username').getAllKeys(username))}
  async games(username:string,offset=0,limit=25){
    const db=await this.database,range=IDBKeyRange.bound([username,0,''],[username,Number.MAX_SAFE_INTEGER,'\uffff'])
    return new Promise<PublicGame[]>((resolve,reject)=>{const output:PublicGame[]=[],cursor=db.transaction('games').objectStore('games').index('date').openCursor(range,'prev');let skipped=false;cursor.onerror=()=>reject(cursor.error);cursor.onsuccess=()=>{const row=cursor.result;if(!row||output.length>=limit){resolve(output);return}if(offset&&!skipped){skipped=true;row.advance(offset);return}output.push(row.value);row.continue()}})
  }
  async moves(gameKey:string,settings:string){const db=await this.database;return request<StoredMove[]>(db.transaction('moves').objectStore('moves').index('analysis').getAll(analysisKey(gameKey,settings)))}
  async saveAnalysis(value:GameAnalysis){const db=await this.database,tx=db.transaction('analyses','readwrite'),done=completion(tx);tx.objectStore('analyses').put(value);await done}
  async saveMove(game:PublicGame,settings:string,ply:number,result:WebAnalysis,summary:GameAnalysis){
    const db=await this.database,tx=db.transaction(['moves','analyses'],'readwrite'),done=completion(tx),key=analysisKey(game.key,settings)
    tx.objectStore('moves').put({key:`${key}|${ply}`,analysisKey:key,username:game.username,gameKey:game.key,revision:game.revision,settings,ply,result,special:special(result.label)?1:0})
    tx.objectStore('analyses').put(summary);await done
  }
  async stats(username:string,settings:string){const db=await this.database;const rows=await request<GameAnalysis[]>(db.transaction('analyses').objectStore('analyses').index('username').getAll(username));return rows.filter(row=>row.settings===settings).reduce((sum,row)=>({done:sum.done+(row.status==='complete'?1:0),skipped:sum.skipped+(row.status==='skipped'?1:0),moves:sum.moves+row.done}),{done:0,skipped:0,moves:0})}
  async findings(username:string,settings:string,label='',offset=0,limit=20){
    const db=await this.database
    return new Promise<{rows:StoredMove[];total:number}>((resolve,reject)=>{const rows:StoredMove[]=[];let total=0;const cursor=db.transaction('moves').objectStore('moves').index('special').openCursor(IDBKeyRange.only([username,1]),'prev');cursor.onerror=()=>reject(cursor.error);cursor.onsuccess=()=>{const item=cursor.result;if(!item){resolve({rows,total});return}const value=item.value as StoredMove;if(value.settings===settings&&(!label||value.result.label===label)){if(total>=offset&&rows.length<limit)rows.push(value);total++}item.continue()}})
  }
}

function delay(ms:number,signal:AbortSignal){return new Promise<void>((resolve,reject)=>{signal.throwIfAborted();const stop=()=>{clearTimeout(timer);reject(signal.reason)},timer=setTimeout(()=>{signal.removeEventListener('abort',stop);resolve()},ms);signal.addEventListener('abort',stop,{once:true})})}
export async function publicJson(url:string,signal:AbortSignal,onRetry=(message:string)=>{void message}):Promise<unknown>{
  for(let attempt=0;;attempt++){
    signal.throwIfAborted()
    try{
      const response=await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(30000)]),cache:'no-cache'})
      if((response.status===429||response.status>=500)&&attempt<3){const header=response.headers.get('Retry-After'),rawSeconds=header?(Number(header)||Math.max(0,(Date.parse(header)-Date.now())/1000)):0,seconds=Number.isFinite(rawSeconds)?rawSeconds:0;const wait=Math.max(1000*2**attempt,seconds*1000);onRetry(`Chess.com đang bận. Thử lại sau ${Math.ceil(wait/1000)} giây…`);await delay(wait,signal);continue}
      if(!response.ok)throw new HttpError(response.status===404?'Không tìm thấy tài khoản hoặc kho ván công khai.':`Chess.com trả về lỗi ${response.status}. Có thể tiếp tục đồng bộ sau.`,response.status)
      return await response.json()
    }catch(error){signal.throwIfAborted();if(error instanceof HttpError||attempt>=3)throw error;onRetry('Mất kết nối Chess.com. Đang thử lại…');await delay(1000*2**attempt,signal)}
  }
}
class HttpError extends Error{constructor(message:string,public status:number){super(message)}}
async function normalizeGame(raw:unknown,username:string):Promise<PublicGame>{
  if(!raw||typeof raw!=='object')throw Error('Dữ liệu ván trong kho không hợp lệ; tháng này chưa được đánh dấu hoàn tất.')
  const value=raw as Record<string,unknown>,white=value.white as {username?:string}|undefined,black=value.black as {username?:string}|undefined
  if(typeof value.url!=='string'||!/^https:\/\/(?:www\.)?chess\.com\/game\/(?:live|daily)\/\d+\/?$/.test(value.url))throw Error('Địa chỉ ván Chess.com không hợp lệ.')
  const pgn=typeof value.pgn==='string'?value.pgn:'',rules=typeof value.rules==='string'?value.rules:'unknown'
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([gameAnalysisSignature(pgn)??pgn,rules,white?.username?.toLowerCase(),black?.username?.toLowerCase()])))
  return {key:`${username}|${value.url}`,username,url:value.url,pgn,white:white?.username||'?',black:black?.username||'?',end_time:typeof value.end_time==='number'&&Number.isFinite(value.end_time)&&value.end_time>=0?value.end_time:0,time_class:typeof value.time_class==='string'?value.time_class:'?',rules,revision:Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')}
}
export async function syncHistory(store:HistoryStore,input:string,signal:AbortSignal,onProgress:(value:HistoryProgress)=>void){
  const username=normalizeUsername(input),data=await publicJson(`https://api.chess.com/pub/player/${username}/games/archives`,signal,message=>onProgress({message,done:0,total:0})) as {archives?:unknown}
  if(!Array.isArray(data.archives))throw Error('Danh sách lưu trữ Chess.com không hợp lệ.')
  const pattern=new RegExp(`^https://api\\.chess\\.com/pub/player/${username}/games/\\d{4}/(?:0[1-9]|1[0-2])$`)
  if(!data.archives.every(url=>typeof url==='string'&&pattern.test(url)))throw Error('Địa chỉ kho lưu trữ không hợp lệ.')
  const urls=[...new Set(data.archives as string[])].sort(),current=new Date().toISOString().slice(0,7).replace('-','/');let done=0
  for(const url of urls){
    signal.throwIfAborted();const message=`Đồng bộ tháng ${url.slice(-7)} (${done+1}/${urls.length})`
    onProgress({message,done,total:urls.length})
    const cached=await store.archive(url),ttl=url.endsWith(current)?5*60_000:24*60*60_000
    if(!cached||Date.now()-cached.checked>=ttl){
      const month=await publicJson(url,signal,text=>onProgress({message:text,done,total:urls.length})) as {games?:unknown}
      if(!Array.isArray(month.games))throw Error('Dữ liệu tháng không hợp lệ; bạn có thể tiếp tục để tải lại tháng này.')
      const games:PublicGame[]=[]
      for(const raw of month.games){signal.throwIfAborted();games.push(await normalizeGame(raw,username))}
      signal.throwIfAborted();await store.importMonth(username,url,games,Date.now())
    }
    done++;onProgress({message:`Đã lưu tháng ${url.slice(-7)}`,done,total:urls.length})
    await store.job(username,'sync',{status:'running',message:`Đã lưu ${done}/${urls.length} tháng`,updated:Date.now()})
  }
  return store.countGames(username)
}

export async function scanHistory(store:HistoryStore,username:string,engine:Evaluator,limits:Limits,signal:AbortSignal,onProgress:(value:HistoryProgress)=>void){
  const settings=settingsKey(limits),keys=await store.gameKeys(username);let games=0
  for(const key of keys){
    signal.throwIfAborted();const game=await store.game(String(key));if(!game)continue
    const id=analysisKey(game.key,settings),existing=await store.analysis(id)
    if(existing?.revision===game.revision&&existing.status!=='partial'){games++;continue}
    const summary:GameAnalysis={key:id,username,gameKey:game.key,revision:game.revision,settings,done:0,total:0,status:'partial'}
    let parsed:ReturnType<typeof parsePgn>,color:'w'|'b'
    try{
      if(game.rules!=='chess')throw Error(`Bỏ qua biến thể ${game.rules}; chỉ phân tích cờ tiêu chuẩn.`)
      if(game.white.toLowerCase()===username)color='w';else if(game.black.toLowerCase()===username)color='b';else throw Error('Tài khoản không khớp với hai bên trong ván.')
      if(!game.pgn)throw Error('Ván không có PGN.')
      parsed=parsePgn(game.pgn)
      summary.total=parsed.frames.slice(1).filter((_,i)=>parsed.frames[i].fen.split(' ')[1]===color).length
      if(!summary.total)throw Error('Không có nước đi của tài khoản trong ván.')
    }catch(error){summary.status='skipped';summary.reason=(error as Error).message;await store.saveAnalysis(summary);games++;onProgress({message:summary.reason,done:0,total:0,games,gameTotal:keys.length});continue}
    const cached=new Map((await store.moves(game.key,settings)).filter(row=>row.revision===game.revision).map(row=>[row.ply,row]))
    summary.done=cached.size;const board=new Chess(parsed.frames[0].fen)
    for(let ply=1;ply<parsed.frames.length;ply++){
      signal.throwIfAborted();const move=parsed.frames[ply].uci
      if(board.turn()===color&&!cached.has(ply)){
        const emit=(stage:string)=>onProgress({message:`${game.white} vs ${game.black} · nước ${parsed.frames[ply].san} · ${stage}`,done:summary.done,total:summary.total,games,gameTotal:keys.length})
        const result=await classify(engine,board,move,limits,signal,emit)
        signal.throwIfAborted();summary.done++
        await store.saveMove(game,settings,ply,result,{...summary})
        emit('Đã lưu kết quả nước đi')
      }
      board.move(move)
    }
    summary.status='complete';await store.saveAnalysis(summary);games++
    onProgress({message:`Đã hoàn tất ${games}/${keys.length} ván`,done:summary.done,total:summary.total,games,gameTotal:keys.length})
    await store.job(username,'scan',{status:'running',message:`Đã duyệt ${games}/${keys.length} ván`,updated:Date.now()})
    // Yield between games so controls remain responsive even when all results are cached.
    await delay(0,signal)
  }
  onProgress({message:'Đã quét xong toàn bộ thư viện.',done:0,total:0,games:keys.length,gameTotal:keys.length})
}

export async function historyLock<T>(run:()=>Promise<T>){
  if(!navigator.locks)throw Error('Trình duyệt chưa hỗ trợ khóa tác vụ. Hãy dùng Chrome hoặc Edge mới để quét lịch sử an toàn.')
  return navigator.locks.request('brilliant.web.history.worker',{ifAvailable:true},lock=>{if(!lock)throw Error('Một tab Brilliant Tracker khác đang đồng bộ hoặc phân tích. Hãy tạm dừng tab đó trước.');return run()})
}
