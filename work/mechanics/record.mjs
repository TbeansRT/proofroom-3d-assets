import {check,norm,sub} from './math.mjs'

// These thresholds only choose a point for the inspector. They are never
// consulted by integration, contact, the activation circuit or joint release.
export function anomaly(f,tolerance){
  const change=f.changes.find(e=>['fracture','yield','misaligned','broken','interrupted'].includes(e.type))
  if(change)return {reason:change.type,id:change.id}
  const c=f.contacts.find(x=>x.penetration>20*tolerance)
  if(c)return {reason:'overlap',id:c.a,other:c.b}
  const e=f.energy
  if(Math.abs(e.residual)>.01*Math.max(.001,Math.abs(e.initial)+Math.abs(e.work)+e.kinetic+e.elastic+e.lost))return {reason:'balance'}
}
export function fork(save,tick){
  check(Number.isSafeInteger(tick)&&tick>=0&&tick<=save.tick,'分支时刻超出原记录')
  return {version:save.version,dt:save.dt,design:structuredClone(save.design),tick,
    log:structuredClone(save.log.filter(row=>row.tick<tick)),pending:[]}
}
export function compare(a,b){
  const old=new Map(a.parts.map(p=>[p.id,p])),rows=[]
  for(const p of b.parts){
    const q=old.get(p.id)
    if(!q)continue
    rows.push({id:p.id,position:norm(sub(p.com,q.com)),speed:norm(p.v)-norm(q.v),spin:norm(p.w)-norm(q.w)})
  }
  return {tickA:a.tick,tickB:b.tick,energy:b.energy.kinetic-a.energy.kinetic,
    remaining:b.energy.remaining-a.energy.remaining,work:b.energy.work-a.energy.work,
    moved:rows.sort((x,y)=>y.position-x.position)[0]}
}
export function mismatch(a,b){
  // Both operands have passed through the same serializer, including -0.
  for(const k of Object.keys(a))if(JSON.stringify(a[k])!==JSON.stringify(b[k]))return k
}
