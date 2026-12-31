// Compare the new renderer against the exact archived worker. Both inputs
// must have byte-identical catalog data and the same worker protocol.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const sha=s=>require('node:crypto').createHash('sha256').update(s).digest('hex')
const read=name=>{
 const file=path.join(__dirname,name), manifest=JSON.parse(fs.readFileSync(file+'.json')), html=fs.readFileSync(file,'utf8')
 assert.equal(manifest.hash,sha(html))
 const begin=html.indexOf('<script id="physics" type="text/plain">')
 const end=html.indexOf('</script>',begin)
 assert.ok(begin>0 && end>begin)
 return {file,manifest,before:html.slice(0,begin),worker:html.slice(begin,end),after:html.slice(end)}
}
const old=read('private-09059bb4579f.html'), ui=read('private-cb6fe98a820f.html')
assert.equal(sha(old.before),sha(ui.before))
for(const k of ['studio/worker.mjs','studio/runtime.mjs','studio/session.mjs','engine.mjs'])assert.equal(old.manifest.before[k],ui.manifest.before[k])
assert.equal(old.manifest.before['native/solver.mjs'].slice(0,8),'f213fbd3')
const html=old.before+old.worker+ui.after
const file=path.join(__dirname,'frozen-'+sha(html).slice(0,12)+'.html')
fs.writeFileSync(file,html)
fs.writeFileSync(file+'.json',JSON.stringify({file,hash:sha(html),workerAndData:path.basename(old.file),renderer:path.basename(ui.file),worker:sha(old.worker),rendererBody:sha(ui.after),solver:old.manifest.before['native/solver.mjs'],view:ui.manifest.before['studio/view.mjs']},null,2))
console.log(file)