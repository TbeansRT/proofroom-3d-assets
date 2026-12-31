import {contacts,guideRange} from './contacts.mjs'
import {KAR,COLT,gripAngle,collection} from './catalog.mjs'
import {classicMotion} from './classic-motion.mjs'
import {coordinate,measure,push,face,ends,integrate} from './joint-step.mjs'
import {padTravel} from './dimensions.mjs'
import {metre} from './connections.mjs'
// Generalized coordinates at the declared joints. Elasticity, dry friction,
// base excitation and unilateral stops, independent of the render cadence.
export const SLIDE=8
const plain={weight:1,friction:1,bounce:1}
export function mount(id,rest,code=collection[id].code,space){
 const dof=coordinate
 const headSpace=space?.headGuide&&guideRange(space.headGuide)
 const lid=dof(),cycle=dof(rest?.stroke??1),travel=dof(),rock=dof(),sway=dof(),twist=dof(),roll=dof(),finger=dof(),seat=dof()
 const pad=dof(rest?.pad),tab=dof(),lateral=dof(),cross=dof()
 const selector=dof(rest?.selector)
 let preset=0
 const freeEnd=dof(),strip=dof(),link=dof(),puller=dof(),ejector=dof()
 const classic=id>=KAR?classicMotion(id,code,cycle,travel,pad,finger,strip,constrain,space,rest):null
 const joints=[selector,lid,cycle,travel,rock,sway,twist,roll,finger,seat,pad,tab,lateral,cross,freeEnd,strip,link,puller,ejector]
 let steady=0
 let plates=null,stalled=false
 const rate=classic?1:id?.43:.59
 function constrain(key,q,from,previous=q.v){
  if(!plates||from===q.x)return false
  const pose={...extras(),strip:strip.x,stroke:cycle.x,spring:absent(0)?freeEnd.x:undefined,rock:rock.x,travel:classic?classic.travel:travel.x,pad:pad.x,lid:lid.x,finger:finger.x,
   tab:tab.x/limits.button.travel,seat:seat.x,lateral:lateral.x,sway:sway.x,twist:twist.x,roll:roll.x,cross:cross.x}
  return plates.limit(key,q,from,pose,previous,key==='stroke'||key==='pad'?rate:1)
 }
 let slider=plain,lever=plain,tray=plain,damage=[],assembly={},surfaces=[]
 const active=key=>assembly.active?.[key]!==false
 const bearing=space?.bearing
 // Equal and opposite reactions are recorded only for surfaces which
 // actually bear the load. Coincident support patches share pressure in
 // proportion to their overlapping projected areas.
 const reactions=new Map()
 if(bearing)rock.report=(n,dv,depth)=>{
  const areas=n>0&&bearing.floorAreas
  if(!areas){
   const key=n>0?bearing.floorOwner??bearing.base:bearing.carrier??bearing.base
   record(key,dv,depth)
   return
  }
  const total=Object.values(areas).reduce((sum,a)=>sum+a,0)
  if(total>0)for(const [key,a] of Object.entries(areas))if(a>0)record(key,dv*a/total,depth)
 }
 function record(key,dv,depth){
  const r=reactions.get(key)??{impulse:0,depth:0}
  r.impulse+=dv;r.depth=Math.max(r.depth,depth)
  reactions.set(key,r)
 }
 const supportedHead=()=>headSpace&&active('E11')&&active('A1')
 const extras=()=>({selector:selector.x,lever:link.x,puller:puller.x,ejector:ejector.x,...classic?.sample()})
 function reweigh(){
  const effective=(slot,ratio=1)=>{
   const mat=surfaces[slot]??plain
   return ratio>0?{...mat,weight:mat.weight*ratio}:mat
  }
  slider=effective(0,assembly.slide);lever=effective(5,assembly.grip);tray=effective(6,assembly.tray)
 }
 const absent=i=>damage[i]>=1||!!assembly.missing?.[i]
 let releasePad=false,buttonHit=null,present=true
 seat.x=rest?.seat??0;tab.x=(rest?.tab??0)*contacts(id).button.travel
 let closed=false,limits=contacts(id),dust=false,resistance=false,pressed=false,noise=0,hand=null,contact=rest?.contact??0,impact=0
 // Resolve penetration and relative velocity along the contacting face.
 // The optional input follower is driven by travel, not the score or
 // button state. One-way friction advances it under finger pressure.
 // When unloaded the return spring is free to pull it back.
 function driveSelector(h,invX,displacement){
  const engaged=preset>0&&(id!==0||active('B5'))
  const held=displacement>0&&engaged
  if(held){
   const traction=Math.max(0,cycle.v-selector.v)
   const dv=traction*(1-Math.exp(-4200*h))
   selector.v+=dv
   cycle.v-=dv*.002*invX
  }
  integrate(selector,h,1,0,held?0:14400,held?(cycle.v>selector.v?45:2200):240)
  face(selector,0,1)
  // The cam unloads the linkage as it crosses the last bevel. Its drive
  // can slip. Neither the carriage nor the finger acquires a lock.
  const edge=preset===1?.74:2.84
  return engaged?Math.max(0,selector.x-edge)*14:0
 }
 function carriage(dh){
  const pair=limits.pad
  const direct=hand?.part===SLIDE||(!id&&assembly.handle!==false&&hand?.part===0)
  const crank=id&&assembly.handle!==false?(-travel.x-.045)/.815:0
  const spring=assembly.spring??1,control=!absent(5)&&assembly.catchPad!==false
  const drag=resistance?3:dust?1.28:1
  // Only the small contact pad moves along the second axis. Its nominal
  // inertia is a game-relative share of the lever's edited weight.
  const invX=1/slider.weight,invY=1/(.05*lever.weight)
  // Subdivide just this pair to resolve the fast, light pad under load.
  const substeps=32,h=rate/(240*substeps)
  contact=impact=0
  const carriagePresent=!absent(0)
  if(carriagePresent)cycle.v-=dh.x*.085
  const initial=link.x,linkSpeed=link.v
  for(let j=0;j<substeps;j++){
   const gap=1-1.245*crank-cycle.x
   const push=crank>0&&gap<0?Math.min(0,gap*17100-158*cycle.v):0
   // A compliant grip can pull against the return spring. Pushing with
   // the spring has less leverage. A large pointer jump slips in the hand.
   // Finite traction at the fingertips. Excess displacement slips.
   const error=direct?1-1.245*hand.target-cycle.x:0
   const traction=error>0?450:3600
   const grip=direct?traction*Math.tanh(17100*error/traction)-158*cycle.v:0
   if(carriagePresent){
    cycle.v+=h*invX*(spring*770*(1.39-cycle.x)-drag*8*slider.friction*cycle.v+push+grip)
    cycle.x+=cycle.v*h
   }
   if(control){
    if(assembly.link!==false){
     const push=(-finger.x-.074)*1.5/padTravel
     const relief=preset||selector.x?driveSelector(h,invX,push):0
     integrate(link,h,lever.weight,46000*(push-relief),46000,330)
     ends(link,0,1)
    }
    const reach=assembly.link===false?0:link.x*padTravel
    pad.v+=h*invY*(30200*(assembly.padSpring===false?Math.max(0,reach-pad.x):reach-pad.x)-drag*69*pad.v)
    pad.x+=pad.v*h
    face(pad,0,1)
   }
   if(!carriagePresent)continue
   const arc=pair.arc(pad.x)
   const dx=cycle.x-pair.x-arc.dx,dy=pair.y+rock.x/limits.reach-arc.dy
   const hit=control&&pair.contact(dx,dy)
   if(hit){
    const {nx,penetration}=hit
    const ny=-nx*arc.sin+hit.ny*arc.cos
    const normalMass=1/(nx*nx*invX+ny*ny*invY)
    const impulse=Math.max(0,-cycle.v*nx-pad.v*ny)*normalMass
    const separation=penetration*normalMass
    cycle.x+=invX*nx*separation;pad.x+=invY*ny*separation
    cycle.v+=invX*nx*impulse;pad.v+=invY*ny*impulse
    cycle.impulse+=invX*impulse;pad.impulse+=invY*impulse
    pad.depth=Math.max(pad.depth,penetration)
    if(nx<0)contact=Math.max(contact,impulse)
   }
   // These stops are the two ends of the game rail.
   noise=Math.max(noise,face(cycle,-.082,1,.06*slider.bounce))
   impact=Math.max(impact,face(cycle,1,-1))
  }
  if(assembly.link!==false)constrain('lever',link,initial,linkSpeed)
 }
 function solve(q,impulse,load,k,d,lo,hi,bounce,friction){
  const old=q.x,speed=q.v
  const surface=q===finger?lever:q===sway||q===twist||q===roll||q===seat||q===lateral||q===cross?tray:q===travel||q===rock?slider:plain
  friction*=surface.friction;bounce*=surface.bounce
  const h=1/960
  if(dust){friction*=2.2;d*=1.42}
  q.v+=impulse
  for(let j=0;j<4;j++){
   const incoming=q.v
   q.v+=h*(load-k*q.x-d*q.v)/surface.weight
   q.v=Math.sign(q.v)*Math.max(0,Math.abs(q.v)-h*friction)
   q.x+=q.v*h
   // Restitution returns incoming kinetic energy only. A load pressing a
   // resting contact into its support must not generate a new bounce.
   const restitution=incoming*q.v>0?bounce*Math.min(1,incoming/q.v):0
   noise=Math.max(noise,ends(q,lo,hi,restitution))
  }
  if(plates&&q!==sway&&q!==twist&&q!==roll)constrain(q===finger?'finger':q===travel?'travel':q===rock?'rock':
   q===freeEnd?'spring':q===lateral?'lateral':q===cross?'cross':'lid',q,old,speed)
 }
 function separated(){
  const {mouth,length}=limits.socket
  if(id===KAR)return !present
  if(!present||assembly.missing?.[1]||assembly.missing?.[6]||seat.x>mouth||seat.x< -length)return true
  const w=limits.walls(seat.x,sway.x,twist.x,roll.x,cross.x)
  if(!w||lateral.x<w.x0||lateral.x>w.x1)return true
  const [lo,hi]=w.across?.(lateral.x)??[w.z0,w.z1]
  return cross.x<lo||cross.x>hi
 }

 // Project onto each contacting pair of faces, keeping the other
 // rotation free. The same section changes as the tray moves in or out.
 function clearance(w){
  return w?Math.min(w.x1-w.x0,w.z1-w.z0):-Infinity
 }
 function wallContact(old){
  const bounds=()=>limits.walls(seat.x,sway.x,twist.x,roll.x,cross.x)
  let w=bounds()
  if(clearance(w)>=0)return w
  // Resolve each opposing pair with all three angles present. A glancing
  // side contact should not remove the other axis's angular velocity.
  for(const q of [roll,sway,twist]){
   const width=()=>w?(q===roll?clearance(w):q===sway?w.x1-w.x0:w.z1-w.z0):-Infinity
   if(width()>=0)continue
   let lo=0,hi=q.x,right=width()
   q.x=lo;w=bounds()
   let left=width()
   if(left<0){q.x=hi;w=bounds();continue}
   for(let i=0;i<20&&left>1e-9;i++){
    const t=i<5&&Number.isFinite(right)?left/(left-right)*(1-1e-7):.5
    q.x=lo+(hi-lo)*t
    w=bounds()
    if(width()>=0){lo=q.x;left=width()}
    else{hi=q.x;right=width()}
   }
   if(hi*q.v>0)q.v*=-(q===sway?.46:.37)*tray.bounce
   q.x=lo;w=bounds()
  }
  if(clearance(w)<0){
   // At a corner the two planes can change together. Search back to the
   // last admissible orientation along the combined angular sweep.
   const a=sway.x-old.sway,b=twist.x-old.twist,c=roll.x-old.roll
   let low=0,high=1
   for(let i=0;i<20;i++){
    const t=(low+high)/2
    if(clearance(limits.walls(seat.x,old.sway+t*a,old.twist+t*b,old.roll+t*c,cross.x))>=0)low=t
    else high=t
   }
   sway.x=old.sway+low*a;twist.x=old.twist+low*b;roll.x=old.roll+low*c
   const normal=(a*sway.v+b*twist.v+c*roll.v)/(a*a+b*b+c*c||1)
   if(normal>0){push(sway,-normal*a);push(twist,-normal*b);push(roll,-normal*c)}
   w=bounds()
  }
  return w
 }
 function trayPose(){
  return {tab:tab.x/limits.button.travel,lateral:lateral.x,seat:seat.x,cross:cross.x,sway:sway.x,twist:twist.x,roll:roll.x}
 }
 function resolveButton(old,before,hand){
  if(!plates?.press||assembly.release===false)return
  const coords=hand?[{x:hand.x,v:hand.vx},{x:hand.d,v:hand.vd}]:[lateral,seat,cross,twist,sway,roll]
  const prior=tab.x,rate=tab.v
  const hit=plates.press(old,trayPose(),tab,coords,tray.weight,tray.friction*(dust?.85:.6),before,hand)
  if(!hit)return
  // A contact impulse may move the control again, including in the
  // opposite direction. That sweep sees the same user drawings.
  constrain('tab',tab,prior,rate)
  if(hand){
   hand.x=coords[0].x;hand.vx=coords[0].v
   hand.d=coords[1].x;hand.vd=coords[1].v;hand.contact=true
  }
  if(!buttonHit||hit.force>buttonHit.force)buttonHit=hit
 }
 function guideTray(start,old){
  let w=limits.walls(seat.x,sway.x,twist.x,roll.x,cross.x)
  if(!w)return false
  // If the entering edge can still fit, its contact with the lip can
  // rotate it to the boundary. A clear section exerts no such force.
  if(clearance(w)<0&&clearance(limits.walls(seat.x,0,0,0,cross.x))>=0)
   w=wallContact({sway:0,twist:0,roll:0})
  // An existing wider section can reach the lip during insertion. Locate
  // the first impassable cross-section on this step, without a depth stop.
  if(clearance(w)<0){
   let clear=start,blocked=seat.x
   for(let i=0;i<18&&Math.abs(blocked-clear)>1e-7;i++){
    const mid=(clear+blocked)/2
    const slice=limits.walls(mid,sway.x,twist.x,roll.x,cross.x)
    if(clearance(slice)>=0)clear=mid
    else blocked=mid
   }
   seat.x=clear
   if((blocked-start)*seat.v>0)seat.v=0
   w=limits.walls(clear,sway.x,twist.x,roll.x,cross.x)
   if(clearance(w)<0)w=wallContact(old)
  }
  // A transverse contact changes the depth of a curved upper edge.
  // Recheck only when that contact moved the sample to a new section.
  for(let i=0;i<20&&w;i++){
   const was=cross.x
   ends(lateral,w.x0,w.x1,.18*tray.bounce)
   ends(cross,...(w.across?.(lateral.x)??[w.z0,w.z1]),.18*tray.bounce)
   if(!limits.walls.curved||was===cross.x)break
   w=wallContact(old)
  }
  return true
 }
 function slideTray(dm,gravity,carry,load){
  if(id===KAR)return
  if(id===COLT){
   const c=Math.cos(gripAngle),s=Math.sin(gripAngle)
   const local=p=>({x:c*p.x+s*p.y,y:c*p.y-s*p.x,z:p.z})
   dm=local(dm);gravity=local(gravity)
  }
  const old=trayPose()
  buttonHit=null
  const installed=present&&!assembly.missing?.[6],buttonPresent=assembly.release!==false
  if(load&&buttonPresent){
   const {x,y,z}=load.impulse,[u,v,w]=limits.button.direction
   const impulse=x*u+y*v+z*w
   tab.v+=impulse/.04
   buttonHit={force:load.force,point:load.point,surface:'exterior'}
  }
  const start=seat.x,button=tab.x,seatV=seat.v,buttonV=tab.v
  const pulling=hand?.part===1
  const side=pulling?450*Math.tanh(2300*(hand.side-lateral.x)/450):0
  const inside=!separated()
  if(inside){
   const dz=id?dm.z:-dm.y,gz=id?gravity.z:-gravity.y
   const a=sway.x,b=twist.x,r=roll.x,va=sway.v,vb=twist.v,vr=roll.v
   solve(sway,-dm.x*.72,gravity.x*.4,0,7,-Infinity,Infinity,.46,.54)
   solve(twist,dz*.55,-gz*.4,0,8,-Infinity,Infinity,.37,.54)
   solve(roll,0,0,0,7,-Infinity,Infinity,.37,.54)
   let w=wallContact(old)
   if(plates){
    const hit=constrain('sway',sway,a,va)
    const spun=constrain('roll',roll,r,vr)
    if(constrain('twist',twist,b,vb)||hit||spun)w=wallContact(old)
   }
   solve(lateral,-dm.x,gravity.x+side,0,pulling?80:13,w.x0,w.x1,.18,.55)
   const [lo,hi]=w.across?.(lateral.x)??[w.z0,w.z1]
   solve(cross,-dz,gz,0,13,lo,hi,.18,.55)
  }
  const travel=limits.button.travel
  const h=1/1920,inv=1/tray.weight,invButton=25,axis=id?'y':'z'
  // The pivot translates along the housing axis, regardless of its tilt.
  const pull=-gravity[axis]
  if(installed)seat.v+=dm[axis]*.12
  for(let j=0;j<8;j++){
   if(buttonPresent){
    const push=releasePad?travel*1.06:0
    const restoring=code==='B055'?active('E16'):id===COLT?active('E13'):true
    tab.v+=h*invButton*(2300*(push-(restoring||releasePad?tab.x:0))-16*tab.v)
    tab.x+=tab.v*h
    ends(tab,0,travel)
   }
   if(!installed)continue
   const effort=pulling?450*Math.tanh(2300*(hand.target-seat.x)/450):0
   const drag=(dust?1.42:1)*(pulling?80:13)
   seat.v+=h*(inv*(effort-drag*seat.v)+pull)
   seat.v=Math.sign(seat.v)*Math.max(0,Math.abs(seat.v)-h*.12*tray.friction)
   seat.x+=seat.v*h
  }
  if(plates){
   if(buttonPresent)constrain('tab',tab,button,buttonV)
   if(installed)constrain('seat',seat,start,seatV)
  }
  if(installed&&damage[6]!==1)resolveButton(old)
  if(carry&&old.tab!==tab.x/travel)resolveButton(old,carry,carry)
  const shifted=limits.walls.curved&&old.cross!==cross.x
  if(!inside||seat.x>limits.socket.mouth||seat.x===start&&!buttonHit&&!shifted)return
  if(!guideTray(start,old))return
  if(buttonHit&&plates?.correct){
   const prior=tab.x,depth=seat.x
   plates.correct(trayPose(),seat,tab,tray.weight)
   constrain('tab',tab,prior)
   // The correction translates the tray. Clip that displacement against
   // the same guide before testing separation, starting at the last fit.
   if(seat.x!==depth)guideTray(depth,old)
  }
 }
 // Only contact with an inventory body can load these pivots. The
 // normal impulse acts on the edge of the patch, not on the joint axis.
 function counterImpulse(key,speed){
  const bearing=plates?.hinges?.[key]
  if(!bearing||assembly[key]===false||absent(0)&&key==='puller')return
  const {arm,width}=bearing,q=key==='puller'?puller:ejector
  const mass=assembly.mass?.[assembly.roles?.[key]]
  const ratio=mass&&assembly.tokenMass?assembly.tokenMass/(mass+assembly.tokenMass):1
  if(arm>0)push(q,speed*ratio*width/(2*arm*arm))
 }
 function pivot(key,q,spring,bounds){
  if(assembly[key]===false||!plates?.hinges?.[key])return
  const old=q.x,before=q.v
  for(let j=0;j<4;j++){
   integrate(q,1/960,slider.weight,0,spring,36*slider.friction)
   if(bounds)ends(q,...bounds,.22*slider.bounce)
  }
  constrain(key,q,old,before)
 }
 function lateralRange(){
  const pair=space?.bearing
  if(!pair)return limits.rock
  const at=pair.offset({stroke:cycle.x,rock:0})
  const [low,high]=active(pair.carrier??pair.base)?pair.range(at,active):[-Infinity,Infinity]
  const bottom=pair.carrier||active(pair.base)?pair.floor(at,0,active):-Infinity
  return [Math.max(low,bottom),high]
 }
 function advance(dh,dm,df,gravity,carry,buttonLoad){
  noise=0
  reactions.clear()
  for(const q of joints)measure(q)
  if(id===1&&assembly.cover!==false)solve(lid,0,closed?540:0,540,33,0,1,.09,0)
  const fingerSpring=code==='B055'?active('E15'):id===COLT?active('E12'):assembly.padSpring!==false
  if(!absent(5))solve(finger,-df.x*.6,pressed?-880:fingerSpring?128:0,fingerSpring?1730:0,50,...limits.finger,.12,1.2)
  if(id===1&&assembly.handle!==false){
   const pulling=hand?.part===0
   if(pulling)solve(travel,0,3970*(-.86*hand.target-travel.x)-86*travel.v,0,4,-.9,0,.13,.6)
   else solve(travel,dh.x*.43-dh.y*.55,gravity.x*.31,272,18,-.9,0,.28,1.45)
  }
  if(!absent(0)){
   // A separate grip surface can still support a detached carrier.
   let [low,high]=lateralRange()
   if(supportedHead()){
    low=Math.max(low,headSpace[0])
    high=Math.min(high,headSpace[1])
   }
   solve(rock,-dh.y,gravity.y,0,8,low,high,.43,.57)
  }
  if(classic){
   classic.advance(hand,slider,lever,damage,dust,resistance,dh,gravity,surfaces[3]??plain)
   impact=classic.strike
   contact=classic.supported?1:0
   noise=Math.max(noise,classic.closing)
  }else{
   const start=cycle.x,before=pad.x,v0=cycle.v,p0=pad.v
   carriage(dh)
   if(plates){
    constrain('pad',pad,before,p0)
    if(impact>0)cycle.v=impact
    const blocked=constrain('stroke',cycle,start,v0)
    if(blocked){impact=0;contact=0}
    else if(impact>0)cycle.v=0
    stalled=blocked&&Math.abs(cycle.v)<.12
   }
  }
  if(!absent(0)){
   const elastic=code==='C049'?active('E12'):code.startsWith('D')&&active('E14')
   pivot('puller',puller,elastic?810:0,space?.pullBounds)
  }
  if(id===KAR)pivot('ejector',ejector,active('E9')?810:0)
  // The captive spring has its own endpoint when its moving support is gone.
  if(absent(0)&&(assembly.looseEnd??(assembly.spring??1)>0))solve(freeEnd,-dh.x*.18,1.39*155,155,5.4,-.1,2,.2,.06)
  else {freeEnd.x=cycle.x;freeEnd.v=cycle.v}
  slideTray(dm,gravity,carry,buttonLoad)
  // Ignore only floating-point roundoff at an equilibrium.
  let unchanged=true
  for(const q of joints){
   if(!(Math.abs(q.x-q.lastX)<=Number.EPSILON&&Math.abs(q.v-q.lastV)<=Number.EPSILON))unchanged=false
   q.lastX=q.x;q.lastV=q.v
  }
  steady=unchanged?steady+1:0
  return noise
 }
 function sample(){
  return {...extras(),...(classic?{strip:strip.x,stripCount:classic.count,catch:classic.caught,charged:classic.supported}:{}),weight:absent(0)?0:slider.weight,faceWear:damage[0]??0,goalWear:damage[2]??0,lateral:lateral.x,cross:cross.x,
   lid:assembly.cover===false?0:lid.x,stroke:cycle.x,spring:absent(0)?freeEnd.x:cycle.x,progress:cycle.x,pad:pad.x,clearance:limits.pad.y+rock.x/limits.reach,contact,impact,speed:cycle.v,travel:classic?classic.travel:id?travel.x:1.2*cycle.x,rock:rock.x,sway:sway.x,twist:twist.x,roll:roll.x,finger:finger.x,seat:seat.x,tab:tab.x/limits.button.travel,padForce:buttonHit?.force??0}
 }
 // Each coordinate stores the normal change of velocity during the last
 // solve. Convert joint units to metres at the physical lever arm, then
 // multiply by the measured mass of the corresponding part.
 function reaction(key){
  const kg=assembly.mass?.[key]
  if(!kg||!active(key))return
  const b=classic?.bodies
  const f=code==='B055'?space?.finger:Math.hypot(.32,.145)
  let q,r
  if(key==='E11'&&supportedHead()&&headSpace[0]>=limits.rock[0]&&headSpace[1]<=limits.rock[1]){q=rock;r=1}
  else if(key===assembly.roles?.slide){q=cycle;r=limits.reach}
  else if(key===assembly.roles?.finger){q=finger;r=f}
  else if(key===assembly.roles?.pack){q=seat;r=1}
  else if(key===assembly.roles?.release){q=tab;r=1}
  else if(key===assembly.roles?.striker){q=b?.pin;r=space?.pin}
  else if(key===assembly.roles?.link){q=b?.lever??link;r=Math.abs(space?.lever??padTravel*limits.reach)}
  else if(key===assembly.roles?.catchPad){q=pad;r=limits.reach}
  else if(key===assembly.roles?.puller){q=puller;r=plates?.hinges?.puller?.arm}
  else if(key===assembly.roles?.ejector){q=ejector;r=plates?.hinges?.ejector?.arm}
  const pair=space?.bearing
  if(pair&&!absent(0)){
   const side=key===pair.slide?rock:reactions.get(key)
   if(side?.impulse){
    const along=key===pair.slide?cycle.impulse*limits.reach:0
    const depth=key===pair.slide?cycle.depth*limits.reach:0
    return {axis:1,...(along||depth?{axes:[0,1]}:{}),impulse:(side.impulse+along)*assembly.mass[pair.slide]*metre,
     penetration:Math.max(side.depth,depth)*metre}
   }
  }
  if(!q||r==null)return
  return {impulse:q.impulse*kg*r*metre,penetration:q.depth*r*metre,...(q===rock?{axis:1}:q===cycle&&q.impulse?{axis:0}:{})}
 }
 return {advance,sample,classic,reaction,counterImpulse,get weight(){return absent(0)?0:slider.weight},
  get assembly(){return assembly},set assembly(value){
   // Removal affects only the corresponding coordinates. Keep the poses
   // for refitting, but transfer no latent velocity or contact to the bench.
   reactions.clear()
   assembly=value??{}
   reweigh()
   if(classic)classic.assembly=assembly
   if(absent(0)){cycle.v=rock.v=impact=contact=0}
   if(absent(5))finger.v=0
   if(!classic&&(absent(5)||assembly.catchPad===false))pad.v=contact=0
   if(assembly.handle===false&&id===1)travel.v=0
   if(assembly.cover===false)lid.v=0
   if(assembly.release===false){tab.x=tab.v=0;buttonHit=null}
   if(assembly.missing?.[6])buttonHit=null
   steady=0
  },
  dragContact(before,hand){resolveButton(trayPose(),before,hand)},set plates(value){plates=value;stalled=false},surfaces(values,wear,items){
   limits=contacts(id,items)
   const initial=rest??limits.initial
   lateral.x=initial.lateral??0;seat.x=initial.seat??0;cross.x=initial.cross??0
   lateral.v=cross.v=seat.v=sway.v=twist.v=roll.v=0
   sway.x=initial.sway??0;twist.x=initial.twist??0;roll.x=initial.roll??0
   surfaces=values;damage=wear;reweigh()
  },set closed(val){closed=val},shoot(){
   if(absent(0))return
   if(classic)classic.shoot(slider.weight)
   else push(cycle,-62/slider.weight)
  },
  contactStop(x){
   if(absent(0)||cycle.x<=x)return
   cycle.x=x;cycle.v=Math.min(0,cycle.v)
   classic?.stop();impact=0;stalled=true
  },
  hold(part,delta,side=lateral.x){
   // Capture the moving point once. Pointer moves shift the spring anchor
   // without changing the object's position or velocity.
   if(hand?.part!==part){
    const origin=part===5?0:classic?classic.travel:id&&part===0?-travel.x/.86:(1-cycle.x)/1.245
    hand={part,origin}
   }
   hand.target=part===1?delta:hand.origin+delta
   hand.side=side
  },
  release(){hand=null},
  set releasePad(x){releasePad=x},
  detach(){present=false},
  // A change of solver frame preserves all six positions and their rates.
  enter(depth,velocity,x=0,vx=0,p={}){
   present=true
   seat.x=depth;seat.v=velocity;lateral.x=x;lateral.v=vx
   cross.x=p.cross??0;cross.v=p.vc??0
   twist.x=p.twist??0;twist.v=p.vt??0
   sway.x=p.sway??0;sway.v=p.vs??0
   roll.x=p.roll??0;roll.v=p.vr??0
  },
  get trayState(){return {...trayPose(),x:lateral.x,d:seat.x,vx:lateral.v,vd:seat.v,vc:cross.v,vt:twist.v,vs:sway.v,vr:roll.v}},
  get socket(){return limits.socket},
  get separated(){return separated()},
  get bounds(){return space?.bearing?{...limits,rock:lateralRange()}:limits},
  get sideSpeed(){return lateral.v},
  get seatSpeed(){return seat.v},
  get idle(){return steady>=12&&!hand&&!pressed},
  get buttonHit(){return buttonHit},
  get supported(){return classic?classic.supported:contact>0&&cycle.x<limits.pad.x},
  get arrived(){return classic?classic.arrived:impact>2},
  get resting(){return absent(0)||(classic?classic.resting:stalled||this.supported||cycle.x===1&&cycle.v===0||assembly.spring===0&&Math.abs(cycle.v)<.005)},
  set preset(value){preset=value},
  get pressed(){return pressed},set pressed(value){pressed=value},set dust(value){dust=value},set resistance(value){resistance=value}
 }
}
