import assert from 'node:assert/strict'
import {createLab,restoreLab} from '../engine.mjs'
import {energyRigs} from '../rigs/energy.mjs'

const lab=await createLab(energyRigs[0])
const original=lab.save()
const bad=[
  {type:'grab',id:'driver',point:[0,0,0],target:[0,1]},
  {type:'grab',id:'missing',point:[0,0,0],target:[0,1,0]},
  {type:'move',key:'x',target:[1,2,'3']},
  {type:'activate',id:'charge'},
  {type:'activate',id:'missing'},
  {type:'control',id:'absent',on:true},
  {type:'control',id:'pull',on:'false'},
  {type:'attach',id:'unknown'},
  {type:'impulse',id:'shell',vector:[0,null,1]},
  {type:'wear'},
  {type:'setPosition'}
]
for(const item of bad){
  assert.throws(()=>lab.command(item))
  await assert.rejects(restoreLab({...original,pending:[item]}))
  assert.deepEqual(lab.save(),original)
}
await assert.rejects(createLab(energyRigs[1],{dt:1e-80}))
const badForce=structuredClone(energyRigs[1])
badForce.stores[0].ratedForce=-1
await assert.rejects(createLab(badForce))
await assert.rejects(restoreLab({...original,checkpoint:{...original.checkpoint,stores:[]}}))
lab.command({type:'control',id:'push',on:true})
lab.step(58)
lab.command({type:'control',id:'push',on:false})
const resume=await restoreLab(JSON.parse(JSON.stringify(lab.save())))
for(let i=0;i<24;i++)assert.deepEqual(lab.step().snapshot(),resume.step().snapshot())
resume.dispose();lab.dispose()
console.log('14 invalid cases rejected, valid pending action preserved across 24 steps')
