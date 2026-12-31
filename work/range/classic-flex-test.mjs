import assert from 'node:assert/strict'
import {Vector3,Triangle} from 'three'
import {makeKit,prepare} from './mesh-fixture.mjs'
import {registerParts} from './bench-parts.mjs'
import {def} from './sections.mjs'
import {gravity,metre} from './connections.mjs'
import {sheetDensity} from './island.mjs'
import {flexWire} from './flex-wire.mjs'

const kit=makeKit(3),layout=def(3)
const rest={stroke:1,head:1,rock:0,travel:0,pad:0,finger:0,dip:0,hinge:0,strut:0,rate:0,
 lever:0,pin:0,catch:0,lateral:0,cross:0,seat:0,sway:0,twist:0,tab:0}
prepare(kit,layout.items,rest)
kit.root.updateMatrixWorld(true)
const reg=registerParts(kit,3,'B055'),spec=kit.backWire
const meshes=key=>reg.list.get(key).meshes
const [shell]=meshes('C3')
for(const p of spec.rim){
 const a=shell.geometry.attributes.position
 assert.ok(a.array.some((v,i)=>!(i%3)&&v===p.x&&a.array[i+1]===p.y),'support point missing from mesh')
}
assert.equal(meshes('E10').length,spec.skin.length)
for(const [i,m] of meshes('E10').entries())assert.equal(m.geometry.attributes.position.array,spec.skin[i])
for(const key of ['B1','E10','E11']){
 let area=0
 for(const m of meshes(key)){
  const {index,attributes:{position}}=m.geometry
  const vertex=i=>new Vector3().fromBufferAttribute(position,index?index.getX(i):i).applyMatrix4(m.matrixWorld)
  for(let j=0;j<(index?.count??position.count);j+=3)area+=new Triangle(vertex(j),vertex(j+1),vertex(j+2)).getArea()
 }
 reg.mass[key]=area*metre*metre*sheetDensity
 assert.ok(reg.mass[key]>0)
}
// Isolate the elastic boundary. The operator supplies connection changes,
// and the previous node positions and velocities persist across each change.
const wire=flexWire(spec),g=new Vector3(0,-gravity/metre,0)
function run(removed,steps){
 const assembly=reg.assembly(k=>k===removed)
 for(let i=0;i<steps;i++)wire.solve(rest,1/960,assembly,g,1,1)
 return wire.sample()
}
const installed=run(null,160),before=installed.backPath[0].clone()
assert.ok(installed.backReaction>0&&installed.backLoad>0)
const released=run('C3',4)
assert.equal(released.backReaction,0)
assert.ok(released.backPath[0].distanceTo(before)>0)
const seated=run(null,1)
assert.ok(seated.backPath[0].distanceTo(spec.base)>0,'snapped to the bearing')
const settled=run(null,160)
assert.ok(settled.backReaction>0&&settled.backLoad>0)
assert.ok(settled.backDepth<spec.wire*metre)
assert.ok(run('B8',4).backReaction>0)
assert.equal(run('E11',4).backLoad,0)
assert.equal(wire.sample(false).backReaction,0)
assert.deepEqual(installed.backPath[0],before,'recording changed after another step')
console.log('PASS B055 shared wire vertices, boundary reaction, release and renewed contact')
