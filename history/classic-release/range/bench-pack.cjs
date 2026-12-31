// Exercise a detached group on a live desk. No displacement or post-release
// velocity is injected. The normal world integrator advances between actions.
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url')
const {chromium}=require(require.resolve('playwright',{paths:[__dirname,path.resolve(path.dirname(process.execPath),'..')]}))
;(async()=>{
 const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
 try{
  const p=await b.newPage({viewport:{width:1200,height:882},offline:true}),errors=[],fail=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.goto(pathToFileURL(path.join(__dirname,'debug.html')).href)
  await p.waitForFunction(()=>window.proofWorld)
  await p.click('#teardown')
  for(const key of ['sten','m3','kar98k','m1911','smle','glock17','p320','pdp']){
   if(process.argv[2]==='foot'&&key==='smle')continue // The floor is integral on this game model.
   await p.click('#library');await p.click('[data-sample="'+key+'"]')
   const result=await p.evaluate(which=>{
    const w=window.proofWorld,t=w.bench
    const pack=t.reg.pack
    function run(n,until){
     for(let i=0;i<n&&(!until||until());i++){w.step();if(i%120===0)w.render()}
     w.render()
    }
    const start=w.ammo
    const parent=t.remove(pack);run(430)
    const child=which==='support'?t.reg.support:which==='foot'?parent.bundle.find(k=>k!==t.reg.support&&k!==t.reg.follow):t.reg.follow
    const dock=parent.docks.get(child)
    function flags(value){
     return dock.nodes.every(m=>m.visible===value&&m.userData.fixtures.every(h=>{
      for(let i=0;i<parent.b.numColliders();i++){
       const c=parent.b.collider(i)
       if(c.handle===h)return c.isEnabled()===value
      }
      return false
     }))
    }
    const mass=parent.b.mass(),initial=t.state().parts[0]
    const loaded=initial.table&&initial.source===0&&initial.stock===start&&w.ammo===0&&flags(true)&&t.status(child)==='随匣取下'
    const sub=t.remove(child);run(430)
    const split=t.free.size===2&&flags(false)&&t.status(child)==='已取下'
    const conserved=Math.abs(parent.b.mass()+sub.b.mass()-mass)<1e-5
    const detail=t.state().parts.find(e=>e.key===child)
    const apart=detail.p.every(Number.isFinite)&&detail.colliders>0&&!detail.source
    t.fit(child);run(600,()=>t.free.get(child)?.returning)
    const rejoined=t.free.size===1&&t.ownerOf(child)===pack&&flags(true)&&Math.abs(parent.b.mass()-mass)<1e-5
    t.fit(pack);run(600,()=>t.free.get(pack)?.returning)
    const refitted=w.installed&&!t.free.size&&w.ammo===start
    return {child,loaded,split,conserved,apart,rejoined,refitted,start,stock:w.ammo,errors:t.state().parts.map(s=>[s.key,s.blocker,s.p])}
   },process.argv[2])
   const checks=['loaded','split','conserved','apart','rejoined','refitted']
   if(checks.some(x=>!result[x]))fail.push({key,...result})
   else console.log('PASS',key,result.child,result.stock)
  }
  assert.deepEqual(errors,[])
  assert.deepEqual(fail,[])
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
