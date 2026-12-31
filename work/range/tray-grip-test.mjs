import assert from 'node:assert/strict'
import {Euler,Vector3,Quaternion,Matrix4} from 'three'
import R from '../physics/rapier.mjs'
import {metre,gravity,scaleWorld} from './connections.mjs'
import {gripFrame,trayRead,releaseState,gripImpulse} from './tray-grip.mjs'
import {makeKit} from './mesh-fixture.mjs'
import {mount} from './motion.mjs'
import {collection,KAR} from './catalog.mjs'
await R.init()
const v=(...p)=>new Vector3(...p),q=()=>new Quaternion()
const eq=(a,b,s)=>assert.ok(Math.abs(a-b)<4e-6,s+' '+a+' vs '+b)
for(const [i,{base:id,code}] of collection.entries()){
 if(id===KAR)continue
 const kit=makeKit(id,i),sim=mount(id,undefined,code,kit.jointSpace)
 const world=scaleWorld(new R.World(v(0,-gravity/metre,0)))
 const base=world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(.43,-.37,.21).setRotation(q().setFromEuler(new Euler(.54,.19,-.23))))
 world.createCollider(R.ColliderDesc.cuboid(.02,.04,.02).setMass(1),base)
 base.recomputeMassPropertiesFromColliders()
 base.applyImpulse(v(.17,.21,-.32),true)
 base.applyTorqueImpulse(v(.00012,-.00004,.00009),true)
 // A moving parent and a loose part pick up independent linear/angular impulses.
 const b=world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(-.19,.2,.63).setRotation(q().setFromEuler(new Euler(-.48,.44,.14))))
 world.createCollider(R.ColliderDesc.cuboid(.11,.72,.08).setMass(.75).setTranslation(.03,-.46,0),b)
 b.recomputeMassPropertiesFromColliders()
 b.applyImpulse(v(-.94,.7,.23),true);b.applyTorqueImpulse(v(.046,-.0032,.01),true)
 const e={b,handLocal:new Matrix4().compose(v(.04,-.28,.01),q().setFromEuler(new Euler(.05,-.16,.14)),v(1,1,1))}
 const frame=gripFrame(kit,e),read=trayRead(kit,base,e,frame)
 sim.enter(read.d,read.vd,read.x,read.vx,read)
 const st=sim.trayState,a=releaseState(kit,base,st)
 for(const k of ['x','d','cross','sway','twist','roll','vx','vd','vc','vt','vs','vr'])eq(read[k],st[k],k)
 const position=v().copy(b.translation()).add(frame.p.clone().applyQuaternion(b.rotation()))
 eq(a.p.distanceTo(position),0,'position')
 eq(1-Math.abs(a.rot.dot(q().copy(b.rotation()).multiply(frame.r))),0,'rotation')
 eq(a.vel.distanceTo(b.velocityAtPoint(a.p)),0,'speed')
 eq(a.spin.distanceTo(b.angvel()),0,'spin')
 const start=b.translation(),orientation=b.rotation(),before=b.linvel()
 gripImpulse(base,e,frame,v(.42,.41,.83),q(),world,1)
 assert.deepEqual(b.translation(),start)
 assert.deepEqual(b.rotation(),orientation)
 assert.notDeepEqual(b.linvel(),before)
 assert.ok(b.isDynamic()&&b.mass()>0)
 console.log('PASS',code,'6-axis transfer and finite palm impulse')
 world.free()
}
