// Offline only. No legacy modules or live objects are exported.
import * as T from 'three'
import {metre} from '../../../range/connections.mjs'
import {scene,drawingSpace} from './scene.mjs'
import './audit.mjs'

const V=(...p)=>new T.Vector3(...p)
const metres=v=>v.clone().multiplyScalar(metre).toArray()
const color=m=>'#'+m.color.getHexString()
const descends=(node,ancestor)=>{
  for(let o=node;o;o=o.parent)if(o===ancestor)return true
  return false
}
function visible(node){
  for(let o=node;o;o=o.parent)if(!o.visible)return false
  return true
}
async function extract(code){
  const {old,entry}=await scene(code)
  const {reg}=old.bench,{inside}=old,root=inside.root.parent
  root.updateWorldMatrix(true,true)
  const inv=root.matrixWorld.clone().invert(),local=m=>inv.clone().multiply(m.matrixWorld)
  const textures={},texNames=new Map()
  function texture(t){
    if(!t)return null
    if(texNames.has(t))return texNames.get(t)
    const id='tex'+texNames.size
    texNames.set(t,id)
    textures[id]={image:t.image.toDataURL('image/png'),colorSpace:t.colorSpace,
      wrapS:t.wrapS,wrapT:t.wrapT,flipY:t.flipY,repeat:t.repeat.toArray(),offset:t.offset.toArray()}
    return id
  }
  function meshOf(node,frame=inv){
    const matrix=frame.clone().multiply(node.matrixWorld),nmat=new T.Matrix3().getNormalMatrix(matrix)
    const geo=node.geometry,{position,normal,uv}=geo.attributes
    const vertices=[],normals=[],indices=geo.index?Array.from(geo.index.array):Array.from({length:position.count},(_,i)=>i)
    for(let i=0;i<position.count;i++){
      vertices.push(...metres(V().fromBufferAttribute(position,i).applyMatrix4(matrix)))
      if(normal)normals.push(...V().fromBufferAttribute(normal,i).applyNormalMatrix(nmat).toArray())
    }
    if(matrix.determinant()<0)for(let i=0;i<indices.length;i+=3)[indices[i],indices[i+1]]=[indices[i+1],indices[i]]
    const m=reg.solid.get(node)??node.material
    if(!m.color)throw Error('Unhandled material '+node.name)
    const colorAttr=geo.attributes.color
    return {vertices,indices,normals,uv:uv?Array.from(uv.array):[],color:color(m),metalness:m.metalness??0,
      vertexColors:m.vertexColors&&colorAttr?Array.from(colorAttr.array):[],emissive:m.emissive?'#'+m.emissive.getHexString():null,
      roughness:m.roughness??1,opacity:m.opacity,transparent:m.transparent,side:m.side,depthWrite:m.depthWrite,
      material:m.type,map:texture(m.map),bumpMap:texture(m.bumpMap),roughnessMap:texture(m.roughnessMap),
      bumpScale:m.bumpScale,sourceType:geo.type,nonSolid:!!node.userData.nonSolid,visible:visible(node),
      inside:descends(node,inside.root),guide:reg.guides.has(node),
      ...(frame===inv?drawingSpace(m,matrix):{})}
  }
  const parts=[]
  for(const [id,slot] of reg.list){
    const joint=reg.joints[id],{kind,ends}=joint
    const meshes=slot.loose.map(node=>meshOf(node))
    const bounds=new T.Box3()
    for(const m of meshes)if(!m.nonSolid)for(let i=0;i<m.vertices.length;i+=3)bounds.expandByPoint(V().fromArray(m.vertices,i))
    let axis=joint.direction?.toArray()??({x:[1,0,0],y:[0,1,0],z:[0,0,1]})[joint.axis]??null
    // linkPieces in range/bench-coupling.mjs:198,226 uses +Z as the
    // normal of a planar joint with no explicit direction or named axis.
    const planeDefault=kind==='P'&&!joint.direction&&!joint.axis
    if(planeDefault)axis=[0,0,1]
    if(axis&&id===reg.follow)axis=V(...axis).transformDirection(local(inside.follower.parent)).toArray()
    const pivot=joint.anchor?metres(joint.anchor):null
    const contact=code==='C049'&&id==='A3'
    parts.push({id,name:slot.name,kind:contact?'L':kind,ends:contact?['A1','A2']:ends,
      mass:reg.mass[id]??null,axis,pivot,legacyJoint:{kind,ends,axis:joint.axis??null,
        ...(planeDefault?{axisSource:'range/bench-coupling.mjs:198,226 linkPieces P +Z'}:{})},
      p:[0,0,0],q:[0,0,0,1],origin:metres(V().setFromMatrixPosition(local(slot.loose[0]))),
      bounds:[bounds.min.toArray(),bounds.max.toArray()],meshes})
  }
  const {key,name}=entry
  const asset={code,key,name,unit:'m',frame:'kit',metresPerSourceUnit:metre,parts,textures:{...textures}}
  // Preserve the original painted meshes and the pose of each counter. The
  // two groups come from the old scene's own full and depleted appearances.
  const base=inside.rounds[0],baseInverse=base.matrixWorld.clone().invert()
  const retained=new Set(inside.spent.children.map(m=>m.name))
  const groups=[{id:'shell',meshes:[]},{id:'tip',meshes:[]}]
  for(const node of base.children){
    const m=meshOf(node,baseInverse)
    delete m.inside
    delete m.guide
    delete m.visible
    groups[retained.has(node.name)?0:1].meshes.push(m)
  }
  const instances=inside.rounds.filter(o=>o.visible).map(o=>{
    const p=V(),q=new T.Quaternion(),s=V()
    local(o).decompose(p,q,s)
    if(s.distanceTo(V(1,1,1))>1e-10)throw Error('Scaled counter')
    return {p:metres(p),q:q.toArray()}
  })
  const used=new Set(groups.flatMap(g=>g.meshes.flatMap(m=>[m.map,m.roughnessMap,m.bumpMap])))
  const stock={code,unit:'m',frame:'kit',forward:[1,0,0],parts:groups,count:instances.length,instances,
    textures:Object.fromEntries(Object.entries(textures).filter(([id])=>used.has(id)))}
  return {asset,stock}
}
globalThis.extract=extract
