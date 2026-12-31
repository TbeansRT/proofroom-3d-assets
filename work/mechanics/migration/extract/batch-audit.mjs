// Read-only verification of the saved drawings against the old stage and fixture.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {collection} from '../../../range/catalog.mjs'
import {makeKit} from '../../../range/mesh-fixture.mjs'
import {metre} from '../../../range/connections.mjs'
import {compactStock,stockPose,stockOrigin} from './stock-compact.mjs'

const run=process.argv[2]
assert(/^run-[A-Za-z0-9]+$/.test(run))
const read=name=>readFileSync(new URL(name,import.meta.url))
const json=name=>JSON.parse(read(name))
const hash=b=>createHash('sha256').update(b).digest('hex')
const save=(name,x)=>writeFileSync(new URL('../../evidence/migration/geometry/'+name,import.meta.url),JSON.stringify(x,null,2)+'\n')
const rows={},poses={}
for(const [slot,{base,code}] of collection.entries()){
  const report=json(run+'/'+code+'/audit.json')
  const {asset,stock,totals,joints,views,missing,unowned,testPose}=report
  const drawing=read('../raw/'+code+'.json'),inventory=read('../raw/'+code+'-stock.json')
  assert.equal(hash(drawing),asset)
  assert.equal(hash(inventory),stock)
  const model=JSON.parse(drawing),raw=JSON.parse(inventory)
  assert.equal(model.metresPerSourceUnit,metre)
  assert.equal(totals.bad+unowned.length,0)
  assert.ok(views.length===4&&views.every(v=>v.silhouette===0))
  assert.ok(joints.every(j=>j.axisDelta<1e-11))
  const fixture=makeKit(base,slot).inside
  const pose=fixture.counterPose?.({x:1,z:0,turn:0})
  poses[code]=pose?{p:pose.p.clone().multiplyScalar(metre).toArray(),q:pose.q.toArray()}:null
  assert.deepEqual(testPose,poses[code])
  if(code==='C049')assert.deepEqual(testPose,json('../catalog/C049.json').testPose)
  const compact=compactStock(raw,model.textures)
  const {parts,shared,textures,center,...header}=compact
  assert.deepEqual({...header,parts:parts.map(({center,...p})=>p),
    textures:{...Object.fromEntries(shared.map(k=>[k,model.textures[k]])),...textures}},raw)
  let inverse=0
  for(const part of parts)for(const i of raw.instances){
    const origin=stockOrigin(part,stockPose(part,i))
    assert.deepEqual(origin.q,i.q)
    inverse=Math.max(inverse,Math.hypot(...origin.p.map((x,j)=>x-i.p[j])))
  }
  assert.ok(inverse<1e-14)
  const planes=joints.filter(j=>j.kind==='P')
  const ownerDifferences=views.filter(v=>v.owners).map(({view,owners,probes})=>({view,owners,probes}))
  rows[code]={asset,stock,totals,missing,unowned,planes,ownerDifferences,inverse,fixtureSlot:slot,base}
  console.log(code,totals.parts,totals.instances,missing,ownerDifferences.map(v=>[v.view,v.owners]),testPose)
}
save('counter-poses.json',{unit:'m',frame:'kit',metresPerSourceUnit:metre,
  source:'range/sections.mjs counterPose and counterPoint, range/piece-faces-test.mjs visual reference with zero turn from migration/catalog/C049.json. Rechecked against the old rendered stage. No trajectory or saved state.',
  input:{x:1,z:0,turn:0},poses})
save('batch-audit.json',{run,rows})
