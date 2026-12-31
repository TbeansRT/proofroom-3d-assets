import * as T from 'three'
import {bearingFaces} from './bearing-faces.mjs'

const v=(x,y,z)=>new T.Vector3(x,y,z),f=Math.fround
const rect=([l,r,a,b])=>[[l,a],[r,a],[r,b],[l,b]]
const along=(r,sign)=>sign>0?r:[r[0],r[1],-r[3],-r[2]]
const xyz=(loop,y)=>loop.map(([x,z])=>v(x,y,z))

// Replace only an existing plane. Keep the source indices for the aperture
// editor, which tracks the other side-wall vertices across the batch.
function plane(mesh,up){
 mesh.updateMatrix()
 const g=mesh.geometry,p=g.attributes.position.clone().applyMatrix4(mesh.matrix)
 const bounds=new T.Box3().setFromBufferAttribute(p),level=up?bounds.max.y:bounds.min.y
 const flat=new T.Box3(),index=[]
 for(let i=0;i<(g.index?.count??p.count);i+=3){
  const face=[i,i+1,i+2].map(j=>g.index?.getX(j)??j)
  if(face.every(j=>p.getY(j)===level)){
   for(const j of face)flat.expandByPoint(new T.Vector3().fromBufferAttribute(p,j))
  }else index.push(...face)
 }
 g.setIndex(index)
 return {y:level,rect:[flat.min.x,flat.max.x,flat.min.z,flat.max.z],bounds}
}
function surface(parent,material){
 const values=[],uv=[]
 function triangle(a,b,c){
  for(const p of [a,b,c]){values.push(p.x,p.y,p.z);uv.push(p.x,p.z)}
 }
 function horizontal(out,holes,y,up){
  const polygon=a=>a.map(([x,z])=>new T.Vector2(x,z))
  const points=xyz(out.concat(...holes),y)
  for(const [a,b,c] of T.ShapeUtils.triangulateShape(polygon(out),holes.map(polygon))){
   if(up)triangle(points[c],points[b],points[a])
   else triangle(points[a],points[b],points[c])
  }
 }
 function fan(points,reverse){
  const center=points.reduce((p,q)=>p.add(q),new T.Vector3()).divideScalar(points.length)
  if(reverse)points.reverse()
  for(const [j,p] of points.entries())triangle(center,p,points[(j+1)%points.length])
 }
 function walls(loop,y0,y1,inside){
  const s=T.ShapeUtils.isClockWise(loop.map(([x,z])=>new T.Vector2(x,z)))
  if(s===inside)loop.reverse()
  const a=xyz(loop,y0),b=xyz(loop,y1)
  for(let i=0;i<a.length;i++){
   const j=(i+1)%a.length
   triangle(a[i],a[j],b[j]);triangle(a[i],b[j],b[i])
  }
 }
 function finish(){
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(values,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.computeVertexNormals()
  parent.add(new T.Mesh(g,material))
 }
 return {horizontal,fan,walls,finish}
}
function patches(rect,hole){
 const [x,u,z,w]=rect,[a,b,c,d]=hole
 return [[x,a,z,w],[b,u,z,w],[a,b,z,c],[a,b,d,w]].filter(r=>r[1]>r[0]&&r[3]>r[2])
}

export function seatPair(k,bed,walls,reach,seat){
 const deck=k.deck,top=plane(deck,true),plate=surface(k.body,deck.material)
 const y=top.y,d=top.bounds,foot=[],holes=[],motion=[],base=k.body.userData.bench
 const carrier=k.carrier?.userData.bench??base
 const lower=plane(deck,false)
 const rear=new T.Box3(),strips=k.carrier?.children.slice()
 k.feedRails[0].updateWorldMatrix(true,false)
 rear.setFromObject(k.feedRails[0],true)
 bed.geometry.computeBoundingBox()
 const gap=f(bed.geometry.boundingBox.min.y-y)
 const entry=f(rear.max.x-rear.min.x+2*gap)
 const shoulder=f(y+walls[0].geometry.parameters.options.bevelThickness)
 const cap=f(shoulder+gap),high=f(cap+d.max.y-d.min.y)
 const bevel=f(d.max.z-top.rect[3])
 const carrierMesh=k.carrier?surface(k.carrier,deck.material):plate
 for(const [i,wall] of walls.entries()){
  const sign=i?1:-1
  const coord=p=>p.map(([x,z])=>[x,z*sign])
  const world=r=>along(r,sign)
  const floor=plane(wall,false),region=along(floor.rect,sign)
  const [a,b]=[f(rear.min.x),f(rear.max.x)]
  const left=f(a-entry-gap),gate=f(a-gap),right=f(b+reach+gap)
  const inner=f(region[2]+gap),start=f(inner+gap),stop=f(start+bevel)
  const neck=f(stop+gap),outer=f(top.rect[3]-gap),end=f(outer-gap)
  const hole=[[left,inner],[right,inner],[right,neck],[gate,neck],[gate,outer],[left,outer]]
  const rim=[[left,inner],[right,inner],[right,neck],[right,outer],[gate,outer],[left,outer]]
  const slot=surface(k.handle,wall.material)
  slot.horizontal(rect(floor.rect),[coord(hole)],floor.y,false)
  slot.walls(coord(hole),floor.y,shoulder,true)
  const lip=world([gate,right,neck,outer])
  slot.horizontal(rect(lip),[],shoulder,true)
  slot.walls(coord(rim),shoulder,f(high+gap),true)
  slot.fan(xyz(coord(rim),f(high+gap)),sign<0)
  slot.finish()
  const shaft=world([a,b,start,stop]),head=world([a,b,stop,end])
  const crown=coord([[a,start],[b,start],[b,stop],[b,end],[a,end],[a,stop]])
  carrierMesh.walls(rect(shaft),y,cap,false)
  carrierMesh.horizontal(rect(head),[],cap,false)
  carrierMesh.walls(crown.slice(),cap,high,false)
  carrierMesh.fan(xyz(crown,high),sign>0)
  if(k.carrier){
   const side=extend(strips[i],end,y,sign,carrierMesh,shaft)
   const clearance=side.map((q,j)=>f(q+(j%2?gap:-gap)))
   holes.push(clearance)
   plate.walls(rect(clearance),lower.y,y,true)
   motion.push(...patches(side,shaft).map(r=>[carrier,r]))
  }else holes.push(shaft)
  const pieces=patches(region,[left,right,inner,neck])
   .flatMap(r=>cut(r,[left,gate,neck,outer]))
  foot.push({foot:pieces.map(world),cap:head,lip})
 }
 holes.push(seat)
 plate.walls(rect(seat),lower.y,y,true)
 const openings=holes.map(rect)
 plate.horizontal(rect(top.rect),openings,y,true)
 plate.horizontal(rect(lower.rect),k.carrier?openings:[rect(seat)],lower.y,false)
 plate.finish()
 if(k.carrier)carrierMesh.finish()
 let deckFaces=[top.rect]
 for(const hole of holes)deckFaces=deckFaces.flatMap(r=>cut(r,hole))
 const supports=deckFaces.map(r=>[base,r]).concat(motion)
 for(const p of foot)p.deck=supports
 return bearingFaces(base,k.handle.userData.bench,carrier,foot,{
  bottom:0,rock:[0,cap-shoulder],entry,clearance:{x:gap,y:cap-shoulder,z:gap},
  lift:high-y,reach
 })
}
function cut(rect,hole){
 const a=rect.map((x,i)=>(i%2?Math.min:Math.max)(x,hole[i]))
 return a[0]<a[1]&&a[2]<a[3]?patches(rect,a):[rect]
}
function extend(old,end,y,sign,surface,shaft){
 old.updateWorldMatrix(true,false)
 const b=new T.Box3().setFromObject(old,true)
 const [l,r]=[b.min.x,b.max.x],z=sign>0?b.min.z:-b.max.z
 const [low,step]=[b.min.y,b.max.y],tip=sign>0?b.max.z:-b.min.z
 const base=along([l,r,z,tip],sign),top=along([l,r,z,end],sign)
 surface.horizontal(rect(base),[],low,false)
 surface.walls(rect(base),low,step,false)
 surface.horizontal(rect(along([l,r,tip,end],sign)),[],step,false)
 const outline=[[l,z],[r,z],[r,tip],[r,end],[l,end],[l,tip]].map(([x,w])=>[x,w*sign])
 surface.walls(outline,step,y,false)
 surface.horizontal(outline,[rect(shaft)],y,true)
 old.removeFromParent()
 old.geometry.dispose()
 return top
}
