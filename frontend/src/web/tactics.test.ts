import {describe,expect,it} from 'vitest'
import {Chess} from 'chess.js'
import {readFileSync} from 'node:fs'
import {initialTacticalFact,positionMotifs,tacticalExplanation} from './tactics'
import {analysisArrows,analysisVariations,prepareVariation,variationPreview} from './explain'
import type {PublishedCollection} from './published'

const data=JSON.parse(readFileSync('public-web/collections/dlok000000.json','utf8')) as PublishedCollection
describe('plain-language tactics from legal board geometry',()=>{
  it('chooses visible source-position purple highlights for all four shared examples',()=>{
    for(const [id,title] of [['3b0cf2ef34dfe1288dbb85a4:25','Tấn công kép'],['96bffc1604ea2264bd376b36:19','Ghim vào vua'],['ae0d4fc60497a14d09937e6a:31','Tấn công kép'],['807584a2bd99f1f63b96ae7e:65','Chiếu mở']]){
      const row=data.moves.find(row=>row.id===id)!,fact=initialTacticalFact(row)!,board=new Chess(row.fen_after),own=row.fen_before.split(' ')[1]
      expect(fact.title).toBe(title);expect(fact.arrows.length).toBeGreaterThan(0)
      for(const arrow of fact.arrows){expect(board.get(arrow.from as never)?.color).toBe(own);expect(board.get(arrow.to as never)?.color).not.toBe(own)}
    }
  })
  it('does not draw future-branch tactics on an unrelated source board',()=>{
    const row=data.moves.find(row=>row.id==='f1a0506646308cd161963a4b:36')!
    expect(initialTacticalFact(row)).toBeNull()
    expect(initialTacticalFact({fen_before:'invalid',uci:'e2e4'})).toBeNull()
  })
  it('identifies a genuine knight fork without claiming material is necessarily won',()=>{
    const fork=positionMotifs('7k/1r1q4/8/8/4N3/8/8/7K w - - 0 1','e4c5').find(fact=>fact.id==='fork')!
    expect(fork.text).toContain('xe ở b7');expect(fork.text).toContain('hậu ở d7');expect(fork.text).toContain('còn tùy')
    expect(fork.arrows.map(a=>a.to).sort()).toEqual(['b7','d7'])
    expect(positionMotifs('7k/1r6/8/8/4N3/8/8/7K w - - 0 1','e4c5').some(fact=>fact.id==='fork')).toBe(false)
  })
  it('distinguishes an absolute pin, blocked lines and discovered check',()=>{
    expect(positionMotifs('4k3/4r3/8/8/8/8/8/R6K w - - 0 1','a1e1').find(fact=>fact.id==='pin')?.text).toContain('xe ở e7')
    expect(positionMotifs('4k3/4r3/8/8/8/4P3/8/R6K w - - 0 1','a1e1').some(fact=>fact.id==='pin')).toBe(false)
    const discovered=positionMotifs('4k3/8/8/8/8/8/4B3/4R2K w - - 0 1','e2d3').find(fact=>fact.id==='discovered')!
    expect(discovered.title).toBe('Chiếu mở');expect(discovered.arrows[0]).toMatchObject({from:'e1',to:'e8',kind:'tactic'})
  })
  it('handles promotion, en passant, illegal input and quiet moves',()=>{
    expect(positionMotifs('7k/P7/8/8/8/8/8/7K w - - 0 1','a7a8q').some(fact=>fact.id==='promotion')).toBe(true)
    expect(positionMotifs('7k/8/8/3pP3/8/8/8/7K w - d6 0 1','e5d6').find(fact=>fact.id==='capture')?.text).toContain('qua đường')
    expect(positionMotifs('invalid','e2e4')).toEqual([])
    expect(positionMotifs(new Chess().fen(),'g1f3')).toEqual([])
  })
  it('uses real acceptance evidence and limits tactical highlights to their exact position',()=>{
    const saved=data.moves.find(row=>row.id==='f1a0506646308cd161963a4b:36')!,row={...saved,engine:data.engine,limits:null},lines=analysisVariations(row).lines
    const explanation=tacticalExplanation(row,lines),idea=explanation.ideas.find(idea=>idea.id==='acceptance-capture')!
    expect(explanation.summary).toContain('Qxe5');expect(idea.text).toContain('bắt xe');expect(idea.index).toBe(2)
    const preview=variationPreview(row,idea.line,2);preview.highlights={index:2,arrows:[{from:'e5',to:'e4',kind:'tactic',label:'test'}]}
    expect(analysisArrows(row,preview)).toEqual(preview.highlights.arrows)
    expect(analysisArrows(row,{...preview,index:3}).every(arrow=>arrow.kind!=='tactic')).toBe(true)
  })
  it('checks every published move for valid tactical targets and readable explanations',()=>{
    for(const saved of data.moves){
      const row={...saved,engine:data.engine,limits:null},after=new Chess(row.fen_after),own=row.fen_before.split(' ')[1] as 'w'|'b'
      for(const fact of positionMotifs(row.fen_before,row.uci))for(const arrow of fact.arrows){
        expect(after.get(arrow.from as never)?.color).toBe(own)
        expect(after.get(arrow.to as never)?.color).not.toBe(own)
        if(fact.id!=='pin')expect(after.attackers(arrow.to as never,own)).toContain(arrow.from)
      }
      const lines=(row.variations||[]).map(line=>prepareVariation({...line,moves:line.moves.slice(0,2)},row)),explanation=tacticalExplanation(row,lines)
      expect(explanation.summary.length).toBeGreaterThan(50)
      expect(JSON.stringify(explanation)).not.toMatch(/NaN|undefined|Infinity/)
      if(new Chess(row.fen_before).moves().length===1)expect(explanation.summary).toContain('nước bắt buộc')
    }
  },120000)
})
