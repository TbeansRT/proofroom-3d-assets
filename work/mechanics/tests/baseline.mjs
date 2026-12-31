import assert from 'node:assert/strict'
import {createLab} from '../engine.mjs'
import {aperture} from '../benches.mjs'
const result=[]
for(const dt of [1/240,1/480]){
  for(const err of [.001,.0001,.000025]){
    const d=aperture()
    // Isolate collision from the detachable links by testing an explicitly anchored table.
    d.parts.find(p=>p.id==='plate').fixed=true
    d.parts.find(p=>p.id==='plate').source='独立测量用固定孔台'
    d.links=[]
    const l=await createLab(d,{dt})
    l.world.integrationParameters.normalizedAllowedLinearError=err
    let peak=0,hitLeft=false,hitRight=false
    for(let i=0;i<1/dt;i++){
      l.step()
      for(const c of l.contacts){
        if(![c.a,c.b].includes('plate'))continue
        if([c.a,c.b].includes('L')&&c.normalImpulse>0)hitLeft=true
        if([c.a,c.b].includes('R')&&c.normalImpulse>0)hitRight=true
        peak=Math.max(peak,c.penetration)
      }
    }
    const a=l.inspect('L'),b=l.inspect('R')
    result.push({dt,err,peak,hitLeft,hitRight,restPenetration:b.penetration,yLeft:a.com[1],yRight:b.com[1]})
    assert.ok(!hitLeft&&hitRight&&a.com[1]<-.4&&b.com[1]>.1)
    l.dispose()
  }
}
console.table(result)
