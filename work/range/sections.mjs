import * as T from 'three'
import {add,box,cyl,sideSkins,group,metal,slottedTube,guideProfile} from './models.mjs'
import {seatSurfaces} from './contact-surfaces.mjs'
import {cartridge} from './cartridges.mjs'
import {profileOf,validSurface} from './materials.mjs'
import {shapes,roundParts,padArc,padTravel} from './dimensions.mjs'
import {profile} from './plates.mjs'
import {classicParts} from './classic-section.mjs'
import {cutawayParts} from './cutaway-parts.mjs'
import {collection,KAR,COLT,gripAngle} from './catalog.mjs'

// Scene envelopes for the shared unitless playfield.
export const names=['枪机','供弹区','弹膛','枪管','抛壳窗','扳机组','弹匣']
export const phases=['待机','推弹','入膛','击发','抽壳','抛壳']
export const limits={items:13,points:16,holes:4}
export const original=id=>collection[id].caps[0]
export const partName=(id,i)=>(collection[id].parts||names)[i]||'板件 '+(i-6)
export const def=(id=0)=>({items:names.map(()=>({pos:[0,0,0],size:1,depth:1})),mode:collection[id].base>=KAR?1:0,capacity:original(id)})
const v=(...p)=>new T.Vector3(...p)
// Project the existing tapered, faceted body onto its own face normals.
// The first separating plane gives the spacing for two touching columns.
function columnPitch(geometry,offset){
 const p=geometry.attributes.position,ix=geometry.index.array
 const turn=new T.Matrix4().makeRotationZ(-gripAngle)
 const points=Array.from({length:p.count},(_,i)=>v().fromBufferAttribute(p,i).applyMatrix4(turn))
 const normal=v(),edge=v()
 let pitch=Infinity
 for(let i=0;i<ix.length;i+=3){
  const a=points[ix[i]]
  normal.subVectors(points[ix[i+1]],a).cross(edge.subVectors(points[ix[i+2]],a)).normalize()
  if(!normal.y)continue
  if(normal.y<0)normal.negate()
  let min=Infinity,max=-Infinity
  for(const pt of points){
   const d=pt.dot(normal)
   min=Math.min(min,d);max=Math.max(max,d)
  }
  pitch=Math.min(pitch,(max-min-offset*normal.z)/normal.y)
 }
 return pitch
}
const shades=[0x64727b,0xad8049,0x97663b,0x535c5c,0x8a8d83,0x585d59,0xa78d5d]
export function validLayout(plan,id){
 const good=p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&Math.abs(n)<12)
 return plan&&[0,1,2].includes(plan.mode)&&(id===undefined?collection.some(m=>m.caps.includes(plan.capacity)):collection[id].caps.includes(plan.capacity))&&(id===undefined||collection[id].base<KAR||plan.mode===1)&&Array.isArray(plan.items)&&plan.items.length>=7&&plan.items.length<=limits.items&&plan.items.every((a,i)=>
  a&&validSurface(a)&&Array.isArray(a.pos)&&a.pos.length===3&&a.pos.every(n=>Number.isFinite(n)&&Math.abs(n)<12)&&a.size>=.5&&a.size<=1.6&&a.depth>=.25&&a.depth<=3&&
  (i<7||Array.isArray(a.points)&&a.points.length>=3&&a.points.length<=limits.points&&a.points.every(good)&&Array.isArray(a.holes)&&a.holes.length<=limits.holes&&a.holes.every(h=>Array.isArray(h)&&h.length===3&&h.every(Number.isFinite))))
}
export function section(kit,id){
 const root=group(kit.root),skins=group(kit.root),modules=[],materials=[],entries=[]
 root.visible=false
 const [portX]=kit.port,mag=kit.magHome
 const {reach,radius,guide,rim,tube,wall,pin,roller,socket,half,button}=shapes(id)
 const seat=id?-1.47:-.99
 const classic=id>=KAR,rifle=id===KAR
 const slot=kit.code?collection.findIndex(m=>m.code===kit.code):id
 const double=id===COLT&&slot!==id
 const {live,spent,base:heel,radius:roundRadius}=cartridge(id,kit.code)
 const casing=kit.mag.children[0]
 if(!casing.geometry.boundingBox)casing.geometry.computeBoundingBox()
 const step=kit.spacing??(id?.094:.091)
 // Staggered rows touch the adjacent column and the inside of the tray.
 const diameter=roundRadius*2
 const stagger=double?casing.geometry.boundingBox.max.z-roundRadius:id===COLT?0:Math.sqrt(diameter**2-step**2)/2
 const spacing=double?columnPitch(live.getObjectByName('body').geometry,2*stagger):step
 const firstStep=id===COLT?spacing:Math.sqrt(diameter**2-stagger**2)
 const top=id===COLT?-mag.y/Math.cos(gripAngle):id?-mag.y:-mag.z
 const liftSpan=double?top-socket.length:id===COLT?spacing:rim+roundRadius
 const feedX=kit.feedX??mag.x
 const well=kit.well??(portX+(id?.51:guideProfile.wellOffset)),mouth=well+(rifle?.176:id===COLT?.311:guideProfile.length)
 const swatches=shades.map(color=>metal(color,.56,.59))
 const edge=metal(0xaaa99b,.44,.72),line=metal(0x252b2e,.7,.2)
 const base=[
  [well-half-reach+heel-(classic?.004:.014),0,0],[feedX,classic?0:id?-.12:0,id?0:-.125],[well,0,0],[(mouth+kit.tip)/2,0,0],
  [portX,0,classic?kit.port[2]:id?.251:.222],[kit.trigger.position.x,kit.trigger.position.y,0],mag.toArray()
 ]
 let layout=def(slot),lit=-1,visible=false,hiding=false
 function item(i){
  const g=group(i>=7?skins:root)
  const m=swatches[i%swatches.length].clone()
  const baseShader=swatches[i%swatches.length].onBeforeCompile
  m.customProgramCacheKey=()=>m.userData.wood?'timber':'machined'
  m.onBeforeCompile=s=>{
   baseShader(s)
   s.uniforms.fray=m.userData.fray
   s.fragmentShader='uniform float fray;\n'+s.fragmentShader.replace('#include <color_fragment>',`
    #include <color_fragment>
    if(fray>0.1){
     vec2 cut=vRoughnessMapUv;
     float line=fract(cut.y*3.8+0.16*sin(cut.x*59.)+0.045*sin(cut.x*143.));
     if(line<fray*.075)diffuseColor.rgb*=.15;
    }`)
   if(m.userData.wood)s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>',`
    #include <color_fragment>
    vec2 uvWood=vRoughnessMapUv;
    float ring=uvWood.x*123.0+2.7*sin(uvWood.y*8.0+uvWood.x*4.0)+2.0*sin(uvWood.x*26.0);
    diffuseColor.rgb *= 0.90+0.15*sin(ring)+0.085*sin(ring*2.9+sin(uvWood.y*22.0));
   `)
  }
  m.userData.fray={value:0}
  modules.push(g);materials.push(m)
  g.userData.index=i
  return g
 }
 for(let i=0;i<7;i++)item(i)
 const [block,feed,chamber,bore,exit,control,reserve]=modules
 // Rendering, contact tests and rigid bodies use the same local pivots.
 const actors=[]
 function bind(node,index,keys,apply,stretch=false){
  actors.push({node,index,keys,apply,stretch})
 }
 const rig=classic?classicParts(kit,id,root,modules,materials,position,bind):openParts()
 const {stops,springSet,contactCenter}=rig
 function openParts(){
  const band=(g,m,x,y,z,w,h,d)=>box(g,m,x,y,z,w,h,d,.028)
  const rings=roundParts(id),stops=group(root)
  function ring(g,material,geometry,x,y,z,axis){
   const m=new T.Mesh(geometry,material)
   m.castShadow=m.receiveShadow=true;m.position.set(x,y,z)
   if(axis==='x')m.rotation.z=-Math.PI/2
   else m.rotation.x=Math.PI/2
   g.add(m)
  }
  const liner=new T.MeshStandardMaterial({color:0x556264,transparent:true,opacity:.12,depthWrite:false,side:T.DoubleSide})
  // Split the guide along its length. Both uncut ends retain the original
  // profile. Only the middle span opens onto the same channel as the casing.
  const side=socket.innerW/2+.024
  for(const s of [-1,1]){
   if(id)band(feed,materials[1],s*side,-guide-.11,0,.047,.42,.22)
   else band(feed,materials[1],s*side,0,-guide-.1,.047,.215,.39)
   band(exit,materials[4],0,s*.25,0,id?.88:.677,.022,.035)
   band(exit,materials[4],s*(id?.43:.327),0,0,.02,.5,.035)
  }
  const {height,radialSegments:n}=rings.guide.parameters
  const center=base[0][0]+reach/2,{start:lo,end:hi,depth}=kit.channel
  // The leading ring follows the existing bracket. Only its bottom arc
  // moves axially, so both closed contours retain all original radii.
  if(id)seatSurfaces({bands:feed})
  const border=id?feedX+new T.Box3().setFromObject(feed,true).min.x:0
  const end=id?Math.ceil(n*Math.atan2(socket.d/2,-mag.y-socket.length)/(2*Math.PI)):-1
  const sleeve=new T.CylinderGeometry(guide,guide,height,n,3,true)
  const p=sleeve.attributes.position,ix=sleeve.index.array,keep=[]
  for(let j=0;j<=n;j++){
   if(Math.abs(j-n/4)<=end)p.setY(j,border-center)
   p.setY(n+1+j,hi-center);p.setY(2*(n+1)+j,lo-center)
  }
  for(let j=0;j<ix.length;j+=6){
   const row=ix[j]
   if(row>=n+1&&row<2*(n+1)&&p.getX(row)>0&&Math.min(Math.abs(p.getZ(row)),Math.abs(p.getZ(row+1)))<depth/2)continue
   keep.push(...ix.subarray(j,j+6))
  }
  sleeve.setIndex(keep)
  const race=new T.Mesh(sleeve,liner)
  race.rotation.z=-Math.PI/2
  race.position.x=center;stops.add(race)
  // Keep the old bore and rim. Only where the rim meets the adjacent
  // support, clip protruding corners against the casing's own facets.
  function rimSkin(contact,x){
   const face=new T.RingGeometry(guide,tube,48)
   if(!contact)return face
   const {shell,support}=contact
   support.updateWorldMatrix(true,true)
   const n=face.parameters.thetaSegments
   const loop=from=>Array.from({length:n},(_,i)=>new T.Vector2().fromBufferAttribute(face.attributes.position,from+i))
   let path=loop(n+1)
   const origin=v(x,0,0).applyMatrix4(kit.root.matrixWorld)
   const seats=path.filter(p=>{
    const dir=v(0,p.y,-p.x).transformDirection(kit.root.matrixWorld)
    const cast=new T.Raycaster(origin,dir,guide,p.length())
    return cast.intersectObject(support,true).length>0
   })
   if(!seats.length)return face
   for(let i=0;i<shell.length;i++){
    const a=shell[i],b=shell[(i+1)%shell.length]
    const side=p=>(b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x)
    if(!seats.some(p=>side(p)>0))continue
    const clipped=[]
    let prev=path.at(-1),d=side(prev)
    for(const p of path){
     const next=side(p)
     if(next*d<0)clipped.push(prev.clone().lerp(p,d/(d-next)))
     if(next<=0)clipped.push(p)
     prev=p;d=next
    }
    path=clipped
   }
   const region=new T.Shape(path)
   region.holes.push(new T.Path(loop(0)))
   face.dispose()
   return new T.ShapeGeometry(region)
  }
  for(const side of [-1,1]){
   const x=race.position.x+side*(half+reach/2)
   const rimFace=new T.Mesh(rimSkin(side<0&&kit.linerContact,x),liner)
   if(id&&side>0){
    const p=rimFace.geometry.attributes.position
    for(let j=0;j<p.count;j++)if(Math.abs(j%(n+1)-3*n/4)<=end)p.setZ(j,border-x)
    rimFace.geometry.computeVertexNormals()
   }
   rimFace.rotation.y=Math.PI/2;rimFace.position.x=x;stops.add(rimFace)
  }
  const rodOffset=.133,rodRadius=.023,cap=.013,coreRadius=radius*.94
  const puller=group(root),pullPivot=v(.017,.066,.136)
  const hook={x:.073,y:.068,z:.137,w:.29,h:.046,d:.036,r:.008,pin:.021,length:.086}
  const swept=rim*Math.cos(Math.PI/n)
  hook.length=Math.min(hook.length,2*(Math.sqrt(swept*swept-(pullPivot.y+hook.pin)**2)-pullPivot.z))
  const bottom=hook.y-hook.h/2-hook.r,top=hook.y+hook.h/2+hook.r
  const left=(id?hook.x-hook.w/2:-.141)-hook.r,right=hook.x+hook.w/2+hook.r
  // Open the core exactly at the little arm. The two flanks keep the
  // original curved face, including the cap and the guide passages.
  const r=id?coreRadius:radius,edgeZ=pullPivot.z-hook.length/2,extent=id?half+cap:half
  const a=Math.PI-Math.asin(bottom/r),b=Math.PI-Math.asin(top/r)
  const shape=new T.Shape(),flank=new T.Shape()
  shape.absarc(0,0,r,a,b+2*Math.PI).lineTo(-edgeZ,top).lineTo(-edgeZ,bottom)
  flank.absarc(0,0,r,b,a).lineTo(-edgeZ,bottom).lineTo(-edgeZ,top)
  if(id)for(const side of [-1,1]){
   const path=new T.Path()
   path.absarc(side*rodOffset,guide-rim,rodRadius,0,Math.PI)
   path.absarc(side*rodOffset,rim-guide,rodRadius,Math.PI,Math.PI*2)
   shape.holes.push(path)
  }
  for(const [outline,x0,x1] of [[shape,-extent,extent],[flank,-extent,left],[flank,right,extent]]){
   const geo=new T.ExtrudeGeometry(outline,{depth:x1-x0,bevelEnabled:false,curveSegments:outline===shape?24:3})
   geo.translate(0,0,x0)
   const core=new T.Mesh(geo,materials[0])
   core.rotation.y=Math.PI/2;core.castShadow=core.receiveShadow=true
   block.add(core)
  }
  if(id)slottedTube(block,materials[0],-half,half,radius,coreRadius,[[bottom,left,right],[top,left,right]])
  for(const s of [-1,1]){
   const stripe=s*(half-.088),end=s*(half-.036)
   if(id){
    hollow(block,line,stripe-.022,stripe+.022,radius+.006,radius)
    const width=rings.rim.parameters.height/2
    hollow(block,edge,end-width,end+width,rim,radius)
   }else{
    cyl(block,line,stripe,0,0,radius+.006,.044)
    ring(block,edge,rings.rim,end,0,0,'x')
    cyl(block,materials[0],s*half,0,0,coreRadius,cap*2)
   }
  }
  const springSet=group(root),secondSpring=id?group(root):null,wire=metal(0x939694,.38,.85)
  const back=group(stops,seat),restLength=base[0][0]+reach-half-seat,backHalf=.021*restLength
  const backPlate=cyl(back,edge,0,0,0,radius+.005,backHalf*2),rods=[]
  const helix=new T.CatmullRomCurve3(Array.from({length:181},(_,j)=>{
   const theta=j/180*Math.PI*26,r=id?.055:.12
   return v(j/180,r*Math.cos(theta),r*Math.sin(theta))
  }))
  const winding=new T.TubeGeometry(helix,320,id?.016:.019,7,false)
  winding.computeBoundingBox()
  const bounds=winding.boundingBox
  winding.translate(-bounds.min.x,0,0)
  winding.scale(1/(bounds.max.x-bounds.min.x),1,1)
  for(const side of (id?[-1,1]:[0])){
   const spring=side>0?secondSpring:springSet,z=side*rodOffset
   spring.add(new T.Mesh(winding,wire))
   bind(spring,-1,['stroke','rock','spring'],s=>{
    const end=slider(s)
    end.x=position(0).x+(s.spring??s.stroke)*reach-(half+cap)*block.scale.x
    end.z+=z*block.scale.z
    span(spring,v(seat+backHalf,0,z),end)
   },true)
   if(id){
    // Keep the original origin and free end. Only the rear ring meets
    // the plate's front plane, which also carries the spring.
    const rod=cyl(back,line,restLength/2,0,z,rodRadius,restLength)
    const p=rod.geometry.attributes.position,end=backHalf-rod.position.x
    for(let j=0;j<p.count;j++)if(p.getY(j)<end)p.setY(j,end)
    rods.push(rod)
    band(block,line,.008,0,side*radius,half*1.51,.042,.008)
   }
  }
  function hollow(g,m,start,end,outer,inner=outer-wall){
   const profile=[[start,inner],[start,outer],[end,outer],[end,inner],[start,inner]]
   const geo=new T.LatheGeometry(profile.map(([x,r])=>new T.Vector2(r,x)),48)
   ring(g,m,geo,0,0,0,'x')
  }
  const start=mag.x+socket.innerW/2-well
  hollow(chamber,materials[2],start,mouth-well,guideProfile.recess)
  hollow(bore,materials[3],(mouth-5)/2,(5-mouth)/2,guideProfile.liner)
  for(const i of [2,3]){
   materials[i].transparent=true;materials[i].opacity=i===2?.32:.71;materials[i].depthWrite=false
  }
  for(const at of [start,mouth-well-guideProfile.step])hollow(chamber,edge,at,at+guideProfile.step,guideProfile.edge)
  const triggerAxis=cyl(stops,edge,0,0,0,.035,.161,'z')
  // The link runs between the two cheeks. Keep the original outer faces
  // and the pivot centre, closing the bearing on the same axle profile.
  const linkDepth=.132,plateDepth=.122,bevel=.017
  const {radiusTop:axleRadius,radialSegments:segments}=triggerAxis.geometry.parameters
  const circle=(radius,tangent=false)=>Array.from({length:segments},(_,i)=>{
   const half=Math.PI/segments,a=(2*i+Number(tangent))*half
   const r=tangent?radius/Math.cos(half):radius
   return new T.Vector2(r*Math.sin(a),pin.axisY-r*Math.cos(a))
  })
  const cheek=new T.Shape([[-.099,.012],[-.11,.19],[.026,.272],[.392,.206],[.432,.129],[.134,.102],[.062,-.009]].map(p=>new T.Vector2(...p)))
  cheek.holes.push(new T.Path(circle(axleRadius+bevel,true)))
  sideSkins(control,materials[5],cheek,plateDepth,bevel,(plateDepth-linkDepth)/2+bevel)
  const hub=new T.Shape(circle(.058))
  hub.holes.push(new T.Path(circle(axleRadius,true)))
  add(control,new T.ExtrudeGeometry(hub,{depth:linkDepth,steps:2,bevelEnabled:false}),line,0,0,-linkDepth/2)
  // Keep the stop profile and its outboard face; the inboard face ends
  // on the side of the sliding link instead of crossing through it.
  const contactZ=.087,contact=rings.pin.clone(),points=contact.attributes.position
  for(let i=0;i<points.count;i++)if(points.getY(i)<0)points.setY(i,linkDepth/2-contactZ)
  ring(control,edge,contact,pin.x,pin.y,contactZ,'z')
  const stopInner=plateDepth/2+bevel,stopOuter=contactZ+.064/2
  for(const h of [pin.top+wall/2,pin.bottom-wall/2]){
   box(stops,line,base[5][0]+pin.x,base[5][1]+h,(stopInner+stopOuter)/2,.22,wall,stopOuter-stopInner)
  }
  // Rounded contact pads share the solver's unitless coordinates.
  const seatPad=group(root),tipPad=group(root)
  const padMat=metal(0x88735a,.48,.62)
  const padR=roller.radius,arm=padArc(id,0).r*reach
  ring(tipPad,line,rings.roller,0,0,0,'z')
  band(tipPad,materials[0],0,.053,0,padR*2,.105,roller.depth)
  cyl(tipPad,edge,0,0,0,padR*.47,depth,'z')
  ring(seatPad,padMat,rings.roller,arm,0,0,'z')
  // The arm straddles the moving roller and the end of the link. The
  // bearing ends stay on the casing when the arm is removed.
  const bearings=[],coilRadius=.024*1.19
  const outerArm=Math.min(depth/2+wall,kit.channel.side-2*coilRadius),armWall=outerArm-depth/2
  const width=kit.channel.side-outerArm,springZ=outerArm+coilRadius
  for(const s of [-1,1]){
   band(seatPad,padMat,arm+.013,-.089,s*(outerArm+linkDepth/2)/2,padR*1.58,.181,outerArm-linkDepth/2)
   band(seatPad,padMat,arm/2,-padR*.36,s*(outerArm-armWall/2),Math.abs(arm),padR*.98,armWall)
   const bearing=cyl(stops,line,0,0,0,padR*.47,width,'z')
   bearing.userData.bench=id?'A4':'A5'
   bearings.push(bearing)
  }
  if(id)seatSurfaces({bearings})
  const padSpring=group(root),pullSpring=id?null:group(root)
  const lever=group(root)
  band(lever,materials[5],0,0,0,1,.078,linkDepth)
  const contactCenter=()=>position(0).add(v(.39*reach,-radius-.05,0))
  const slider=s=>position(0).add(v(s.stroke*reach,s.rock,0))
  bind(block,0,['stroke','rock'],s=>block.position.copy(slider(s)))
  bind(tipPad,0,['stroke','rock'],s=>{
   tipPad.scale.copy(block.scale)
   tipPad.position.copy(slider(s));tipPad.position.y-=block.scale.y*(radius+roller.stem)
  })
  const axis=v(0,0,1),along=v(1,0,0)
  const padHome=()=>v(base[0][0]+roller.x,roller.y,0).add(v(...layout.items[5].pos))
  const pivot=()=>padHome().sub(v(arm*control.scale.x,0,0))
  const anchor=(x,y,z,q)=>v(arm+x,y,z).multiply(control.scale).applyAxisAngle(axis,padArc(id,q,control.scale.x).angle).add(pivot())
  function span(node,a,b,scale){
   node.position.copy(a)
   const delta=b.clone().sub(a)
   node.scale.set(delta.length(),scale?.y??1,scale?.z??1)
   node.quaternion.setFromUnitVectors(along,delta.normalize())
  }
  bind(seatPad,5,['pad'],s=>{
   seatPad.scale.copy(control.scale)
   seatPad.position.copy(pivot())
   seatPad.rotation.z=padArc(id,s.pad,control.scale.x).angle
  })
  bind(padSpring,5,['pad'],s=>span(padSpring,anchor(-.07,-.086,springZ,0),anchor(.06,-.086,springZ,s.pad),control.scale),true)
  const axle=s=>slider(s).add(pullPivot.clone().multiply(block.scale))
  bind(puller,0,['stroke','rock','puller'],s=>{
   puller.scale.copy(block.scale)
   puller.position.copy(axle(s))
   puller.rotation.z=s.puller??0
  })
  if(pullSpring)bind(pullSpring,0,['stroke','rock','puller'],s=>{
   const a=slider(s).add(v(-.141,.07,.128).multiply(block.scale))
   const b=v(hook.x-hook.w/2,hook.y,hook.z).sub(pullPivot).multiply(block.scale).applyAxisAngle(axis,s.puller??0).add(axle(s))
   span(pullSpring,a,b,block.scale)
  },true)
  bind(lever,5,['lever'],s=>{
   const a=position(5).add(v(.1,.14,0).multiply(control.scale)),b=anchor(.014,-.14,0,0)
   lever.position.copy(a).lerp(b,.5)
   lever.position.y+=(s.lever??0)*(anchor(.014,-.14,0,padTravel).y-b.y)
   lever.rotation.z=Math.atan2(b.y-a.y,b.x-a.x)
   lever.scale.set(a.distanceTo(b),control.scale.y,control.scale.z)
  })
  for(const node of [control,kit.trigger])bind(node,5,['finger'],s=>{
   const r=pin.axisY*control.scale.y
   node.position.copy(position(5)).add(v(r*Math.sin(s.finger),r*(1-Math.cos(s.finger)),0))
   node.scale.copy(control.scale)
   node.rotation.z=s.finger
  })
  bind(kit.handle,id?-1:0,id?['travel']:['stroke','rock'],s=>{
   kit.handle.position.copy(kit.handleHome)
   if(id)kit.handle.rotation.z=s.travel
   else{
    kit.handle.position.x+=s.stroke*reach
    kit.handle.position.y+=s.rock
   }
  })
  if(kit.cover)bind(kit.cover,4,['lid'],s=>{kit.cover.rotation.x=.39+3.92*s.lid})
  const exposed=id?[block,puller]:[block,springSet,puller,pullSpring]
  return {stops,springSet,secondSpring,backPlate,rods,seatPad,lever,triggerAxis,padSpring,puller,pullPivot,pullSpring,hook,bottom,top,contactCenter,exposed,sync(sample){
   if(secondSpring)secondSpring.visible=springSet.visible
   bearings.forEach((o,i)=>o.position.copy(pivot()).add(v(0,0,(2*i-1)*(outerArm+width/2)*control.scale.z)))
   triggerAxis.position.copy(position(5)).add(v(0,pin.axisY*control.scale.y,0))
   for(const axle of [...bearings,triggerAxis])axle.scale.set(control.scale.x,control.scale.z,control.scale.y)
   tipPad.visible=puller.visible=block.visible
   if(pullSpring)pullSpring.visible=block.visible
   seatPad.visible=lever.visible=triggerAxis.visible=padSpring.visible=control.visible
   padMat.emissive.setHex(sample.contact>0?0x895125:0)
  }}
 }
 // A cutaway is a subset of the exterior triangles, with no extra walls.
 const sides=casing.geometry.clone()
 const detail=cutawayParts(kit,id,modules,rig,diameter),support=detail.support
 // Keep the lower end inside the shell, including the sloping box floor.
 const columnX=kit.code==='B047'?-.234:rifle?-.097:heel+roundRadius*1.52
 const foot=id===COLT?kit.mag.children.find(m=>m.userData.bench===kit.basePlate):kit.mag.getObjectByName('trayFoot')
 if(foot&&!foot.geometry.boundingBox)foot.geometry.computeBoundingBox()
 const restY=foot?foot.position.y+(columnX-foot.position.x)*Math.tan(foot.rotation.z)+foot.geometry.boundingBox.max.y/Math.cos(foot.rotation.z):
  casing.userData.floor??casing.position.y+casing.geometry.boundingBox.min.y+.007
 const lowerFace=id===COLT?roundRadius*.24/Math.cos(gripAngle)+columnX*Math.tan(gripAngle):roundRadius*.24
 const wirePoints=foot&&support.children[0].geometry.attributes.position
 const floorSlope=foot&&Math.tan(foot.rotation.z),plateSlope=id===COLT?-Math.tan(gripAngle):0
 const ix=sides.index.array,normal=sides.attributes.normal,keep=[]
 for(let i=0;i<ix.length;i+=3){
  const a=ix[i],b=ix[i+1],c=ix[i+2]
  if(Math.abs(normal.getX(a)+normal.getX(b)+normal.getX(c))>1.5)keep.push(a,b,c)
 }
 sides.setIndex(keep)
 const cutaway=new T.Mesh(sides,materials[6])
 cutaway.position.copy(casing.position)
 reserve.add(cutaway)
 const inventory=group(reserve),follower=group(reserve)
 box(follower,metal(0x998b72,.56),heel+roundRadius*1.52,0,0,roundRadius*2.8,roundRadius*.48,roundRadius*1.35,.008)
 const rounds=[]
 function rowPosition(i,lift,count,out){
  if(double){
   const z=(i+count)%2?-stagger:stagger
   return i?out.set(0,socket.length+(1+lift-i)*spacing,z):out.set(0,top+lift*liftSpan,-lift*z)
  }
  if(!i||id===COLT)return out.set(0,top+lift*liftSpan-i*spacing,0)
  // Only the leading row leaves the tray. The next one rolls to the centre
  // against its neighbour. Keep each remaining round on its original side.
  const side=(i+count)%2?-1:1
  const y=top-liftSpan-firstStep+(lift+2-i)*spacing
  if(i>1)return out.set(0,y,side*stagger)
  const z=Math.min(1,-lift)*stagger
  return out.set(0,y-spacing+Math.sqrt(diameter**2-(stagger+z)**2),side*z)
 }
 for(let i=0;i<(classic?original(slot):32);i++){
  const g=live.clone()
  rowPosition(i,-1,original(slot),g.position)
  if(id===COLT)g.rotation.z=-gripAngle
  inventory.add(g)
  rounds.push(g)
 }
 const tag=new T.Mesh(new T.TorusGeometry(roundRadius*1.23,.005,6,32),new T.MeshBasicMaterial({color:0xffce73}))
 tag.userData.nonSolid=true
 tag.position.x=heel+roundRadius*.4
 tag.rotation.y=Math.PI/2
 let token=live.clone()
 token.add(tag)
 // The inspection ring stays on the workbench when a loose round leaves.
 function releaseToken(){
  const out=token
  token=live.clone()
  token.add(tag)
  token.visible=false
  counterRoot.add(token)
  out.visible=true
  return out
 }
 for(const obj of kit.root.children.filter(x=>x!==root)){
  obj.traverse(m=>{
   if(!m.isMesh)return
   const retain=obj===kit.releaseButton||obj===kit.mag&&m.name==='trim'||obj===kit.hammer||obj===kit.stop
   const mat=m.material.clone()
   if(retain){
    mat.color.setHex(obj===kit.releaseButton?0xc89d5c:0x8297a0)
    mat.roughnessMap=mat.bumpMap=null
    mat.roughness=.56;mat.metalness=.53
   }else{
    mat.onBeforeCompile=m.material.onBeforeCompile
    mat.transparent=true;mat.depthWrite=false
    mat.opacity=classic&&obj===kit.body?.066:id===COLT&&obj===kit.handle?.135:(m===kit.housing?.28:obj===kit.body?.105:obj===kit.mag?.135:obj===kit.cover?.17:(obj===kit.window||obj===kit.head)?.08:.53)
   }
   entries.push({m,solid:m.material,ghost:mat,shadow:m.castShadow,hidden:!retain&&(obj!==kit.handle||id===COLT)&&obj!==kit.trigger})
  })
 }
 // Keep the actual moving meshes solid in both views. The shell hides them
 // everywhere except its openings, while inspection aids stay in the cutaway.
 if(rig.exposed)kit.root.add(...rig.exposed)
 // Exposed counters can be seen through the opening in the solid exterior.
 // Keep the bright inspection ring in the cutaway only.
 const counterRoot=group(kit.root)
 counterRoot.add(token,spent)
 function show(on,hide=false){
  if(on===visible&&hiding===hide)return
  visible=on;hiding=hide;root.visible=visible
  for(const e of entries){
   e.m.material=on?e.ghost:e.solid
   e.m.castShadow=on?false:e.shadow
   e.m.visible=!(hide&&on&&e.hidden)
  }
 }
 function rebuild(p){
  layout=p
  while(modules.length>7){
   const g=modules.pop()
   g.children[0].geometry.dispose();materials.pop().dispose();skins.remove(g)
  }
  for(let i=7;i<p.items.length;i++){
   const g=item(i),a=p.items[i]
   g.add(new T.Mesh(profile(a),materials[i]))
   if(a.top)g.rotation.x=-Math.PI/2
  }
  materials.forEach((m,i)=>{
   const a=p.items[i],type=profileOf(a),wood=a.material==='wood'
   m.color.setHex(a.material?type.color:shades[i%shades.length])
   m.metalness=type.shine;m.roughness=type.rough
   if(!!m.userData.wood!==wood){m.userData.wood=wood;m.needsUpdate=true}
  })
  select(Math.min(lit,p.items.length-1))
 }
 function select(i){
  lit=i
  materials.forEach((m,j)=>{m.emissive.setHex(i===j?(layout.items[j].material?0x3a1c06:0x985421):0x000000)})
 }
 function position(i){
  return v(...(base[i]||[0,0,0])).add(v(...layout.items[i].pos))
 }

 const buttonAxis=v(...button.direction)
 if(kit.releaseButton)bind(kit.releaseButton,-1,['tab'],s=>{
  kit.releaseButton.position.fromArray(button.home).addScaledVector(buttonAxis,button.travel*s.tab)
 })
 function placeTray(s){
  if(rifle){kit.mag.position.copy(position(6));return}
  kit.mag.position.copy(mag)
  kit.mag.position.x+=s.lateral
  kit.mag.position[id?'y':'z']-=s.seat
  kit.mag.position[id?'z':'y']+=id?s.cross:-s.cross
  if(id===COLT){
   const c=Math.cos(gripAngle),sn=Math.sin(gripAngle)
   kit.mag.position.set(mag.x+c*s.lateral+sn*s.seat,mag.y+sn*s.lateral-c*s.seat,mag.z+s.cross)
   kit.mag.rotation.set(s.twist,s.roll??0,s.sway,'XZY')
   kit.mag.rotateOnWorldAxis(v(0,0,1),gripAngle)
  }else kit.mag.rotation.set((id?0:Math.PI/2)+s.twist,s.roll??0,s.sway,'XZY')
 }
 bind(kit.mag,6,['seat','lateral','cross','sway','twist','roll'],placeTray)
 function stockPose(i,lift,count=original(slot),p=kit.mag.position,q=kit.mag.quaternion){
  const t=rowPosition(i,lift,count,v())
  return {p:t.multiply(kit.mag.scale).applyQuaternion(q).add(p),q:id===COLT?q.clone().multiply(rounds[i].quaternion):q}
 }
 function counterPose(c){
  const q=new T.Quaternion().setFromAxisAngle(v(0,0,1),c.turn)
  return {p:counterPoint(c),q}
 }
 function stackParts(count,lift,plate=follower,wire=support){
  rowPosition(Math.max(0,count-1),lift,count,plate.position)
  plate.position.y-=count?roundRadius*1.33:0
  plate.position.z=0
  if(id===COLT)plate.rotation.z=-gripAngle
  const ceiling=plate.position.y-lowerFace
  let base=restY,length=ceiling-restY
  // Intersect the actual winding with both inclined planes. The tightest
  // two vertices determine its anchor and span, including the end turns.
  while(wirePoints&&length>0){
   let lo=-Infinity,hi=Infinity,first,last
   for(let i=0;i<wirePoints.count;i++){
    const x=wirePoints.getX(i),y=wirePoints.getY(i)
    const a=restY+floorSlope*x-length*y,b=ceiling+plateSlope*x-length*y
    if(a>lo){lo=a;first=y}
    if(b<hi){hi=b;last=y}
   }
   base=lo
   if(lo-hi<1e-8||last<=first)break
   length-=(lo-hi)/(last-first)
  }
  wire.position.set(columnX,base,0)
  wire.scale.y=Math.max(.008,length)
 }
 function stockPartPose(node,count,lift){
  stackParts(count,lift)
  const q=kit.mag.quaternion
  return {p:node.position.clone().multiply(kit.mag.scale).applyQuaternion(q).add(kit.mag.position),
   q:q.clone().multiply(node.quaternion),sy:node.scale.y}
 }
 function sync(sample,animation){
  const {stack,lift,counter,showMag}=animation
  for(let i=0;i<modules.length;i++){
   const g=modules[i],a=layout.items[i]
   const wear=animation.damage[i]||0
   materials[i].userData.fray.value=wear
   g.visible=!a.hidden&&wear<1
   if(i===4&&kit.portEdge){g.visible&&=kit.handle.visible;continue}
   g.position.copy(position(i))
   g.scale.set(a.size,a.size,a.depth)
  }
  for(const actor of actors)actor.apply(sample)
  kit.portEdge?.update(layout.items[4])
  springSet.visible=!layout.items[0].hidden
  rig.sync(sample)
  reserve.quaternion.copy(kit.mag.quaternion)
  reserve.position.copy(kit.mag.position)
  reserve.visible=showMag&&!layout.items[6].hidden&&animation.damage[6]<1
  stackParts(stack,lift)
  rounds.forEach((r,i)=>{
   r.visible=i<stack
   if(r.visible)rowPosition(i,lift,stack,r.position)
  })
  token.visible=!!counter&&!counter.used
  spent.visible=!!counter&&counter.used
  if(!counter)return
  tag.visible=visible
  tag.material.color.setHex(counter.hit&&!counter.used?0xff8347:0xffce73)
  const mesh=counter.used?spent:token,{p,q}=counterPose(counter)
  mesh.position.copy(p);mesh.quaternion.copy(q)
  if(!counter.used)token.userData.index=counter.key
 }
 // Shared game coordinates, independent of real dimensions. Only the rendered
 // envelopes supply the positions of the collector, bumper and exit.
 function arena(){
  const target=position(2),window=position(4),span=well-feedX
  const d=i=>v(...layout.items[i].pos)
  const offset=d(0),lateral=p=>Math.hypot(p.y,p.z)
  const intake=d(1).length()<.31
  return {reach,span,spacing,independent:classic,lip:.96,goal:(target.x-feedX)/span,
   port:(window.x-feedX)/span,delta:offset.x/span,open:intake,
   access:lateral(offset)<.24&&lateral(d(2))<.14&&Math.abs(target.x-well)<.18,
   escape:lateral(d(4))<.25&&Math.abs(window.x-portX)<.34}
 }
 function counterPoint(c){
  const center=v(feedX+c.x*(well-feedX),0,0)
  if(c.offset)center[id?'y':'z']-=c.offset
  if(rifle)center.y+=c.z*.467
  center.z+=c.z*(position(4).z+.17)/.96
  return center
 }
 return {root,entries,follower,inventory,cutaway,stockPartPose,stackParts,...detail,contactCenter,arena,releaseToken,counterPoint,counterPose,placeTray,rounds,heel,diameter,stockPose,show,sync,rebuild,select,position,modules,stops,springSet,actors,spent,get token(){return token},get layout(){return layout},get visible(){return visible},get hidden(){return hiding}}
}
