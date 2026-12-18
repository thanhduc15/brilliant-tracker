import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import path from 'node:path'
import assert from 'node:assert/strict'
import {Chess} from 'chess.js'

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../public-web/collections')
const entries=JSON.parse(await readFile(path.join(root,'index.json'),'utf8'))
for(const entry of entries){
  assert.match(entry.id,/^[a-z0-9_-]{1,25}$/)
  const data=JSON.parse(await readFile(path.join(root,entry.id+'.json'),'utf8')),byGame=new Map(),counts={brilliant:0,great:0},ids=new Set()
  assert.equal(data.id,entry.id);assert.equal(data.schemaVersion,1);assert.equal(data.independentEstimates,true)
  for(const row of data.moves){
    assert.ok(!ids.has(row.id));ids.add(row.id)
    assert.ok(Object.hasOwn(counts,row.label));counts[row.label]++
    assert.equal(row.verified,true);assert.ok(row.verificationDepth>=row.requestedDepth)
    if(!byGame.has(row.gameId))byGame.set(row.gameId,new Map())
    byGame.get(row.gameId).set(row.ply,row)
  }
  for(const [id,selected] of byGame){
    const game=data.games[id],board=new Chess();board.loadPgn(game.pgn)
    const history=board.history({verbose:true});let found=0
    for(let i=0;i<history.length;i++){
      const row=selected.get(i+1);if(!row)continue
      const move=history[i]
      assert.equal(move.san,row.san,`${id}:${i+1} SAN`)
      assert.equal(move.from+move.to+(move.promotion||''),row.uci,`${id}:${i+1} UCI`)
      assert.equal(move.before,row.fen_before,`${id}:${i+1} FEN before`)
      assert.equal(move.after,row.fen_after,`${id}:${i+1} FEN after`)
      assert.equal(game[move.color==='w'?'white':'black'].toLowerCase(),data.username)
      found++
    }
    assert.equal(found,selected.size)
  }
  assert.deepEqual(counts,data.counts);assert.deepEqual(counts,entry.counts)
  console.log(`Verified published collection ${entry.id}: ${data.moves.length} exact replay positions across ${byGame.size} games.`)
}
