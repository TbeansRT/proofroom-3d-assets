import R from '../native/solver.mjs'
import {createLab} from '../engine.mjs'
import {createTape} from './session.mjs'

// Only a disposable local accelerator. The ordinary save remains authoritative.
// Both the inflated payload and stored record are capped. One key, across models.
const limit=48*1024*1024
const eligible=entry=>globalThis.studioBuild && !entry.save.design && entry.save.tick>=60 && entry.save.tick<2880
const bytes=text=>new TextEncoder().encode(text)
const digest=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('')
const key=entry=>digest(bytes(globalThis.studioBuild+JSON.stringify(entry)))
const pick=(o,fields)=>Object.fromEntries(fields.filter(k=>k in o).map(k=>[k,o[k]]))
const labFields=['tick','owner','pressing','hands','held','tool','pending','log','contacts','changes','wear','work','numerical',
  'jointMeter','bends','seams','loss','serial','zones','pulses','intervals','relay','advanceIndex','toolCuts','releasePoints']
const bodyFields=['deltaP','external','props','surface']

// A lost field must cause a miss, never a different replay.
function encode(value){
  return JSON.stringify(value,(_,v)=>{
    if(v===undefined)return {$cache:'undefined'}
    if(typeof v==='number'&&!Number.isFinite(v)||v && typeof v==='object' && '$cache' in v)throw Error('不可缓存的状态')
    if(v instanceof Map)return {$cache:'map',items:[...v]}
    if(v instanceof Set)return {$cache:'set',items:[...v]}
    return Object.is(v,-0)?{$cache:'-0'}:v
  })
}
// A JSON reviver deletes keys whose value is undefined. The activation of a
// unit without a sensor legitimately has a present but undefined hit field.
function revive(v){
  if(!v||typeof v!=='object')return v
  if(v.$cache==='undefined')return undefined
  if(v.$cache==='-0')return -0
  if(v.$cache==='map')return new Map(revive(v.items))
  if(v.$cache==='set')return new Set(revive(v.items))
  for(const k of Object.keys(v))v[k]=revive(v[k])
  return v
}
function decode(text){
  const value=JSON.parse(text)
  return text.includes('"$cache"')?revive(value):value
}

function jsState(lab){
  const entries=[]
  for(const [id,e] of lab.bodies){
    const b=e.body,root=b.root??b
    entries.push([id,pick(e,bodyFields),root.handle,b.root?{p:b.offset,q:b.basis}:null,
      root.sweepRadius??null,root.sweepTick??null,e.colliders.map(c=>c.handle)])
  }
  const joints=[...lab.joints].map(([id,j])=>[id,j.compound?null:j.handle])
  const stores=[...lab.stores].map(([id,e])=>[id,e.state])
  return encode({state:pick(lab,labFields),entries,joints,stores})
}

// A fresh lab supplies immutable shapes, materials and the event queue. Bind
// wrappers to the native world's own handles, including regrouped members.
function bind(lab,raw,{state,entries,joints,stores}){
  const Member=[...lab.bodies.values()].find(e=>e.body.root)?.body.constructor
  const world=R.World.restoreSnapshot(raw)
  if(!world)throw Error('无法读取物理快照')
  lab.world.free()
  lab.world=world
  Object.assign(lab,pick(state,labFields))
  for(const [id,entry,handle,local,radius,tick,colliders] of entries){
    const e=lab.bodies.get(id),root=world.getRigidBody(handle)
    if(radius!==null)root.sweepRadius=radius
    if(tick!==null)root.sweepTick=tick
    Object.assign(e,pick(entry,bodyFields))
    e.body=local?new Member(root,local,e.props):root
    e.colliders=colliders.map(h=>world.getCollider(h))
    if(!e.body||e.colliders.some(c=>!c))throw Error('快照缺少实体')
  }
  for(const [id,s] of stores)lab.stores.get(id).state=s
  lab.joints.clear()
  for(const [id,h] of joints){
    const joint=h===null?{compound:true}:world.getImpulseJoint(h)
    if(!joint)throw Error('快照缺少连接')
    lab.joints.set(id,joint)
  }
}

