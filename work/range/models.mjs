import * as T from 'three'
import {seatSurfaces} from './contact-surfaces.mjs'
import {shapes} from './dimensions.mjs'
import {COLT} from './catalog.mjs'
import {RoundedBoxGeometry} from '../node_modules/three/examples/jsm/geometries/RoundedBoxGeometry.js'
function mergeGeometries(geos){
 const out=new T.BufferGeometry()
 for(const k of ['position','normal','uv']){
  const attrs=geos.map(g=>g.attributes[k]),size=attrs[0].itemSize
  const acc=new Float32Array(attrs.reduce((n,a)=>n+a.array.length,0))
  let offset=0
  for(const a of attrs){acc.set(a.array,offset);offset+=a.array.length}
  out.setAttribute(k,new T.BufferAttribute(acc,size))
 }
 if(geos.some(g=>g.index)){
  const size=g=>g.index?.count??g.attributes.position.count
  const Type=out.attributes.position.count>65535?Uint32Array:Uint16Array
  const indices=new Type(geos.reduce((n,g)=>n+size(g),0))
  let base=0,offset=0
  for(const geo of geos){
   const n=size(geo)
   for(let i=0;i<n;i++)indices[offset++]=base+(geo.index?geo.index.getX(i):i)
   base+=geo.attributes.position.count
  }
  out.setIndex(new T.BufferAttribute(indices,1))
 }
 return out
}
const PI=Math.PI,V=T.Vector3
export function group(parent,x=0,y=0,z=0){
 const g=new T.Group()
 parent?.add(g)
 g.position.set(x,y,z)
 return g
}
function add(parent,geo,material,x=0,y=0,z=0){
 const m=new T.Mesh(geo,material)
 m.position.set(x,y,z)
 m.castShadow=true
 m.receiveShadow=true
 parent.add(m)
 return m
}
function box(g,m,x,y,z,w,h,d,r=0){
 const geo=r?new RoundedBoxGeometry(w,h,d,2,r):new T.BoxGeometry(w,h,d)
 if(r){
  // Use the outward diagonal of each rounded quad in both render and physics.
  const p=geo.attributes.position,a=new V(),b=new V(),c=new V(),e=new V()
  const ix=Array.from({length:p.count},(_,i)=>i)
  for(let i=0;i<p.count;i+=6){
   a.fromBufferAttribute(p,i);b.fromBufferAttribute(p,i+1).sub(a)
   c.fromBufferAttribute(p,i+2).sub(a);e.fromBufferAttribute(p,i+4).sub(a)
   if(b.cross(c).dot(e)>0){ix[i+2]=i+4;ix[i+3]=i}
  }
  geo.setIndex(ix)
 }
 return add(g,geo,m,x,y,z)
}
function cyl(g,m,x,y,z,r,l,axis='x',to=r,n=48){
 const obj=add(g,new T.CylinderGeometry(to,r,l,n),m,x,y,z)
 if(axis==='x')obj.rotation.z=-PI/2
 if(axis==='z')obj.rotation.x=PI/2
 return obj
}
function tube(g,m,points,r){
 return add(g,new T.TubeGeometry(new T.CatmullRomCurve3(points.map(a=>new V(...a))),Math.max(16,points.length*6),r,12),m)
}
function plate(g,m,pts,depth,z=0,bevel=.01){
 const shape=new T.Shape(pts.map(a=>new T.Vector2(...a)))
 const geo=new T.ExtrudeGeometry(shape,{depth,bevelEnabled:bevel>0,bevelSegments:3,bevelSize:bevel,bevelThickness:bevel})
 return add(g,geo,m,0,0,z-depth/2)
}
function lathe(g,m,pts){
 const mesh=add(g,new T.LatheGeometry(pts.map(([x,r])=>new T.Vector2(r,x)),64),m)
 mesh.rotation.z=-PI/2
 return mesh
}
// Replace a solid end disc by the neighbouring radial profile. Keep the
// original outer facets, including the same axial limits and angular phase.
export function linedRim(mesh,start,...ledges){
 const {height:h,radiusTop:r,radialSegments:n}=mesh.geometry.parameters
 const last=ledges.at(-1)?.[1]??start
 const profile=[[-h/2,start],[-h/2,r],[h/2,r],[h/2,last]]
 for(let i=ledges.length-1;i>=0;i--){
  const [x,radius]=ledges[i],offset=x-mesh.position.x
  profile.push([offset,radius],[offset,i?ledges[i-1][1]:start])
 }
 profile.push(profile[0])
 mesh.geometry.dispose()
 mesh.geometry=new T.LatheGeometry(profile.map(([x,y])=>new T.Vector2(y,x)),n)
}
function flatten(g){
 const sets=new Map()
 for(const obj of g.children.slice()){
  if(!obj.isMesh||obj.material.transparent)continue
  const geo=obj.geometry
  obj.updateMatrix()
  geo.applyMatrix4(obj.matrix)
  if(!sets.has(obj.material))sets.set(obj.material,[])
  sets.get(obj.material).push(geo)
  g.remove(obj)
 }
 for(const [mat,geos] of sets){
  const joined=mergeGeometries(geos)
  add(g,joined,mat)
  for(const geo of geos)geo.dispose()
 }
}
function texture(size,draw){
 const c=document.createElement('canvas')
 c.width=c.height=size
 const pen=c.getContext('2d')
 draw(pen,size)
 const t=new T.CanvasTexture(c)
 t.anisotropy=8
 t.wrapS=t.wrapT=T.RepeatWrapping
 return t
}
export function seeded(seed=1049){
 return ()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296}
}
const rand=seeded()
const grain=typeof document==='undefined'?null:texture(512,(c,w)=>{
 const a=c.createImageData(w,w)
 for(let i=0;i<a.data.length;i+=4){
  const t=181+(rand()-.5)*93+(rand()-.5)*42
  a.data.set([t,t,t,255],i)
 }
 c.putImageData(a,0,0)
 for(let j=0;j<1300;j++){
  c.lineWidth=rand()*1.4
  c.strokeStyle=rand()<.5?'rgba(25,25,25,.20)':'rgba(255,255,255,.25)'
  const x=rand()*w,y=rand()*w
  c.beginPath();c.moveTo(x,y)
  c.lineTo(x+rand()*rand()*105,y+(rand()-.5)*(rand()<.8?4:88))
  c.stroke()
 }
})
function metal(color,roughness=.49,metalness=.8){
 const m=new T.MeshStandardMaterial({color,metalness,roughness,roughnessMap:grain,bumpMap:grain,bumpScale:.0013})
 m.onBeforeCompile=s=>{
  s.vertexShader=s.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\n vRoughnessMapUv = vBumpMapUv = (position.xy + position.z * vec2(.46,.69)) * .84;')
  s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\n diffuseColor.rgb *= .60 + .58 * texture2D(roughnessMap, vRoughnessMapUv).r;')
 }
 return m
}
const ink=metal(0x131718,.71),steel=metal(0x484947,.62),black=metal(0x303538,.53),worn=metal(0x767571,.48),edge=metal(0x98958b,.48),blue=metal(0x43474a,.56),grey=metal(0x50534f,.7),green=metal(0x444743,.65),dark=metal(0x292a28,.55)
const voidMat=new T.MeshBasicMaterial({color:0x050504})
function rivet(g,x,y,z,s,r=.04,slotted=false,m=steel){
 cyl(g,ink,x,y,z,r*1.18,.018,'z',r*1.18,24)
 cyl(g,m,x,y,z+s*.014,r,.026,'z',r,24)
 cyl(g,worn,x,y,z+s*.03,r*.8,.006,'z',r*.8,24)
 if(slotted)box(g,ink,x,y,z+s*.035,r*1.45,r*.2,.006).rotation.z=-.62
}
function weld(g,points,r,beads){
 tube(g,steel,points,r)
 const curve=new T.CatmullRomCurve3(points.map(p=>new V(...p)))
 const n=Math.ceil(curve.getLength()/(r*1.14))
 for(let i=0;i<n;i++){
  const p=curve.getPointAt(i/n),draw=rand()
  add(g,new T.SphereGeometry(r*(.98+.19*(beads?beads():draw)),8,5),i%5?steel:worn,...p.toArray())
 }
}
function stamp(g,str,x,y,z,w,h,side=1){
 const tex=texture(512,(c,n)=>{
  c.scale(1,w/h)
  c.font='bold '+Math.floor(1.28*n*h/w)+'px Consolas,monospace'
  c.textAlign='center';c.textBaseline='middle'
  c.fillStyle='#c7c1ae';c.fillText(str,n/2,n*h/w/2+1.5,n-4)
  c.fillStyle='#0e100f';c.fillText(str,n/2,n*h/w/2,n-4)
 })
 const mat=new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false,opacity:.73})
 const p=add(g,new T.PlaneGeometry(w,h),mat,x,y,z)
 p.castShadow=false;p.userData.nonSolid=true
 if(side<0)p.rotation.y=PI
 return p
}
function muzzle(g,start,end,r,m){
 lathe(g,m,[[start,r],[end-.025,r],[end-.009,r*.96],[end,r*.84],[end,r*.6],[end-.01,r*.54],[end-.14,r*.54]])
 lathe(g,worn,[[end-.012,r*.62],[end+.001,r*.68],[end+.001,r*.8],[end-.004,r*.86]])
 cyl(g,voidMat,end-.034,0,0,r*.58,.012)
}
// Bend a perforated sheet around the X axis. The apertures are geometric.
function jacket(g,start,len,r){
 const vertices=[],normal=[],uv=[]
 function vertex(x,y,rad,side,axial=0){
  const a=y/r,ny=Math.sin(a),nz=Math.cos(a)
  vertices.push(start+x,ny*rad,nz*rad)
  normal.push(axial,side*ny,side*nz)
  uv.push(x,y)
 }
 const hw=len/6,hh=PI*r/6
 for(let i=0;i<3;i++)for(let j=0;j<6;j++){
  const x=(2*i+1)*hw,y=2*j*hh
  function ring(k){
   const a=k*PI/16,dx=Math.cos(a),dy=Math.sin(a),s=1/Math.max(Math.abs(dx),Math.abs(dy))
   return [[x+dx*.053,y+dy*.053],[x+dx*s*hw,y+dy*s*hh]]
  }
  for(let k=0;k<32;k++){
   const [a,b]=ring(k),[d,c]=ring(k+1)
   for(const p of [a,b,c,c,d,a])vertex(...p,r+.016,1)
   for(const p of [a,c,b,c,a,d])vertex(...p,r,-1)
   for(const [p,h] of [[a,0],[a,.016],[d,.016],[d,.016],[d,0],[a,0]])vertex(...p,r+h,.1)
   if(Math.abs(b[0]-c[0])<1e-8&&(b[0]<1e-8||b[0]>len-1e-8)){
    for(const [p,h] of [[b,.016],[b,0],[c,0],[b,.016],[c,0],[c,.016]])vertex(...p,r+h,0,b[0]<hw?-1:1)
   }
  }
 }
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
 geo.setAttribute('normal',new T.Float32BufferAttribute(normal,3))
 geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
 return add(g,geo,patina(0x484239,.83,.7))
}
// One open housing and one moving release. The magazine continues
// through the opening and retains its full length when withdrawn.
const trays=[]
// Keep the authored side faces and both rolled edges. The foot is a
// separate mesh, so neither end of the skin should have a flat lid.
export function openTray(skin){
 const {normal}=skin.geometry.attributes,ix=skin.geometry.index.array,kept=[]
 for(let i=0;i<ix.length;i+=3){
  const a=ix[i],b=ix[i+1],c=ix[i+2]
  if(Math.abs(normal.getY(a)+normal.getY(b)+normal.getY(c))<3)kept.push(a,b,c)
 }
 skin.geometry.setIndex(kept)
 skin.name='openTray'
 return skin
}
export function trayModel(id){
 if(trays[id])return trays[id]
 const g=group(),{box:{length:L,w,d,round},socket,button}=shapes(id)
 const sten=!id,m=sten?blue:green
 function section(path,x,y,r){
  path.moveTo(-x+r,-y).lineTo(x-r,-y).quadraticCurveTo(x,-y,x,-y+r)
  path.lineTo(x,y-r).quadraticCurveTo(x,y,x-r,y).lineTo(-x+r,y)
  path.quadraticCurveTo(-x,y,-x,y-r).lineTo(-x,-y+r).quadraticCurveTo(-x,-y,-x+r,-y)
  return path
 }
 const outline=section(new T.Shape(),socket.w/2,socket.d/2,.043)
 outline.holes.push(section(new T.Path(),socket.innerW/2,socket.innerD/2,.016))
 const housing=new T.ExtrudeGeometry(outline,{depth:socket.length,bevelEnabled:false,curveSegments:5})
 const release=group(null,...button.home)
 if(sten)box(release,worn,0,0,0,button.w,button.h,button.d,.016)
 else{
  cyl(release,steel,0,0,.005,button.r,button.thickness-.01,'z')
  cyl(release,metal(0x8a8982,.57,.49),0,0,-button.thickness/2+.005,button.r*.87,.01,'z',button.r)
 }
 // The same open side wall is used for the sleeve, the loose tray and
 // inspection. Both flat end caps used to cross the contents. The actual
 // bottom is the separate foot, whose upper surface meets the rolled edge.
 const floor=-L+(id===COLT?0:.066/2)
 const skin=openTray(box(g,m,0,(socket.length+floor)/2,0,w,socket.length-floor,d,round))
 skin.userData.floor=floor
 if(id===COLT){
  // Continue the side walls up to the sloping rim. The old rounded lid
  // curled back across the leading row, even with its centre removed.
  const {position:p,normal}=skin.geometry.attributes
  for(let i=0;i<p.count;i++){
   if(normal.getY(i)<=0||Math.abs(p.getZ(i))<d/2-round)continue
   const x=Math.max(0,Math.abs(p.getX(i))-w/2+round)
   const z=Math.sqrt(Math.max(0,round*round-x*x))*Math.sign(p.getZ(i))
   p.setZ(i,(d/2-round)*Math.sign(p.getZ(i))+z)
   normal.setXYZ(i,Math.sign(p.getX(i))*x/round,0,z/round)
  }
  // The lower edge follows the sloped heel. All instances share these faces.
  skin.geometry.applyMatrix4(new T.Matrix4().makeShear(.174,0,0,0,0,0))
  const foot=box(g,blue,.086,-L-.025,0,w+.229,.076,d+.076,.026)
  foot.rotation.z=.172
 }
 for(const s of [-1,1]){
  const trim=box(g,id===COLT?blue:steel,0,-.068,s*(d/2+.003),w*.94,.115,.006,s===1?.001:.003)
  if(s===1)trim.name='trim'
  if(id===COLT)trim.userData.sideSheet=true
  if(sten){
   for(const x of [-.132,.132]){
    box(g,dark,x,-L*.52,s*d/2,.043,L*.81,.012,.005)
    box(g,steel,x+.005,-L*.52,s*(d/2+.004),.033,L*.805,.012,.006)
   }
   box(g,black,s*w/2,-L*.52,0,.018,L*.928,.092,.008)
  }else if(id!==COLT){
   box(g,steel,s*w/2,-L*.53,0,.012,L*.89,.079,.006)
  }
 }
 if(id!==COLT){
  box(g,black,0,-L,0,w+.05,.066,d+.046,.012)
  box(g,steel,0,-L-.031,0,w+.034,.025,d+.035,.012)
  cyl(g,worn,0,-L-.05,0,.041,.012,'y')
 }
 const shell=new T.Mesh(housing,m)
 if(id===1)seatSurfaces({rawHousing:[shell]})
 return trays[id]={mag:g,release,housing:shell}
}
// The thin housing has two skins. Cut only the faces crossed by the
// moving artwork, keeping the uninterrupted guide and the tray untouched.
function clearPanel(panel,part,button,round=false){
 const inv=panel.matrixWorld.clone().invert()
 const sweep=new V(...button.direction).multiplyScalar(button.travel)
 const box=new T.Box3().setFromObject(part,true)
 box.union(box.clone().translate(sweep)).applyMatrix4(inv).expandByScalar(.001)
 const center=box.getCenter(new V()),planes=[]
 for(const k of ['x','y','z']){
  if(round&&k!=='y')continue
  for(const sign of [-1,1]){
   const n=new V();n[k]=sign
   planes.push(new T.Plane(n,-sign*(sign<0?box.min:box.max)[k]))
  }
 }
 if(round)for(let i=0;i<24;i++){
  const n=new V(Math.cos(i*PI/12),0,Math.sin(i*PI/12))
  planes.push(new T.Plane(n,-n.dot(center)-button.r-.001))
 }
 const src=panel.geometry.attributes.position,out=[]
 function emit(poly){
  for(let i=2;i<poly.length;i++)for(const p of [poly[0],poly[i-1],poly[i]])out.push(p.x,p.y,p.z)
 }
 for(let i=0;i<src.count;i+=3){
  let poly=[0,1,2].map(j=>new V().fromBufferAttribute(src,i+j))
  if(!box.intersectsBox(new T.Box3().setFromPoints(poly))){emit(poly);continue}
  for(const plane of planes){
   const inside=[],outside=[]
   let prev=poly.at(-1),a=plane.distanceToPoint(prev)
   for(const p of poly){
    const b=plane.distanceToPoint(p)
    if((a<0)!==(b<0)){
     const edge=prev.clone().lerp(p,a/(a-b))
     inside.push(edge);outside.push(edge)
    }
    ;(b<0?inside:outside).push(p)
    prev=p;a=b
   }
   emit(outside)
   if(inside.length<3)break
   poly=inside
  }
 }
 const g=panel.geometry
 g.clearGroups();g.deleteAttribute('normal');g.deleteAttribute('uv')
 g.setAttribute('position',new T.Float32BufferAttribute(out,3));g.computeVertexNormals()
}
// Trim only triangles passing through an existing convex detail. Both
// render and collision consume the same retained surface, including its rim.
function trimInterface(target,tool,outline){
 target.updateWorldMatrix(true,true);tool.updateWorldMatrix(true,false)
 const points=mesh=>{
  const p=mesh.geometry.attributes.position
  return Array.from({length:p.count},(_,i)=>new V().fromBufferAttribute(p,i).applyMatrix4(mesh.matrixWorld))
 }
 const pts=outline??points(tool),bounds=new T.Box3().setFromPoints(pts),planes=[]
 const ix=tool.geometry.index?.array??pts.map((p,i)=>i)
 for(let i=0;i<ix.length;i+=3){
  const f=new T.Plane().setFromCoplanarPoints(pts[ix[i]],pts[ix[i+1]],pts[ix[i+2]])
  if(!Number.isFinite(f.constant)||planes.some(g=>g.normal.distanceToSquared(f.normal)<1e-12))continue
  planes.push(f)
 }
 target.traverse(mesh=>{
  if(!mesh.isMesh||!new T.Box3().setFromObject(mesh,true).intersectsBox(bounds))return
  const p=points(mesh),g=mesh.geometry,index=g.index?.array??p.map((v,i)=>i)
  const position=[],normal=[],uv=[]
  const base=[new T.Vector2(0,0),new T.Vector2(1,0),new T.Vector2(0,1)]
  function emit(outer,hole=[]){
   const tris=T.ShapeUtils.triangulateShape(outer,hole.length?[hole]:[])
   const verts=outer.concat(hole)
   for(const tri of tris)for(const j of tri)put(verts[j])
  }
  let a,b,c,cut=false
  function put({x,y}){
   for(const [attr,out] of [[g.attributes.position,position],[g.attributes.normal,normal],[g.attributes.uv,uv]])
    if(attr)for(let k=0;k<attr.itemSize;k++)
     out.push(attr.getComponent(a,k)*(1-x-y)+attr.getComponent(b,k)*x+attr.getComponent(c,k)*y)
  }
  // Each retained region follows the old triangle and its intersection loop.
  // Triangulating once per region keeps matching edges on adjacent faces.
  for(let i=0;i<index.length;i+=3){
   a=index[i];b=index[i+1];c=index[i+2]
   const tri=[p[a],p[b],p[c]]
   if(!new T.Box3().setFromPoints(tri).intersectsBox(bounds)||planes.some(f=>tri.every(v=>f.distanceToPoint(v)>=0))){
    base.forEach(put);continue
   }
   let poly=base
   for(const f of planes){
    const [d0,d1,d2]=tri.map(v=>f.distanceToPoint(v))
    const distance=q=>d0+(d1-d0)*q.x+(d2-d0)*q.y
    const next=[]
    let u=poly.at(-1),d=distance(u)
    for(const v of poly){
     const e=distance(v)
     if(d*e<0)next.push(u.clone().lerp(v,d/(d-e)))
     if(e<=0)next.push(v)
     u=v;d=e
    }
    poly=next
    if(poly.length<3)break
   }
   // Two adjacent planes can intersect a triangle edge at the same point.
   // Use that cut once, otherwise a zero-length arc wraps around the face.
   poly=poly.filter((q,j)=>q.distanceToSquared(poly.at(j-1))>1e-20)
   if(poly.length<3){base.forEach(put);continue}
   cut=true
   const marks=[]
   poly.forEach(({x,y},j)=>{
    const at=y<1e-10?x:1-x-y<1e-10?1+y:x<1e-10?3-y:null
    if(at!==null)marks.push([j,at])
   })
   if(marks.length<2){emit(base,poly);continue}
   for(let j=0;j<marks.length;j++){
    const [start,lo]=marks[j],[end,hi]=marks[(j+1)%marks.length]
    const ring=(end>start?poly:poly.concat(poly)).slice(start,(end>start?end:end+poly.length)+1).reverse()
    for(let k=Math.floor(lo+1e-10)+1;k<(hi>lo?hi:hi+3)-1e-10;k++)ring.push(base[k%3])
    if(ring.length>2)emit(ring)
   }
  }
  if(!cut)return
  const out=mesh.geometry=new T.BufferGeometry()
  for(const [name,data,size] of [['position',position,3],['normal',normal,3],['uv',uv,2]])if(data.length)out.setAttribute(name,new T.Float32BufferAttribute(data,size))
 })
}
// Clip the existing skins against the adjacent facets. Close the curved
// faces first so the remaining edges describe only the shared end plane.
function seatSkin(foot,sleeve,tube){
 trimInterface(foot,sleeve)
 if(tube)trimInterface(foot,tube)
 const x=Math.fround(sleeve.position.x+sleeve.geometry.parameters.height/2)
 const g=foot.geometry,p=g.attributes.position,pos=foot.position,skin=[]
 // Use the same vertex weld precision as the workbench mesh reader.
 const key=q=>q.toArray().map(v=>Math.round(v*1e6)).join(',')
 const points=Array.from({length:p.count},(_,i)=>new V().fromBufferAttribute(p,i))
 const verts=[...new Map(points.map(q=>[key(q),q])).values()]
 const end=x-pos.x,eps=1e-7
 function panels(mesh,wide){
  mesh.updateMatrix()
  const n=mesh.geometry.parameters.radialSegments
  const ring=Array.from({length:n},(_,i)=>new V().fromBufferAttribute(mesh.geometry.attributes.position,i)
    .applyMatrix4(mesh.matrix).sub(pos).setX(end))
  const candidates=verts.filter(q=>wide?q.x<=end+eps:q.x>=end-eps)
  if(!tube&&verts.some(q=>q.x>=end-eps))candidates.push(...ring)
  else if(!wide){
   const lip=new T.Box3().setFromPoints(verts.filter(q=>Math.abs(q.x-end)<eps))
   candidates.push(...ring.filter(q=>q.z>lip.min.z&&q.z<lip.max.z&&q.y>lip.min.y&&q.y<lip.max.y))
  }
  for(let i=0;i<n;i++){
   const a=ring[i],b=ring[(i+1)%n],axis=b.clone().sub(a).normalize()
   const normal=new V(1,0,0).cross(axis),offset=a.dot(normal)
   const list=candidates.filter(q=>Math.abs(q.dot(normal)-offset)<eps)
   if(list.length<3)continue
   const c=list.reduce((s,q)=>s.add(q),new V()).divideScalar(list.length)
   const angle=q=>Math.atan2(q.dot(axis)-c.dot(axis),q.x-c.x)
   list.sort((u,v)=>angle(u)-angle(v))
   for(let j=0;j<list.length;j++)skin.push(c,list[j],list[(j+1)%list.length])
  }
 }
 panels(sleeve,true)
 if(tube)panels(tube,false)
 const edge=new Map(),all=points.concat(skin)
 for(let i=0;i<all.length;i++){
  const a=all[i],b=all[i%3===2?i-2:i+1]
  if(Math.abs(a.x-end)<eps&&Math.abs(b.x-end)<eps)edge.set(key(a),[a,b])
 }
 const paths=[]
 while(edge.size){
  const loop=[]
  let k=edge.keys().next().value
  while(edge.has(k)){
   const [a,b]=edge.get(k)
   loop.push(a)
   edge.delete(k);k=key(b)
  }
  paths.push(loop)
 }
 const flat=loop=>loop.map(q=>new T.Vector2(q.y,q.z))
 const area=loop=>Math.abs(T.ShapeUtils.area(flat(loop)))
 paths.sort((a,b)=>area(b)-area(a))
 const [face,...holes]=paths.map(flat)
 const path=paths.flat()
 // A centre fan avoids diagonal seams across the mating face. Intersect
 // each edge half-plane with the centreline to find a valid fan origin.
 let low=-Infinity,high=Infinity
 if(!holes.length)for(let i=0;i<path.length;i++){
  const a=path[i],b=path[(i+1)%path.length]
  if(a.z===b.z)continue
  const h=a.y-a.z*(b.y-a.y)/(b.z-a.z)
  if(b.z<a.z)low=Math.max(low,h);else high=Math.min(high,h)
 }
 if(path.length&&!holes.length&&low<high){
  const c=new V(end,(low+high)/2,0)
  for(let i=0;i<path.length;i++)skin.push(c,path[(i+1)%path.length],path[i])
 }else if(path.length)for(const [i,j,k] of T.ShapeUtils.triangulateShape(face,holes))skin.push(path[i],path[k],path[j])
 const under=new T.BufferGeometry().setFromPoints(skin)
 under.computeVertexNormals()
 under.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(skin.length*2),2))
 foot.geometry=mergeGeometries([g,under])
}
// Replace just the two flat faces of the rounded support. The original
// edge rolls stay in place, and the rod outline closes the inner wall.
function piercedSupport(foot,rim){
 const g=foot.geometry,p=g.attributes.position,ix=g.index.array,flat=new T.Box3(),edges=[]
 g.computeBoundingBox()
 const h=g.boundingBox.max.z
 for(let i=0;i<ix.length;i+=3){
  const tri=[ix[i],ix[i+1],ix[i+2]]
  if(tri.every(j=>Math.abs(p.getZ(j))===h))for(const j of tri)flat.expandByPoint(new V().fromBufferAttribute(p,j))
  else edges.push(...tri)
 }
 g.setIndex(edges)
 const {max:{x,y}}=flat,rect=new T.Shape()
 rect.moveTo(-x,-y).lineTo(x,-y).lineTo(x,y).lineTo(-x,y).closePath()
 foot.updateWorldMatrix(true,false)
 const inverse=foot.matrixWorld.clone().invert()
 rect.holes.push(new T.Path(rim.map(point=>{
  const q=point.clone().applyMatrix4(inverse)
  return new T.Vector2(q.x,q.y)
 })))
 const core=new T.ExtrudeGeometry(rect,{depth:2*h,bevelEnabled:false}).translate(0,0,-h)
 const q=core.attributes.position,kept=[]
 for(let i=0;i<q.count;i+=3){
  const tri=[i,i+1,i+2]
  if(tri.every(j=>q.getZ(j)===q.getZ(i))||tri.some(j=>Math.abs(q.getX(j))<x&&Math.abs(q.getY(j))<y))kept.push(...tri)
 }
 core.setIndex(kept)
 foot.geometry=mergeGeometries([g,core])
 g.dispose();core.dispose()
}
function magBody(model,id){
 const {mag,release,housing}=trayModel(id)
 for(const child of mag.children)model.mag.add(child.clone())
 model.housing=add(group(model.body),housing.geometry.clone(),housing.material,...model.mag.position.toArray())
 model.housing.rotation.x=model.mag.rotation.x-PI/2
 if(id===COLT)model.housing.rotateOnWorldAxis(new V(0,0,1),model.mag.rotation.z)
 model.releaseButton=release.clone()
 model.root.add(model.releaseButton)
 // A unitless game part, in the tray's artwork frame. All faces (including
 // the end pressing against the existing trim) travel with the same button.
 const link=group(model.releaseButton)
 link.name='bearing'
 link.position.copy(model.mag.position).sub(release.position)
 link.quaternion.copy(model.mag.quaternion)
 const {box:{w,d}}=shapes(id)
 const trim=mag.getObjectByName('trim')
 trim.geometry.computeBoundingBox()
 const end=trim.position.y+trim.geometry.boundingBox.min.y-.019
 const edge=id?.178:-.194
 let entry=model.releaseButton.children[0]
 if(id===COLT){
  // Reuse the original toy's sliding contact assembly under the grip.
  const start=release.position.clone().sub(model.mag.position).applyQuaternion(link.quaternion.clone().invert())
  const outer=-d/2-.083,side=w/2+.039,back=d/2+.017
  box(link,steel,start.x,start.y,(start.z+outer)*.5,.048,.048,outer-start.z)
  box(link,steel,(side+start.x)*.5,start.y,outer,start.x-side,.048,.046)
  box(link,steel,side,.5*(.236+start.y),outer,.026,Math.abs(.236-start.y),.046)
  box(link,steel,side,.236,(outer+back)*.5,.024,.04,back-outer)
  box(link,worn,(side+edge)/2,.236,back+.004,side-edge,.04,.013)
 }else if(id){
  box(link,steel,-.004,.356,-.207,.048,.244,.022,.004)
  box(link,steel,.128,.236,-.201,.294,.052,.012,.003)
  box(link,steel,.272,.236,-.015,.010,.052,.382,.003)
  box(link,worn,.223,.236,.172,.106,.052,.010,.003)
 }else{
  box(link,steel,-.343,.222,.134,.024,.114,.087,.005)
  entry=box(link,worn,-.27,.222,.169,.164,.074,.016,.004)
 }
 const y=id?.236:.222,z=d/2
 const stem=box(link,worn,edge,(end+y)/2,z+.023,.052,y-end,.012,.003)
 // The sloping surface can be pushed aside by an entering tray. There
 // is no matching slot, extra solid, or trigger volume on the tray.
 const face=plate(link,steel,[[z+.0003,end],[z+.035,end],[z+.035,end-.048],[z+.019,end-.048],[z+.0003,end-.008]],.052,.026,0)
 face.name='contactFace'
 face.rotation.y=-PI/2;face.position.x=edge
 model.root.updateMatrixWorld(true)
 const {button}=shapes(id)
 clearPanel(model.housing,entry,button,!!id)
 clearPanel(model.housing,stem,button)
}
function common(){
 const root=group(),body=group(root),mag=group(root),trigger=group(root),handle=group(root)
 return {root,body,mag,trigger,handle,window:group(root)}
}
// Thin exterior stampings. Centre the depth so they can face either axis.
function stamping(g,m,shape,depth,bevel=.006){
 const geo=new T.ExtrudeGeometry(shape,{depth,curveSegments:14,bevelSize:bevel,bevelThickness:bevel,bevelSegments:3})
 geo.translate(0,0,-depth/2)
 return add(g,geo,m)
}
function opening(shape,x,y,r){
 const cut=new T.Path()
 cut.absarc(x,y,r,0,2*PI)
 shape.holes.push(cut)
}
// Keep the pressed outline and its outer planes. Solid extrusions across
// the space between the side walls used to fill the moving parts' path.
export function sideSkins(g,m,shape,depth,bevel,wall,holes=[]){
 if(Array.isArray(shape))shape=new T.Shape(shape.map(p=>new T.Vector2(...p)))
 for(const [x,y,r] of holes)opening(shape,x,y,(r+bevel)/Math.cos(PI/28))
 for(const s of [-1,1]){
  const geo=new T.ExtrudeGeometry(shape,{depth:wall/2,curveSegments:14,bevelSize:bevel,bevelThickness:wall/4,bevelSegments:3})
  add(g,geo,m,0,0,s*(depth/2+bevel-wall/2)-wall/4)
 }
}
function peep(g,m,x,y,r){
 const tab=new T.Shape()
 tab.moveTo(-r,-.19).lineTo(r,-.19).lineTo(r,0).absarc(0,0,r,0,PI)
 opening(tab,0,0,r*.47)
 const eye=stamping(g,m,tab,.035)
 eye.rotation.y=PI/2
 eye.position.set(x,y,0)
 return eye
}
function patina(...args){
 const m=metal(...args),grainShader=m.onBeforeCompile
 m.onBeforeCompile=s=>{
  grainShader(s)
  s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>',`
   #include <color_fragment>
   vec2 patchUv=vRoughnessMapUv*.017;
   float oxide=texture2D(roughnessMap,patchUv).r-.71;
   float marks=texture2D(roughnessMap,patchUv*vec2(1.9,4.6)).r-.71;
   diffuseColor.rgb*=1.+oxide*vec3(.69,.55,.44)+.38*marks;
  `)
 }
 return m
}
// Draw the rim of a window in side view, including the rounded corners.
function openingRows(x,w,y,h,corner){
 return Array.from({length:17},(_,i)=>{
  const dy=h*.5*Math.sin(PI*(i/16-.5))
  const arc=Math.max(0,Math.abs(dy)-h*.5+corner)
  const half=w*.5-corner+Math.sqrt(Math.max(0,corner*corner-arc*arc))
  return [y+dy,x-half,x+half]
 })
}
// Sweep the inner and outer skins together. Every opening has its own
// edge faces so picking and loose-body contacts see the same gap.
function slottedTube(g,m,x0,x1,r,inner,near,far=[],channel,section){
 const positions=[],normals=[],uv=[]
 function quad(a,b,c,d,sign=0){
  const n=sign?null:b.clone().sub(a).cross(c.clone().sub(a)).normalize()
  for(const p of [a,b,c,c,d,a]){
   positions.push(p.x,p.y,p.z)
   const dir=n??new V(0,p.y,p.z).normalize().multiplyScalar(sign)
   normals.push(dir.x,dir.y,dir.z)
   uv.push(p.x,Math.atan2(p.y,p.z))
  }
 }
 function row(angle,l,h){
  return [x0,l,h,x1].map(x=>[r,inner].map(r0=>new V(x,r0*Math.sin(angle),r0*Math.cos(angle))))
 }
 const wall=(a,b)=>quad(a[0],b[0],b[1],a[1])
 function link(a,b,open){
  if(section)section.push(a[0])
  if(!open){wall(a[0],b[0]);wall(b[3],a[3])}
  for(let i=0;i<3;i++){
   if(i===1&&open)continue
   if(a[i][0].x===a[i+1][0].x&&b[i][0].x===b[i+1][0].x)continue
   quad(a[i][0],a[i+1][0],b[i+1][0],b[i][0],1)
   quad(b[i][1],b[i+1][1],a[i+1][1],a[i][1],-1)
   if(open){wall(a[i],b[i]);wall(b[i+1],a[i+1])}
  }
 }
 const cuts=[]
 if(near.length)cuts.push(near.map(([y,l,h])=>[Math.asin(y/r),l,h]))
 if(far.length)cuts.push(far.map(([y,l,h])=>[PI-Math.asin(y/r),l,h]).reverse())
 if(channel){
  const angle=Math.asin(channel.depth/(2*inner)),n=Math.ceil(angle*20)
  const l=Math.max(x0,channel.start),h=Math.min(x1,channel.end)
  cuts.push(Array.from({length:n+1},(_,j)=>[1.5*PI+(2*j/n-1)*angle,l,h]))
 }
 for(let i=0;i<cuts.length;i++){
  const cut=cuts[i],next=cuts[(i+1)%cuts.length][0]
  let a=row(...cut[0])
  wall(a[1],a[2])
  for(const line of cut.slice(1)){
   const b=row(...line)
   link(a,b,true);a=b
  }
  wall(a[2],a[1])
  const [angle,l,h]=cut.at(-1),span=next[0]-angle+(i===cuts.length-1?2*PI:0)
  const n=Math.ceil(span*10)
  for(let j=1;j<=n;j++){
   const t=j/n,b=row(angle+t*span,l+t*(next[1]-l),h+t*(next[2]-h))
   link(a,b,false);a=b
  }
 }
 const geometry=new T.BufferGeometry()
 geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
 geometry.setAttribute('normal',new T.Float32BufferAttribute(normals,3))
 geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
 add(g,geometry,m)
}
// One pickable workbench unit per group. Batch opaque faces only inside it.
function benchPart(parent,code){
 const part=group(parent)
 part.userData.bench=code
 return part
}
// Close exposed wire ends before batching. The narrow rods then remain a
// single closed contact mesh when they are loose on the table.
function sealWire(mesh){
 const g=mesh.geometry,{tubularSegments,radialSegments:r}=g.parameters
 const ix=Array.from(g.index.array),last=tubularSegments*(r+1)
 for(let j=1;j<r-1;j++)ix.push(0,j,j+1,last,last+j+1,last+j)
 g.setIndex(ix)
}
// Only tag the cloned end plate and its two surface details. The shared
// tray, its indexed first skin and each individual convex mesh stay intact.
function markBasePlate(model,id,code){
 model.basePlate=code
 const end=-shapes(id).box.length
 for(const m of model.mag.children)if(m.position.y<=end)m.userData.bench=code
}
// The sewn ends travel with the fabric. The sliding buckle is its own item.
function wovenSling(g,slider,points,z,colour,trim){
 const path=new T.CatmullRomCurve3(points.map(([x,y])=>new V(x,y,0)))
 const strip=[],cloth=metal(colour,.89,.02)
 cloth.map=texture(64,(c,n)=>{
  c.fillStyle='#ededed';c.fillRect(0,0,n,n)
  for(let i=0;i<n;i+=2){
   c.fillStyle='#cacaca';c.fillRect(0,i,n,1)
   c.fillStyle='#dedede';c.fillRect(i,0,1,n)
  }
 })
 cloth.map.repeat.set(2,2)
 for(const sign of [-1,1])for(let j=0;j<=36;j++){
  const t=sign<0?j/36:1-j/36,p=path.getPoint(t),d=path.getTangent(t)
  strip.push([p.x-sign*d.y*.065,p.y+sign*d.x*.065])
 }
 plate(g,cloth,strip,.017,z,.003)
 const p=path.getPoint(.58),d=path.getTangent(.58),buckle=group(slider,p.x,p.y,z)
 buckle.rotation.z=Math.atan2(d.y,d.x)
 for(const side of [-1,1]){
  box(buckle,trim,0,side*.079,0,.166,.014,.049)
  box(buckle,trim,side*.076,0,side*.019,.015,.164,.014)
 }
 box(buckle,trim,0,0,.019,.021,.164,.014)
 flatten(buckle)
 // Reuse both edges of the strip so folded cloth follows the same bends.
 const fold=(from,to)=>[...strip.slice(from,to+1),...strip.slice(strip.length-to-1,strip.length-from)]
 return {cloth,path,fold}
}
export const guideProfile={wellOffset:.38,length:.245,recess:.154,edge:.157,step:.023,liner:.094}
export function sten(){
 const model=common(),{body,mag,handle,trigger}=model
 const g=benchPart(body,'A1')
 const shroud=benchPart(body,'A2'),barrel=benchPart(body,'A3'),side=benchPart(body,'A4'),lower=benchPart(body,'A5')
 const stock=benchPart(body,'C1'),sling=benchPart(body,'C2'),front=benchPart(body,'D1'),rear=benchPart(body,'D2')
 model.moreParts={
  A1:'管形机身',A2:'穿孔护筒',A3:'枪管',A4:'侧置弹匣座',A5:'扳机盒与护圈',
  A6:'机身后盖',A7:'扳机盒前罩',A8:'前罩槽头螺钉',A9:'下盒后横销',
  B1:'拉机柄',B2:'弹匣壳',B4:'扳机',B5:'A / R 横钮',B6:'匣座拉钮',B7:'匣座外露簧',B8:'弹匣底板',B9:'下盒侧簧夹',
  C1:'T 形托与三角托耳',C2:'英式织带与挂钩',C3:'黄铜调节扣',D1:'片状准星',D2:'孔式照门'
 }
 const cap=benchPart(body,'A6'),panel=benchPart(body,'A7'),screw=benchPart(body,'A8'),pin=benchPart(body,'A9')
 const selector=benchPart(body,'B5'),knob=benchPart(body,'B6'),coil=benchPart(body,'B7'),clip=benchPart(body,'B9')
 handle.userData.bench='B1'
 mag.userData.bench='B2'
 trigger.userData.bench='B4'
 const {tube:outer,wall}=shapes(0)
 const channel=model.channel={start:.159,end:1.754,depth:.18,side:.336/2+.018-wall}
 const oxide=patina(0x353535,.82,.74),pressed=patina(0x3d3c39,.84,.68)
 // NAM.1978-11-73-1. The perforated heel and triangular brace stay on
 // the T stock. Keep the strap clear of the side tray and the trigger.
 const heel=new T.Shape()
 heel.absarc(0,-.539,.225,PI,2*PI).absarc(0,.539,.225,0,PI)
 for(const y of [-.539,.539])opening(heel,0,y,.136)
 const butt=stamping(stock,oxide,heel,.039,.009)
 butt.rotation.y=PI/2
 butt.position.set(-4.975,-1.143,0)
 cyl(stock,pressed,-3.05,-.769,0,.099,3.91).rotation.z=-PI/2+.192
 cyl(stock,pressed,-4.932,-1.135,0,.131,.067,'x',.105)
 const ear=new T.Shape()
 ear.moveTo(-1.991,-.604).lineTo(-1.123,-.437).lineTo(-1.123,-.813)
 ear.quadraticCurveTo(-1.297,-.831,-1.554,-1.135).quadraticCurveTo(-1.618,-1.194,-1.673,-1.126)
 opening(ear,-1.594,-.82,.169)
 stamping(stock,pressed,ear,.044,.01)
 // The upper edge of the end plate rests against the curved cap. A solid
 // rectangle here started inside the cap and the casing on every release.
 const capRadius=.255,capX=-1.127,capWidth=.081,postHalf=.347/2,back=-1.125-.085/2,joint=capX+capWidth/2
 const post=new T.Shape(),arc=capRadius/Math.cos(PI/48),a=Math.acos(postHalf/arc)
 post.moveTo(-postHalf,-.7975).quadraticCurveTo(-postHalf,-.8155,-postHalf+.018,-.8155)
 post.lineTo(postHalf-.018,-.8155).quadraticCurveTo(postHalf,-.8155,postHalf,-.7975)
 post.absarc(0,0,arc,-a,a-PI,true)
 const saddle=stamping(stock,pressed,post,joint-back,0)
 saddle.rotation.y=PI/2
 saddle.position.x=(joint+back)/2
 const brass=metal(0x8e7648,.62)
 wovenSling(sling,benchPart(body,'C3'),[[-2.047,-.786],[-1.784,-1.195],[-1.107,-1.569],[.16,-1.714],
  [1.748,-1.482],[2.836,-.978],[3.651,-.349]],.117,0x79704f,brass)
 const loop=[[-2.048,-.783,.117],[-2.052,-.738,-.106],[-2.054,-.539,-.118],[-2.049,-.436,.003],[-2.045,-.532,.128]]
 add(sling,new T.TubeGeometry(new T.CatmullRomCurve3(loop.map(p=>new V(...p)),true),36,.016,12,true),brass)
 sealWire(tube(sling,oxide,[[3.596,-.331,.126],[3.656,-.392,.121],[3.771,-.279,.112],[3.798,-.169,.101],[3.74,-.142,.096]],.016))
 sideSkins(lower,pressed,[[-1.068,-.141],[-1.068,-.815],[-.311,-.815],[-.311,-.67],[-.262,-.613],[.078,-.613],[.134,-.563],[.134,-.141]],.336,.018,wall,
  [[-.115,-.44,.08*1.18],[-.834,-.568,.022*1.18]])
 sideSkins(panel,pressed,[[-.288,-.692],[-.245,-.64],[.1,-.64],[.159,-.593],[.159,-.15],[1.469,-.15],[1.415,-.264],[.626,-.743],[.412,-.841],[.225,-.872],[.074,-.867],[-.117,-.828],[-.288,-.778]],.335,.016,wall,
  [[.664,-.414,.046*1.18]])
 // Keep the two exposed ends of each transverse detail on one item.
 cyl(selector,pressed,-.115,-.44,0,.078,.376,'z')
 for(const s of [-1,1]){
  box(lower,oxide,.199,-.184,s*(.366-wall)/2,2.545,.069,wall,wall/2)
  cyl(pin,steel,-.834,-.568,s*(.187-wall/2),.021,wall,'z')
  cyl(screw,steel,.664,-.414,s*(.1845-wall/2),.037,wall,'z')
  const seam=joint+.031*1.17
  weld(lower,[[seam,-.431,s*.171],[seam+.003,-.624,s*.173],[seam+.018,-.757,s*.174]],.031)
  rivet(selector,-.115,-.44,s*.187,s,.08)
  stamp(selector,s>0?'A':'R',-.115,-.44,s*.222,.078,.092,s)
  rivet(pin,-.834,-.568,s*.186,s,.022)
  rivet(screw,.664,-.414,s*.184,s,.046,true)
  box(panel,steel,.312,-.222,s*.202,.306,.076,.06,.009)
  for(const x of [.209,.312,.415])cyl(panel,dark,x,-.222,s*.233,.018,.003,'z',.018,12)
  box(panel,pressed,.312,-.302,s*.182,.121,.171,.052,.026)
 }
 // Repeat the first seven radii independently of the canvas texture.
 // Its original stream used 512*512*2 + 1300*8 draws, then 20 for the seams.
 weld(lower,[[-.006,-.621,.181],[.092,-.603,.184],[.139,-.556,.185]],.024,seeded(0x2a25938d))
 sealWire(tube(clip,steel,[[-.788,-.577,.216],[-.347,-.694,.216],[-.296,-.705,.216]],.019))
 box(clip,pressed,-.267,-.715,.219,.147,.102,.061,.023)
 const guard=new T.Shape()
 guard.moveTo(-1.046,-.788).lineTo(-1.046,-1.181).quadraticCurveTo(-1.046,-1.297,-.923,-1.297)
 guard.lineTo(-.46,-1.297).quadraticCurveTo(-.328,-1.297,-.328,-1.168).lineTo(-.328,-.78)
 guard.lineTo(-.357,-.78).lineTo(-.357,-1.168).quadraticCurveTo(-.357,-1.268,-.46,-1.268)
 guard.lineTo(-.923,-1.268).quadraticCurveTo(-1.017,-1.268,-1.017,-1.181).lineTo(-1.017,-.788)
 stamping(lower,oxide,guard,.161,.004)
 trigger.position.set(-.84,-.817,0)
 plate(trigger,steel,[[-.052,.01],[.064,.01],[.032,-.139],[.029,-.287],[.041,-.387],[.015,-.4],[-.013,-.358],[-.049,-.124]],.09,0,.01)
 // Receiver, front collar and barrel jacket.
 const track=openingRows(.39,2.023,.057,.113,.056)
 track.push([.116,-.233,-.06],[.139,-.233,-.06],[.149,-.233,.001],
  [.156,-.233,.017],[.175,-.233,.021],[.193,-.226,.015],[.201,-.212,.002])
 const section=[]
 slottedTube(g,oxide,joint,1.725,outer,.218,track,[],channel,section)
 slottedTube(g,oxide,1.724,2.69,outer,.218,openingRows(2.164,.732,.013,.267,.05),openingRows(2.208,.551,-.009,.325,.019),channel)
 slottedTube(side,oxide,1.754,2.679,.274,.239,openingRows(2.164,.704,.013,.252,.048),openingRows(2.208,.548,-.009,.348,.025))
 cyl(cap,pressed,-1.188,0,0,.205,.136)
 cyl(cap,oxide,capX,0,0,capRadius,capWidth)
 // The short exposed rim behind the cap follows the original section.
 // Omit the tube buried inside the cap, retaining both exposed ends.
 const rimStart=-1.17,rimPath=i=>section.map(pair=>new T.Vector2(-pair[i].z,pair[i].y))
 const lip=new T.Shape(rimPath(0))
 model.linerContact={shell:rimPath(0),support:lower}
 lip.holes.push(new T.Path(rimPath(1)))
 const ring=new T.ExtrudeGeometry(lip,{depth:back-rimStart,bevelEnabled:false})
 add(cap,ring,oxide,rimStart).rotation.y=PI/2
 const sightBand=cyl(g,pressed,-.977,0,0,.252,.105)
 linedRim(cyl(g,steel,-.911,0,0,.243,.015),.218)
 const rest=cyl(g,oxide,2.835,0,0,.231,.29)
 const collar=cyl(g,steel,2.987,0,0,.225,.052)
 slottedTube(g,steel,1.7,1.746,.26,.237,[],[],channel)
 const rim=lathe(side,steel,[[2.668,.239],[2.668,.273],[2.69,.273],[2.69,.239],[2.668,.239]])
 seatSkin(jacket(shroud,3.01,.942,.21),collar)
 lathe(shroud,pressed,[[3.944,.123],[3.944,.224],[3.965,.224],[3.965,.123],[3.944,.123]])
 const stem=cyl(barrel,dark,3.49,0,0,.117,1.1)
 muzzle(barrel,3.953,5,.107,oxide)
 // Sights and visible stamped details.
 const peepTab=peep(rear,oxide,-.994,.366,.084)
 peepTab.updateMatrix()
 peepTab.geometry.applyMatrix4(peepTab.matrix)
 peepTab.position.set(0,0,0);peepTab.rotation.set(0,0,0)
 seatSkin(peepTab,sightBand)
 linedRim(sightBand,.218)
 const {points,segments}=rim.geometry.parameters
 const [backEdge,frontEdge]=points.slice(1,3),width=frontEdge.y-backEdge.y
 const shoulder=new T.Mesh(new T.CylinderGeometry(frontEdge.x,frontEdge.x,width,segments))
 shoulder.position.x=Math.fround(frontEdge.y)-width/2;shoulder.rotation.z=rim.rotation.z
 seatSkin(box(front,black,2.774,.229,0,.186,.065,.204,.012),shoulder,rest)
 shoulder.geometry.dispose()
 const port=[2.196,.02,.395],mouth=port[0]+guideProfile.wellOffset+guideProfile.length
 const {height,radiusTop}=stem.geometry.parameters
 linedRim(rest,guideProfile.recess,[mouth-guideProfile.step,guideProfile.edge],[mouth,guideProfile.liner],[stem.position.x-height/2,radiusTop])
 linedRim(collar,radiusTop)
 plate(front,pressed,[[2.712,.24],[2.764,.356],[2.786,.356],[2.83,.245]],.034,0,.006)
 handle.position.set(-.058,.056,.23)
 cyl(handle,steel,0,0,.068,.048,.161,'z')
 cyl(handle,pressed,0,0,.155,.094,.093,'z',.091)
 add(handle,new T.SphereGeometry(.092,24,14),steel,0,0,.195).scale.z=.44
 mag.position.set(2.208,-.009,-.726);mag.rotation.x=PI/2
 magBody(model,0)
 markBasePlate(model,0,'B8')
 side.add(model.housing.parent)
 model.releaseButton.userData.bench='B3'
 model.housing.material=pressed
 for(const part of mag.children)if(part.material===blue)part.material=pressed
 box(side,black,1.881,.014,-.505,.012,.20,.365,.004)
 box(side,steel,1.978,.195,-.395,.192,.048,.157,.018)
 stamp(side,'STEN MK II',2.318,.204,-.491,.361,.073).rotation.set(-PI/2,0,-PI/2)
 // Visible spring on the forward side of this museum example only.
 const shaft=cyl(knob,black,2.589,0,-.408,.033,.333,'z')
 const edgeX=new T.Box3().setFromObject(model.housing,true).max.x
 const outline=[]
 const at=i=>new T.Vector2(2.589+.079*Math.sin(i*PI/24),-.079*Math.cos(i*PI/24))
 for(let i=0;i<48;i++){
  const a=at(i),b=at(i+1)
  if(a.x>=edgeX)outline.push(a)
  if((a.x>=edgeX)!==(b.x>=edgeX))outline.push(a.clone().lerp(b,(edgeX-a.x)/(b.x-a.x)))
 }
 stamping(knob,steel,new T.Shape(outline),.032,0).position.z=-.578
 const seat=cyl(knob,steel,2.589,0,-.533,.052,.067,'z')
 // One tangent at each original rod vertex, meeting its neighbours at
 // half an angular step. This seats each vertex without coincident faces.
 const count=shaft.geometry.parameters.radialSegments,tangent=Math.tan(PI/count)
 const src=shaft.geometry.attributes.position
 shaft.updateWorldMatrix(true,false)
 const bore=Array.from({length:src.count},(_,i)=>{
  const x=src.getX(i),z=src.getZ(i)
  return new V(x+tangent*z,src.getY(i),z-tangent*x).applyMatrix4(shaft.matrixWorld)
 })
 trimInterface(side,shaft,bore)
 const foot=box(side,steel,2.583,0,-.308,.176,.113,.023,.009)
 piercedSupport(foot,bore.slice(0,count))
 const wind=Array.from({length:97},(_,i)=>[2.589+.04*Math.cos(i*PI/6),.04*Math.sin(i*PI/6),-.322-i*.00188])
 const wire=new T.TubeGeometry(new T.CatmullRomCurve3(wind.map(p=>new V(...p))),192,.008,10)
 wire.computeBoundingBox()
 const lo=new T.Box3().setFromObject(seat,true).max.z,hi=new T.Box3().setFromObject(foot,true).min.z
 const span=wire.boundingBox.max.z-wire.boundingBox.min.z
 wire.translate(0,0,-wire.boundingBox.min.z)
 wire.scale(1,1,(hi-lo)/span)
 wire.translate(0,0,lo)
 // Preserve the closed wire, its winding and its outer contour. On each
 // segment seat only the overlapping inside vertices against the shaft.
 const {path,tubularSegments:n,radialSegments:r}=wire.parameters
 const p=wire.attributes.position,centre=shaft.position.clone().setZ(0)
 const radial=i=>path.getPointAt(i/n).setZ(0).sub(centre).normalize()
 for(let i=0;i<n;i++){
  const normal=radial(i).add(radial(i+1)).normalize()
  for(let j=i*(r+1);j<(i+2)*(r+1);j++){
   const v=new V().fromBufferAttribute(p,j),gap=shaft.geometry.parameters.radiusTop-normal.dot(v.clone().sub(centre))
   if(gap>0)p.setXYZ(j,v.x+normal.x*gap,v.y+normal.y*gap,v.z)
  }
 }
 wire.computeVertexNormals()
 sealWire(add(coil,wire,worn))
 seatSurfaces({lower,panel})
 for(const part of [g,shroud,barrel,side,lower,stock,sling,front,rear,cap,panel,screw,pin,selector,knob,clip])flatten(part)
 return {...model,port,tip:5}
}
export function m3(){
 const model=common(),{root,body,mag,handle,trigger}=model
 const g=benchPart(body,'A1')
 const barrel=benchPart(body,'A2'),collar=benchPart(body,'A3'),shellBox=benchPart(body,'A4')
 const frame=benchPart(body,'C1'),stock=benchPart(body,'C2'),sling=benchPart(body,'C3')
 const front=benchPart(body,'D1'),rear=benchPart(body,'D2')
 model.moreParts={
  A1:'冲压机身与背带耳',A2:'枪管',A3:'前端滚花箍',A4:'曲柄外罩与匣座',A5:'前箍止动片',A6:'外罩横销',A7:'横销开口销',
  B1:'右侧曲柄臂',B3:'弹匣壳',B5:'扳机',B6:'曲柄握钮',B7:'曲柄轴销',B8:'弹匣底板',B9:'防尘盖铰销',B10:'扳机护圈',
  C1:'冲压握把与下框',C2:'钢丝托',C3:'美式织带',C4:'钢丝托横钮',C5:'侧置油壶',C6:'油壶盖',C7:'织带调节扣',
  D1:'准星与底座',D2:'照门与护耳'
 }
 const knob=benchPart(handle,'B6'),pivot=benchPart(body,'B7')
 const hinge=benchPart(body,'B9'),bow=benchPart(body,'B10'),button=benchPart(body,'C4')
 const oil=benchPart(body,'C5'),oilCap=benchPart(body,'C6')
 const catchPlate=benchPart(body,'A5'),cross=benchPart(body,'A6'),cotter=benchPart(body,'A7')
 handle.userData.bench='B1'
 mag.userData.bench='B3'
 trigger.userData.bench='B5'
 const {tube:outer,wall}=shapes(1)
 const channel=model.channel={start:-.68,end:1.191,depth:.18,side:.251-.069-wall}
 const phosphate=patina(0x414042,.83,.72),pressed=patina(0x494644,.86,.68),oiled=patina(0x383638,.75,.76)
 // The two rails form a single narrow loop on the early museum example.
 const rail=[[-.703,-.283,.238],[-1.636,-.283,.238],[-4.47,-.283,.238],[-4.775,-.285,.212],[-4.901,-.327,.193],[-4.961,-.428,.18],[-4.949,-.62,.166],[-4.925,-.959,.158],[-4.948,-1.302,.142],[-4.958,-1.392,.101]]
 sealWire(tube(stock,oiled,[...rail,[-4.959,-1.43,0],...rail.slice().reverse().map(([x,y,z])=>[x,y,-z])],.045))
 cyl(button,pressed,-1.157,-.411,0,.054,.611,'z')
 for(const s of [-1,1]){
  lathe(g,phosphate,[[-1.611,.049],[-1.611,.065],[-1.606,.068],[-.672,.068],[-.668,.065],[-.668,.049],[-1.611,.049]]).position.set(0,-.283,s*.238)
  const ear=new T.Shape([[-1.236,-.345],[-1.212,-.449],[-1.157,-.503],[-1.06,-.493],[-.796,-.364],[-.797,-.345]].map(p=>new T.Vector2(...p)))
  opening(ear,-1.157,-.411,(.054+.009)/Math.cos(PI/28))
  stamping(g,pressed,ear,.055,.009).position.z=s*.256
  rivet(button,-1.157,-.411,s*.305,s,.061,false,oiled)
  cyl(button,dark,-1.157,-.411,s*.34,.026,.009,'z')
 }
 // Rounded pressed shell with the fine ridges along its join.
 lathe(g,phosphate,[[-1.627,0],[-1.627,.188],[-1.621,.231],[-1.605,.267],[-1.574,.291],[-1.515,outer],[-1.515,0]])
 slottedTube(g,phosphate,-1.516,2.22,outer,.283,openingRows(1.34,.949,.067,.226,.043),[],channel)
 lathe(g,phosphate,[[2.219,.242],[2.219,outer],[2.301,.277],[2.33,.265],[2.33,.242],[2.219,.242]])
 sealWire(tube(g,pressed,[[-1.618,.225,0],[-1.571,.298,0],[-1.475,.306,0],[1.77,.309,0],[2.17,.309,0]],.01))
 const lower=new T.Shape()
 // The upper edge runs beneath the existing rail sleeve. The button bore
 // opens into this edge, so a fully enclosed circular hole would overlap it.
 const bevel=.066,under=rail[0][1]-.068-bevel,lip=(.054+bevel)/Math.cos(PI/28)
 const angle=Math.asin((-.411-under)/lip)
 lower.moveTo(-1.552,under).bezierCurveTo(-1.552,-.422,-1.226,-.407,-1.34,-.739)
 lower.lineTo(-1.605,-1.49).quadraticCurveTo(-1.634,-1.58,-1.541,-1.602).lineTo(-1.142,-1.674)
 lower.quadraticCurveTo(-1.034,-1.689,-1.013,-1.588).lineTo(-.775,-.757)
 lower.lineTo(-.775,under).absarc(-1.157,-.411,lip,-angle,angle-PI,true)
 sideSkins(frame,phosphate,lower,.307,bevel,wall)
 // Fold the forward skins underneath the transverse details. Their top
 // and leading edges meet the tube and tray, not the space inside them.
 const frontWall=new T.Shape(),offset=channel.side+wall
 const top=-Math.sqrt(outer**2-channel.side**2)-bevel
 const join=.307/2+bevel-wall-offset
 for(const s of [-1,1])box(frame,phosphate,-.775,(under-.757)/2,s*(offset+join/2),wall,under+.757,join)
 frontWall.moveTo(-.775,-.757).quadraticCurveTo(-.751,-.615,-.611,-.615).lineTo(-.296,-.615).lineTo(-.17,-.734)
 const slope=Math.atan2(.36,.53),notch=(.029+bevel)/Math.cos(PI/28)
 const distance=(.93-.661)*Math.sin(slope)-(.734-.556)*Math.cos(slope)
 const delta=Math.asin(distance/notch)
 frontWall.lineTo(.661,-.734).absarc(.93,-.556,notch,slope+PI-delta,slope+delta,true)
 frontWall.lineTo(1.191,-.374).lineTo(1.32-bevel,-.362).lineTo(1.32-bevel,top)
 frontWall.lineTo(-.668+bevel,top).lineTo(-.668+bevel,under).lineTo(-.775,under)
 sideSkins(frame,phosphate,frontWall,2*(offset-bevel),bevel,wall)
 const grip=new T.Shape()
 grip.moveTo(-1.228,-.691).quadraticCurveTo(-1.203,-.63,-1.161,-.638).lineTo(-.944,-.68)
 grip.quadraticCurveTo(-.882,-.693,-.899,-.761).lineTo(-1.111,-1.527)
 grip.quadraticCurveTo(-1.127,-1.575,-1.185,-1.566).lineTo(-1.431,-1.518)
 grip.quadraticCurveTo(-1.492,-1.507,-1.469,-1.448).lineTo(-1.228,-.691)
 const check=texture(256,(c,w)=>{
  c.fillStyle='#a5a5a5';c.fillRect(0,0,w,w)
  for(let x=-16;x<=w;x+=16)for(let y=-8;y<=w;y+=8){
   const u=x+(y%16?8:0)
   c.fillStyle='#5a5957';c.beginPath();c.moveTo(u-7,y);c.lineTo(u,y-6);c.lineTo(u+7,y);c.lineTo(u,y+6);c.fill()
   c.fillStyle='#dbdad9';c.fillRect(u-3,y-6,6,2)
  }
 })
 check.colorSpace=T.SRGBColorSpace;check.repeat.set(1.79,1.79)
 const knurl=new T.MeshStandardMaterial({color:0x727172,map:check,bumpMap:check,bumpScale:.009,metalness:.61,roughness:.82})
 for(const s of [-1,1]){
  stamping(frame,pressed,grip,.007,.018).position.z=s*.21
  stamping(frame,knurl,grip,.006,.003).position.z=s*.229
  sealWire(tube(shellBox,phosphate,[[-.68,-.519,s*.202],[-.644,-.471,s*.221],[-.25,-.359,s*.229],[-.187,-.331,s*.215]],.019))
 }
 const guard=new T.Shape()
 guard.moveTo(-.846,-.878).bezierCurveTo(-.703,-1.058,-.006,-1.131,.029,-.736)
 guard.lineTo(.05,-.736).bezierCurveTo(.016,-1.164,-.705,-1.082,-.857,-.893)
 stamping(bow,oiled,guard,.139,.003)
 trigger.position.set(-.585,-.6,0)
 plate(trigger,pressed,[[-.119,0],[.057,0],[.032,-.116],[.02,-.249],[.032,-.318],[-.102,-.304],[-.121,-.261]],.11,0,.011)
 const shell=new T.Shape()
 shell.moveTo(-.186,-.312).lineTo(1.31,-.293).lineTo(1.31,-.482)
 shell.lineTo(1.217,-.482).quadraticCurveTo(1.172,-.482,1.111,-.533)
 shell.lineTo(.764,-.784).quadraticCurveTo(.708,-.819,.599,-.819).lineTo(-.086,-.819)
 shell.quadraticCurveTo(-.206,-.819,-.206,-.715).lineTo(-.206,-.326)
 sideSkins(shellBox,pressed,shell,.469,.026,wall,[[.93,-.556,.039*1.18]])
 // The early pattern has welded sling mounts and a small external oiler.
 // The strap hangs on the far side, away from the crank and magazine.
 const {cloth,path,fold}=wovenSling(sling,benchPart(body,'C7'),[[-1.119,-.025],[-1.145,-.107],[-1.471,-.303],[-1.846,-1.198],[-1.768,-1.817],
  [-1.171,-2.069],[-.207,-1.917],[.742,-1.234],[1.104,-.488],[1.524,-.116],[1.566,-.025]],-.376,0x58573e,oiled)
 // Early webbing has two pressed C tips and a dark oval snap. All three
 // are crimped to the fabric and stay with C3 on the workbench.
 const trim=patina(0x817668,.73,.74)
 for(const [end,i] of [[0,6],[36,30]]){
  plate(sling,cloth,fold(Math.min(end,i),Math.max(end,i)),.014,-.396,.002)
  const p=path.getPoint(i/36),d=path.getTangent(i/36)
  const tip=plate(sling,trim,[[-.051,-.064],[0,-.064],[.008,-.055],[.008,.055],[0,.064],[-.051,.064],
   [-.051,.044],[-.008,.044],[-.008,-.044],[-.051,-.044]],.01,-.411,.002)
  tip.position.set(p.x,p.y,tip.position.z)
  tip.rotation.z=Math.atan2(d.y,d.x)+(end?PI:0)
  box(sling,trim,p.x,p.y,-.398,.017,.13,.018,.004).rotation.z=tip.rotation.z
 }
 const stud=path.getPoint(31/36),tangent=path.getTangent(31/36)
 const snap=cyl(sling,ink,stud.x,stud.y,-.412,.044,.016,'z',.048,24)
 snap.scale.x=1.24
 snap.rotateOnWorldAxis(new V(0,0,1),Math.atan2(tangent.y,tangent.x))
 const eyelet=lathe(sling,trim,[[-.428,.007],[-.428,.011],[-.425,.016],[-.419,.016],[-.419,.007],[-.428,.007]])
 eyelet.rotation.set(PI/2,0,0)
 eyelet.position.set(stud.x,stud.y,0)
 for(const x of [-1.119,1.566]){
  // The middle section is the line through both eyes. Catmull-Rom
  // overshot that line between its two equal controls and pierced the wrap.
  const points=[[x-.333,.002,-.313],[x-.286,.002,-.345],[x+.286,.002,-.345],[x+.333,.002,-.313]].map(p=>new V(...p))
  const support=new T.CurvePath()
  for(let i=1;i<points.length;i++)support.add(new T.LineCurve3(points[i-1],points[i]))
  const rail=new T.TubeGeometry(support,24,.023,12)
  // Identical YZ sections form one planar strip. Keep the winding and both
  // end rings. Every change of cross section retains its original faces.
  const {tubularSegments:n,radialSegments:r}=rail.parameters
  const vertices=rail.attributes.position,ix=[]
  function sameSlice(a,b){
   for(let j=0;j<=r;j++)if(vertices.getY(a+j)!==vertices.getY(b+j)||vertices.getZ(a+j)!==vertices.getZ(b+j))return false
   return true
  }
  let first=0
  for(let i=1;i<=n;i++){
   const last=i*(r+1)
   if(i<n&&sameSlice(first,last)&&sameSlice(last,last+r+1))continue
   for(let j=0;j<r;j++){
    const a=first+j,b=last+j
    ix.push(a,b,a+1,b,b+1,a+1)
   }
   first=last
  }
  rail.setIndex(ix)
  sealWire(add(g,rail,pressed))
  // The fabric ends meet the inside of the existing wrapped eye.
  for(const m of sling.children){
   if(m.material!==cloth)continue
   const p=m.geometry.attributes.position
   let cut=false
   for(let i=0;i<p.count;i++)if(Math.abs(p.getX(i)-x)<.286&&p.getY(i)>.002-.039&&p.getZ(i)+m.position.z>-.345-.024){
    p.setZ(i,-.345-.024-m.position.z)
    cut=true
   }
   if(cut)m.geometry.computeVertexNormals()
  }
  for(const s of [-1,1])box(g,phosphate,x+s*.344,.002,-.31,.191,.091,.038,.016)
  lathe(sling,cloth,[[-.064,.024],[-.064,.039],[.064,.039],[.064,.024],[-.064,.024]]).position.set(x,.002,-.345)
 }
 cyl(shellBox,phosphate,.623,-.332,-.252,.055,1.223)
 lathe(oil,oiled,[[.217,.033],[.217,.058],[.224,.065],[.905,.065],[.916,.061],[.919,.054],[.919,0],[.25,0],[.25,.033],[.217,.033]]).position.set(0,-.458,-.268)
 lathe(oilCap,steel,[[.173,0],[.173,.052],[.177,.059],[.213,.059],[.217,.054],[.217,0]]).position.set(0,-.458,-.268)
 plate(shellBox,phosphate,[[.225,-.449],[.245,-.538],[.281,-.591],[.596,-.591],[.727,-.512],[.74,-.442]],.046,-.265,.012)
 sealWire(tube(shellBox,pressed,[[1.231,-.384,-.25],[1.082,-.416,-.268],[.726,-.424,-.293],[.661,-.448,-.307]],.021))
 // The early Guide Lamp example has a visible split pin below the oiler.
 cyl(cross,steel,.93,-.556,0,.029,.55,'z')
 rivet(cross,.93,-.556,-.266,-1,.039,false,oiled)
 rivet(cross,.93,-.556,.256,1,.035,false,phosphate)
 const wire=[[.886,-.518,-.31],[.924,-.551,-.31],[.966,-.611,-.31],[.979,-.593,-.31],[.937,-.556,-.31],[.937,-.475,-.31]]
 sealWire(add(cotter,new T.TubeGeometry(new T.CatmullRomCurve3(wire.map(p=>new V(...p))),12,.008,5),worn))
 cyl(shellBox,phosphate,.479,-.327,.251,.063,1.367)
 cyl(shellBox,steel,-.098,-.327,.251,.069,.215)
 for(const x of [.112,.303])rivet(shellBox,x,-.376,.271,1,.031,false,oiled)
 sealWire(tube(g,phosphate,[[-.067,-.124,.265],[.027,-.04,.304],[.121,-.028,.306],[.556,-.028,.306],[.742,-.036,.306],[.855,-.086,.294],[1.117,-.167,.247]],.013))
 // External crank, window and raised dust cover.
 handle.position.set(1.171,-.185,.279)
 pivot.position.copy(handle.position)
 cyl(pivot,oiled,0,0,.027,.081,.166,'z')
 plate(handle,pressed,[[.073,-.021],[.025,.072],[-.054,.049],[-.59,-.324],[-.671,-.346],[-.601,-.54],[-.509,-.463],[.023,-.077]],.058,.091,.013)
 const face=plate(handle,phosphate,[[-.054,-.026],[-.114,-.034],[-.606,-.384],[-.535,-.434],[-.076,-.112]],.01,.129,.007)
 rivet(pivot,0,0,.12,1,.048,false,steel)
 // The tapered grip meets the outside plane of the arm's raised face.
 // Retain the existing slope and far end, trimming only the hidden overlap.
 face.geometry.computeBoundingBox()
 const first=face.position.z+face.geometry.boundingBox.max.z,last=.196+.219/2
 const base=.092+(.107-.092)*(last-first)/.219
 cyl(knob,oiled,-.655,-.452,(first+last)/2,base,last-first,'z',.092)
 cyl(knob,pressed,-.655,-.452,.305,.111,.053,'z',.098)
 rivet(knob,-.655,-.452,.334,1,.059,false,phosphate)
 cyl(knob,dark,-.655,-.452,.373,.026,.008,'z')
 const cover=model.cover=group(root,1.341,.242,.253)
 cover.userData.bench='B2'
 // One continuous pin. The two short knuckles stay with the cover,
 // while the broad middle knuckle stays with the pressed shell.
 const {x:hx,y:hy,z:hz}=cover.position
 cyl(hinge,oiled,hx,hy,hz,.029,1.094)
 for(const [parent,l,r] of [[g,hx-.332,hx+.332],[cover,-.531,-.338],[cover,.338,.531]]){
  const knuckle=lathe(parent,phosphate,[[l,.031],[l,.045],[l+.004,.048],[r-.004,.048],[r,.045],[r,.031],[l,.031]])
  if(parent===g)knuckle.position.set(0,hy,hz)
 }
 box(g,phosphate,hx,.21,.219,.61,.018,.068,.007).rotation.x=.808
 box(cover,phosphate,0,0,-.248,1.065,.047,.408,.018)
 for(const z of [-.064,-.423])box(cover,steel,0,0,z,1.064,.057,.039,.015)
 box(cover,oiled,0,-.026,-.237,.84,.014,.192,.006)
 cyl(cover,phosphate,0,.023,-.22,.051,.038,'y')
 for(const x of [-.41,.41])cyl(cover,grey,x,-.027,-.226,.036,.018,'y')
 mag.position.set(1.62,-.972,0);magBody(model,1)
 markBasePlate(model,1,'B8')
 shellBox.add(model.housing.parent)
 model.releaseButton.userData.bench='B4'
 model.housing.material=phosphate
 const blued=patina(0x40464d,.76,.7)
 for(const part of mag.children)if(part.material===green)part.material=blued
 const surround=lathe(shellBox,black,[[0,.079],[0,.091],[.001,.092],[.006,.092],[.007,.091],[.007,.079],[0,.079]])
 surround.rotation.set(PI/2,0,0)
 surround.position.set(1.616,-.52,-.2265)
 stamp(shellBox,'SUB-MACH. GUN',1.616,-.683,-.221,.366,.045,-1)
 stamp(shellBox,'M3',1.616,-.742,-.221,.085,.056,-1)
 // Early plain barrel and rolled collar.
 const catchFace=plate(catchPlate,oiled,[[2.114,-.275],[2.156,-.277],[2.279,-.396],[2.262,-.416],[2.134,-.31]],.072,0,.007)
 // Length-weighted centroid of the two original A1/A5 intersection loops.
 model.plateAxis=new V(2.148764133453369,-.2913089692592621,.000001225003302351979)
 peep(rear,phosphate,-1.404,.466,.074)
 for(const s of [-1,1])plate(rear,phosphate,[[-1.403,.29],[-1.403,.436],[-1.371,.425],[-1.331,.375],[-1.189,.317],[-1.172,.285]],.024,s*.063,.008)
 plate(front,phosphate,[[1.945,.294],[1.999,.404],[2.041,.426],[2.082,.407],[2.123,.307]],.045,0,.008)
 lathe(front,phosphate,[[1.972,.301],[2.091,.319],[2.142,.333],[2.19,.333],[2.192,.319],[2.192,.302],[1.972,.301]])
 // Keep the open centre and all 54 ridges on continuous surfaces. A row
 // of isolated blocks would also create 54 independent collider islands.
 lathe(collar,oiled,[[2.193,.115],[2.193,.32],[2.251,.32],[2.251,.115],[2.193,.115]])
 const profile=[[2.251,.115],[2.251,.32],[2.272,.354],[2.29,.365],[2.346,.365],[2.391,.347],[2.425,.288],[2.451,.208],[2.476,.156],[2.544,.143],[2.558,.115],[2.251,.115]]
 const rim=new T.LatheGeometry(profile.map(([x,r])=>new T.Vector2(r,x)),108)
 const p=rim.attributes.position
 for(let i=0;i<p.count;i++){
  if(p.getY(i)<2.289||p.getY(i)>2.347||Math.floor(i/profile.length)%2)continue
  p.setXYZ(i,p.getX(i)*1.015,p.getY(i),p.getZ(i)*1.015)
 }
 const teeth=rim.toNonIndexed()
 teeth.computeVertexNormals()
 add(collar,teeth,pressed).rotation.z=-PI/2
 rim.dispose()
 muzzle(barrel,2.552,5,.112,oiled)
 seatSurfaces({shellBox,cross,outer:g})
 seatSurfaces({support:g,front})
 trimInterface(collar,catchFace)
 for(const part of [g,barrel,collar,shellBox,frame,stock,sling,front,rear,button,knob,pivot,cross])flatten(part)
 return {...model,port:[1.331,.077,.42],tip:5}
}
export {box,metal,grain,cyl,plate,tube,lathe,rivet,stamp,muzzle,flatten,common,magBody,add,slottedTube}
