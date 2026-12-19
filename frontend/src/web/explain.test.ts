import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {describe,expect,it} from 'vitest'
import {analysisArrows,analysisVariations,evaluationText,explainMove,prepareVariation,variationPreview} from './explain'
import {replayPublished,type PublishedCollection} from './published'

const data=JSON.parse(readFileSync(resolve('public-web/collections/dlok000000.json'),'utf8')) as PublishedCollection
const brilliant=data.moves.find(row=>row.id==='f1a0506646308cd161963a4b:36')!,great=data.moves.find(row=>row.label==='great'&&row.variations?.some(line=>line.id==='alternative'))!
const brilliantRow=replayPublished(data,brilliant).results[brilliant.ply],greatRow=replayPublished(data,great).results[great.ply]
describe('evidence-based explanations and isolated Stockfish branches',()=>{
  it('explains the actual material offer and acceptance compensation',()=>{
    const explanation=explainMove(brilliantRow),all=explanation.points.join(' ')
    expect(explanation.headline).toContain('Rxc5');expect(all).toContain('bắt xe ở c5');expect(all).toContain('1,80 tốt')
    expect(all).toContain('+6,65 tốt');expect(all).toContain('18');expect(all).toContain('Qxe5');expect(all).toContain('bắt xe ở e5')
  })
  it('compares Great with the saved second option without treating mate scores as material',()=>{
    const explanation=explainMove(greatRow).points.join(' '),other=analysisVariations(greatRow).lines.find(line=>line.id==='alternative')!
    expect(explanation).toContain(other.frames[1].san);expect(explanation).toContain(evaluationText(other.cp,other.mate))
    const mate={...greatRow,cp_before:99999,cp_after:99999,mate:1,gap:100524,variations:undefined}
    expect(explainMove(mate).points.join(' ')).toContain('chiếu hết sau 1 nước')
    expect(explainMove(mate).points.join(' ')).not.toContain('1005,24 tốt')
  })
  it('keeps branch frames separate from the original PGN and arrows follow the next legal move',()=>{
    const replay=replayPublished(data,brilliant),snapshot=JSON.stringify(replay.parsed.frames),lines=analysisVariations(brilliantRow).lines,acceptance=lines.find(line=>line.id==='acceptance')!
    const start=variationPreview(brilliantRow,acceptance,0),after=variationPreview(brilliantRow,acceptance,1)
    expect(start.line.frames[0].fen).toBe(brilliantRow.fen_after);expect(after.line.frames[1].san).toBe('dxc5')
    expect(analysisArrows(brilliantRow,start)[0]).toMatchObject({from:'d4',to:'c5',kind:'sacrifice'})
    expect(analysisArrows(brilliantRow,after)[0]).toMatchObject({from:'f6',to:'e5'})
    expect(JSON.stringify(replay.parsed.frames)).toBe(snapshot)
  })
  it('retains the main line for older exports and rejects illegal or mismatched variations',()=>{
    const legacy={...brilliantRow,variations:undefined},prepared=analysisVariations(legacy)
    expect(prepared.lines).toHaveLength(1);expect(prepared.lines[0].frames[1].fen).toBe(legacy.fen_after)
    const line=brilliantRow.variations![0]
    expect(()=>prepareVariation({...line,moves:['a1a8']},brilliantRow)).toThrow()
    expect(()=>prepareVariation({...line,rootFen:brilliantRow.fen_after},brilliantRow)).toThrow('Gốc biến')
    expect(analysisVariations({...brilliantRow,variations:[{...line,moves:['a1a8']}]}).errors).toHaveLength(1)
  })
  it('does not describe a shallow candidate as verified',()=>{
    const row={...brilliantRow,verified:false,label:'candidate_brilliant',verificationDepth:12}
    expect(explainMove(row).points.join(' ')).toContain('vẫn là ứng viên')
  })
  it('identifies forced moves instead of inventing a missing second option',()=>{
    const forced=data.moves.filter(row=>!row.variations?.some(line=>line.id==='alternative'))
    expect(forced.length).toBeGreaterThan(0)
    for(const row of forced){const analysis=replayPublished(data,row).results[row.ply];expect(explainMove(analysis).points.join(' ')).toContain('Đây là nước bắt buộc')}
  })
})
