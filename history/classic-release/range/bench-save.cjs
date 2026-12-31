const assert=require('node:assert/strict')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {chromium}=require(require.resolve('playwright',{paths:[__dirname,path.resolve(path.dirname(process.execPath),'..')]}))

// Only seed the isolated browser once. All later saves come from switching
// samples or editing the draft through the normal game buttons.
// node work/range/bench-save.cjs [twins] [legacy]
const store='proofroom-physics-v3',twins=process.argv.includes('twins'),legacy=process.argv.includes('legacy')
;(async()=>{
 const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
 const p=await b.newPage({offline:true,viewport:{width:1366,height:948}}),errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 const ready=()=>p.waitForFunction(()=>!!window.inspectGame)
 const reload=async()=>{await p.reload();await ready()}
 const choose=async model=>{await p.click('#library');await p.click('[data-sample="'+model+'"]')}
 const deleteFirstBoard=async()=>{
  await p.click('#design');await p.locator('#selection button').nth(7).click()
  await p.click('#remove');await p.click('#teardown')
 }
 const saved=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),store)
 const state=()=>p.evaluate(()=>{
  const {slot,ammo,pose:{bench}}=window.inspectGame()
  return {slot,ammo,code:bench.code,parts:bench.parts,layout:window.proofWorld.inside.layout}
 })
 try{
  await p.goto(pathToFileURL(path.join(__dirname,'debug.html')).href)
  await ready();await p.click('#m1911')
  const bulk=await p.evaluate(({store,twins,legacy})=>{
   const plans=structuredClone(window.inspectGame().plans),t=window.proofWorld.bench
   const omit=new Set([...t.reg.layer,t.reg.follow,t.reg.support])
   const part=(key,x,y,z)=>({key,p:[x,y,z],q:[0,0,0,1]})
   const bulk=[...t.list.keys()].filter(k=>!omit.has(k)).slice(-32).map((key,i)=>{
    t.select(key)
    const box=t.focus()
    return part(key,8*(i%7-3),-7.31+(box.max.y-box.min.y)/2+.001,8*(1+Math.floor(i/7)))
   })
   // The three workpieces share a game motion model but own separate saves.
   plans[3].items[3].material='alloy'
   plans[5].capacity=10;plans[5].items[3].material='wood'
   plans[6].capacity=15;plans[6].items[3].material='ceramic'
   for(const x of [-2,0,2]){
    const origin=[twins&&x===2?0:x,1,0]
    plans[5].items.push({origin,pos:[x,1,0],top:true,size:1,depth:1,
     points:[[-.4,-.3],[.4,-.3],[.4,.3],[-.4,.3]],holes:x===0?[[0,0,.12]]:[]})
   }
   const tables={3:{parts:bulk,stock:4},5:{parts:[part('P2',-6,-7.266,10)],stock:8},
    6:{parts:[part('D1',6,-7.23,10)],stock:12}}
   if(legacy){
    const a=plans[5].items[8]
    tables[5].parts[0].outline=JSON.stringify([a.origin,a.points,a.top])
   }
   localStorage.setItem(store,JSON.stringify({revision:6,id:3,plans,tables}))
   return bulk
  },{store,twins,legacy})
  assert.ok(bulk.length>=31)
  async function verify(slot,code,capacity,ammo,material,keys){
   const s=await state()
   assert.deepEqual([s.slot,s.code,s.layout.capacity,s.ammo,s.layout.items[3].material],[slot,code,capacity,ammo,material])
   assert.deepEqual(s.parts.map(x=>x.key).sort(),keys.slice().sort())
   assert.ok(s.parts.every(x=>x.mass>0&&x.colliders>0&&!x.source))
   return s
  }
  async function many(){
   const {parts}=await verify(3,'B055',7,4,'alloy',bulk.map(x=>x.key))
   for(const a of bulk){
    const {p}=parts.find(x=>x.key===a.key)
    assert.ok(Math.hypot(p[0]-a.p[0],p[2]-a.p[2])<2,'lost bench location '+a.key)
   }
   console.log('PASS',parts.length,'loose rigid bodies, identity and bench locations')
  }
  async function board(key){
   const {parts,layout}=await verify(5,'D074',10,8,'wood',[key])
   assert.deepEqual(layout.items[6+Number(key.slice(1))].holes,[[0,0,.12]])
   assert.ok(Math.abs(parts[0].p[0]+6)<.5)
  }
  await reload();await many()
  await choose('glock17');await board('P2')
  assert.equal((await saved()).tables[3].parts.length,bulk.length)
  await deleteFirstBoard()
  await board('P1')
  await choose('p320');await verify(6,'D164',15,12,'ceramic',['D1'])
  assert.equal((await saved()).tables[5].parts[0].key,'P1')
  await reload();await verify(6,'D164',15,12,'ceramic',['D1'])
  // Spend a round through the normal controls before fitting the last part.
  await p.click('#persp');await p.click('#right')
  const pin=p.locator('.pin').first()
  await pin.waitFor({state:'visible'})
  const r=await pin.boundingBox(),x=r.x+r.width/2,y=r.y+r.height/2
  await p.mouse.move(x,y);await p.mouse.down()
  try{
   await p.mouse.move(Math.max(5,x-220),y,{steps:5})
   await p.waitForFunction(()=>window.inspectGame().pose.motion.stroke<.01)
  }finally{await p.mouse.up()}
  await p.locator('#state').filter({hasText:'可以试射'}).waitFor({state:'visible'})
  const before=await p.evaluate(()=>window.inspectGame().pose.events)
  await p.keyboard.down('Space')
  try{await p.waitForFunction(n=>window.inspectGame().pose.events>n,before)}
  finally{await p.keyboard.up('Space')}
  await p.waitForFunction(()=>!window.inspectGame().running)
  const after=await p.evaluate(()=>window.inspectGame().pose.events)
  const remainingStock=12-(after-before)
  assert.ok(remainingStock<12)
  await verify(6,'D164',15,remainingStock,'ceramic',['D1'])
  await p.click('#teardown');await p.click('[data-piece="D1"]');await p.click('#partAction')
  await p.waitForFunction(()=>!window.inspectGame().pose.bench.parts.some(x=>x.returning))
  await verify(6,'D164',15,remainingStock,'ceramic',[])
  await choose('pdp');await verify(7,'D181',18,18,undefined,[])
  await choose('glock17');await board('P1')
  await deleteFirstBoard()
  const remaining=await verify(5,'D074',10,8,'wood',[])
  assert.equal(remaining.layout.items.length,8)
  assert.deepEqual(remaining.layout.items[7].holes,[])
  await choose('m1911');await many();await reload();await many()
  await choose('glock17');await verify(5,'D074',10,8,'wood',[])
  await choose('p320');await verify(6,'D164',15,remainingStock,'ceramic',[])
  await reload();await verify(6,'D164',15,remainingStock,'ceramic',[])
  assert.deepEqual(errors,[])
  console.log('PASS separate drafts and counters after last refit or deletion, P2 → P1 → deleted',{twins,legacy,remainingStock})
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
