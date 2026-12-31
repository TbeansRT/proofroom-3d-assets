import {Vector3,Quaternion,Euler,Matrix4} from 'three'
import {inertia} from './island.mjs'
const v=(...args)=>new Vector3(...args),q=()=>new Quaternion()

// A detached shell and a table group can have different body origins.
// The holder transform is measured once and never used to set a live pose.
export function gripFrame(kit,e){
 const p=v(),r=q()
 if(e.handLocal)new Matrix4().makeScale(...kit.mag.scale.toArray()).multiply(e.handLocal).decompose(p,r,v())
 const inverse=r.invert()
 return {r:inverse,p:p.negate().applyQuaternion(inverse)}
}
export function trayRead(kit,base,e,frame){
 const orient=q().copy(e.b.rotation())
 const origin=frame.p.clone().applyQuaternion(orient).add(e.b.translation())
 const parent=q().copy(base.rotation()),inv=parent.clone().multiply(kit.socket.quaternion).invert()
 const anchor=kit.socket.position.clone().applyQuaternion(parent).add(base.translation())
 const p=origin.clone().sub(anchor).applyQuaternion(inv)
 const rel=inv.clone().multiply(orient).multiply(frame.r)
 const {x:twist,y:roll,z:sway}=new Euler().setFromQuaternion(rel,'XZY')
 const speed=v().copy(e.b.velocityAtPoint(origin)).sub(base.velocityAtPoint(origin)).applyQuaternion(inv)
 const spin=v().copy(e.b.angvel()).sub(base.angvel()).applyQuaternion(inv).applyAxisAngle(v(1),-twist)
 // XZY angular Jacobian. At gimbal alignment X and Y coincide. Keep
 // their combined rate on X until the axes separate.
 const c=Math.cos(sway),vr=Math.abs(c)>Number.EPSILON?spin.y/c:0
 return {x:p.x,d:-p.y,cross:p.z,twist,sway,roll,
  vx:speed.x,vd:-speed.y,vc:speed.z,vt:spin.x+vr*Math.sin(sway),vs:spin.z,vr}
}
export function releaseState(kit,base,s){
 const parent=q().copy(base.rotation()),socket=parent.clone().multiply(kit.socket.quaternion)
 const p=v(s.x,-s.d,s.cross).applyQuaternion(socket).add(kit.socket.position.clone().applyQuaternion(parent)).add(base.translation())
 const rot=socket.clone().multiply(q().setFromEuler(new Euler(s.twist,s.roll,s.sway,'XZY')))
 const spin=v(s.vt-s.vr*Math.sin(s.sway),s.vr*Math.cos(s.sway),s.vs).applyAxisAngle(v(1),s.twist).applyQuaternion(socket).add(base.angvel())
 const vel=v(s.vx,-s.vd,s.vc).applyQuaternion(socket).add(base.velocityAtPoint(p))
 return {p,rot,spin,vel}
}

// A virtual palm supplies finite force and a compliant wrist couple.
// Both include the velocity of the moving support. No velocity cap or
// position servo is applied to the body after a collision.
export function supportWeight(b,gravity,on){
 const mass=on?b.mass():0
 const delta=mass-(b.handMass??0)
 if(delta)b.addForce(v().copy(gravity).multiplyScalar(-delta),true)
 b.handMass=mass
}
export function gripImpulse(base,e,frame,point,rotation,world,weight){
 const b=e.b,dt=world.timestep,orient=rotation.clone().multiply(frame.r.clone().invert())
 const target=v().copy(b.localCom()).sub(frame.p).applyQuaternion(orient).add(point)
 const delta=target.clone().sub(b.worldCom()),length=delta.length()
 const rel=v().copy(b.linvel()).sub(base.velocityAtPoint(target))
 // Same elastic load law as the grasped in-guide tray. The soft palm
 // saturates in force under a long pull, leaving every axis mobile.
 if(length)delta.multiplyScalar(450*Math.tanh(length*2300/450)/length)
 const dv=delta.addScaledVector(rel,-80).multiplyScalar(dt/(weight+80*dt))
 supportWeight(b,world.gravity,true)
 b.applyImpulse(dv.multiplyScalar(b.mass()),true)
 const d=orient.multiply(q().copy(b.rotation()).invert())
 const angular=v(d.x,d.y,d.z),s=angular.length()
 if(s)angular.multiplyScalar(2*Math.atan2(s,Math.abs(d.w))*(d.w<0?-1:1)/s)
 const rate=v().copy(b.angvel()).sub(base.angvel())
 const dw=angular.multiplyScalar(3600).addScaledVector(rate,-120).multiplyScalar(dt/(weight+dt*(120+3600*dt)))
 b.applyTorqueImpulse(dw.applyMatrix3(inertia(b)),true)
}
