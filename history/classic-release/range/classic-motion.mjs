import {KAR} from './catalog.mjs'
const clamp=(x,lo=0,hi=1)=>Math.min(hi,Math.max(lo,x))

// A game path and a spring-loaded score marker. The two props share this
// abstract input model, not a reproduction of either firearm's lockwork.
export function classicMotion(id,cycle,travel,pad,finger,strip,constrain){
 const manual=id===KAR
 let captured=false,reset=true,catchUp=false,empty=false,strike=0,stalled=false,closing=0
 let capacity=0,stripFrom=0,stripCount=0,assembly={}
 function inventory(attached,n,max){
  empty=attached&&n===0
  capacity=max
 }
 function start(n){stripFrom=n;stripCount=0;strip.x=strip.v=0}
 function advance(hand,slider,lever,damage,dust,resistance,dh){
  const grab=hand&&(hand.part===8||hand.part===0&&assembly.handle!==false)
  const springScale=assembly.spring??1
  const drag=(dust?1.4:1)*(resistance?2:1)
  const old=cycle.x,prior=cycle.v,t=travel.x,tv=travel.v
  const h=1/960
  strike=closing=0
  // The rifle grip follows one bent track. The first section rotates the
  // visible handle, the second carries the moving group along the body.
  if(damage[0]>=1||assembly.missing?.[0]){cycle.v=travel.v=0;captured=false;return}
  if(manual){
   for(let i=0;i<4;i++){
    const pull=grab?(hand.target-travel.x)*3800:0
    const braking=grab?87:75
    travel.v+=h*(pull-braking*travel.v*slider.friction*drag)/slider.weight
    travel.x=clamp(travel.x+travel.v*h)
    if(travel.x===0||travel.x===1)travel.v=0
   }
   constrain('travel',travel,t,tv)
   cycle.x=1-clamp((travel.x-.24)/.76)
   cycle.v=(cycle.x-old)*240
  }else{
   cycle.v-=dh.x*.031
   for(let i=0;i<4;i++){
    const grip=grab?clamp(6200*(1-1.15*hand.target-cycle.x)-107*cycle.v,-4300,4300):0
    const spring=springScale*520*(1.21-cycle.x)
    cycle.v+=h*(spring+grip-8*drag*slider.friction*cycle.v)/slider.weight
    cycle.x+=cycle.v*h
    if(cycle.x<0){cycle.x=0;cycle.v=Math.max(0,-cycle.v*.056*slider.bounce)}
    if(cycle.x>=1){closing=Math.max(closing,cycle.v);cycle.x=1;cycle.v=0}
    if(cycle.x<.052)catchUp=empty&&assembly.stop!==false&&assembly.follower!==false&&!assembly.missing?.[6]
    if(catchUp&&cycle.x>.083){cycle.x=.083;cycle.v=Math.min(0,cycle.v)}
   }
  }
  if(cycle.x===1&&old<1)closing=Math.max(closing,cycle.v)
  if(closing>0)cycle.v=closing
  stalled=constrain('stroke',cycle,old,prior)
  if(stalled){
   closing=0
   if(manual){travel.x=.24+.76*(1-cycle.x);travel.v=0}
  }else if(closing)cycle.v=0
  if(!manual)travel.x=1-cycle.x
  if(!manual&&assembly.hammer===false)return

  // The stored motion is acquired on the return stroke. A physical input
  // must relax between successive pulses, even when Space stays down.
  if(finger.x>-.04)reset=true
  const control=damage[5]<1&&!assembly.missing?.[5]&&assembly.catchPad!==false
  const oldPad=pad.x,oldSpeed=pad.v,pressed=assembly.link!==false&&finger.x<-.134
  const cam=clamp((.89-cycle.x)*1.55)
  if(captured&&((pressed&&reset)||!control)){
   captured=false;reset=false
  }
  const markerSpring=manual?springScale:assembly.padSpring===false?0:1
  for(let i=0;i<4;i++){
   const target=captured?1:cam
   const force=target>0?14500*(target-pad.x)-154*pad.v:-markerSpring*1170*(pad.x+.23)-9*drag*lever.friction*pad.v
   pad.v+=h*force/slider.weight
   pad.x+=h*pad.v
   if(pad.x<0){strike=Math.max(strike,-pad.v);pad.x=pad.v=0}
   if(pad.x>1){pad.x=1;pad.v=Math.min(0,pad.v)}
  }
  if(constrain('pad',pad,oldPad,oldSpeed))strike=0
  if(cam>=.98&&pad.x>.91&&control){captured=true;if(pressed)reset=false}
  if(pad.x>0||oldPad===0||cycle.x<1||manual&&travel.x>.002)strike=0
  if(manual&&assembly.clip!==false){
   const from=strip.x,v=strip.v
   const target=hand?.part===5?hand.target:0
   for(let j=0;j<4;j++){
    strip.v+=h*((target-strip.x)*3100-strip.v*92)
    strip.x=clamp(strip.x+h*strip.v,0,cycle.x>.14?.1:1)
    if(!strip.x||strip.x===1||cycle.x>.14&&strip.x===.1)strip.v=0
   }
   constrain('strip',strip,from,v)
  }
 }
 return {advance,inventory,start,
  set assembly(value){
   assembly=value
   if(assembly.missing?.[0]){travel.v=closing=0;catchUp=false}
   if(assembly.missing?.[0]||!manual&&assembly.hammer===false){captured=false;pad.v=strike=0}
   if(assembly.stop===false)catchUp=false
   if(assembly.clip===false)strip.x=strip.v=0
  },
  take(){
   if(!manual||assembly.clip===false||assembly.missing?.[6]||cycle.x>.14||stripCount+stripFrom>=capacity||strip.x<.12+.84*(stripCount+1)/capacity)return false
   stripCount++
   return true
  },
  get count(){return stripCount},get caught(){return catchUp},get strike(){return strike},get supported(){return captured},
  get arrived(){return closing>2},get closing(){return closing},
  get resting(){return (stalled||Math.abs(manual?travel.v:cycle.v)<.005&&(manual||cycle.x===1||catchUp||assembly.spring===0))&&Math.abs(pad.v)<.09&&Math.abs(strip.v)<.01},
  shoot(){if(!manual)cycle.v-=48},
  stop(){if(manual){travel.x=.24+.76*(1-cycle.x);travel.v=0}else travel.x=1-cycle.x;stalled=true;closing=0}
 }
}
