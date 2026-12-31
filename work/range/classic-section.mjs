import * as T from 'three'
import {group,metal,box,cyl,lathe,add,linedRim} from './models.mjs'
import {KAR,gripAngle} from './catalog.mjs'
import {shapes,roundParts,coltRoundRadius,planeTravel} from './dimensions.mjs'

const v=(...a)=>new T.Vector3(...a)
export const padProfile={depth:.068,edge:.01}
export const chamberProfile={longRadius:.096,longStart:-.045,lip:.008}
const hingeWidth=.229
export function feedRails(feed,material,tray,colt=false){
 // Split the front guide at the existing hinge pin. A solid web here
 // intersects the lower link even before the first solver step.
 for(const sign of [-1,1]){
  const x=sign*(tray.w/2+.124)+.413*Math.tan(gripAngle)
  const split=colt&&sign===1,depth=split?(.265-hingeWidth)/2:.265
  for(const edge of split?[-1,1]:[0])box(feed,material,x,-.413,edge*(.265-depth)/2,.046,.325,depth).rotation.z=gripAngle
 }
}
export function controlBands(g,line,socket){
 for(const s of [-1,1])box(g,line,-1.07,-.064,s*(socket.d/2+.02),1.923,.047,.03)
}
function sleeve(g,m,start,end,r,thickness){
 const inner=r-thickness
 return lathe(g,m,[[start,inner],[start,r],[end,r],[end,inner],[start,inner]])
}
export function guideRings({half,radius}){
 const root=group(),rings=[],outer=radius*.94
 for(const end of [-1,1]){
  const x=end*(half-.092),y=end*(half-.033)
  rings.push(sleeve(root,null,x-.039/2,x+.039/2,radius*.98,radius*.98-outer))
  rings.push(sleeve(root,null,y-.037/2,y+.037/2,radius+.004,radius+.004-outer))
 }
 return rings
}
// Each actor has a single root in model space. An exposed actor keeps its
// mesh, owner and collision coordinates when the outer skin changes opacity.
export function classicParts(kit,id,root,modules,paint,position,bind){
 const rifle=id===KAR,{radius,half,reach,box:tray,socket,button}=shapes(id)
 const smle=kit.code==='B047',compact=kit.code==='D164',ribbed=kit.code==='D181'
 const colt=!!kit.hammer,modern=!rifle&&!colt
 const [block,feed,chamber,bore,exit,control]=modules
 const stops=group(root),springSet=group(root),exposed=[block,springSet]
 function actor(index,keys,apply,stretch=false){
  const node=group(root)
  bind(node,index,keys,s=>apply(node,s),stretch)
  exposed.push(node)
  return node
 }
 const silver=metal(0xb5b4a9,.46,.67),tip=metal(0xad7c40,.42,.49),line=metal(0x29353b,.64,.42)
 const outline=metal(0x5e6f72,.53,.42)
 const band=(g,m,x,y,z,w,h,d)=>box(g,m,x,y,z,w,h,d)
 const near=position(0)
 let surround
 if(!kit.bearing){
  const race=kit.liner??roundParts(id).guide
  const mist=new T.MeshStandardMaterial({color:0x596465,transparent:true,opacity:.135,depthWrite:false,side:T.DoubleSide})
  surround=new T.Mesh(race,mist)
  surround.rotation.z=-Math.PI/2
  surround.position.x=near.x+reach/2
  stops.add(surround)
 }
 const r=rifle?chamberProfile.longRadius:coltRoundRadius+.038
 const span=kit.tip-kit.well,lip=rifle?.176:.311,start=rifle?chamberProfile.longStart:-.087
 sleeve(chamber,paint[2],start,lip,r,.016)
 for(const x of [start+.003,lip-.025])sleeve(chamber,silver,x,x+.019,r+chamberProfile.lip,.021)
 sleeve(bore,paint[3],-(span-lip)/2,(span-lip)/2,rifle?.073:coltRoundRadius+.022,.014)
 for(const i of [2,3]){
  paint[i].transparent=true;paint[i].depthWrite=false;paint[i].opacity=i===2?.31:.74
 }
 if(kit.feedRails){
  for(const m of kit.feedRails){m.material=paint[1];feed.add(m)}
 }else if(!rifle)feedRails(feed,paint[1],tray,colt)
 for(const sign of [-1,1]){
  if(rifle){
   const inner=.409-.04/2,edge=kit.trayFace??.409+.04/2
   band(feed,paint[1],sign*(inner+edge)/2,-.308,0,edge-inner,.288,.143)
  }
  if(rifle)band(exit,paint[4],0,.106+sign*.171,-.078-sign*.095,.785,.018,.037).rotation.x=-.5
  else if(!kit.portView)band(exit,paint[4],sign*tray.w/2,-.04,0,.021,.624,.042)
 }
 if(kit.portView)kit.portEdge=kit.portView(exit,paint[4])
 // An open section of the original sleeve leaves the rod and winding
 // visible from the side. Its two radial faces are closed, including at
 // the end rings. The outer sleeve in the window has its own empty bore.
 const rod={x:-.155,y:.021,length:.714,radius:.043,coil:.068}
 const pillar={x:-.088,y:.095,z:-.131,r:.062,d:.201}
 const inner=rifle?.077:rod.coil*(1+.19),outer=radius*.94
 const channel=new T.Shape()
 channel.absarc(0,0,outer,-Math.PI/2,Math.PI/2,false)
 channel.absarc(0,0,inner,Math.PI/2,-Math.PI/2,true)
 channel.closePath()
 const frame=add(block,new T.ExtrudeGeometry(channel,{depth:half*2,bevelEnabled:false,curveSegments:12}),paint[0],-half)
 frame.rotation.y=Math.PI/2
 const rings=guideRings({half,radius})
 for(const [i,m] of rings.entries()){
  m.material=i%2?silver:line
  block.add(m)
 }
 const pivot=kit.triggerPivot??position(5).add(v(0,rifle?.087:0,0))
 const triggerArm=position(5).sub(pivot)
 const slot=rod.x+rod.length/2,seat=-.37,front=half-.033-.037/2
 const space=kit.jointSpace={
  reach,turn:-1.19,dip:planeTravel,plate:kit.plateCatch,
  pad:rifle?-.312:colt?1.19:compact?0:-.508+.052/2-seat,
  pin:rifle?.312:front-slot,
  lever:rifle?Math.atan2(.041,.237-.087):colt?-.78-kit.searPivot.y:compact?-Math.atan2(.094,.331):-.331+.44/2,
  finger:colt?.69:1,catch:-.129,tab:button.travel
 }
 const moving=['stroke','rock'],handleKeys=rifle?[...moving,'travel','turn']:moving
 const turn=s=>rifle?space.turn*(s.turn??0):0
 const slider=s=>position(0).add(v(s.stroke*reach,s.rock,0))
 const offset=s=>slider(s).sub(near).add(v(-reach,0,0))
 if(kit.bearing)space.bearing={...kit.bearing,offset}
 const pinOffset=s=>space.pin*((s.pin??1)-(rifle?1:0))
 const striker=actor(0,[...moving,'pin'],(node,s)=>{
  node.position.copy(slider(s)).add(v((rifle?.094:0)+pinOffset(s),0,0))
  node.scale.copy(block.scale)
 })
 let marker=kit.hammer,strikerSpring,link,hinge
 if(rifle){
  if(smle){
   const y=.034+.047/2,inside=.094-.032/2
   const limit=Math.sqrt(shapes(id).rim**2-y*y)
   for(const sign of [-1,1])band(block,paint[0],0,.034,sign*(limit+inside)/2,.642,.047,limit-inside)
  }else for(const z of [-.094,.094])band(block,paint[0],0,.034,z,.642,.047,.032)
  const axle=cyl(stops,silver,pivot.x,pivot.y,.037,.04,.092,'z')
  axle.userData.bench='E6'
  // The opening follows the same pin centre and its swept polygon.
  const {radiusTop,radialSegments:n}=axle.geometry.parameters
  const {depth,edge}=padProfile
  const center=new T.Vector2(-triggerArm.x,-triggerArm.y),r=(radiusTop+edge)/Math.cos(Math.PI/n)
  const shape=new T.Shape([[-.088,.013],[-.063,.217],[.041,.237],[.186,.138],[.135,.061],[.013,.029]].map(p=>new T.Vector2(...p)))
  shape.holes.push(new T.Path(Array.from({length:n},(_,i)=>{
   const angle=2*Math.PI*i/n
   return new T.Vector2(r*Math.cos(angle),r*Math.sin(angle)).add(center)
  })))
  const arm=new T.ExtrudeGeometry(shape,{depth,bevelSegments:3,bevelSize:edge,bevelThickness:edge})
  if(smle){
   // B3's original top edge, including the actual bevel.
   const blade=kit.trigger.children[0].geometry,top=blade.parameters.shapes.curves[0]
   const t=top.getTangent(0),normal=v(-t.y,t.x,0),point=v()
   const face=blade.attributes.position,p=arm.attributes.position
   let offset=-Infinity
   for(let i=0;i<face.count;i++)offset=Math.max(offset,point.fromBufferAttribute(face,i).dot(normal))
   for(let i=0;i<p.count;i++){
    const diff=offset-point.fromBufferAttribute(p,i).dot(normal)
    if(diff>0)p.setXY(i,point.x+normal.x*diff,point.y+normal.y*diff)
   }
   arm.computeVertexNormals()
  }
  add(control,arm,paint[5],0,0,-depth/2)
  const back=-.078-.092/2,support=-depth/2-edge
  band(stops,outline,-1.914,-.31,(back+support)/2,.534,.061,support-back)
  cyl(striker,tip,0,0,.022,.041,.38)
  cyl(striker,silver,-.18,0,.022,.077,.086)
  if(smle){
   space.headGuide={sleeve:kit.head.children[0],guide:surround}
   const home=kit.head.position.clone()
   bind(kit.head,0,['head','stroke','rock'],s=>{
    kit.head.position.copy(home).add(offset({...s,stroke:s.head??s.stroke}))
   })
  }else{
   bind(kit.cocking,0,[...handleKeys,'pad'],s=>{
    kit.cocking.position.copy(offset(s));kit.cocking.position.x+=space.pad*s.pad
    kit.cocking.rotation.x=turn(s)
   })
   const home=kit.puller.position.clone()
   bind(kit.puller,0,[...handleKeys,'puller'],s=>{
    kit.puller.position.copy(home).add(offset(s))
    kit.puller.rotation.set(turn(s),0,s.puller??0)
   })
  }
 }else{
  // Relieve the old solid cap where it intersected the winding and the
  // transverse pin. The faces use their existing centres and radii.
  const side=.946/2,top=.135+.134/2,base=.135-.134/2,clear=inner+rod.y
  const cap=new T.Shape().moveTo(-side,top).lineTo(-side,base).lineTo(seat,base).lineTo(seat,clear)
  if(modern){
   const {x,y,r}=pillar,angle=Math.asin((clear-y)/r)
   cap.absarc(x,y,r,Math.PI-angle,angle,true)
  }
  cap.lineTo(front,clear).lineTo(front,base).lineTo(side,base).lineTo(side,top).closePath()
  add(block,new T.ExtrudeGeometry(cap,{depth:.316,bevelEnabled:false,curveSegments:12}),paint[0],0,0,-.316/2)
  for(const z of [-.201,.201])band(block,line,.029,-.11,z,.87,.046,.014)
  strikerSpring=actor(0,[...moving,'pin'],(node,s)=>{
   node.position.copy(slider(s)).add(v(seat,rod.y,0))
   node.scale.set(.465+pinOffset(s),block.scale.y,block.scale.z)
  },true)
  if(compact)marker=kit.carrier
  else controlBands(control,line,socket)
  if(modern){
   link=actor(5,['lever'],(node,s)=>{
    node.position.copy(position(5))
    if(compact)node.rotation.z=space.lever*(s.lever??0)
    else node.position.x+=space.lever*(s.lever??0)
   })
   if(!compact){
    marker=actor(0,[...moving,'pad'],(node,s)=>{
     node.position.copy(slider(s)).add(v(seat+space.pad*s.pad,rod.y,0))
    })
    const thickness=ribbed?.07:.052
    sleeve(marker,outline,-thickness,0,inner,rod.coil-rod.radius)
    if(ribbed)band(marker,line,-thickness/2,-.12,0,thickness,.07,.206)
   }
  }
  band(link??control,paint[5],-.331,-.094,0,.44,.115,.194)
  cyl(stops,silver,-2.302,-.682,0,.107,.383,'z')
 }
 const turns=rifle?13:21,coilRadius=rifle?.061:.134
 const path=Array.from({length:turns*9+1},(_,i)=>{
  const a=i/9*2*Math.PI
  return v(i/(turns*9),Math.sin(a)*coilRadius,Math.cos(a)*coilRadius)
 })
 const wire=new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(path),turns*12,rifle?.011:.021,6,false),silver)
 springSet.add(wire)
 const endWidth=.021
 for(const x of [0,1])cyl(springSet,outline,x,0,0,coilRadius*1.2,endWidth)
 // Keep the original forward endpoint and range. For the two rectangular
 // supports, the rear of the winding must meet the bar's facing surface.
 const frontX=.108+1.365+reach
 const rear=kit.barFace==null?0:new T.Box3().setFromObject(springSet,true).min.x
 const seatX=kit.barFace==null?.108:(kit.barFace-frontX*rear)/(1-rear)
 const freeLength=frontX-seatX
 const guide=rifle?null:cyl(stops,line,seatX+freeLength/2,-.63,0,coilRadius*.25,freeLength)
 if(modern){
  // The guide ends at the stationary seat. Only the moving end crosses it.
  const [,fixed,movingEnd]=springSet.children
  const section=guide.geometry.parameters.radiusTop
  linedRim(fixed,0,[fixed.position.x,section])
  linedRim(movingEnd,section)
 }
 if(kit.armShaft){
  // The old circular cross-section extended into the adjacent winding's
  // rear face at rest. Cut one flat on the common visible/collision mesh.
  const {geometry,position}=kit.armShaft,p=geometry.attributes.position
  const face=seatX-freeLength*endWidth/2-position.x
  for(let i=0;i<p.count;i++)if(p.getX(i)>face)p.setX(i,face)
  geometry.computeVertexNormals()
 }
 bind(block,0,handleKeys,s=>{
  block.position.copy(slider(s))
  if(rifle)block.rotation.x=turn(s)
 })
 const barrelAt=kit.window.position.clone()
 const frontAt=position(3),zAxis=v(0,0,1)
 const planeKeys=['dip','dipY','tilt']
 const tilt=s=>space.dip.zAngle*(s.tilt??0)
 const barrel=s=>position(3).sub(frontAt).add(barrelAt).add(v(space.dip.x*(s.dip??0),space.dip.y*(s.dipY??0),0))
 bind(kit.window,rifle?0:3,rifle?handleKeys:planeKeys,s=>{
  if(rifle){
   kit.window.position.copy(barrelAt).add(offset(s))
   kit.window.rotation.x=turn(s)
  }else{
   kit.window.position.copy(barrel(s))
   kit.window.rotation.z=tilt(s)
  }
 })
 if(kit.wing){
  const {anchor,axis}=kit.wingPivot
  const xAxis=v(1),rot=new T.Quaternion()
  space.wing=kit.wingPivot
  bind(kit.wing,0,[...handleKeys,'wing'],s=>{
   const frame=rot.setFromAxisAngle(xAxis,turn(s))
   kit.wing.position.copy(anchor).applyQuaternion(frame).add(barrelAt).add(offset(s))
   kit.wing.quaternion.setFromAxisAngle(axis,s.wing??0).premultiply(frame)
  })
 }
 bind(kit.handle,0,handleKeys,s=>{
  kit.handle.position.copy(kit.handleHome).add(offset(s))
  if(rifle)kit.handle.rotation.x=turn(s)
 })
 bind(springSet,-1,rifle?[...moving,'pin']:['stroke','spring'],s=>{
  const delta=position(0).sub(near)
  if(rifle){
   springSet.position.copy(slider(s)).add(v(-.78,0,0))
   springSet.scale.x=.677+pinOffset(s)
  }else{
   springSet.position.set(seatX,-.63,0).add(delta)
   springSet.scale.x=freeLength+reach*((s.spring??s.stroke)-1)
  }
  springSet.scale.y=block.scale.y;springSet.scale.z=block.scale.z
 },true)
 let strut,strutEnd
 if(colt){
  const arm=kit.hammer.position.clone().sub(kit.hammerPivot)
  const hammerAt=(s,p=v())=>p.add(arm).applyAxisAngle(zAxis,space.pad*s.pad).add(kit.hammerPivot)
  const pinAt=s=>hammerAt(s,v(-.017,-.065,0))
  strutEnd=s=>v(-.021+.017,-.248+.065-.442/2,0).applyAxisAngle(zAxis,s.strut??0).add(pinAt(s))
  space.backWire=Object.assign(kit.backWire,{pinAt,end:strutEnd,pivot:kit.hammerPivot,turn:space.pad})
  const tabAxis=v(...button.direction)
  bind(kit.catchLock,-1,['tab'],s=>kit.catchLock.position.copy(tabAxis).multiplyScalar(space.tab*(s.tab??0)))
  bind(kit.hammer,0,['pad'],s=>{
   kit.hammer.position.copy(hammerAt(s))
   kit.hammer.rotation.z=space.pad*s.pad
  })
  strut=actor(0,['pad','strut'],(node,s)=>{
   node.position.copy(pinAt(s))
   node.rotation.z=s.strut??0
  })
  hinge=actor(3,[...planeKeys,'hinge'],(node,s)=>{
   node.position.set(-.683,-.229,0).applyAxisAngle(zAxis,tilt(s)).add(barrel(s))
   node.rotation.z=tilt(s)+(s.hinge??0)
  })
 }
 if(kit.stop)bind(kit.stop,-1,['stop','catch'],s=>{kit.stop.rotation.z=space.catch*(s.stop??Number(s.catch??0))})
 for(const node of [control,kit.trigger]){
  const key=rifle&&node===control?'lever':'finger'
  bind(node,5,[key],s=>{
   node.position.copy(position(5));node.scale.copy(control.scale)
   if(colt)node.position.x+=s.finger*space.finger
   else{
    node.rotation.z=(s[key]??0)*space[key]
    node.position.sub(triggerArm).add(triggerArm.clone().applyQuaternion(node.quaternion))
   }
  })
 }
 return {stops,springSet,marker,striker,strikerSpring,guide,link,hinge,hingeWidth,strut,strutEnd,rod,pillar,button,actor,slider,exposed,contactCenter:()=>position(2),sync(sample){
  tip.emissive.setHex(sample.impact>0?0xa5620a:0)
 }}
}

