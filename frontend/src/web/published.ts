import {parsePgn,type WebAnalysis} from './chess'

export type PublishedGame={id:string;url:string;pgn:string;white:string;black:string;player_color:'white'|'black';end_time:number;time_class:string;opening:string;eco:string;rating?:number|null;opponent_rating?:number|null;result?:'win'|'draw'|'loss'|'unknown'}
export type PublishedMove=Omit<WebAnalysis,'engine'|'limits'>&{id:string;gameId:string;ply:number}
export type PublishedEntry={id:string;username:string;title:string;engine:string;publishedAt:string;counts:{brilliant:number;great:number};revision?:string}
export type PublishedCollection=PublishedEntry&{schemaVersion:1;independentEstimates:true;coverage:{games:number;analyzed:number;skipped:number;analyzedMoves:number};games:Record<string,PublishedGame>;moves:PublishedMove[]}
const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value)
const text=(value:unknown)=>typeof value==='string'&&value.length>0
const integer=(value:unknown)=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0
export const collectionId=(value:string)=>/^[a-z0-9_-]{1,25}$/.test(value)
export function validateEntry(value:unknown):PublishedEntry{
  if(!object(value)||!text(value.id)||!collectionId(value.id as string)||!text(value.username)||!text(value.title)||!text(value.engine)||!text(value.publishedAt)||!Number.isFinite(Date.parse(value.publishedAt as string))||!object(value.counts)||!integer(value.counts.brilliant)||!integer(value.counts.great))throw Error('Thông tin bộ kết quả không hợp lệ.')
  if(value.revision!==undefined&&(typeof value.revision!=='string'||!/^[a-f0-9]{64}$/.test(value.revision)))throw Error('Phiên bản bộ kết quả không hợp lệ.')
  return value as unknown as PublishedEntry
}
export function validateCollection(value:unknown):PublishedCollection{
  validateEntry(value)
  if(!object(value)||value.schemaVersion!==1||value.independentEstimates!==true||!object(value.coverage)||!object(value.games)||!Array.isArray(value.moves))throw Error('Định dạng bộ kết quả chưa được hỗ trợ.')
  const coverage=value.coverage
  if(!['games','analyzed','skipped','analyzedMoves'].every(key=>integer(coverage[key]))||Number(coverage.analyzed)+Number(coverage.skipped)!==coverage.games)throw Error('Thống kê độ phủ không khớp.')
  for(const [key,game] of Object.entries(value.games)){
    if(object(game)){for(const field of ['rating','opponent_rating'])if(game[field]!==undefined&&game[field]!==null&&!integer(game[field]))throw Error('Rating ván cờ không hợp lệ.');if(game.result!==undefined&&!['win','draw','loss','unknown'].includes(String(game.result)))throw Error('Kết quả ván cờ không hợp lệ.')}
    if(!object(game)||game.id!==key||!['id','pgn','white','black','opening'].every(field=>text(game[field]))||typeof game.url!=='string'||!/^https:\/\/(?:www\.)?chess\.com\/game\/(?:live|daily)\/\d+\/?$/.test(game.url)||!integer(game.end_time)||!['white','black'].includes(String(game.player_color)))throw Error('Thông tin ván cờ không hợp lệ.')
  }
  const ids=new Set<string>(),counts={brilliant:0,great:0}
  for(const row of value.moves){
    if(!object(row)||typeof row.gameId!=='string'||!Object.hasOwn(value.games,row.gameId)||!integer(row.ply)||Number(row.ply)<1||Number(row.ply)>1000||row.id!==`${row.gameId}:${row.ply}`||ids.has(String(row.id))||!['brilliant','great'].includes(String(row.label))||row.verified!==true)throw Error('Danh sách nước đi không hợp lệ hoặc bị trùng.')
    if(!['depth','verificationDepth','requestedDepth','loss','sacrifice'].every(key=>integer(row[key]))||Number(row.requestedDepth)<1||Number(row.verificationDepth)<Number(row.requestedDepth)||Number(row.depth)<Number(row.requestedDepth)||!['cp_before','cp_after','gap'].every(key=>typeof row[key]==='number'&&Number.isFinite(row[key]))||!(row.mate===null||Number.isSafeInteger(row.mate))||!['san','uci','fen_before','fen_after','explanation'].every(key=>text(row[key]))||!Array.isArray(row.pv)||!row.pv.every(text))throw Error('Bằng chứng phân tích nước đi không hợp lệ.')
    if(row.label==='brilliant'&&(!object(row.acceptance)||!text(row.acceptance.uci)||!integer(row.acceptance.depth)||Number(row.acceptance.depth)<Number(row.requestedDepth)||typeof row.acceptance.cp!=='number'||!Number.isFinite(row.acceptance.cp)))throw Error('Nước Brilliant thiếu bằng chứng xác minh nhánh nhận quân.')
    if(row.variations!==undefined){
      if(!Array.isArray(row.variations))throw Error('Danh sách biến Stockfish không hợp lệ.')
      const seen=new Set<string>()
      for(const line of row.variations){
        if(!object(line)||!['played','acceptance','alternative'].includes(String(line.id))||seen.has(String(line.id))||!text(line.title)||line.rootFen!==(line.id==='acceptance'?row.fen_after:row.fen_before)||!Array.isArray(line.moves)||!line.moves.length||line.moves.length>256||!line.moves.every(move=>typeof move==='string'&&/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move))||!integer(line.depth)||typeof line.cp!=='number'||!Number.isFinite(line.cp)||!(line.mate===null||Number.isSafeInteger(line.mate)))throw Error('Bằng chứng biến Stockfish không hợp lệ.')
        seen.add(String(line.id))
      }
    }
    ids.add(String(row.id));counts[row.label as 'brilliant'|'great']++
  }
  const entry=value as unknown as PublishedCollection
  if(counts.brilliant!==entry.counts.brilliant||counts.great!==entry.counts.great||Object.keys(entry.games).length>entry.coverage.analyzed)throw Error('Số lượng Brilliant/Great không khớp với dữ liệu.')
  return entry
}
export function publishedNotation(row:PublishedMove){const fields=row.fen_before.split(' ');return `${fields[5]}${fields[1]==='w'?'.':'...'}${row.san}`}
export function publishedNeighbors(rows:PublishedMove[],id:string){
  const index=rows.findIndex(row=>row.id===id)
  return index<0?null:{currentId:id,position:index+1,total:rows.length,previous:rows[index-1]||null,next:rows[index+1]||null}
}
export type PublishedNavigation=NonNullable<ReturnType<typeof publishedNeighbors>>&{gameUrl:string;filtered:boolean;go:(direction:-1|1)=>void}
export function replayPublished(collection:PublishedCollection,row:PublishedMove){
  const game=collection.games[row.gameId],parsed=parsePgn(game.pgn),current=parsed.frames[row.ply],previous=parsed.frames[row.ply-1]
  // Match all replay evidence before placing an imported label on the board.
  if(!current||!previous||current.uci!==row.uci||current.san!==row.san||previous.fen!==row.fen_before||current.fen!==row.fen_after||game[previous.fen.split(' ')[1]==='w'?'white':'black'].toLowerCase()!==collection.username.toLowerCase())throw Error('Nước trong kết quả không khớp với PGN gốc; chưa mở vị trí này.')
  const results:Record<number,WebAnalysis>={}
  for(const move of collection.moves)if(move.gameId===row.gameId)results[move.ply]={...move,engine:collection.engine,limits:null}
  return {game,parsed,ply:row.ply,results}
}
export type PublishedReplay=ReturnType<typeof replayPublished>
