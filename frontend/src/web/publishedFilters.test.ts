import {describe,expect,it} from 'vitest'
import {readFileSync} from 'node:fs'
import {defaultFilters,filterPublished,filteredCollection,filtersError,readFilters,writeFilters} from './publishedFilters'
import {validateCollection,type PublishedCollection} from './published'

const original=JSON.parse(readFileSync('public-web/collections/dlok000000.json','utf8')) as PublishedCollection
const sample=original.moves[0],game=original.games[sample.gameId]
const fixture={...original,moves:[
  {...sample,id:'a',gameId:'a',label:'brilliant',sacrifice:500,verificationDepth:20,san:'Nxf7+'},
  {...sample,id:'b',gameId:'b',label:'great',sacrifice:0,verificationDepth:18,san:'Re1',mate:null,cp_after:200},
  {...sample,id:'c',gameId:'c',label:'great',sacrifice:200,verificationDepth:22,san:'Qh7#',mate:1},
],games:{
  a:{...game,id:'a',white:'Đối Thủ',black:original.username,opening:'Phòng thủ Sicilian',eco:'B20',time_class:'blitz',player_color:'black',result:'win',opponent_rating:1400,end_time:Date.parse('2026-12-18T23:59:59Z')/1000},
  b:{...game,id:'b',time_class:'rapid',player_color:'white',result:'loss',opponent_rating:1700,end_time:Date.parse('2026-12-19T00:00:00Z')/1000},
  c:{...game,id:'c',time_class:'blitz',player_color:'white',result:'draw',opponent_rating:null,end_time:Date.parse('2026-12-19T12:00:00Z')/1000},
}} as PublishedCollection
const ids=(patch:Partial<typeof defaultFilters>)=>filterPublished(fixture,{...defaultFilters,...patch}).map(row=>row.id)
describe('combined, shareable published filters',()=>{
  it('combines accent-insensitive multiword search with label, color, time, result, opening and rating',()=>{
    expect(ids({query:'doi thu SICILIAN',label:'brilliant',color:'black',time:'blitz',result:'win',opening:'phong thu',ratingMin:'1400',ratingMax:'1400'})).toEqual(['a'])
    expect(ids({time:'rapid',result:'loss'})).toEqual(['b'])
    expect(ids({ratingMin:'1'})).toEqual(['b','a'])
    expect(ids({ratingMin:'1800'})).toEqual([])
  })
  it('uses inclusive UTC calendar bounds and catches reversed ranges',()=>{
    expect(ids({from:'2026-12-18',to:'2026-12-18'})).toEqual(['a'])
    expect(ids({from:'2026-12-19',to:'2026-12-19'})).toEqual(['c','b'])
    expect(ids({from:'2026-12-20',to:'2026-12-18'})).toEqual([])
    expect(filtersError({...defaultFilters,ratingMin:'2000',ratingMax:'1000'})).toContain('Rating')
    expect(filtersError({...defaultFilters,sacrifice:'-1'})).not.toBe('')
  })
  it('filters measurable move properties and sorts without mutating the collection',()=>{
    expect(ids({motif:'check'})).toEqual(['c','a']);expect(ids({motif:'capture'})).toEqual(['a']);expect(ids({motif:'quiet'})).toEqual(['b'])
    expect(ids({sacrifice:'3',depth:'20'})).toEqual(['a'])
    expect(ids({sort:'sacrifice'})).toEqual(['a','c','b']);expect(ids({sort:'oldest'})).toEqual(['a','b','c']);expect(ids({sort:'depth'})).toEqual(['c','a','b'])
    expect(fixture.moves.map(row=>row.id)).toEqual(['a','b','c'])
  })
  it('roundtrips URL filters, preserves replay links and rejects invalid URL values',()=>{
    const filters={...defaultFilters,query:'Đối thủ',time:'blitz',from:'2026-12-19',sort:'depth'}
    const params=writeFilters(new URLSearchParams('results=dlok000000&move=test'),filters)
    expect(readFilters(params)).toEqual(filters);expect(params.get('move')).toBe('test')
    expect(readFilters(new URLSearchParams('f_label=bad&f_from=2026-02-31&f_depth=NaN&f_ratingMin=-9'))).toEqual(defaultFilters)
    expect([...writeFilters(params,defaultFilters).keys()]).toEqual(['results','move'])
  })
  it('exports only matching moves and required PGNs as a valid replayable collection',()=>{
    const moves=original.moves.filter(row=>row.label==='brilliant').slice(0,3),filtered=filteredCollection(original,moves)
    expect(validateCollection(filtered)).toBe(filtered);expect(filtered.counts).toEqual({brilliant:3,great:0})
    expect(Object.keys(filtered.games).sort()).toEqual([...new Set(moves.map(row=>row.gameId))].sort())
    expect(validateCollection(filteredCollection(original,[])).moves).toEqual([])
  })
})
