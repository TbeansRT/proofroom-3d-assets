import {partLists,originals} from './part-list.mjs'
import {COLT,KAR} from './catalog.mjs'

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
  if(node.isMesh&&key){
   list.get(key).meshes.push(node)
   owners.set(node,key)
  }
  for(const child of node.children)assign(child,key)
 }
 assign(kit.body,layer[4])
 assign(stops,layer[4])
 for(let i=1;i<modules.length;i++)if(i!==5&&i!==6)assign(modules[i],layer[i])
 if(springs.length===2)for(const m of springSet.children)m.userData.bench??=springs[+(m.position.z>0)]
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
 // A display patch at the window is only visible through an intact shell.
 // Guide surfaces belong to the cutaway, never a second loose object.
 const patch=new Set(),guides=new Set()
 if(id<KAR)kit.window.traverse(m=>{if(m.isMesh)patch.add(m)})
 for(const node of [stops,...modules.slice(1,5)])node.traverse(m=>{
  if(m.isMesh&&m.userData.bench==null)guides.add(m)
 })
 for(const slot of list.values()){
  const keep=slot.meshes.filter(m=>!guides.has(m)&&!patch.has(m))
  slot.loose=keep.some(m=>!m.userData.nonSolid)?keep:slot.meshes
 }
 const pack=layer[6]
 function assembly(off){
  const present=k=>!k||!off(k)
  return {missing:layer.map(k=>off(k)),follower:present(follow),spring:springs.filter(present).length/springs.length,
   ...Object.fromEntries(Object.entries(keys).map(([k,v])=>[k,present(v)]))}
 }
 return {list,layer,owners,solid,groups,assembly,patch,guides,pack,follow,support:links.support,keys,code}
}
