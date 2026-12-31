// Stage a separated collection in rows on an unobstructed bench. Once
// staged, only use the player's align tool and the normal physics ticks.
// Test inputs selected using swept game meshes. No assembly sequence is
// installed in the game. A different choice can legitimately be blocked.
const fixtures={
 sten:'C2 A2 A1 A4 E10 E12 E7 A5 A7 B4 E9 C1 A3 E1 E2 A6 B3 B9 E4 B5 A8 A9 B6 E6 B1 D2 D1 C3 B7 E8 E11 E3 E5 B8 B2',
 m3:'A1 E7 E3 E2 E6 E5 E14 C2 A4 A7 C3 C1 A2 E1 B2 E13 A3 B9 D1 B1 B5 E10 E9 B10 B4 C5 C4 A6 B6 D2 B7 C7 A5 E11 C6 E12 E4 E8 B8 B3',
 kar98k:'D4 D1 A2 E7 E6 B4 B14 E10 C4 C1 A1 C2 B1 C3 E1 B7 D2 D5 D8 A7 B5 E3 B2 A10 A4 A3 C5 C9 A9 D3 A8 E8 E5 B8 B3 D6 E9 B9 C8 D7 B6 A12 A11 B11 B10 C6 C7 B13 B12 E2 E4 A6 A5',
 m1911:'A6 E7 E8 A1 E10 E15 E12 A2 E9 E18 B8 B1 E6 E11 B4 E17 B2 E16 A3 C2 C3 C1 E1 A9 E3 B3 A4 A8 A7 B7 A5 D2 E14 E13 E5 C8 C7 C5 C6 C4 D1 C12 C11 C10 C9 B9 E2 E4 B6 B5',
 smle:'A1 E1 E11 C1 D6 D2 D8 D7 D10 A4 A2 C2 E8 E9 C4 B4 B1 A3 C5 C3 B5 E3 B7 A8 C12 C11 D5 D3 D4 B6 E5 A5 C6 C8 C7 C9 C16 E7 B3 B10 D9 C14 C15 E10 A7 B11 D1 D11 E6 C13 B9 B8 A6 C10 D12 E2 E4 B2',
 glock17:'A2 E10 E6 B6 E12 E13 E8 A1 A3 B4 E1 E4 B2 B5 A5 A6 E7 A4 B1 D2 E3 E11 D1 E9 E14 D3 E2 E5 C1 B3',
 p320:'A1 E10 E6 E12 E13 E8 A3 A2 B3 B4 E2 E4 B2 B5 E7 A4 D2 E1 E11 B6 D1 E9 E15 E14 E3 E5 C1 B1',
 pdp:'E8 E5 A4 B6 A1 E10 E6 E13 E12 A2 B3 B4 E2 C1 E1 A3 E4 B2 B5 A8 A9 C3 E7 A5 D2 D3 E11 E15 D1 E9 A7 A6 D6 E14 D5 D4 E3 C2 B1'
}
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url')
const {chromium}=require(require.resolve('playwright',{paths:[__dirname,path.dirname(process.execPath)+'/..']}))
;(async()=>{
 const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
 try{
  const p=await b.newPage({offline:true,viewport:{width:1100,height:800}}),errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.on('console',m=>{if(m.type()==='log')console.log(m.text().slice(0,300))})
  await p.goto(pathToFileURL(path.join(__dirname,'debug.html')).href)
  await p.waitForFunction(()=>window.proofWorld)
  await p.click('#teardown');await p.click('#library')
  const models=process.argv.length>2?process.argv.slice(2):await p.locator('[data-sample]').evaluateAll(nodes=>nodes.map(o=>o.dataset.sample))
  for(const [i,key] of models.entries()){
   if(i)await p.click('#library')
   await p.click('[data-sample="'+key+'"]')
   const check=await p.evaluate(sequence=>{
    const w=window.proofWorld,{slot,id}=window.inspectGame()
    w.reset(id,false,false,w.inside.layout,null,slot)
    w.bench.open=true;w.view('table');w.render()
    const initial=w.bench,reg=initial.reg
    const floor=id===3?-7.31:id===1?-5.55:-4.25
    const order=[...reg.list.keys()].filter(k=>k!==reg.pack).concat(reg.pack),ammo=w.ammo
    initial.detach(order)
    const rows=[]
    const snapshot=initial.snapshot()
    for(const k of order){
     const e=initial.free.get(k)
     if(!e)throw Error(reg.code+' not released '+k)
     const {x,y,z}=e.mesh.position
     const bb=e.slot.loose[0].geometry.boundingBox.clone()
     bb.setFromObject(e.mesh,true)
     const size=bb.getSize(e.mesh.position.clone())
     rows.push({k,x,y,z,e,size,base:floor+.002+y-bb.min.y})
    }
    // Pack by width on each open side without overlap. The first rows
    // hold the innermost parts. Leave the central work area clear.
    const bins=[{x:-4.8,z:4,d:0},{x:-4.8,z:4,d:0}]
    const orderRank=o=>o.k===reg.pack?4:o.k.startsWith('E')?0:o.k.startsWith('A')?1:o.k.startsWith('B')?2:3
    rows.sort((a,b)=>orderRank(a)-orderRank(b)||Math.abs(a.x)-Math.abs(b.x))
    for(const item of rows){
     const {e,size,base}=item
     const side=Math.sign(e.approach.z||item.z||1),bin=bins[+(side>0)]
     if(bin.x+size.x>5){
      bin.x=-4.8;bin.z+=bin.d+.75;bin.d=0
     }
     const record=snapshot.find(s=>s.key===item.k)
     const target=[bin.x+size.x/2,base,side*(bin.z+size.z/2)]
     const delta=record.p.map((x,i)=>target[i]-x)
     for(const row of [record,...Object.values(record.contents??{}),...Object.values(record.members??{})])
      row.p=row.p.map((x,i)=>x+delta[i])
     bin.x+=size.x+.55;bin.d=Math.max(bin.d,size.z)
    }
    // Only the initial save describes staging. From here on the solver owns
    // every body, including all members and the contents of a loose group.
    w.reset(id,false,false,w.inside.layout,{parts:snapshot,stock:0},slot)
    const t=w.bench
    t.open=true;w.view('table');w.step();w.render()
    if(t.free.size!==sequence.length||new Set(sequence).size!==sequence.length||sequence.some(k=>!t.free.has(k)))throw Error('fixture coverage')
    // The original order resolves ties. A loose carrier is itself a mobile
    // alignment target, so present its support before its dependent rows.
    const pending=new Set(sequence),plan=[]
    while(pending.size){
     const next=[...pending].find(k=>t.reg.joints[k].ends.every(x=>!pending.has(x)))
     if(!next)throw Error(reg.code+' cyclic supports '+[...pending])
     plan.push(next);pending.delete(next)
    }
    rows.sort((a,b)=>plan.indexOf(a.k)-plan.indexOf(b.k))
    for(const {k} of rows){
     const e=t.free.get(k)
     if(!e)throw Error(reg.code+' missing item '+k)
     t.select(k);t.fit()
     const start=performance.now()
     let n=0
     for(;n<810&&t.free.has(k)&&e.returning;n++){
      w.step()
      if(n%90===0)w.render()
      if(performance.now()-start>12000)return {count:order.length,left:[...t.free.keys()],timeout:{k,n},events:0}
     }
     if(t.free.has(k)){
      const info=t.state().parts.find(a=>a.key===k)
      const blocked={key:k,by:info.blocker||'unseated',steps:n,position:info.p,table:info.table,contacts:info.contacts}
      return {count:order.length,placed:plan.indexOf(k),left:[...t.free.keys()],blocked,events:0}
     }
    }
    const tick=n=>{while(n-->0)w.step()}
    tick(40)
    const before=w.ammo
    if(!t.free.size){
     w.hold(0,1);tick(105);w.release(0);tick(100)
     if(id===2){w.hold(0,-1);tick(105);w.release(0);tick(100)}
     w.pressed=true;tick(65);w.pressed=false;tick(160)
    }
    return {count:order.length,left:[...t.free.keys()],ammo,before,after:w.ammo,events:w.state.events}
   },fixtures[key].split(' '))
   console.log(key,JSON.stringify(check))
   assert.equal(check.count,fixtures[key].split(' ').length)
   if(check.left.length||!check.events||check.ammo!==check.before||check.after!==check.ammo-check.events)errors.push(key)
  }
  assert.deepEqual(errors,[])
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