async function store(record){
  const db=await new Promise((resolve,reject)=>{
    const req=indexedDB.open('mechanics.studio.cache',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('local')
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(req.error)
    req.onblocked=()=>{
      req.onsuccess=()=>req.result.close()
      reject()
    }
  })
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('local',record?'readwrite':'readonly')
      const table=tx.objectStore('local')
      const request=record?table.put(record,'last'):table.get('last')
      tx.oncomplete=()=>resolve(request.result)
      tx.onabort=()=>reject(tx.error)
    })
  }finally{db.close()}
}

let staged,writing,serial=0
export function prepareCache(lab,tape,entry){
  staged=null
  if(writing||!eligible(entry)||entry.save.tick!==lab.tick)return
  try{
    const js=jsState(lab),world=lab.world.takeSnapshot()
    if(world.length>=limit)return
    // Existing snapshots are immutable. Keep references only until the UI
    // confirms that localStorage accepted the ordinary save.
    const frames=Array.from({length:lab.tick+1},(_,i)=>tape.at(i))
    if(frames.some(f=>!f))return
    const id=++serial
    staged={id,world,js,frames,entry}
    setTimeout(()=>{if(staged?.id===id)staged=null},5000)
    return id
  }catch{}
}

async function write({world,js,frames,entry}){
  const chunks=[new Uint32Array([world.length]),world,bytes(js+'\n')]
  let size=4+world.length+chunks[2].length
  // Never stringify a whole tape. Yield between small batches so that
  // compressing a save does not hold up subsequent physical input.
  for(const frame of frames){
    const line=bytes(encode(frame)+'\n')
    size+=line.length
    if(size>limit)return
    chunks.push(line)
    if(frame.tick%8===0)await new Promise(r=>setTimeout(r,0))
  }
  const stream=new Blob(chunks).stream().pipeThrough(new CompressionStream('gzip'))
  const data=await new Response(stream).arrayBuffer()
  if(data.byteLength<=limit-512)await store({key:await key(entry),sha:await digest(data),data,size})
}

export function commitCache(id){
  if(!staged||staged.id!==id)return
  writing=write(staged).catch(()=>{}).finally(()=>{writing=null})
  staged=null
}

async function unpack({data,size,sha}){
  if(!Number.isSafeInteger(size)||size<4||size>limit||data.byteLength>limit||await digest(data)!==sha)return
  const stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))
  const reader=stream.getReader(),raw=new Uint8Array(size)
  let n=0
  for(;;){
    const {value,done}=await reader.read()
    if(done)break
    if(n+value.length>size){await reader.cancel();return}
    raw.set(value,n)
    n+=value.length
  }
  if(n===size)return raw
}

export async function restoreCache(entry,design){
  if(!eligible(entry))return
  let lab
  try{
    await writing
    const record=await store()
    if(!record||record.key!==await key(entry))return
    const raw=await unpack(record)
    if(!raw)return
    const end=4+new Uint32Array(raw.buffer,0,1)[0]
    const reader=new TextDecoder()
    let at=end
    const line=()=>{
      const next=raw.indexOf(10,at)
      if(next<0)throw Error('缓存记录不完整')
      const value=decode(reader.decode(raw.subarray(at,next)))
      at=next+1
      return value
    }
    const js=line()
    lab=await createLab(design,{dt:entry.save.dt})
    bind(lab,raw.subarray(4,end),js)
    const tape=createTape(lab)
    while(at<raw.length)tape.push(line())
    const saved=entry.save
    if(JSON.stringify(lab.save({design:false}))!==JSON.stringify(saved)||
       tape.info().max!==saved.tick||JSON.stringify(tape.at(saved.tick))!==JSON.stringify(saved.checkpoint)){
      throw Error('缓存与存档不符')
    }
    return {lab,tape}
  }catch{
    lab?.dispose()
    // Absent storage, old builds, damaged data or stale handles all take
    // the normal deterministic restore path, which verifies the checkpoint.
  }
}
