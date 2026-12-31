import {contacts} from './contacts.mjs'
import {KAR,COLT,gripAngle} from './catalog.mjs'
import {classicMotion} from './classic-motion.mjs'
// Local degrees of freedom for loose props. Unitless spring, dry friction,
// base excitation and unilateral stops, independent of the render cadence.
export const SLIDE=8
const plain={weight:1,friction:1,bounce:1}
export function mount(id,rest){
 const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
 const dof=()=>({x:0,v:0})
 const lid=dof(),cycle=dof(),travel=dof(),rock=dof(),sway=dof(),twist=dof(),finger=dof(),seat=dof()
 const pad=dof(),tab=dof(),lateral=dof(),cross=dof()
 const freeEnd=dof(),strip=dof()
 const classic=id>=KAR?classicMotion(id,cycle,travel,pad,finger,strip,constrain):null
 const joints=[lid,cycle,travel,rock,sway,twist,finger,seat,pad,tab,lateral,cross,freeEnd,strip]
 let steady=0
 let plates=null,stalled=false
 const rate=classic?1:id?.43:.59
 function constrain(key,q,from,previous=q.v){
  if(!plates||from===q.x)return false
  const pose={strip:strip.x,catch:classic?.caught,stroke:cycle.x,spring:absent(0)?freeEnd.x:undefined,rock:rock.x,travel:travel.x,pad:pad.x,lid:lid.x,finger:finger.x,
   tab:tab.x/limits.button.travel,seat:seat.x,lateral:lateral.x,sway:sway.x,twist:twist.x,cross:cross.x}
  return plates.limit(key,q,from,pose,previous,key==='stroke'||key==='pad'?rate:1)
 }
 let slider=plain,lever=plain,tray=plain,damage=[],assembly={}
 const absent=i=>damage[i]>=1||!!assembly.missing?.[i]
 let releasePad=false,buttonHit=null,present=true
 seat.x=rest?.seat??0;tab.x=(rest?.tab??0)*contacts(id).button.travel
 cycle.x=rest?.stroke??1;pad.x=rest?.pad??0
 let closed=false,limits=contacts(id),dust=false,resistance=false,pressed=false,noise=0,hand=null,contact=rest?.contact??0,impact=0
 // Resolve penetration and relative velocity along the contacting face.
 function carriage(dh){
  const pair=limits.pad
  const direct=hand?.part===SLIDE||(!id&&assembly.handle!==false&&hand?.part===0)
  const crank=id&&assembly.handle!==false?clamp((-travel.x-.045)/.815,0,1):0
  const spring=assembly.spring??1,control=!absent(5)&&assembly.catchPad!==false
  const drag=resistance?3:dust?1.28:1
  // Only the small contact pad moves along the second axis. Its nominal
  // inertia is a game-relative share of the lever's edited weight.
  const invX=1/slider.weight,invY=1/(.05*lever.weight)
  // Subdivide just this pair to resolve the fast, light pad under load.
  const substeps=32,h=rate/(240*substeps)
  contact=impact=0
  if(absent(0)){cycle.v=0;return}
  cycle.v-=dh.x*.085
  for(let j=0;j<substeps;j++){
   const gap=1-1.245*crank-cycle.x
   const push=crank>0&&gap<0?Math.min(0,gap*17100-158*cycle.v):0
   // A compliant grip can pull against the return spring. Pushing with
   // the spring has less leverage. A large pointer jump slips in the hand.
   const grip=direct?clamp((1-1.245*hand.target-cycle.x)*17100,-3600,450)-158*cycle.v:0
   cycle.v+=h*invX*(spring*770*(1.39-cycle.x)-drag*8*slider.friction*cycle.v+push+grip)
   cycle.x+=cycle.v*h
   if(control){
    const reach=assembly.link===false?0:clamp((-finger.x-.074)*1.5,0,.16)
    pad.v+=h*invY*(30200*(assembly.padSpring===false?Math.max(0,reach-pad.x):reach-pad.x)-drag*69*pad.v)
    pad.x+=pad.v*h
    if(pad.x<0){pad.x=0;pad.v=Math.max(0,pad.v)}
   }
   const dx=cycle.x-pair.x,dy=pair.y+rock.x/limits.reach+pad.x
   const hit=control&&pair.contact(dx,dy)
   if(hit){
    const {nx,ny,penetration}=hit
    const normalMass=1/(nx*nx*invX+ny*ny*invY)
    const impulse=Math.max(0,-cycle.v*nx-pad.v*ny)*normalMass
    const separation=penetration*normalMass
    cycle.x+=invX*nx*separation;pad.x+=invY*ny*separation
    cycle.v+=invX*nx*impulse;pad.v+=invY*ny*impulse
    if(nx<0)contact=Math.max(contact,impulse)
   }
   if(cycle.x<-.082){
    noise=Math.max(noise,-cycle.v)
    cycle.x=-.082;cycle.v=Math.max(0,-.06*slider.bounce*cycle.v)
   }else if(cycle.x>=1){
    impact=Math.max(impact,cycle.v)
    cycle.x=1;cycle.v=Math.min(0,cycle.v)
   }
  }
 }
 function solve(q,impulse,load,k,d,lo,hi,bounce,friction){
  const old=q.x,speed=q.v
  const surface=q===finger?lever:q===sway||q===twist||q===seat||q===lateral||q===cross?tray:q===travel||q===rock?slider:plain
  friction*=surface.friction;bounce*=surface.bounce
  const h=1/960
  if(dust){friction*=2.2;d*=1.42}
  q.v+=impulse
  for(let j=0;j<4;j++){
   q.v+=h*(load-k*q.x-d*q.v)/surface.weight
   q.v=Math.sign(q.v)*Math.max(0,Math.abs(q.v)-h*friction)
   q.x+=q.v*h
   if((q.x<lo&&q.v<0)||(q.x>hi&&q.v>0)){
    noise=Math.max(noise,Math.abs(q.v))
    q.v*=-bounce
   }
   q.x=Math.min(hi,Math.max(lo,q.x))
  }
  if(plates&&q!==sway&&q!==twist)constrain(q===finger?'finger':q===travel?'travel':q===rock?'rock':
   q===freeEnd?'spring':q===lateral?'lateral':q===cross?'cross':'lid',q,old,speed)
 }
 function separated(){
  const {mouth,length}=limits.socket
  if(id===KAR)return !present
  if(!present||assembly.missing?.[1]||assembly.missing?.[6]||seat.x>mouth||seat.x< -length)return true
  const w=limits.walls(seat.x,sway.x,twist.x)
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
  const bounds=()=>limits.walls(seat.x,sway.x,twist.x)
  let w=bounds()
  if(clearance(w)>=0)return w
  // Resolve each opposing pair with both angles present. A glancing
  // side contact should not remove the other axis's angular velocity.
  for(const q of [sway,twist]){
   const width=()=>w?(q===sway?w.x1-w.x0:w.z1-w.z0):-Infinity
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
   const a=sway.x-old.sway,b=twist.x-old.twist
   let low=0,high=1
   for(let i=0;i<20;i++){
    const t=(low+high)/2
    if(clearance(limits.walls(seat.x,old.sway+t*a,old.twist+t*b))>=0)low=t
    else high=t
   }
   sway.x=old.sway+low*a;twist.x=old.twist+low*b
   const normal=(a*sway.v+b*twist.v)/(a*a+b*b||1)
   if(normal>0){sway.v-=normal*a;twist.v-=normal*b}
   w=bounds()
  }
  return w
 }
 function trayPose(){
  return {tab:tab.x/limits.button.travel,lateral:lateral.x,seat:seat.x,cross:cross.x,sway:sway.x,twist:twist.x}
 }
 function resolveButton(old,before,hand){
  if(!plates?.press||assembly.release===false)return
  const coords=hand?[{x:hand.x,v:hand.vx},{x:hand.d,v:hand.vd}]:[lateral,seat,cross,twist,sway]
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
  let w=limits.walls(seat.x,sway.x,twist.x)
  if(!w)return false
  // If the entering edge can still fit, its contact with the lip can
  // rotate it to the boundary. A clear section exerts no such force.
  if(clearance(w)<0&&clearance(limits.walls(seat.x,0,0))>=0)
   w=wallContact({sway:0,twist:0})
  // An existing wider section can reach the lip during insertion. Locate
  // the first impassable cross-section on this step, without a depth stop.
  if(clearance(w)<0){
   let clear=start,blocked=seat.x
   for(let i=0;i<18&&Math.abs(blocked-clear)>1e-7;i++){
    const mid=(clear+blocked)/2
    const slice=limits.walls(mid,sway.x,twist.x)
    if(clearance(slice)>=0)clear=mid
    else blocked=mid
   }
   seat.x=clear
   if((blocked-start)*seat.v>0)seat.v=0
   w=limits.walls(clear,sway.x,twist.x)
   if(clearance(w)<0)w=wallContact(old)
  }
  lateral.x=clamp(lateral.x,w.x0,w.x1)
  cross.x=clamp(cross.x,...(w.across?.(lateral.x)??[w.z0,w.z1]))
  return true
 }
 function slideTray(dm,gravity,carry){
  if(id===KAR)return
  if(id===COLT){
   const c=Math.cos(gripAngle),s=Math.sin(gripAngle)
   const local=p=>({x:c*p.x+s*p.y,y:c*p.y-s*p.x,z:p.z})
   dm=local(dm);gravity=local(gravity)
  }
  const old=trayPose()
  buttonHit=null
  const installed=present&&!assembly.missing?.[6],buttonPresent=assembly.release!==false
  const start=seat.x,button=tab.x,seatV=seat.v,buttonV=tab.v
  const pulling=hand?.part===1
  const side=pulling?clamp(2300*(hand.side-lateral.x),-450,450):0
  const inside=!separated()
  if(inside){
   const dz=id?dm.z:-dm.y,gz=id?gravity.z:-gravity.y
   const a=sway.x,b=twist.x,va=sway.v,vb=twist.v
   solve(sway,-dm.x*.72,gravity.x*.4,0,7,-Infinity,Infinity,.46,.54)
   solve(twist,dz*.55,-gz*.4,0,8,-Infinity,Infinity,.37,.54)
   let w=wallContact(old)
   if(plates){
    const hit=constrain('sway',sway,a,va)
    if(constrain('twist',twist,b,vb)||hit)w=wallContact(old)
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
    tab.v+=h*invButton*(2300*(push-tab.x)-16*tab.v)
    tab.x+=tab.v*h
    if(tab.x<0){tab.x=0;tab.v=Math.max(0,tab.v)}
    if(tab.x>travel){tab.x=travel;tab.v=Math.min(0,tab.v)}
   }
   if(!installed)continue
   const effort=pulling?clamp(2300*(hand.target-seat.x),-450,450):0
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
  if(!inside||seat.x>limits.socket.mouth||seat.x===start&&!buttonHit)return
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
 function advance(dh,dm,df,gravity,carry){
  noise=0
  if(id===1&&assembly.cover!==false)solve(lid,0,closed?540:0,540,33,0,1,.09,0)
  if(!absent(5))solve(finger,-df.x*.6,pressed?-880:128,1730,50,...limits.finger,.12,1.2)
  if(id===1&&assembly.handle!==false){
   const pulling=hand?.part===0
   if(pulling)solve(travel,0,3970*(-.86*hand.target-travel.x)-86*travel.v,0,4,-.9,0,.13,.6)
   else solve(travel,dh.x*.43-dh.y*.55,gravity.x*.31,272,18,-.9,0,.28,1.45)
  }
  if(!absent(0))solve(rock,-dh.y,gravity.y,0,8,...limits.rock,.43,.57)
  if(classic){
   classic.advance(hand,slider,lever,damage,dust,resistance,dh)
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
  // The captive spring has its own endpoint when its moving support is gone.
  if(absent(0)&&(assembly.spring??1)>0)solve(freeEnd,-dh.x*.18,1.39*155,155,5.4,-.1,2,.2,.06)
  else {freeEnd.x=cycle.x;freeEnd.v=cycle.v}
  slideTray(dm,gravity,carry)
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
  return {...(classic?{strip:strip.x,stripCount:classic.count,catch:classic.caught,charged:classic.supported}:{}),weight:slider.weight,faceWear:damage[0]??0,goalWear:damage[2]??0,lateral:lateral.x,cross:cross.x,
   lid:assembly.cover===false?0:lid.x,stroke:cycle.x,spring:absent(0)?freeEnd.x:cycle.x,progress:clamp(cycle.x,0,1),pad:pad.x,clearance:limits.pad.y+rock.x/limits.reach,contact,impact,speed:cycle.v,travel:id?travel.x:1.2*cycle.x,rock:rock.x,sway:sway.x,twist:twist.x,finger:finger.x,seat:seat.x,tab:tab.x/limits.button.travel,padForce:buttonHit?.force??0}
 }
 return {advance,sample,classic,
  get assembly(){return assembly},set assembly(value){
   // Removal affects only the corresponding coordinates. Keep the poses
   // for refitting, but transfer no latent velocity or contact to the bench.
   assembly=value??{}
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
   lateral.v=cross.v=seat.v=sway.x=sway.v=twist.x=twist.v=0
   slider=values[0];lever=values[5];tray=values[6];damage=wear
  },set closed(val){closed=val},shoot(){
   if(absent(0))return
   if(classic)classic.shoot()
   else cycle.v-=62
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
    const origin=part===5?0:classic?travel.x:id&&part===0?-travel.x/.86:(1-cycle.x)/1.245
    hand={part,origin}
   }
   hand.target=part===1?delta:clamp(hand.origin+delta,0,1)
   hand.side=side
  },
  release(){hand=null},
  set releasePad(x){releasePad=x},
  detach(){present=false},
  enter(depth,velocity,x=0,vx=0){
   present=true;cross.x=cross.v=0
   seat.x=depth;seat.v=velocity;lateral.x=x;lateral.v=vx
   sway.x=sway.v=twist.x=twist.v=0
  },
  get socket(){return limits.socket},
  get separated(){return separated()},
  get bounds(){return limits},
  get sideSpeed(){return lateral.v},
  get seatSpeed(){return seat.v},
  get idle(){return steady>=12&&!hand&&!pressed},
  get buttonHit(){return buttonHit},
  get supported(){return classic?classic.supported:contact>0&&cycle.x<limits.pad.x},
  get arrived(){return classic?classic.arrived:impact>2},
  get resting(){return absent(0)||(classic?classic.resting:stalled||this.supported||cycle.x===1&&cycle.v===0||assembly.spring===0&&Math.abs(cycle.v)<.005)},
  get pressed(){return pressed},set pressed(value){pressed=value},set dust(value){dust=value},set resistance(value){resistance=value}
 }
}
