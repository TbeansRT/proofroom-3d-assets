import assert from 'node:assert/strict'
import {mount,SLIDE} from './motion.mjs'
import {tickets} from './tickets.mjs'
import {properties} from './materials.mjs'

const z={x:0,y:0,z:0}
const g={reach:3,span:1,lip:1,goal:1,port:0,open:true,access:true,escape:true}
for(const id of [0,1]){
 const m=mount(id)
 m.surfaces(Array.from({length:7},(_,i)=>properties(i?{}:{material:'wood'})),Array(7).fill(0))
 const poses=[]
 function advance(n){
  while(n--){
   m.advance(z,z,z,z)
   assert.equal(m.pressed,false)
   poses.push(m.sample())
  }
 }
 // Free a grip during travel. This tests a real uncommanded impact without
 // depending on the first full pull of a particular material slipping.
 m.hold(SLIDE,.55);advance(120);m.release();advance(240)
 assert.ok(poses.some(p=>p.impact>0))
 for(const weight of [.54,1]){
  let baseline
  for(const pressed of [false,true]){
   const b=tickets(g,4)
   const contacts=[]
   for(const p of poses){
    b.tick({...p,weight,pressed},true)
    if(b.hitNow)contacts.push([b.view().index,b.view().momentum,b.score()])
   }
   assert.equal(contacts.length,1)
   assert.equal(contacts[0][2],weight===1)
   assert.equal(b.ammo,weight===1?3:4)
   if(baseline)assert.deepEqual(contacts,baseline)
   baseline=contacts
  }
  console.log('pass',id,weight,baseline)
 }
}
