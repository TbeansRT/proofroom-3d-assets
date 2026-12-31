import * as T from 'three'
import {box,cyl,plate,group,metal} from './models.mjs'
import {cartridge} from './cartridges.mjs'
import {profileOf,validSurface} from './materials.mjs'
import {shapes,roundParts} from './dimensions.mjs'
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
 const spacing=double?(kit.code==='D181'?.184:.195):kit.spacing??(id?.094:.091)
 // Adjacent rows in a staggered tray touch diagonally. The first one is centred.
 const diameter=roundRadius*2
 const incline=double?Math.cos(gripAngle):1
 const stagger=id===COLT&&!double?0:Math.sqrt(diameter**2-(spacing*incline)**2)/2
 const firstStep=id===COLT&&!double?spacing:Math.sqrt(diameter**2-stagger**2)/incline
 const liftSpan=id===COLT?spacing:rim+roundRadius
 const top=id===COLT?-mag.y/Math.cos(gripAngle):id?-mag.y:-mag.z
 const feedX=kit.feedX??mag.x
 const well=kit.well??(portX+(id?.51:.38)),mouth=well+(rifle?.176:id===COLT?.311:.245)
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
  const race=new T.Mesh(rings.guide,liner)
  race.rotation.z=-Math.PI/2
  race.position.x=base[0][0]+reach/2;stops.add(race)
  for(const side of [-1,1]){
   const rimFace=new T.Mesh(new T.RingGeometry(guide,tube,48),liner)
   rimFace.rotation.y=Math.PI/2;rimFace.position.x=race.position.x+side*(half+reach/2);stops.add(rimFace)
  }
  cyl(block,materials[0],0,0,0,radius,half*2)
  for(const s of [-1,1]){
   cyl(block,line,s*(half-.088),0,0,radius+.006,.044)
   ring(block,edge,rings.rim,s*(half-.036),0,0,'x')
   cyl(block,materials[0],s*half,0,0,radius*.94,.026)
  }
  const springSet=group(root),wire=metal(0x939694,.38,.85)
  const helix=new T.CatmullRomCurve3(Array.from({length:181},(_,j)=>{
   const theta=j/180*Math.PI*26,r=id?.055:.12
   return v(j/180,r*Math.cos(theta),r*Math.sin(theta))
  }))
  const winding=new T.TubeGeometry(helix,320,id?.016:.019,7,false)
  for(const side of (id?[-1,1]:[0])){
   const coil=new T.Mesh(winding,wire)
   coil.position.z=side*.133;springSet.add(coil)
   if(id){
    cyl(springSet,line,.5,0,coil.position.z,.023,1)
    band(block,line,.008,0,side*radius,half*1.51,.042,.008)
   }
  }
  cyl(springSet,edge,0,0,0,radius+.005,.042)
  // The fixed pieces are open surfaces. Closed display cylinders used to
  // put a solid disc right across the route shown in the cutaway.
  const side=socket.innerW/2+.024
  for(const s of [-1,1]){
   if(id)band(feed,materials[1],s*side,-guide-.11,0,.047,.42,.22)
   else band(feed,materials[1],s*side,0,-guide-.1,.047,.215,.39)
   band(exit,materials[4],0,s*.25,0,id?.88:.677,.022,.035)
   band(exit,materials[4],s*(id?.43:.327),0,0,.02,.5,.035)
  }
  function hollow(g,m,start,end,outer){
   const inner=outer-wall
   const profile=[[start,inner],[start,outer],[end,outer],[end,inner],[start,inner]]
   const geo=new T.LatheGeometry(profile.map(([x,r])=>new T.Vector2(r,x)),48)
   ring(g,m,geo,0,0,0,'x')
  }
  const start=mag.x+socket.innerW/2-well
  hollow(chamber,materials[2],start,mouth-well,.154)
  hollow(bore,materials[3],(mouth-5)/2,(5-mouth)/2,.094)
  for(const i of [2,3]){
   materials[i].transparent=true;materials[i].opacity=i===2?.32:.71;materials[i].depthWrite=false
  }
  for(const at of [start,mouth-well-.023])hollow(chamber,edge,at,at+.023,.157)
  plate(control,materials[5],[[-.099,.012],[-.11,.19],[.026,.272],[.392,.206],[.432,.129],[.134,.102],[.062,-.009]],.122,0,.017)
  cyl(control,line,0,.071,0,.058,.156,'z')
  cyl(control,edge,0,.071,0,.035,.161,'z')
  ring(control,edge,rings.pin,pin.x,pin.y,.087,'z')
  for(const h of [pin.top+wall/2,pin.bottom-wall/2]){
   box(stops,line,base[5][0]+pin.x,base[5][1]+h,.087,.22,wall,.064)
  }
  // Rounded contact pads share the solver's unitless coordinates.
  const seatPad=group(root),tipPad=group(root)
  const padMat=metal(0x88735a,.48,.62)
  const padR=roller.radius
  ring(tipPad,line,rings.roller,0,0,0,'z')
  band(tipPad,materials[0],0,.053,0,padR*2,.105,roller.depth)
  cyl(tipPad,edge,0,0,0,padR*.47,.18,'z')
  ring(seatPad,padMat,rings.roller,0,0,0,'z')
  band(seatPad,padMat,.013,-.089,0,padR*1.58,.181,.167)
  cyl(seatPad,line,0,0,0,padR*.47,.183,'z')
  const lever=group(root)
  band(lever,materials[5],0,0,0,1,.078,.132)
  const contactCenter=()=>position(0).add(v(.39*reach,-radius-.05,0))
  const slider=s=>position(0).add(v(s.stroke*reach,s.rock,0))
  bind(block,0,['stroke','rock'],s=>block.position.copy(slider(s)))
  bind(tipPad,0,['stroke','rock'],s=>{
   tipPad.scale.copy(block.scale)
   tipPad.position.copy(slider(s));tipPad.position.y-=block.scale.y*(radius+roller.stem)
  })
  const padPosition=s=>v(base[0][0]+roller.x,roller.y-s.pad*reach,0).add(v(...layout.items[5].pos))
  bind(seatPad,5,['pad'],s=>{
   seatPad.scale.copy(control.scale)
   seatPad.position.copy(padPosition(s))
  })
  bind(springSet,-1,['stroke','rock','spring'],s=>{
   const end=position(0).x+(s.spring??s.stroke)*reach-half*block.scale.x
   springSet.position.copy(slider(s));springSet.position.x=seat
   springSet.scale.set(Math.max(.07,end-seat),block.scale.y,block.scale.z)
  },true)
  bind(kit.window,0,['stroke'],s=>{kit.window.scale.x=Math.max(.045,Math.min(1,.058+s.stroke*.94))},true)
  bind(lever,5,['pad'],s=>{
   const a=position(5).add(v(.1,.14,0)),b=padPosition(s).add(v(.014,-.14,0))
   lever.position.copy(a).lerp(b,.5)
   lever.rotation.z=Math.atan2(b.y-a.y,b.x-a.x)
   lever.scale.x=Math.max(.04,a.distanceTo(b))
  },true)
  for(const node of [control,kit.trigger])bind(node,5,['finger'],s=>{
   node.position.copy(position(5));node.scale.copy(control.scale)
   node.rotation.z=s.finger
  })
  bind(kit.handle,id?-1:0,[id?'travel':'stroke','rock'],s=>{
   kit.handle.position.copy(kit.handleHome)
   kit.handle.position.y+=s.rock
   if(id)kit.handle.rotation.z=s.travel
   else kit.handle.position.x+=s.stroke*reach
  })
  if(kit.cover)bind(kit.cover,4,['lid'],s=>{kit.cover.rotation.x=.39+3.92*s.lid})
  return {stops,springSet,seatPad,lever,contactCenter,sync(sample){
   tipPad.visible=block.visible
   seatPad.visible=lever.visible=control.visible
   padMat.emissive.setHex(sample.contact>0?0x895125:0)
  }}
 }
 // A cutaway is a subset of the exterior triangles, with no extra walls.
 const casing=kit.mag.children[0],sides=casing.geometry.clone()
 const detail=cutawayParts(kit,id,modules,rig,diameter),support=detail.support
 if(!casing.geometry.boundingBox)casing.geometry.computeBoundingBox()
 // Keep the lower end inside the shell, including the sloping box floor.
 const restY=casing.position.y+casing.geometry.boundingBox.min.y+(kit.code==='B047'?.086:rifle?.007:id<KAR?.036:.018)
 const columnX=kit.code==='B047'?-.234:rifle?-.097:heel+roundRadius*1.52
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
  if(!i||id===COLT&&!double)return out.set(0,top+lift*liftSpan-i*spacing,0)
  // Only the leading row leaves the tray. The next one rolls to the centre
  // against its neighbour. Keep each remaining round on its original side.
  const side=(i+count)%2?-1:1
  const y=top-liftSpan-firstStep+(lift+2-i)*spacing
  if(i>1)return out.set(0,y,side*stagger)
  const z=Math.min(1,-lift)*stagger
  return out.set(0,y-spacing+Math.sqrt(diameter**2-(stagger+z)**2)/incline,side*z)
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
    mat.opacity=classic&&obj===kit.body?.066:id===COLT&&obj===kit.handle?.135:(m===kit.housing?.28:obj===kit.body?.105:obj===kit.mag?.135:obj===kit.cover?.17:obj===kit.window?.08:.53)
   }
   entries.push({m,solid:m.material,ghost:mat,shadow:m.castShadow,hidden:!retain&&(obj!==kit.handle||id===COLT)&&obj!==kit.trigger})
  })
 }
 // The slot in the Sten shroud exposes the same spring in either view.
 if(!id)kit.root.add(springSet)
 // Exposed counters can be seen through the opening in the solid exterior.
 // Keep the bright inspection ring in the cutaway only.
 const counterRoot=classic?group(kit.root):root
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
   kit.mag.rotation.set(s.twist,0,gripAngle+s.sway,'ZXY')
  }else kit.mag.rotation.set((id?0:Math.PI/2)+s.twist,0,s.sway,'XYZ')
 }
 bind(kit.mag,6,['seat','lateral','cross','sway','twist'],placeTray)
 function stockPose(i,lift,count=original(slot),p=kit.mag.position,q=kit.mag.quaternion){
  const t=rowPosition(i,lift,count,v())
  return {p:t.multiply(kit.mag.scale).applyQuaternion(q).add(p),q:id===COLT?q.clone().multiply(rounds[i].quaternion):q}
 }
 function counterPose(c){
  const q=new T.Quaternion().setFromAxisAngle(v(0,0,1),c.turn)
  return {p:counterPoint(c),q}
 }
 function stackParts(count,lift){
  rowPosition(Math.max(0,count-1),lift,count,follower.position)
  follower.position.y-=count?roundRadius*1.33:0
  follower.position.z=0
  if(id===COLT)follower.rotation.z=-gripAngle
  support.position.set(columnX,restY,0)
  support.scale.y=Math.max(.008,follower.position.y-restY-roundRadius*.24)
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
   g.position.copy(position(i))
   g.scale.set(a.size,a.size,a.depth)
  }
  for(const actor of actors)actor.apply(sample)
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
 return {root,entries,follower,inventory,cutaway,stockPartPose,...detail,contactCenter,arena,releaseToken,counterPoint,counterPose,placeTray,rounds,heel,diameter,stockPose,show,sync,rebuild,select,position,modules,stops,springSet,actors,spent,get token(){return token},get layout(){return layout},get visible(){return visible},get hidden(){return hiding}}
}
