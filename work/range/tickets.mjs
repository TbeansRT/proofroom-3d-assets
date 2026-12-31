// Local contact coordinates of the game inventory. The physical lengths
// of a unit of travel come from the current playfield, never screen pixels.
import {contactError,metre} from './connections.mjs'
export const minMomentum=75
const pointsPerUnit=3
export function tickets(geometry,n,max=n){
 const {reach,span,lip,goal,port,open,access,escape,independent}=geometry
 // Only the unloaded resting pair can use the solver's resting tolerance.
 // A moving counter must cross its face before an impulse can be returned.
 const contactBand=independent?contactError/(metre*span):Number.EPSILON*(2+reach/span)
 const plane=q=>1+reach*(q-1)/span+(geometry.delta||0)
 const head=()=>max-n+1
 let lift=-1,velocity=0,counter=null,award=false,step=0,index=0,previous=null,contact=0
 let lastExit=null,momentum=null
 const stack=()=>n-(counter&&!counter.used&&!counter.separate?1:0)
 function view(){
  return {phase:step,unfired:momentum!==null&&momentum<minMomentum,ammo:n,index,lift,contact,momentum,stack:stack(),counter:counter&&{...counter}}
 }
 function tick(pose,connected,plates,drive){
  const end=plane(pose.head??pose.stroke)
  const absent=drive?.assembly?.missing
  const facePresent=pose.facePresent!==false&&!absent?.[0]&&(pose.faceWear??0)<1,goalPresent=!absent?.[2]&&(pose.goalWear??0)<1
  // The loose tray moves the leading token with it. Test overlap only until
  // first contact. Once moving, the token is independent of the tray.
  const offset=pose.seat??0
  const overlap=Math.abs(offset)<(geometry.spacing??1)
  const edge=lip*(escape?1.7-1.17*(pose.lid||0):.83)
  previous??=end
  let u=previous
  const dt=1/960,delta=(end-previous)/4
  previous=end
  contact=0;lastExit=null
  if((!connected||!overlap&&end>=0)&&counter&&!counter.pushed){counter=null;lift=-1}
  // On these two props the moving counter can rest at the goal for many
  // frames. Its arrival and the score marker's impact are distinct events.
  if(independent&&drive?.assembly?.striker!==false&&pose.impact>0&&counter?.hit&&!counter.used&&counter.x===goal&&counter.z===0&&facePresent&&goalPresent){
   momentum=Math.floor(pointsPerUnit*pose.weight*pose.impact)
   contact=2;step=2
   return null
  }
  const justUsed=award
  award=false
  for(let sub=0;sub<4;sub++){
   u+=delta
   // One compliant column presses against the next counter or the moving face.
   const free=open&&connected&&!counter&&(!facePresent||u<-.82)
   const ceiling=free?0:-1,old=lift,speed=velocity
   velocity+=((drive?.assembly?.support===false?0:12200*(.42-lift))-94*velocity)*dt
   lift+=velocity*dt
   if(lift>=ceiling){lift=ceiling;velocity=Math.min(0,velocity)}
   if(plates&&connected&&lift!==old&&stack()>0){
    const hit=plates.lift(pose,stack(),old,lift,speed,velocity)
    if(hit){lift=hit.x;velocity=hit.v}
   }
   if(free&&lift===0&&n>0){
    counter={key:head(),x:0,v:0,z:0,w:0,turn:0,pushed:false,used:false}
    lift=-1
   }
   const c=counter
   if(!c)continue
   const start=c.x,v0=c.v
   if(!c.used&&!c.hit){
    c.x+=c.v*dt
    c.v*=.91
    if(!c.pushed)c.offset=offset
    if(facePresent&&access&&(c.pushed||overlap)&&u>=c.x-1e-6&&delta>0){
     c.x=u;c.v=delta/dt;c.offset=0;c.pushed=true;index=c.key;step=1;contact=1;momentum=null
    }
    if(goalPresent&&c.x>=goal&&(!facePresent||u<goal-contactBand)){c.x=goal;c.v=0}
    if(plates?.counter(c,'x',start,v0)){
     if(facePresent&&c.pushed&&u>=c.x){
      previous=c.x
      drive.contactStop(1+((c.x-1-(geometry.delta||0))*span)/reach)
      contact=1;step=1
      break
     }
     continue
    }
    if(c.pushed&&u>=goal-contactBand&&open&&access&&facePresent&&goalPresent){
     // Sample once, before the virtual pawn is stopped by the goal.
     c.x=goal;c.v=0;c.hit=true;step=2
     if(!independent){
      const incoming=pose.impact||pose.speed
      momentum=Math.floor(pointsPerUnit*pose.weight*Math.max(0,incoming))
      contact=2
     }
    }
    continue
   }
   // Sticky arcade surface and an independent return bumper. After a bounce
   // this same counter is free to cross the open boundary under its inertia.
   if(c.z===0&&c.w===0){
    const face=Math.min(goal,u)
    if(facePresent&&goalPresent&&face>=goal-contactBand&&c.x===goal&&c.v===0){
     if(c.used)step=3
     continue
    }
    const hinge=plates?.hinges?.puller
    const deflection=hinge?hinge.width*.5*Math.sin(pose.puller??0)/span:0
    const tug=!facePresent||drive?.assembly?.puller===false?0:Math.min(0,105000*(face-c.x+deflection)+420*(delta/dt-c.v))
    if(tug)drive?.counterImpulse?.('puller',-tug*dt*span)
    c.v+=tug*dt
    c.x+=c.v*dt
    if(facePresent&&c.x<face){c.x=face;c.v=Math.max(c.v,delta/dt)}
    if(plates?.counter(c,'x',start,v0)){step=4;continue}
    if(goalPresent&&!c.used&&c.x>=goal-contactBand){c.x=goal;c.v=0;step=2;continue}
    const bumper=plates?.hinges?.ejector
    const edgeX=port+(bumper?bumper.width*.5*Math.sin(pose.ejector??0)/span:0)
    if((drive?.assembly?.ejector??!absent?.[4])&&c.x<=edgeX&&c.v<0){
     drive?.counterImpulse?.('ejector',-c.v*span)
     c.x=edgeX;c.w=-c.v*.83;c.v=0;contact=3
    }
   }else{
    const z=c.z,w=c.w
    c.w+=Math.max(0,lip-c.z)*82*dt
    c.z+=c.w*dt
    const hit=plates?.counter(c,'z',z,w)
    c.turn+=(c.z-z)*1.4
    if(hit){step=4;continue}
    if(c.z>=edge){c.z=edge;c.w=0;contact=4}
    else if(c.z>=lip){
     if(!c.used&&!c.separate)n--
     lastExit=c;counter=null;step=5;break
    }
   }
   step=justUsed?3:4
  }
  return lastExit
 }
 return {tick,view,
  get hitNow(){return contact===2&&this.inGoal},
  get inGoal(){return step===2&&!!counter?.hit&&!counter.used},
  get failed(){return this.inGoal&&momentum!==null&&momentum<minMomentum},
  get obstructed(){return contact===4},
  get ejected(){return !!lastExit&&!lastExit.used},
  get retained(){return !!counter?.pushed},
  get missed(){return !!counter?.hit&&!counter.used&&momentum!==null&&momentum<minMomentum},
  get ammo(){return n},
  get stock(){return n-(counter?.pushed&&!counter.used&&!counter.separate?1:0)},
  score(){
   if(!this.inGoal||this.failed||!counter.separate&&!n)return false
   counter.used=true;counter.v=0;step=3;award=true
   if(!counter.separate)n--
   return true
  },
  clearReading(){
   if(this.retained||independent&&counter)return
   step=index=contact=0;momentum=lastExit=null
  },
  addOne(){if(n<max)n++},
  replace(amount){
   n=amount;lift=-1;velocity=0
   // An object that left the tray is independent of any replacement stock.
   if(counter?.pushed){counter.separate=true;return}
   lastExit=null;momentum=null;contact=0;index=0;step=0;previous=null;counter=null;award=false
  }
 }
}
