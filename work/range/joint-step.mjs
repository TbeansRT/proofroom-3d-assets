// A 6-DOF body with a slider or hinge has one relative coordinate after
// eliminating the bearing reactions. x is measured in joint coordinates
// (a radian or the distance along the declared guide), never screen pixels.
export function coordinate(x=0){return {x,v:0,impulse:0,depth:0}}
export function measure(q){q.impulse=0;q.depth=0}
export function push(q,dv){
 q.v+=dv
 q.impulse+=Math.abs(dv)
}

// Unilateral normal impulse at a physical stop. Advance to the intersection,
// then integrate the remaining substep with the outgoing velocity. A surface
// moving away from the body exerts no pull. Returns relative incident speed.
export function face(q,position,normal,restitution=0,wallSpeed=0){
 const depth=(position-q.x)*normal
 const speed=(wallSpeed-q.v)*normal
 if(depth<0||speed<=0)return 0
 q.depth=Math.max(q.depth,depth)
 const dv=speed*(1+restitution)*normal
 q.x+=dv*(depth/speed)
 push(q,dv)
 q.report?.(normal,Math.abs(dv),depth)
 return speed
}
export function ends(q,lo,hi,bounce=0){
 // Two converging walls can squeeze the object several times within
 // one solver substep. Resolve every crossing and cancel only inward
 // normal momentum at a genuinely zero-width section.
 if(lo>hi)return 0
 const speed=Math.abs(q.v)
 if(lo===hi){
  q.depth=Math.max(q.depth,Math.abs(q.x-lo))
  q.x+=lo-q.x
  if(speed)q.report?.(-Math.sign(q.v),speed,q.depth)
  push(q,-q.v)
  return speed
 }
 if(q.x>lo&&q.x<hi)return 0
 // The wall can also move into a resting or departing contact. Project
 // only the residual overlap, retaining the outgoing velocity.
 if(q.x<lo&&q.v>=0){q.depth=Math.max(q.depth,lo-q.x);q.x+=lo-q.x}
 if(q.x>hi&&q.v<=0){q.depth=Math.max(q.depth,q.x-hi);q.x-=q.x-hi}
 // Passive contact cannot return more normal energy than was incident.
 const e=bounce>1?1:bounce
 let hit=0
 do{
  const d=q.v>0?face(q,hi,-1,e):face(q,lo,1,e)
  if(!d)break
  hit+=d
 }while(q.x<lo||q.x>hi)
 return hit?speed:0
}
// Implicit spring/dashpot step, with Coulomb friction dissipating at most
// the current tangential momentum. No position is prescribed by the target.
export function integrate(q,h,mass,load,stiffness,damping,friction=0){
 const u=(q.v*mass+h*(load-stiffness*q.x))/(mass+h*(damping+h*stiffness))
 q.v=u-Math.sign(u)*Math.min(Math.abs(u),h*friction)
 q.x+=h*q.v
}
