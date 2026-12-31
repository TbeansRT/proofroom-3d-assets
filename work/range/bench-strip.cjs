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
    w.reset(id,false,false,w.inside.layout,null,slot)
    w.bench.open=true;w.view('table');w.render()
    const t=w.bench,reg=t.reg,a=t.state()
    const missing=a.keys.filter(k=>!a.mounted.includes(k))
    const order=a.keys.filter(k=>k!==reg.pack).concat(reg.pack),stock=w.ammo
    const before=performance.now(),failed=[]
    // Release every requested entry in one transaction so a grouped child
    // cannot be requested twice after its last support has already left.
    t.detach(order)
    for(const key of order)if(!t.free.has(key))failed.push(key)
    w.render()
    const duration=performance.now()-before
    function inspect(){
     w.render()
     const t=w.bench,s=t.state(),remaining=[]
     w.inside.root.parent.traverseVisible(o=>{if(o.isMesh&&!o.userData.nonSolid)remaining.push(t.reg.owners.get(o)??o.name)})
     const group=t.free.get(reg.pack)
     return {residual:remaining,bodies:s.parts.length,unassigned:s.mounted,ammo:w.ammo,bag:group?.stock,rows:group?.contents.length,
      broken:s.parts.filter(e=>!(e.mass>0)||!Number.isFinite(e.mass)||e.source||!e.colliders||!e.p.every(Number.isFinite)).map(e=>e.key)}
    }
    const initial=inspect()
    const tables=JSON.parse(JSON.stringify({parts:t.snapshot(),stock:w.ammo}))
    // Separate the saved poses before loading the independent table. A stock
    // item has its own rigid body; preserve its offset relative to its carrier.
    for(const [i,e] of tables.parts.entries()){
     const target=[(i%7-3)*12,.1,5+5*Math.floor(i/7)]
     const delta=e.p.map((x,j)=>target[j]-x)
     for(const row of [e,...Object.values(e.contents??{}),...Object.values(e.members??{})])
      row.p=row.p.map((x,j)=>x+delta[j])
    }
    w.reset(id,false,false,w.inside.layout,tables,slot)
    // Before the first step every collider must belong to a solid drawing
    // and already match its world pose. Several patches may share one mesh.
    let colliders=0
    for(const {b,mesh,key} of w.bench.bodies()){
     const drawn=mesh.children.filter(m=>!m.userData.nonSolid)
     const pos=mesh.position.clone().copy(b.translation()),q=mesh.quaternion.clone().copy(b.rotation())
     if(!b.numColliders()||!(b.mass()>0)||!Number.isFinite(b.mass()))failed.push(key+' missing body')
     const expected=drawn.map(m=>({p:m.position.clone().applyQuaternion(q).add(pos),q:q.clone().multiply(m.quaternion)}))
     for(let i=0;i<b.numColliders();i++){
      const c=b.collider(i),p=c.translation(),rotation=q.clone().copy(c.rotation())
      if(!expected.some(m=>m.p.distanceTo(p)<1e-4&&Math.abs(m.q.dot(rotation))>1-1e-6)){
       failed.push(key+' stale collider '+i)
       break
      }
      colliders++
     }
    }
    w.step()
    return {colliders,n:order.length,stock,initial,reloaded:inspect(),failed,missing,ms:Math.round(duration)}
   })
   console.log(key,JSON.stringify(check))
   total+=check.n
   const expected={residual:[],bodies:check.n,unassigned:[],ammo:0,bag:check.stock,rows:check.stock,broken:[]}
   for(const f of ['initial','reloaded'])if(JSON.stringify(expected)!==JSON.stringify(check[f]))errors.push([key,f,check[f]])
   if(check.missing.length||check.failed.length)errors.push([key,check.failed,check.missing])
  }
  assert.deepEqual(errors,[])
  assert.equal(total,333)
  console.log('PASS',total,'parts stripped, zero residual meshes or sources, full desk reload')
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
