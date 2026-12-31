const fs=require('node:fs'),path=require('node:path'),exec=require('node:child_process').execFileSync
process.chdir(__dirname)
const read=f=>fs.readFileSync(f,'utf8'),write=(p,s)=>fs.writeFileSync(p,s,'utf8')
const local=`function persist(){
  try{localStorage.setItem(storeKey,JSON.stringify(data()));return true}catch{return false}
 }
 try{hydrate(JSON.parse(localStorage.getItem(storeKey)))}catch{}`
const embedded=`function persist(){
  if(!window.openai?.setWidgetState)return false
  const snapshot={modelContent:{model:names[slot],dust,wearEnabled},privateContent:data()}
  if(new TextEncoder().encode(JSON.stringify(snapshot)).length>=16384)return false
  window.openai.setWidgetState(snapshot).catch(()=>{})
  return true
 }
 hydrate(window.openai?.widgetState?.privateContent)
 window.addEventListener('openai:set_globals',e=>{
  const next=e.detail?.globals?.widgetState?.privateContent
  if(next&&JSON.stringify(data())!==JSON.stringify(next)){hydrate(next);load(slot)}
 })`
const dev=process.argv.includes('--debug')
function build(inline){
 const js=read('app.mjs').replace('// STORAGE',inline?embedded:local).replace('// TEST_HOOK',dev?'window.proofWorld=world;window.inspectGame=()=>({id,slot,room,plans,coil:{visible:world.inside.springSet.visible,length:world.inside.springSet.scale.x,block:world.inside.modules[0].visible},visual:world.visual,hits:world.tape.filter(f=>f.illustration.contact===2).map(f=>[f.illustration.index,f.illustration.momentum,f.illustration.weight,f.illustration.pressed,f.motion.impact,f.motion.speed]),boards:world.tape.flatMap(f=>f.illustration.boardHit?[{...f.illustration.boardHit,wear:f.illustration.damage[f.illustration.boardHit.index]}]:[]),contacts:world.tape.filter(f=>f.contact>=7).length,focus,wearEnabled,view:{mode:world.mode,position:world.camera.position.toArray(),rotation:world.camera.quaternion.toArray(),span:world.camera.right*2},dust,slow,ammo,kind,running,count,loading,at,review,playing,pose:world.state,total:total(),peakAt,tape:world.tape.map(f=>[f.motion])})':'')
 write('entry.mjs',js)
 const args=['entry.mjs','--bundle','--charset=utf8','--target=chrome119','--outfile=compiled.js','--format='+(inline?'esm':'iife')]
 if(inline)args.push('--external:three','--external:@dimforge/rapier3d-compat')
 else if(!dev)args.push('--minify')
 exec(path.resolve('../build/esbuild.exe'),args,{windowsHide:true})
 const code=read('compiled.js').replaceAll('from "three"','from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js"').replaceAll('from "@dimforge/rapier3d-compat"','from "https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@0.17.3/rapier.es.js"').replace(/<\/script/gi,'<\\/script')
 let css=read('style.css')
 if(inline)css=css.replace('min-height:100dvh','min-height:0').replaceAll('43dvh','44cqw').replaceAll('34dvh','30cqw').replaceAll('9dvh','8cqw')
  // The embedded frame grows to its content, so its height cannot identify a phone.
  .replace('@media(max-height:540px)','@media(max-width:957px)').replace('max(230px,100svh - 52px)','clamp(230px,39cqw,350px)')
 const doc=read('index.html').replace('/*CSS*/',()=>css).replace('/*JS*/',()=>code)
 return doc
}
const html='<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>样枪试制室　拆装工作台</title><style>body{margin:0;background:#1d2324}</style></head><body>'+build(false).replace('type="module"','')+'<!-- Three.js '+read('../node_modules/three/LICENSE')+'\nRapier 3D by Dimforge\n'+read('../build/Apache.txt')+'--></body></html>'
write(dev?'debug.html':'../../outputs/样枪试制室-斯登与M3.html',html)
if(process.argv[2]&&!dev)write(process.argv[2],build(true))
