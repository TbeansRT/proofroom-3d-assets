// Full inventory audit. Stage each detached body on a separate patch of the
// table to isolate ownership and save/load from intentionally blocked paths.
const {chromium}=require(require.resolve('playwright',{paths:[__dirname,require('node:path').dirname(process.execPath)+'/..']}))
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url')
;(async()=>{
 const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
 try{
  const p=await b.newPage({offline:true,viewport:{width:1050,height:795}}),errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.goto(pathToFileURL(path.join(__dirname,'debug.html')).href)
  await p.waitForFunction(()=>window.proofWorld)
  await p.click('#teardown');await p.click('#benchSee')
  await p.click('#library')
  const models=await p.locator('[data-sample]').evaluateAll(nodes=>nodes.map(o=>o.dataset.sample))
  let total=0
  for(const [n,key] of models.entries()){
   if(n)await p.click('#library')
   await p.click('[data-sample="'+key+'"]')
   const check=await p.evaluate(()=>{
    const w=window.proofWorld,{slot,id}=window.inspectGame()
    w.render();w.step()
    const t=w.bench,reg=t.reg,a=t.state()
    const missing=a.keys.filter(k=>!a.mounted.includes(k))
    const order=a.keys.filter(k=>k!==reg.pack).concat(reg.pack),stock=w.ammo
    const before=performance.now(),failed=[]
    for(const [i,k] of order.entries()){
     const e=t.remove(k,true)
     if(!e){failed.push(k);continue}
     e.b.setTranslation({x:(i%7-3)*12,y:.1,z:5+5*Math.floor(i/7)},true)
    }
    w.render()
    const duration=performance.now()-before
    function inspect(){
     w.step();w.render()
     const t=w.bench,s=t.state(),remaining=[]
     w.inside.root.parent.traverseVisible(o=>{if(o.isMesh&&!o.userData.nonSolid)remaining.push(t.reg.owners.get(o)??o.name)})
     return {residual:remaining,bodies:s.parts.length,unassigned:s.mounted,ammo:w.ammo,bag:t.free.get(reg.pack)?.stock,
      broken:s.parts.filter(e=>!e.mass||e.source||!e.colliders||!e.p.every(Number.isFinite)).map(e=>e.key)}
    }
    const initial=inspect()
    const tables=JSON.parse(JSON.stringify({parts:t.snapshot(),stock:w.ammo}))
    w.reset(id,false,false,w.inside.layout,tables,slot)
    // Contacts are filtered before the first step. The colliders must
    // already occupy the saved pose, including any local mesh offset.
    for(const {b,mesh,key} of w.bench.free.values()){
     const c=b.collider(0),part=mesh.children.find(m=>m.userData.fixtures?.includes(c.handle))
     const p=part.position.clone().applyQuaternion(b.rotation()).add(b.translation())
     if(p.distanceTo(c.translation())>1e-4)failed.push(key+' stale collider')
    }
    return {n:order.length,stock,initial,reloaded:inspect(),failed,missing,ms:Math.round(duration)}
   })
   console.log(key,JSON.stringify(check))
   total+=check.n
   const expected={residual:[],bodies:check.n,unassigned:[],ammo:0,bag:check.stock,broken:[]}
   for(const f of ['initial','reloaded'])if(JSON.stringify(expected)!==JSON.stringify(check[f]))errors.push([key,f,check[f]])
   if(check.missing.length||check.failed.length)errors.push([key,check.failed,check.missing])
  }
  assert.deepEqual(errors,[])
  console.log('PASS',total,'parts stripped, zero residual meshes or sources, full desk reload')
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
