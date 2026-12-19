import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {describe,expect,it} from 'vitest'
import {replayPublished,validateCollection,validateEntry,type PublishedCollection} from './published'

const fixture=JSON.parse(readFileSync(resolve('public-web/collections/dlok000000.json'),'utf8')) as PublishedCollection
describe('published native-engine collections',()=>{
  it('loads the complete verified snapshot and preserves native provenance',()=>{
    const data=validateCollection(fixture)
    expect(data.counts).toEqual({brilliant:data.moves.filter(row=>row.label==='brilliant').length,great:data.moves.filter(row=>row.label==='great').length});expect(data.moves.length).toBeGreaterThan(0)
    expect(data.coverage.analyzed+data.coverage.skipped).toBe(data.coverage.games);expect(data.coverage.analyzedMoves).toBeGreaterThanOrEqual(data.moves.length)
    expect(Object.keys(data.games).length).toBe(new Set(data.moves.map(row=>row.gameId)).size)
    const row=data.moves.find(row=>row.label==='brilliant')!,replay=replayPublished(data,row)
    expect(replay.parsed.frames[row.ply].fen).toBe(row.fen_after)
    expect(replay.results[row.ply].engine).toContain('bản cục bộ')
    expect(replay.results[row.ply].limits).toBeNull()
    expect(replay.results[row.ply].requestedDepth).toBeGreaterThanOrEqual(18)
  })
  it('rejects unsupported formats, incorrect counts, unverified labels and unsafe links',()=>{
    expect(()=>validateEntry({...fixture,id:'../other'})).toThrow()
    expect(()=>validateCollection({...fixture,schemaVersion:2})).toThrow()
    expect(()=>validateCollection({...fixture,counts:{brilliant:0,great:0}})).toThrow('Số lượng')
    expect(()=>validateCollection({...fixture,moves:[{...fixture.moves[0],verified:false},...fixture.moves.slice(1)]})).toThrow()
    const id=fixture.moves[0].gameId
    expect(()=>validateCollection({...fixture,games:{...fixture.games,[id]:{...fixture.games[id],url:'javascript:alert(1)'}}})).toThrow('ván cờ')
  })
  it('refuses to show an imported label at a different position or for the wrong player',()=>{
    const row=fixture.moves[0]
    expect(()=>replayPublished(fixture,{...row,uci:'e2e4'})).toThrow('không khớp')
    expect(()=>replayPublished({...fixture,username:'another-player'},row)).toThrow('không khớp')
  })
})
