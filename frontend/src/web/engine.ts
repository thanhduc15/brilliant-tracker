export type EngineLine = {cp:number;mate:number|null;depth:number;pv:string[]}
export type Position = {fen:string;rootFen:string;moves:string[]}
type Pending = {lines:Map<number,EngineLine>;finish:(lines:EngineLine[])=>void;fail:(error:Error)=>void;timer:ReturnType<typeof setTimeout>}

export function parseInfo(line:string):{index:number;line:EngineLine}|null {
  if(!line.startsWith('info ')||/\b(?:lowerbound|upperbound)\b/.test(line))return null
  const depth=line.match(/\bdepth (\d+)/),score=line.match(/\bscore (cp|mate) (-?\d+)/),pv=line.match(/\bpv (.+)$/)
  if(!depth||!score||!pv)return null
  const value=Number(score[2]),mate=score[1]==='mate'?value:null
  return {index:Number(line.match(/\bmultipv (\d+)/)?.[1]||1),line:{depth:Number(depth[1]),mate,cp:mate===null?value:(mate>=0?100000-Math.abs(mate):-100000+Math.abs(mate)),pv:pv[1].trim().split(/\s+/)}}
}

export class BrowserEngine {
  private worker:Worker
  private ready:Promise<void>
  private waiting:{token:string;resolve:()=>void;reject:(e:Error)=>void;timer:ReturnType<typeof setTimeout>}|null=null
  private pending:Pending|null=null
  name='Stockfish 19 Lite · WASM'
  constructor(){
    this.worker=new Worker(`${import.meta.env.BASE_URL}engine/stockfish-19-lite-single.js`)
    this.worker.onmessage=event=>String(event.data).split(/\r?\n/).forEach(line=>this.receive(line))
    this.worker.onerror=()=>this.failure(new Error('Không tải được Stockfish. Kiểm tra kết nối rồi thử khởi động lại engine.'))
    this.ready=this.initialize()
  }
  private send(command:string){this.worker.postMessage(command)}
  private wait(token:string,command:string){return new Promise<void>((resolve,reject)=>{const timer=setTimeout(()=>{this.waiting=null;reject(new Error('Stockfish khởi động quá lâu. Hãy thử tải lại trang.'))},45000);this.waiting={token,resolve,reject,timer};this.send(command)})}
  private async initialize(){await this.wait('uciok','uci');this.send('setoption name Hash value 32');await this.wait('readyok','isready')}
  private receive(text:string){
    if(text.startsWith('id name '))this.name=text.slice(8)
    if(this.waiting&&text.trim()===this.waiting.token){clearTimeout(this.waiting.timer);this.waiting.resolve();this.waiting=null}
    if(!this.pending)return
    const parsed=parseInfo(text)
    if(parsed)this.pending.lines.set(parsed.index,parsed.line)
    if(text.startsWith('bestmove ')){const current=this.pending;this.pending=null;clearTimeout(current.timer);const lines=[...current.lines].sort(([a],[b])=>a-b).map(([,line])=>line);if(lines.length)current.finish(lines);else current.fail(new Error('Engine không trả về đánh giá cho vị trí này.'))}
  }
  private failure(error:Error){if(this.pending){clearTimeout(this.pending.timer);this.pending.fail(error);this.pending=null}if(this.waiting){clearTimeout(this.waiting.timer);this.waiting.reject(error);this.waiting=null}}
  async evaluate(position:Position,depth:number,milliseconds:number,multipv=2,rootMoves:string[]=[],signal?:AbortSignal):Promise<EngineLine[]>{
    await this.ready
    signal?.throwIfAborted()
    if(this.pending)throw new Error('Engine đang xử lý một yêu cầu khác.')
    this.send(`setoption name MultiPV value ${multipv}`)
    this.send(`position fen ${position.rootFen}${position.moves.length?` moves ${position.moves.join(' ')}`:''}`)
    const stop=()=>this.send('stop')
    signal?.addEventListener('abort',stop,{once:true})
    try{
      // Stockfish consumes the rest of the line after searchmoves. Put limits
      // first so a restricted-root search cannot accidentally run indefinitely.
      const result=await new Promise<EngineLine[]>((resolve,reject)=>{const timer=setTimeout(()=>{this.send('stop');this.failure(new Error('Engine không phản hồi. Hãy khởi động lại engine.'))},milliseconds+20000);this.pending={lines:new Map(),finish:resolve,fail:reject,timer};this.send(`go depth ${depth} movetime ${milliseconds}${rootMoves.length?` searchmoves ${rootMoves.join(' ')}`:''}`)})
      signal?.throwIfAborted()
      return result
    }finally{signal?.removeEventListener('abort',stop)}
  }
  stop(){this.send('stop')}
  dispose(){this.failure(new Error('Engine đã được đóng.'));this.worker.terminate()}
}
