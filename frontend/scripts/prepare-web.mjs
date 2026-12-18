import {mkdir,copyFile,writeFile,access} from 'node:fs/promises'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
const target=path.join(root,'public-web','engine')
await mkdir(target,{recursive:true})
for(const file of ['stockfish-19-lite-single.js','stockfish-19-lite-single.wasm'])await copyFile(path.join(root,'node_modules','stockfish','bin',file),path.join(target,file))
await copyFile(path.join(root,'node_modules','stockfish','Copying.txt'),path.join(target,'COPYING.txt'))
const source='https://codeload.github.com/nmrugg/stockfish.js/tar.gz/6ab3d63f7fe06d609b113f1caff2eac039542843'
const archive=path.join(target,'corresponding-source.tar.gz')
try{await access(archive)}catch{
  const local=path.join(root,'..','.git','stockfish19-source.tar.gz')
  try{await copyFile(local,archive)}catch{const response=await fetch(source);if(!response.ok)throw Error(`Source download failed: ${response.status}`);await writeFile(archive,new Uint8Array(await response.arrayBuffer()))}
}
await writeFile(path.join(target,'SOURCE.txt'),`Stockfish.js 19.0.2 / Stockfish 19 Lite single-threaded\nGPL-3.0; copyright upstream Stockfish contributors and Nathan Rugg.\nUnmodified engine binaries are copied from npm stockfish@19.0.2.\nCorresponding source is provided in corresponding-source.tar.gz.\nUpstream commit: 6ab3d63f7fe06d609b113f1caff2eac039542843\nBuild: ./build.js --single-threaded --lite -f (see upstream README)\nUpstream: https://github.com/nmrugg/stockfish.js/tree/6ab3d63f7fe06d609b113f1caff2eac039542843\nSource URL: ${source}\n`)
console.log('Prepared Stockfish 19 Lite, GPL license and corresponding source for the public web build.')
