import {partLists,originals} from './part-list.mjs'
import {COLT,KAR} from './catalog.mjs'
import {jointsFor} from './connections.mjs'

// The seven editable layers can belong to several different assemblies.
// Labels and mesh ownership are independent of the draw order and material.
const layout={
 C049:['E1 A4 A3 A3 A1 B4 B2','E2','E3'],
 C065:['E1 A4 A2 A2 A1 B5 B3','E2 E3','E4'],
 C027:['B1 A1 A2 A2 A1 B3 A5','E3','E2'],
 B055:['A2 A1 A3 A3 A1 B2 B5','E1','E2','B1'],
 B047:['B1 A1 A2 A2 A1 B3 B2','E3','E2'],
 D074:['A2 A1 A3 A3 A1 B4 B3','E1','E2','E3'],
 D164:['A1 A3 A2 A2 A3 B4 B1','E2','E3','E1'],
 D181:['A1 A4 A2 A2 A4 B4 B1','E1','E3','E2']
}
export function registerParts(kit,id,code=originals[id]){
 const joints=jointsFor(code)
 const [map,wires,follow,marker]=kit.gameParts??layout[code]
 const layer=map.split(' '),springs=wires.split(' ')
 const {modules,entries,stops,springSet,follower,actors,links,support:column}=kit.inside
 const list=new Map(),owners=new Map(),solid=new Map(entries.map(e=>[e.m,e.solid]))
 function add(key,name){list.set(key,{key,name,meshes:[],index:layer.indexOf(key)})}
 const custom={...kit.moreParts,...kit.inside.moreParts}
 partLists[code].forEach((names,i)=>{
  const prefix='ABCDE'[i]
  names.forEach((name,j)=>{const key=prefix+(j+1);add(key,custom[key]??name)})
  for(const key of Object.keys(custom).filter(k=>k[0]===prefix&&!list.has(k)).sort((a,b)=>a.slice(1)-b.slice(1)))add(key,custom[key])
 })
 for(let i=7;i<modules.length;i++){
  layer[i]='P'+(i-6)
  joints[layer[i]]={kind:'F',ends:[layer[4]]}
  add(layer[i],'手绘板 '+(i-6))
  const a=kit.inside.layout.items[i]
  // A board keeps its identity when deleting a different row renumbers it.
  const piece=list.get(layer[i])
  piece.outline=JSON.stringify([a.origin,a.points,a.top])
  piece.uid=a.uid
 }
 function assign(node,key){
  if(!node)return
  key=node.userData.bench??key
  if(node===kit.portEdge?.view){owners.set(node,key);return}
  if(node.isMesh&&key){
   list.get(key).meshes.push(node)
   owners.set(node,key)
  }
  for(const child of node.children)assign(child,key)
 }
 assign(kit.body,layer[4])
 assign(stops,layer[4])
 for(let i=1;i<modules.length;i++)if(i!==5&&i!==6&&!actors.some(a=>a.node===modules[i]))assign(modules[i],layer[i])
 for(const {node,index} of actors){
  if(node===springSet)assign(node,springs[0])
  else if(node.parent===kit.inside.root&&node!==modules[0]&&index===0&&id===COLT)assign(node,marker)
  else assign(node,layer[index]??layer[4])
 }
 assign(follower,follow)
 assign(column,links.support)
 if(id===KAR&&code==='C027'){
  kit.spare.userData.bench='B2'
  for(const child of kit.spare.children)if(child.isMesh)assign(child,'B2')
 }
 const groups=node=>{
  const keys=new Set()
  node.traverse(o=>{if(owners.has(o)&&!o.userData.nonSolid)keys.add(owners.get(o))})
  return [...keys]
 }
 const part=node=>node?.userData.bench??(node&&groups(node)[0])
 const keys={...links,release:part(kit.releaseButton),cover:part(kit.cover),handle:part(kit.handle),hammer:marker??part(kit.hammer),stop:part(kit.stop),clip:part(kit.spare)}
 for(const slot of list.values()){
  if(!slot.meshes.length)throw new Error(code+' 缺少模型 '+slot.key+' '+slot.name)
  if(slot.index<0){
   if(springs.includes(slot.key)||slot.key===keys.handle||slot.key===marker)slot.index=0
   if(slot.key===follow||slot.key===keys.support||slot.key===kit.basePlate||slot.key===keys.release)slot.index=6
  }
 }
 // Inspection is a display mode. The support faces and their mass always
 // travel with the owner. Keep the old first mesh as the saved pose frame.
 const guides=new Set()
 for(const node of [stops,...modules.slice(1,5)])node.traverse(m=>{
  if(m.isMesh&&m.userData.bench==null)guides.add(m)
 })
 for(const slot of list.values()){
  const keep=slot.meshes.filter(m=>!guides.has(m))
  slot.loose=keep.some(m=>!m.userData.nonSolid)?keep.concat(slot.meshes.filter(m=>guides.has(m))):slot.meshes
 }
 const pack=layer[6]
 // Axes are expressed in each part's bearing frame, not the screen frame.
 const drive=layer[0],finger=layer[5]
 for(const [key,row] of Object.entries(joints)){
  if(row.kind==='C'||row.kind==='T')row.axis='x'
  if(row.kind==='R')row.axis='z'
  if(key===follow)row.axis='y'
  if(key===keys.release)row.axis=id?'z':'y'
  if(key===keys.cover)row.axis='x'
  if(key===keys.link&&id<KAR)row.axis='y'
  if(key===keys.link&&code==='B055')row.axis='y'
  if(key==='E9'&&code.startsWith('D'))row.axis='z'
  if(row.kind!=='R'&&row.kind!=='C')continue
  // Only a direct actor defines the bearing. A nested passive member has
  // its own journal even when the whole carrier turns with this actor.
  const node=actors.find(a=>list.get(key).meshes.some(m=>m===a.node||m.parent===a.node))?.node
  if(!node)continue
  const onPin=id<=KAR&&(key===finger||id===KAR&&key===keys.catchPad)
  row.anchor=onPin?list.get(row.ends[0]).meshes[0].position:
   node===kit.hammer?kit.hammerPivot:key===finger&&kit.triggerPivot?kit.triggerPivot:node.position
  row.orientation=node.quaternion
 }
 // Relative inertias use the actual collection of attached meshes. A
 // removed subpart must not keep accelerating with its former parent.
 const followers={slide:[],finger:[],tray:[]}
 for(const [key,slot] of list){
  let item=key
  while(joints[item].kind==='F')item=joints[item].ends[0]
  const actor=actors.find(a=>slot.meshes.some(m=>{
   for(let g=m;g;g=g.parent)if(g===a.node)return true
   return false
  }))
  if(item===drive||actor?.keys.includes('stroke')&&actor.index===0&&!actor.keys.includes('dip'))followers.slide.push(key)
  if(item===finger)followers.finger.push(key)
  if(item===pack||key===follow||key===keys.support)followers.tray.push(key)
 }
 const mass={}
 function assembly(off){
  const present=k=>!k||!off(k)
  // Broken attachment paths are local to this connection, never a global
  // readiness state. The remaining constraints continue to exert forces.
  const connected=k=>!k||present(k)&&joints[k].ends.every(connected)
  const spring=springs.filter(connected).length/springs.length
  const looseEnd=springs.some(k=>present(k)&&joints[k].ends.filter(connected).length===1)
  const ratio=keys=>{
   let total=0,attached=0
   for(const key of keys){
    const m=mass[key]??1
    total+=m
    if(present(key))attached+=m
   }
   return total?attached/total:1
  }
  const body=Object.fromEntries([...list.keys()].map(k=>[k,present(k)]))
  const active=Object.fromEntries([...list.keys()].map(k=>[k,connected(k)]))
  return {code,roles:{...keys,slide:drive,finger,pack},body,active,mass,missing:layer.map(k=>off(k)),follower:connected(follow),spring,looseEnd,
   slide:ratio(followers.slide),grip:ratio(followers.finger),tray:ratio(followers.tray),
   ...Object.fromEntries(Object.entries(keys).map(([role,key])=>[role,connected(key)]))}
 }
 // Keep the fixed frame as the anchor of hand-drawn plates. Only this
 // inspection layer follows the physical aperture on the moving shell.
 if(kit.portEdge)layer[4]=drive
 return {mass,joints,list,layer,owners,solid,groups,assembly,guides,pack,follow,springs,support:links.support,keys,code}
}
