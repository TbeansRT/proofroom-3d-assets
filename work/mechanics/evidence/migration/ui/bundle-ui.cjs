// Bundle in our evidence folder, never calls the shared builder or rewrites its outputs.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),{gzipSync}=require('node:zlib'),{createHash}=require('node:crypto')
const mech=path.resolve(__dirname,'../../..'),studio=path.join(mech,'studio')
const sha=source=>createHash('sha256').update(source).digest('hex')
const raw=s=>s.replace(/<\/script/gi,'<\\/script')
const read=f=>fs.readFileSync(path.join(studio,f),'utf8')
function build(f){
  const args=[f,'--bundle','--format=iife','--target=chrome116','--charset=utf8','--define:__DEV__=false','--legal-comments=none','--minify']
  let input
  if(process.argv.includes('--diagnose')&&f==='runtime.mjs'){
    const audit=fs.mkdtempSync(path.join(__dirname,'projection-'))
    const view=read('view.mjs').replace('return {setLab,cameraState',`window.projectionCheck=()=>{
      draw()
      return {pixels:canvas.toDataURL(),state:cameraState(),projection:camera.projectionMatrix.toArray(),world:camera.matrixWorld.toArray(),
        objects:[...objects].map(([id,m])=>[id,m.matrixWorld.toArray(),m.castShadow,m.visible,m.userData.materials.map(a=>[a.opacity,a.transparent,a.depthWrite,a.visible])]),
        textures:Object.keys(textures).map(k=>[k,textures[k].image?.width])}
    }
    return {setLab,cameraState`)
    fs.writeFileSync(path.join(audit,'view.mjs'),view)
    input=read(f).replace('./view.mjs','../evidence/migration/ui/'+path.basename(audit)+'/view.mjs')
    args[0]='--sourcefile='+f
  }
  return cp.execFileSync(path.join(mech,'../build/esbuild.exe'),args,{input,cwd:studio,encoding:'utf8',windowsHide:true,maxBuffer:32e6})
}
const source=file=>fs.readFileSync(path.join(mech,file))
const assetFiles=process.argv.slice(2).filter(x=>!x.startsWith('--')).map(id=>'migration/blueprints/'+id+'.json')
const inputs=['native/solver.mjs','engine.mjs','migration/loadout.mjs','migration/blueprints/C049.json','migration/raw/C049-adjusted.json','migration/catalog/C049.json','studio/runtime.mjs','studio/worker.mjs','studio/panel.mjs','studio/style.css','studio/view.mjs','studio/session.mjs']
const snapshot=()=>Object.fromEntries(inputs.map(name=>[name,sha(source(name))]))
inputs.push('studio/cache.mjs',...assetFiles)
for(const folder of ['', 'studio/'])for(const name of fs.readdirSync(path.join(mech,folder))){
  if(name.endsWith('.mjs')&&!inputs.includes(folder+name))inputs.push(folder+name)
}
const before=snapshot()
const catalog=[]
function include(bytes){
  const d=JSON.parse(bytes)
  catalog.push({id:d.id,name:d.name,count:d.parts.filter(p=>p.mount).length,hash:sha(bytes),data:gzipSync(bytes,{level:7}).toString('base64')})
}
const plain=source('migration/blueprints/C049.json')
if(assetFiles.length){
  for(const file of assetFiles)include(source(file))
}else if(process.argv.includes('--bare')){
  include(plain)
  const d=JSON.parse(source('migration/blueprints/C049-adjusted.json'))
  include(Buffer.from(JSON.stringify({...d,id:'empty',name:'无台架界面核对'})))
}else if(process.argv.includes('--twins')){
  include(plain)
  include(Buffer.from(JSON.stringify({...JSON.parse(plain),id:'slotB',name:'第二存档测试副本'})))
}else if(process.argv.includes('--pads')){
  const d=JSON.parse(plain)
  d.fixture.pads=['joint-A4-B7','joint-B6-B7']
  include(Buffer.from(JSON.stringify(d)))
}else if(process.argv.includes('--bench')){
  const {bench}=require('../../../migration/loadout.mjs')
  const d=bench(JSON.parse(plain),JSON.parse(source('migration/raw/C049-adjusted.json')),JSON.parse(source('migration/catalog/C049.json')))
  include(Buffer.from(JSON.stringify(d)))
  // A second identifier for the same test asset checks per-model storage
  // boundaries before a second title exists. Never a release catalog entry.
  if(process.argv.includes('--slots'))include(Buffer.from(JSON.stringify({...d,id:'slotB',name:'第二存档测试副本'})))
}else include(plain)
const page=read('index.html').replace('/*STYLES*/',()=>read('style.css'))
const worker=build('worker.mjs')
const physics='self.studioBuild="'+sha(worker)+'";\n'+worker
const html=page.replace('<script>/*ENTRY*/</script>',()=>'<script id="catalog" type="application/json">'+raw(JSON.stringify(catalog))+'</script>\n<script id="physics" type="text/plain">'+raw(physics)+'</script>\n<script>'+raw(build('runtime.mjs'))+'</script>')+
  '\n<!-- Three.js\n'+read('../../node_modules/three/LICENSE')+'\nRapier 3D by Dimforge\n'+read('../../build/Apache.txt')+'-->\n'
const file=path.join(__dirname,'private-'+sha(html).slice(0,12)+'.html')
fs.writeFileSync(file,html)
const after=snapshot()
fs.writeFileSync(file+'.json',JSON.stringify({file,hash:sha(html),before,after,catalog:catalog.map(({data,...m})=>m)},null,2))
require('node:assert/strict').deepEqual(before,after)
console.log(file)
