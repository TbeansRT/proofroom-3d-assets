import {KAR} from './catalog.mjs'
import {contactError,metre} from './connections.mjs'
import {shapes,planeTravel} from './dimensions.mjs'
import {coordinate,measure,ends,face,push,integrate} from './joint-step.mjs'
import {flexWire,strutBearing,strutDrag} from './flex-wire.mjs'

// The six game assemblies share impulse integration only. Each closure below
// connects different bodies. No input state is consulted at impact time.
export function classicMotion(id,code,cycle,travel,pad,finger,strip,constrain,space,rest){
 // A rendering-free fixture uses the same guide dimensions as the kit.
 space??={reach:shapes(id).reach,dip:planeTravel,pin:id===KAR?.312:shapes(id).half-.033-.037/2-(-.155+.714/2),pad:1.19}
 const manual=id===KAR,external=code==='B055',longHead=code==='B047'
 const turn=coordinate(rest?.turn),head=coordinate(rest?.head??cycle.x)
 const lever=coordinate(rest?.lever),disconnect=coordinate(),stop=coordinate(rest?.stop)
 const dip=coordinate(rest?.dip),hinge=coordinate(rest?.hinge),strut=coordinate(rest?.strut)
 const dipY=coordinate(rest?.dipY),tilt=coordinate(rest?.tilt)
 const pin=coordinate(rest?.pin??(external?0:1)),pillar=coordinate()
 const back=external&&space.backWire&&flexWire(space.backWire)
 const h=1/960
 const active=k=>assembly.active?.[k]!==false
 if(space.wing)space.wing.spin=coordinate(rest?.wing)
 const bodies={turn,head,lever,stop,dip,dipY,tilt,hinge,strut,pin,pillar,disconnect}
 let assembly={},empty=false,capacity=0,stripFrom=0,stripCount=0
 let closing=0,strike=0,supported=false,caught=false,stalled=false
 const sample=()=>({plateLift:space.plate?.lift,wing:space.wing?.spin.x,turn:turn.x,disconnect:disconnect.x,facePresent:!longHead||active('E11'),head:longHead?head.x:cycle.x,lever:lever.x,dip:dip.x,dipY:dipY.x,tilt:tilt.x,hinge:hinge.x,
  strut:strut.x,pin:pin.x,pillar:pillar.x,stop:stop.x,catch:caught,...(back&&back.sample(assembly.body?.E10!==false))})
 const progress=()=>manual?(1-cycle.x)*(1-lift)+lift*turn.x:1-cycle.x
 const lift=longHead?.16:.24
 function step(q,force,k,d,m=1){integrate(q,h,m,force,k,d)}
 function test(key,q,x,v){return constrain(key,q,x,v)}
 function rotate(hand,mass,drag){
  const x=turn.x,v=turn.v
  // The handle pulls at a finite radius on a cylindrical bearing. The hand
  // takes up angular travel first. The two axes retain separate momenta.
  for(let i=0;i<4;i++){
   const k=hand?3800:0
   step(turn,hand?k*(hand.target/lift):0,k,drag*(hand?116:72),mass)
   ends(turn,0,1)
  }
  test('turn',turn,x,v)
 }
 function manualSlide(hand,mass,drag){
  for(let i=0;i<4;i++){
   const spring=hand?3800:0
   const load=hand?spring*(1-hand.target)/(1-lift):0
   step(cycle,load,spring,drag*(hand?87:75),mass)
   // The shoulder at the mouth and rear support are separate surfaces.
   const at=face(cycle,1,-1)
   if(at)closing=Math.max(closing,at)
   if(longHead||active('A10'))face(cycle,0,1)
  }
 }
 function slidingHead(mass,drag){
  const x=head.x,v=head.v
  // The separate nose can translate on its seat. It exchanges equal and
  // opposite impulses through a compliant contact with the carrier.
  for(let i=0;i<4;i++){
   const f=(cycle.x-head.x)*27000+(cycle.v-head.v)*196
   step(head,f,0,drag*4,mass)
   cycle.v-=f*h/mass
   face(head,0,1)
   const hit=face(head,1,-1)
   if(hit)closing=Math.max(closing,hit)
  }
  test('head',head,x,v)
 }
 function pistolSlide(hand,mass,drag,bounce){
  const old=stop.x,velocity=stop.v
  const spring=(assembly.spring??1)*520
  const linked=!assembly.missing?.[2]&&(external?active('E17')&&active('E18'):active('B5'))
  const rocker=assembly.stop!==false
  for(let i=0;i<4;i++){
   // The follower supplies normal force only while touching the rocker.
   // Its upper face can pass under the departing slide, not through it.
   if(rocker){
    const lift=empty&&assembly.follower!==false&&!assembly.missing?.[6]&&assembly.support!==false
    step(stop,lift?29000:0,25000,215)
    ends(stop,0,1)
    if(cycle.x>.083)face(stop,0,-1)
   }
   const grip=hand?6200:0
   const pull=hand?grip*(1-1.15*hand.target):0
   const reaction=linked?linkLoad():0
   step(cycle,spring*1.21+pull+reaction,spring+grip,8*drag+(hand?107:0),mass)
   face(cycle,0,1,.056*bounce)
   const hit=face(cycle,1,-1)
   if(hit)closing=Math.max(closing,hit)
   // The raised nose crosses the slide's bearing surface. No memory latch.
   caught=rocker&&stop.x>.5&&cycle.x<=.083+Math.abs(cycle.v)*h&&face(cycle,.083,-1)>0
  }
  if(rocker&&test('stop',stop,old,velocity))caught=false
 }
 function linkLoad(){
  // The reaction on the carriage opposes the shoe's compression.
  const gap=1-cycle.x-dip.x/3
  return gap<0?gap*350:0
 }
 function shoe(mass,drag,dh,gravity,sliding){
  const start=dip.x,v=dip.v,a=hinge.x,w=hinge.v,y=dipY.x,vy=dipY.v,r=tilt.x,vr=tilt.v
  const joint=active('E17')&&active('E18')
  const bearing=external?joint:active('B5')
  const {x:dx,y:dy,zAngle}=space.dip
  // The side faces support Z, Rx and Ry only. In-plane acceleration of
  // the frame and the contact couples act on three independent momenta.
  dip.v-=dh.x/dx
  dipY.v-=dh.y/dy
  for(let i=0;i<4;i++){
   const load=sliding&&bearing?((1-cycle.x)*3-dip.x)*7400:0
   // Two compliant faces of the shoe transfer the longitudinal motion
   // to the bed and apply an eccentric couple. With the bearing removed
   // neither face supplies a load. No angle or elevation is prescribed.
   const support=bearing?4100:0
   const pitch=support*(dipY.x-tilt.x)
   const rise=support*(dip.x-dipY.x)
   const fx=mass*gravity.x/dx-rise,fy=mass*gravity.y/dy+rise-pitch
   if(external&&joint){
    step(hinge,load*zAngle,4100,100,mass)
    step(dip,4100*hinge.x/zAngle+fx,300,drag*83,mass)
   }else step(dip,load+fx,0,drag*98,mass)
   step(dipY,fy,0,drag*98,mass)
   step(tilt,pitch,0,drag*100,mass)
   // Axial stops are the two end faces of the guide, not angle limits.
   if(bearing)ends(dip,0,1,.06)
  }
  if(external&&joint)test('hinge',hinge,a,w)
  test('dip',dip,start,v)
  test('dipY',dipY,y,vy)
  test('tilt',tilt,r,vr)
 }
 function control(mass,drag){
  const old=lever.x,v=lever.v
  const link=assembly.link!==false&&!assembly.missing?.[5]
  const leaf=external?active('E15'):assembly.padSpring!==false
  const g=link?-finger.x:0
  // A side contact holds the follower beneath its ledge while the finger
  // covers that face. Retreating or removing the finger clears the face.
  for(let i=0;i<4;i++){
   const raised=disconnect.x>=.45
   const surface=(.89-cycle.x)*1.55
   const lift=surface>disconnect.x?16500*(surface-disconnect.x):0
   step(disconnect,lift,leaf?6800:0,138)
   ends(disconnect,0,1)
   if(g>.074&&raised)face(disconnect,.45,1)
   const driving=link&&disconnect.x<.44
   const force=driving?g*47000:0
   step(lever,force,leaf||driving?8750:0,drag*143,mass)
   ends(lever,0,1)
  }
  test('lever',lever,old,v)
 }
 // Six different contact paths on the game board. A cam may push, never
 // pull, on the loose contact. These are forces, not motion keyframes.
 function cam(){
  switch(code){
   case 'C027':return active('B9')?turn.x*1.18:0
   case 'B047':return active('E11')?(1-head.x)*1.26:0
   case 'B055':return (.89-cycle.x)*1.55
   case 'D074':return active('E3')?1.13-cycle.x*1.46:0
   case 'D164':return active('E1')?(1-cycle.x)*1.21:0
   case 'D181':return active('E2')?1.31-cycle.x*1.73:0
  }
 }
 function marker(mass,drag,gravity,sliding){
  const x=pad.x,v=pad.v,l=pin.x,y=pin.v
  const g=strut.x,w=strut.v,a=pillar.x,b=pillar.v
  const spring=external?active('E10')&&active('E11')&&active('E12'):
   manual?assembly.spring!==0:active('E8')
  const rocker=assembly.catchPad!==false&&!assembly.missing?.[5]&&
   (manual||external||assembly.hammer!==false)
  const pressure=sliding?cam():0
  const carrier=longHead?head:cycle
  // End overlap is a distance along the same guide as the rendered striker.
  const separation=(1-carrier.x)*space.reach
  // Both solvers use the same allowed linear error at a resting surface.
  // A small positive residual is common when the parent receives impulses.
  const touching=separation*metre<=contactError&&(!longHead||active('E11'))
  const reach=space.pin
  supported=false
  for(let i=0;i<4;i++){
   if(!manual&&!external&&active('E9')){
    step(pillar,lever.x*12400,12400,145,mass)
    ends(pillar,0,1)
   }
   const arm=external&&active('E11')
   const wire=back&&assembly.body?.E10!==false&&back.solve({pad:pad.x,strut:strut.x,rate:strut.v},h,assembly,gravity,mass,drag)
   const bearing=back?wire?.bearing??0:strutBearing
   if(arm)step(strut,(wire?.strut??0)-bearing*space.pad*pad.x,bearing,strutDrag,mass)
   // Retain the original relative torsion with the reciprocal load.
   // A missing end removes its moment as well as the winding's preload.
   const coupling=wire&&arm?bearing*space.pad*wire.ratio:0
   const pressed=pressure>pad.x?16100*(pressure-pad.x):0
   const stored=spring&&!back?1430:0
   const held=rocker&&lever.x<.71&&pad.x>=.9
   // The axial seat of D074 is itself dragged by the channel on the
   // linkage. The pivoting D164 lever has no moving seat. D181 instead
   // receives the load of its rear support through a second contact.
   const rear=code==='D181'&&active('E15')?Math.max(0,pressure-pad.x)*3700:0
   const toe=code==='D074'&&active('E11')&&held?lever.x*675:0
   const before=pad.x
   step(pad,pressed+toe+rear-stored*.23+(wire?.pad??0)-coupling*strut.x,
    stored+coupling*space.pad,(pressed>0?155:9)*drag,mass)
   face(pad,1,-1)
   if(held){face(pad,.9,1);supported=true}
   const hit=face(pad,0,1)
   if(external){
    // The hammer and the axial piece exchange an impulse only where their
    // ends overlap. The latter also has its own independent return spring.
    if(hit&&before>0&&separation<=reach&&assembly.striker!==false)push(pin,hit)
    const k=active('E7')?144:0
    step(pin,0,k,3*drag,mass)
    const speed=face(pin,1,-1,.12)
    if(speed&&touching)strike=Math.max(strike,speed)
    face(pin,0,1)
   }else if(assembly.striker!==false){
    // The two guided faces transmit compression in either direction through
    // a compliant connection. The impact is measured on the actual rod.
    const load=(1-pad.x-pin.x)*34000-(pad.v+pin.v)*174
    step(pin,load,0,2*drag,mass)
    face(pin,0,1)
    const speed=face(pin,1,-1)
    if(speed&&touching)strike=Math.max(strike,speed)
   }
  }
  // Contacts at a drawn panel act on the coordinate they actually hit.
  if(external&&active('E11'))test('strut',strut,g,w)
  if(!manual&&!external&&active('E9'))test('pillar',pillar,a,b)
  if(test('pad',pad,x,v))supported=false
  if(assembly.striker!==false&&test('pin',pin,l,y))strike=0
 }
 function loader(hand){
  const x=strip.x,v=strip.v,grip=hand?.part===5
  for(let j=0;j<4;j++){
   step(strip,grip?hand.target*3100:0,3100,92)
   // Presence of the moving body can shorten the exposed passage.
   ends(strip,0,!assembly.missing?.[0]&&cycle.x>.14?.1:1)
  }
  test('strip',strip,x,v)
 }
 function advance(hand,slider,leverMaterial,damage,dust,resistance,dh,gravity,plane){
  const grip=hand&&(hand.part===8||hand.part===0&&assembly.handle!==false)?hand:null
  const drag=(dust?1.4:1)*(resistance?2:1)
  const mass=slider.weight,old=cycle.x,prior=cycle.v
  const present=damage[0]<1||damage[0]===undefined
  strike=closing=0;supported=caught=stalled=false
  for(const q of Object.values(bodies))measure(q)
  const sliding=present&&!assembly.missing?.[0]
  if(sliding){
   cycle.v-=dh.x*.031
   if(manual){
    rotate(grip,mass,slider.friction*drag)
    manualSlide(grip,mass,slider.friction*drag)
   }else pistolSlide(grip,mass,slider.friction*drag,slider.bounce)
   stalled=test('stroke',cycle,old,prior)
   if(stalled)closing=0
   if(longHead&&active('E11'))slidingHead(mass,drag)
  }
  if(!manual&&!assembly.missing?.[2]&&!(damage[3]>=1))shoe(plane.weight,drag*plane.friction,dh,gravity,sliding)
  control(leverMaterial.weight,drag)
  if((sliding||back)&&(external?assembly.hammer!==false:assembly.striker!==false))marker(mass,drag,gravity,sliding)
  else if(back&&assembly.body?.E10!==false){
   for(let i=0;i<4;i++)back.solve({pad:pad.x,strut:strut.x,rate:strut.v},h,assembly,gravity,mass,drag)
  }
  if(manual&&assembly.clip!==false)loader(hand)
 }
 return {advance,sample,bodies,wireContact:back?.contact,
  inventory(attached,n,max){empty=attached&&n===0;capacity=max},
  start(n){stripFrom=n;stripCount=0},
  set assembly(value){
   if(back&&!assembly.mass&&value.mass&&value.body?.E10!==false&&(value.active.C3||value.active.E11))
    back.solve({pad:pad.x,strut:strut.x},0,value,{x:0,y:0,z:0},1,1)
   assembly=value
  },
  take(){
   if(!manual||assembly.clip===false||assembly.missing?.[6]||stripCount+stripFrom>=capacity||
    strip.x<.12+.84*(stripCount+1)/capacity)return false
   stripCount++
   return true
  },
  get count(){return stripCount},get travel(){return progress()},
  get caught(){return caught},get strike(){return strike},get supported(){return supported},
  get arrived(){return closing>2},get closing(){return closing},
  get resting(){return (stalled||Math.abs(cycle.v)<.005)&&Math.abs(pad.v)<.09&&Math.abs(strip.v)<.01&&Object.values(bodies).every(q=>Math.abs(q.v)<.05)},
  shoot(mass){if(!manual)push(cycle,-48/mass)},
  stop(){stalled=true;closing=0}
 }
}
