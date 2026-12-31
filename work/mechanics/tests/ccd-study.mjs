import {createLab} from '../engine.mjs'
import {aperture} from '../benches.mjs'
import {writeFileSync} from 'node:fs'
const trials=[]
for(const sample of [1,2,4]){
  for (const soft of [0,.01]){
    const l=await createLab({version:1,gravity:[0,0,0],materials:{default:{density:1000,friction:0,restitution:.8}},parts:[-.15,.15].map((x,i)=>({id:String(i),shape:{type:'ball',radius:.05},p:[x,0,0],mass:1}))},{dt:1/(240*sample)})
    const d=aperture()
    d.parts[2].fixed=true
    d.parts[2].source='测量台固定'
    d.links=[]
    const pl=await createLab(d,{dt:l.dt})
    for(const world of [l,pl])for(const e of world.bodies.values())if(!e.spec.fixed)e.body.setSoftCcdPrediction(soft)
    l.command({type:'impulse',id:'0',vector:[1,0,0]})
    let collision=null,max=0
    for(let n=0;n<130*sample;n++){
      l.step()
      pl.step()
      if(!collision&&l.inspect('0').normalImpulse>0)collision=l.tick
      max=Math.max(max,pl.inspect('R').penetration)
    }
    trials.push({sample,soft,collision,velocities:l.snapshot().parts.map(s=>s.v[0]),max})
    l.dispose()
    pl.dispose()
  }
}
console.log(JSON.stringify(trials))
writeFileSync(new URL('../evidence/ccd.json',import.meta.url),JSON.stringify(trials,null,2))
