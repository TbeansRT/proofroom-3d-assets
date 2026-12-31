// Run the offline foundation suite from a fresh checkout, including paths with spaces.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
process.chdir(path.resolve(__dirname,'..'))
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'))
function run(script,...args){
  const log=execFileSync(process.execPath,[script,...args],{encoding:'utf8',windowsHide:true,maxBuffer:4e6})
  return log.trim().split(/\r?\n/)
}
for(const name of ['geometry','import'])console.log(run('tests/'+name+'.mjs')[0])
const turned=JSON.parse(run('tests/turned.mjs').join('\n'))
console.log('turned',turned.records.length,'shapes and',turned.rejected,'invalid inputs')
for(const file of ['geometry.mjs','turned.mjs']){
  assert.ok(fs.readFileSync(file).equals(fs.readFileSync('evidence/geometry/rays/frozen/'+file)),file+' geometry fixture differs from the engine')
}
const ray=run('evidence/geometry/rays/casts.mjs','native/solver.mjs','--check')[0].replace(/ [a-f0-9]{64} .*$/,'')
run('evidence/geometry/rays/shared.mjs',ray)
const shared=read(path.join(ray,'shared.json')).cases
assert.ok(shared.length && shared.every(r=>!r.missing&&!r.over&&!r.badNormal))
console.log('ray checks',ray)
let rigs
for(const [name,count] of [['acceptance',182],['rigs',24],['material-rigs',9],['energy-events',20]]){
  const dir=run('tests/'+name+'.mjs')[0]
  const data=read(path.join(dir,name==='energy-events'?'result.json':'report.json'))
  const rows=data.results??data
  assert.equal(rows.length,count)
  assert.ok(rows.every(r=>r.pass)&&data.stable!==false&&!data.drift?.length,dir)
  console.log(name,rows.length,'passed',dir)
  if(name==='rigs')rigs=dir
}
const dir=run('tests/timestep.mjs',rigs)[0]
const pairs=read(path.join(dir,'results.json'))
assert.equal(pairs.length,48)
assert.ok(pairs.every(r=>!r.changes),dir)
const changed=pairs.filter(r=>r.diffs.length).map(r=>r.test)
console.log('240 vs 480 Hz, first contact order changed',changed,dir)
// Preserve the known discrepancy. An unexpected new one needs investigation.
assert.deepEqual(changed.filter(name=>name!=='R6-motion-2'),[])
