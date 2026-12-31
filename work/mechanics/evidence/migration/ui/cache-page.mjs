// Offline browser-only cache experiment. Every byte originates from this page
// inside a fresh Playwright profile. No app cache or imported binary is used.
import {captureJS,cold} from './cache-state.mjs'
import {createLab,restoreLab} from '../../../engine.mjs'
import {releaseInputs,restoreSession,createTape,capture,saveLocal,loadLocal} from '../../../studio/session.mjs'
const request=o=>new Promise((resolve,reject)=>{
  o.onerror=()=>reject(o.error)
  o.onsuccess=()=>resolve(o.result)
})
const open=indexedDB.open('private-qa',1)
open.onupgradeneeded=()=>open.result.createObjectStore('snap')
const db=await request(open)
const read=key=>request(db.transaction('snap').objectStore('snap').get(key))
function put(key,value){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('snap','readwrite')
    tx.oncomplete=()=>resolve()
    tx.onabort=()=>reject(tx.error)
    tx.objectStore('snap').put(value,key)
  })
}
const json=o=>JSON.stringify(o)
const utf8=s=>new TextEncoder().encode(s)
const digest=async bytes=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(v=>v.toString(16).padStart(2,'0')).join('')
const same=(a,b)=>Object.is(a,b)||!!(a&&b&&typeof a==='object'&&typeof b==='object'&&
  Object.keys(a).length===Object.keys(b).length && Object.keys(a).every(k=>Object.hasOwn(b,k)&&same(a[k],b[k])))
const check=(ok,name)=>{if(!ok)throw Error(name)}
const zipped=async b=>(await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()).byteLength
const raw=Uint8Array.from(atob(document.querySelector('#archive').textContent),c=>c.charCodeAt(0))
const entry=await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).json()
const {design,dt,log}=entry.save,hash=entry.hash
const env=document.querySelector('#archive').dataset.build
const observations=lab=>({frame:lab.snapshot(),parts:[...lab.bodies.keys()].map(id=>lab.inspect(id)),save:lab.save({design:false})})
async function save(){
  const stats={before:await navigator.storage.estimate(),rows:[]}
  try{localStorage.setItem('test','x'.repeat(5*1024*1024))}catch(e){stats.limit=e.name}
  localStorage.removeItem('test')
  const lab=await createLab(design,{dt}),tape=createTape(lab),frames=[]
  for(let t=0;t<=151;t++){
    if(t){for(const r of log)if(r.tick===lab.tick)lab.command(r.cmd);lab.step()}
    frames.push(tape.push(lab.snapshot()))
    if(t<4)continue
    if(t===4||t===151){
      const key=String(t),start=performance.now()
      const bytes=lab.world.takeSnapshot(),js=captureJS(lab),state=capture(lab,tape,{hash,selected:design.selected})
      const row={t,native:bytes.length,ms:performance.now()-start}
      const sha=await digest(bytes)
      const clock=performance.now()
      await put(key,{bytes,js,sha,env,frames})
      row.putMs=performance.now()-clock
      const serialized=utf8(json(frames))
      row.trail=serialized.length;row.zippedHistory=await zipped(serialized)
      row.nativeZip=await zipped(bytes)
      row.ledger=utf8(json(state)).length
      await put('ledger'+key,state)
      if(t===151)saveLocal(state)
      stats.rows.push(row)
    }
  }
  lab.dispose()
  stats.after=await navigator.storage.estimate()
  return stats
}
async function restore(t){
  const key=String(t)
  const original=t===151?loadLocal(design.id):await read('ledger'+key)
  const start=performance.now()
  const {bytes,sha,env:tag,js,frames}=await read(key)
  const readMs=performance.now()-start
  check(env===tag&&await digest(bytes)===sha,'key or bytes mismatch')
  const a=performance.now()
  const lab=await cold(design,dt,bytes,js)
  const coldMs=performance.now()-a
  check(json(lab.snapshot())===json(original.save.checkpoint),'checkpoint changed')
  const tape=createTape(lab)
  for(const f of frames)tape.push(f)
  releaseInputs(lab)
  const cached=performance.now()-start
  const replayStart=performance.now()
  const baseline=await restoreSession(original,{design,hash,restoreLab})
  const replayMs=performance.now()-replayStart
  let valid=0
  for(let i=0;i<=t;i++)if(same(tape.at(i),baseline.tape.at(i)))valid++
  check(valid===t+1&&same(tape.info(),baseline.tape.info()),'coherent history')
  const rows=[]
  for(let k=0;k<=5;k++){
    if(k){lab.step();baseline.lab.step()}
    const a=observations(lab),b=observations(baseline.lab)
    rows.push({tick:t+k,contacts:a.frame.contacts.length,frame:same(a.frame,b.frame),parts:same(a.parts,b.parts),save:same(a.save,b.save)})
  }
  lab.dispose();baseline.lab.dispose()
  const corrupt=bytes.slice();corrupt[1]^=1
  check((await digest(corrupt))!==sha,'corrupt byte detected before native call')
  return {t,readMs,coldMs,cached,replayMs,valid,rows,corruptDetected:true}
}
window.probe={save,restore}