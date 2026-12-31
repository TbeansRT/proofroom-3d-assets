// Apache-2.0 Rapier JS 0.17.3. Pair the generated bindgen JS with its OWN
// wasm, not the stock optimizer's aliases for another binary layout.
const fs=require('node:fs'),path=require('node:path')
const {execFileSync}=require('node:child_process')
const stock=path.resolve(__dirname,'../../node_modules/@dimforge/rapier3d-compat')
const native=path.resolve(__dirname,'../../mech-native')
const dir=path.join(native,'bindings')
const code=fs.readFileSync(path.join(native,'raw/rapier_wasm3d_bg.wasm'))
const sources=JSON.parse(fs.readFileSync(path.join(stock,'rapier.es.js.map')))
const files=new Map()
for(const [i,p] of sources.sources.entries()){
  const name=p.replace(/^\.\.\/gen3d\/gen3d\//,'')
  if(!/^(?:(?:geometry|dynamics|pipeline|control)\/)?\w+\.ts$/.test(name))continue
  files.set(name,sources.sourcesContent[i])
}
for(const group of ['geometry','dynamics','pipeline','control']){
  const index=fs.readFileSync(path.join(stock,group,'index.d.ts'),'utf8')
  files.set(group+'/index.ts',index.split('\n').filter(line=>files.has(group+'/'+line.match(/\.\/(\w+)/)?.[1]+'.ts')).join('\n'))
}
files.set('rapier.ts',fs.readFileSync(path.join(stock,'rapier.d.ts'),'utf8'))
files.set('raw.ts','export * from "./wasm.js"')
files.set('init.ts',`import initWasm from './wasm.js'
export async function init(){
  const bytes=Uint8Array.from(atob("${code.toString('base64')}"),c=>c.charCodeAt(0))
  await initWasm({module_or_path:bytes})
}`)
// Always use the inline module, including offline file:// launches.
files.set('wasm.js',fs.readFileSync(path.join(native,'raw/rapier_wasm3d.js'),'utf8')
  .replace("module_or_path = new URL('rapier_wasm3d_bg.wasm', import.meta.url);","throw Error('缺少内嵌物理内核');"))
for(const [name,text] of files){
  const file=path.join(dir,name)
  fs.mkdirSync(path.dirname(file),{recursive:true})
  fs.writeFileSync(file,text)
}
const target=path.join(__dirname,'solver.mjs')
const js=execFileSync(path.resolve(__dirname,'../../build/esbuild.exe'),['rapier.ts','--bundle','--target=es2022','--minify','--format=esm','--legal-comments=none'],{cwd:dir,windowsHide:true,maxBuffer:10e6})
fs.writeFileSync(target,'/*! Rapier JS 0.17.3 / Dimforge / Apache-2.0. Rebuilt with deterministic WASM and work meters. See native/build.ps1. */\n'+js)
console.log(target,code.length)
