// Static source pose, no controls, no virtual inventory. The same bare
// 40-item fixture and configuration as evidence/migration/import-bare.mjs.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {createLab} from '../../engine.mjs'
import {convert} from '../convert.mjs'
import {norm} from '../../math.mjs'

const path=name=>new URL(name,import.meta.url)
const hash=name=>createHash('sha256').update(readFileSync(path(name))).digest('hex')
const read=name=>JSON.parse(readFileSync(path(name)))
const dir='../../evidence/migration/geometry/'
const baseline='../raw/C065.json',candidate=dir+'C065-common.json'
const config='../../evidence/migration/assist/terminals/C065.json'
const files=[baseline,candidate,config,'../../native/solver.mjs','../../engine.mjs','../convert.mjs','../../geometry.mjs']
const state=()=>Object.fromEntries(files.map(file=>[file,hash(file)]))
const reference=state()
const key=(a,b)=>[a,b].sort().join('/')
const pairs=new Set(['B1/B7','A1/B2','B3/E1'])
const header=part=>{const {shape,...p}=part;return p}
const design=name=>convert(read(name),read(config))
const source=design(baseline),copy=design(candidate)
assert.deepEqual(copy.parts.map(header),source.parts.map(header))
assert.deepEqual(copy.links,source.links)
assert.equal(copy.parts.length,40)
const run=async (model,count)=>{
  const lab=await createLab(model)
  const frames=[]
  try{
    for(let i=0;i<count;i++){
      lab.step()
      const {tick,time,intervals,parts,contacts}=lab.snapshot()
      const loaded=contacts.filter(c=>pairs.has(key(c.a,c.b)))
      const speeds=parts.map(p=>[p.id,norm(p.v)]).sort((a,b)=>b[1]-a[1])
      assert.equal(tick,i+1)
      assert.ok(parts.every(p=>[...p.p,...p.q,...p.v,...p.w].every(Number.isFinite)))
      const other=contacts.filter(c=>!pairs.has(key(c.a,c.b)))
      const peaks=list=>list.map(c=>({pair:key(c.a,c.b),J:c.normalImpulse,depth:c.penetration}))
      frames.push({tick,time,intervals,fastest:speeds[0],total:contacts.length,pairs:peaks(loaded),
        otherDepth:peaks(other).sort((a,b)=>b.depth-a.depth)[0],otherLoad:peaks(other).sort((a,b)=>b.J-a.J)[0]})
      if(i<3||tick%6===0)console.log(tick,intervals,speeds[0],process.memoryUsage().rss)
    }
  }finally{lab.dispose()}
  return frames
}
const count=Number(process.argv[2]??24)
assert.ok([24,120].includes(count))
const raw=await run(source,3),revised=await run(copy,count)
assert.deepEqual(state(),reference)
writeFileSync(path(dir+'C065-bare'+(count===24?'':'-'+count)+'.json'),JSON.stringify({reference,raw,revised},null,2))
for(const frames of [raw,revised]){
  console.log(frames[0],frames.at(-1))
  for(const k of pairs){
    const all=frames.flatMap(f=>f.pairs).filter(x=>x.pair===k)
    console.log(k,'contacts',all.length,'peak',Math.max(...all.map(x=>x.depth)),Math.max(...all.map(x=>x.J)))
  }
}