// Loose counters on a short, removable presentation strip. Its on-screen
// travel follows the recorded hand spring, including partially filled cases.
export function clipDisplay(kit){
 const strip=group(),rail=metal(0x666866,.51)
 if(kit.code==='B047'){
  const display=kit.inside.rounds.slice(0,5).map(r=>r.clone())
  strip.add(...display)
  strip.position.set(kit.feedX,.31,0)
  strip.display=(pose,n,max)=>{
   for(const [i,r] of display.entries()){
    r.visible=i<Math.min(5,max-n)
    r.position.set(0,i*kit.inside.diameter-.13*((pose.strip*max-pose.stripCount)||0),0)
   }
  }
  return strip
 }
 strip.position.set(kit.feedX,.276,0)
 const back=kit.inside.heel-.016,pitch=kit.inside.diameter
 box(strip,rail,back,.244,0,.032,.565,.143,.008)
 for(const z of [-.073,.073])box(strip,rail,back+.028,.241,z,.071,.566,.015,.006)
 const tokens=kit.inside.rounds.map(round=>{
  const r=round.clone()
  strip.add(r)
  return r
 })
 const cap=box(strip,rail,back+.192,.51,0,.369,.042,.157,.011)
 strip.display=(pose,n,max)=>{
  const left=Math.max(0,max-n)
  const depth=Math.max(0,pose.strip*max-pose.stripCount)*pitch
  tokens.forEach((r,i)=>{
   r.visible=i<left;r.position.set(0,i*pitch-depth,0)
  })
  cap.position.y=Math.max(.02,(left-.5)*pitch-depth+.021)
 }
 return strip
}
export function classicLens(id,focus,inside,kit){
 const rifle=id===KAR
 if(focus===0){
  const center=kit.handle.localToWorld(kit.pullPoint.clone())
  return [kit.root.worldToLocal(center),rifle?v(.4,.36,1):v(.14,.28,1),rifle?1.02:1.91]
 }
 if(focus===1){
  if(rifle)return [v(kit.feedX,.032,0),v(.11,.323,1),1.706]
  if(inside)return [kit.detailCenter.clone().add(v(-.123,.032,0)),v(1,-.217,-.45),1.38]
  return [kit.releaseButton.position.clone().add(v(-.412,-.25,.23)),v(.14,-.12,-1),1.794]
 }
 if(focus===2)return [kit.trigger.position.clone().add(v(.091,-.16,0)),v(.083,-.102,1),rifle?.737:1.39]
 return rifle?[v(-1.16,-.07,0),v(.06,.24,1),1.32]:[v(-.944,-.187,0),v(.086,.155,1),2.23]
}
