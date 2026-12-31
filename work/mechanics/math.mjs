// SI vectors at the asset boundary. Rapier objects never escape through the log.
export const zero=[0,0,0], identity=[0,0,0,1]
export const xyz=({x,y,z})=>[x,y,z]
export const xyzw=({x,y,z,w})=>[x,y,z,w]
export const vec=([x,y,z])=>({x,y,z})
export const quat=([x,y,z,w])=>({x,y,z,w})
export const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]]
export const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
export const mul=(a,s)=>[a[0]*s,a[1]*s,a[2]*s]
export const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
export const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
export const norm=a=>Math.hypot(...a)
export const unit=a=>mul(a,1/norm(a))
export const inv=q=>[-q[0],-q[1],-q[2],q[3]]
export function rotate(q,r){
  const t=mul(cross(q,r),2)
  return add(r,add(mul(t,q[3]),cross(q,t)))
}
export const localToWorld=(body,r)=>add(xyz(body.translation()),rotate(xyzw(body.rotation()),r))
export const com=b=>b.isFixed()?localToWorld(b,xyz(b.localCom())):xyz(b.worldCom())
export const at=(body,world)=>add(xyz(body.linvel()),cross(xyz(body.angvel()),sub(world,com(body))))
export function angularMomentum(b){
  const i=b.effectiveAngularInertia(),w=b.angvel()
  return [i.m11*w.x+i.m12*w.y+i.m13*w.z,i.m21*w.x+i.m22*w.y+i.m23*w.z,i.m31*w.x+i.m32*w.y+i.m33*w.z]
}
export function kinetic(b){
  if(b.isFixed())return 0
  const v=xyz(b.linvel())
  return (b.mass()*dot(v,v)+dot(xyz(b.angvel()),angularMomentum(b)))/2
}
export const v3=(v,n=3)=>Array.isArray(v)&&v.length===n&&v.every(Number.isFinite)
export function check(ok,message){if(!ok)throw new Error(message)}
// n^T I^-1 n. The mobility along an applied torque is zero on the world.
export function angularMobility(b,[x,y,z]){
  if(b.isFixed())return 0
  const s=b.effectiveWorldInvInertiaSqrt()
  return (s.m11*x+s.m12*y+s.m13*z)**2+(s.m21*x+s.m22*y+s.m23*z)**2+(s.m31*x+s.m32*y+s.m33*z)**2
}
