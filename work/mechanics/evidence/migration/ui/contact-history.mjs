import {restoreLab} from '../../../engine.mjs'
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const sha=blob=>createHash('sha256').update(blob).digest('hex')
const here=path.dirname(fileURLToPath(import.meta.url))
const dir=fs.mkdtempSync(path.join(here,'contacts-'+new Date().toISOString().replace(/[.:]/g,'-')+'-'))
console.log(dir)
const sources=()=>Object.fromEntries(['engine.mjs','stores.mjs','native/solver.mjs','inputs.mjs','materials.mjs','handling.mjs'].map(file=>[file,sha(fs.readFileSync(path.resolve(here,'../../..',file)))]))
const baseline=sources()
for(const name of process.argv.slice(2)){
  const raw=fs.readFileSync(name)
  const {hash,save}=JSON.parse(raw)
  const report={file:name,hash,source:sha(raw),engine:baseline,commands:save.log,rows:[]}
  const lab=await restoreLab(save,{observe(l){
    if(l.tick>10)return
    const f=l.snapshot(),spec=l.design.stores[0],sensor=spec.sensor
    report.rows.push({tick:f.tick,intervals:f.intervals,contacts:f.contacts,pulses:[...l.pulses],load:f.relay,
      detector:f.contacts.filter(c=>[c.a,c.b].includes(sensor.on)),unit:f.stores[0],
      pads:l.design.fixture.pads.map(id=>[id,f.links.includes(id),!!l.seams.get(id)?.broken]),
      joined:f.links.includes(spec.link),changes:f.changes})
  }})
  const stored=lab.snapshot()
  report.replayed=sha(JSON.stringify(stored))
  report.checkpoint=sha(JSON.stringify(save.checkpoint))
  lab.dispose()
  assert.equal(report.replayed,report.checkpoint)
  assert.equal(report.rows.length,11)
  assert.deepStrictEqual(baseline,sources())
  fs.writeFileSync(path.join(dir,path.basename(name)),JSON.stringify(report,null,2))
  console.log(path.basename(name),report.replayed,report.commands)
  for(const f of report.rows)console.log(f.tick,f.intervals,f.contacts.length,f.pulses.length,f.unit.status,f.unit.spent,f.unit.remaining,f.joined,f.changes.map(c=>c.hit).filter(Boolean))
}