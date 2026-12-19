import {publishedNotation,type PublishedCollection,type PublishedMove} from './published'

export const defaultFilters={query:'',label:'',color:'',time:'',result:'',opening:'',from:'',to:'',ratingMin:'',ratingMax:'',sacrifice:'',depth:'',motif:'',sort:'newest'}
export type PublishedFilters=typeof defaultFilters
export const filterKeys=Object.keys(defaultFilters) as Array<keyof PublishedFilters>
export const normalizeSearch=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/Đ/g,'D').toLowerCase()
const dateValid=(value:string)=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value
export function readFilters(params:URLSearchParams):PublishedFilters{
  const result={...defaultFilters}
  for(const key of filterKeys)result[key]=(params.get('f_'+key)||defaultFilters[key]).slice(0,200)
  for(const [key,allowed] of Object.entries({label:['','brilliant','great'],color:['','white','black'],result:['','win','draw','loss','unknown'],sort:['newest','oldest','sacrifice','depth'],motif:['','sacrifice','check','mate','capture','quiet']}))if(!allowed.includes(result[key as keyof PublishedFilters]))result[key as keyof PublishedFilters]=defaultFilters[key as keyof PublishedFilters]
  for(const key of ['from','to'] as const)if(result[key]&&!dateValid(result[key]))result[key]=''
  for(const key of ['ratingMin','ratingMax','sacrifice','depth'] as const)if(result[key]&&(!/^\d+(\.\d+)?$/.test(result[key])||Number(result[key])>10000))result[key]=''
  return result
}
export function writeFilters(params:URLSearchParams,filters:PublishedFilters){
  const next=new URLSearchParams(params)
  for(const key of filterKeys){if(filters[key]!==defaultFilters[key])next.set('f_'+key,filters[key]);else next.delete('f_'+key)}
  return next
}
export function filtersError(filters:PublishedFilters){
  for(const key of ['from','to'] as const)if(filters[key]&&!dateValid(filters[key]))return 'Ngày lọc không hợp lệ.'
  for(const key of ['ratingMin','ratingMax','sacrifice','depth'] as const)if(filters[key]&&(!Number.isFinite(Number(filters[key]))||Number(filters[key])<0||Number(filters[key])>10000))return 'Giới hạn số phải nằm trong khoảng từ 0 đến 10.000.'
  if(filters.from&&filters.to&&filters.from>filters.to)return 'Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.'
  if(filters.ratingMin&&filters.ratingMax&&Number(filters.ratingMin)>Number(filters.ratingMax))return 'Rating thấp nhất phải nhỏ hơn hoặc bằng rating cao nhất.'
  return ''
}
export function filterPublished(collection:PublishedCollection,filters:PublishedFilters):PublishedMove[]{
  if(filtersError(filters))return []
  const words=normalizeSearch(filters.query).trim().split(/\s+/).filter(Boolean),opening=normalizeSearch(filters.opening).trim(),from=filters.from?Date.parse(filters.from+'T00:00:00Z')/1000:0,to=filters.to?Date.parse(filters.to+'T00:00:00Z')/1000+86399:Infinity
  const rows=collection.moves.filter(row=>{
    const game=collection.games[row.gameId],search=normalizeSearch(`${publishedNotation(row)} ${row.san} ${row.ply} ${game.white} ${game.black} ${game.opening} ${game.eco} ${new Date(game.end_time*1000).toLocaleDateString('vi-VN')} ${new Date(game.end_time*1000).toISOString().slice(0,10)}`)
    if(filters.label&&row.label!==filters.label||filters.color&&game.player_color!==filters.color||filters.time&&game.time_class!==filters.time||filters.result&&(game.result||'unknown')!==filters.result)return false
    if(game.end_time<from||game.end_time>to||!words.every(word=>search.includes(word))||opening&&!normalizeSearch(game.opening+' '+game.eco).includes(opening))return false
    if(filters.ratingMin&&(game.opponent_rating==null||game.opponent_rating<Number(filters.ratingMin))||filters.ratingMax&&(game.opponent_rating==null||game.opponent_rating>Number(filters.ratingMax)))return false
    if(row.sacrifice<Number(filters.sacrifice||0)*100||row.verificationDepth<Number(filters.depth||0))return false
    if(filters.motif==='sacrifice'&&row.sacrifice<=0||filters.motif==='check'&&!/[+#]/.test(row.san)||filters.motif==='mate'&&row.mate===null&&Math.abs(row.cp_after)<90000||filters.motif==='capture'&&!row.san.includes('x')||filters.motif==='quiet'&&/[x+#=]/.test(row.san))return false
    return true
  })
  return rows.sort((a,b)=>{
    const recent=collection.games[b.gameId].end_time-collection.games[a.gameId].end_time
    return (filters.sort==='oldest'?-recent:filters.sort==='sacrifice'?b.sacrifice-a.sacrifice:filters.sort==='depth'?b.verificationDepth-a.verificationDepth:recent)||recent*(filters.sort==='oldest'?-1:1)||a.ply-b.ply
  })
}
export function filteredCollection(collection:PublishedCollection,moves:PublishedMove[]):PublishedCollection{
  return {...collection,counts:{brilliant:moves.filter(row=>row.label==='brilliant').length,great:moves.filter(row=>row.label==='great').length},moves,games:Object.fromEntries([...new Set(moves.map(row=>row.gameId))].map(id=>[id,collection.games[id]]))}
}
