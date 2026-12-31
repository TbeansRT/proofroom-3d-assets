import {readFileSync,writeFileSync} from 'node:fs'
import {createLab} from '../engine.mjs'
import {norm,sub} from '../math.mjs'
const [code='C049',length='4',tag='geometry']=process.argv.slice(2)
const design=JSON.parse(readFileSync(new URL('./blueprints/'+code+'.json',import.meta.url)))
const begin=performance.now()
const lab=await createLab(design)
console.log('build',Math.round(performance.now()-begin),lab.bodies.size,lab.joints.size)
if(process.env.TIMING){
  for(const [object,methods] of [[lab,['advance','sample','integrate']],[lab.world,['step']]]){
    for(const method of methods){
      const run=object[method].bind(object)
      object[method]=(...args)=>{
        const start=performance.now()
        console.log('begin',method,...args.filter(Number.isFinite))
        const result=run(...args)
        console.log('end',method,(performance.now()-start).toFixed(2))
        return result
      }
    }
  }
}
const records=[]
for(let i=0;i<+length;i++){
  const t=performance.now()
  lab.step()
  const elapsed=performance.now()-t
  const peak=lab.contacts.slice().sort((a,b)=>b.penetration-a.penetration)
  const {parts,changes,energy,stores,intervals}=lab.snapshot()
  const speeds=parts.sort((a,b)=>norm(b.v)-norm(a.v))
  const rec={i,elapsed,intervals,energy,changes,stores,
    peak:peak.map(c=>[c.a,c.b,c.penetration,c.normalImpulse]),
    velocities:speeds.map(s=>[s.id,norm(s.v),norm(s.w),norm(sub(s.com,lab.part(s.id).start))])}
  records.push(rec)
  if(i<5||changes.length||i%30===29||i===+length-1)console.log(i,elapsed.toFixed(2),intervals,peak.length,rec.peak.slice(0,3).map(([a,b,p,f])=>a+b+' '+p.toExponential(2)+' '+f.toExponential(2)).join(' '),speeds[0].id,norm(speeds[0].v).toExponential(4),energy.kinetic.toExponential(3),changes)
}
writeFileSync(new URL('../evidence/migration/'+code+'-'+tag+'.json',import.meta.url),JSON.stringify(records))
lab.dispose()
