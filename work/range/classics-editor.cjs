const {chromium}=require('playwright'),{resolve}=require('node:path'),{pathToFileURL}=require('node:url'),assert=require('node:assert/strict')
const dev=process.argv.includes('dev'),key='proofroom-physics-v3'
const file=resolve(__dirname,dev?'debug.html':'../../outputs/样枪试制室-斯登与M3.html')
const models=[
 ['sten','STEN Mk II','枪机',32,12,'wood','right'],
 ['m3','M3','枪机',30,18,'alloy','top'],
 ['kar98k','Kar98k','枪栓',5,3,'ceramic','right'],
 ['m1911','M1911','套筒',7,5,'rubber','top']
]
async function test(){
 const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--enable-unsafe-swiftshader']})
 try{
  const p=await b.newPage({offline:true,viewport:{width:1366,height:945}})
  p.setDefaultTimeout(15000)
  const errors=[]
  p.on('pageerror',e=>{console.error(e.message);errors.push(e.message)})
  const $=k=>p.locator('#'+k),click=k=>$(k).click(),txt=k=>$(k).textContent()
  const read=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key)
  const ready=()=>$('loading').waitFor({state:'hidden',timeout:45000})
  async function reload(data){
   if(data)await p.evaluate(([k,v])=>localStorage.setItem(k,JSON.stringify(v)),[key,data])
   await p.reload();await ready()
  }
  async function verify(id,plans,finalPlans){
   const data=await read()
   assert.equal(data.id,id)
   assert.equal(await txt('model'),models[id][1])
   assert.deepEqual(data.plans,plans)
   assert.deepEqual(data.finalPlans,finalPlans)
   if(dev)assert.deepEqual(await p.evaluate(()=>JSON.parse(JSON.stringify(window.inspectGame().plans.slice(0,4)))),plans)
  }
  await p.goto(pathToFileURL(file).href);await ready()
  assert.equal(await read(),null)
  await click('markers')
  const initial=await read()
  assert.deepEqual(initial.plans.map(a=>a.capacity),models.map(m=>m[3]))
  assert.deepEqual(initial.plans.map(a=>a.mode),[0,0,1,1])
  const plans=structuredClone(initial.plans),finalPlans=structuredClone(initial.finalPlans)
  plans[0].capacity=18;plans[0].mode=1;plans[1].capacity=24
  plans[1].items[2].material='alloy'
  finalPlans[0]=initial.plans[0];finalPlans[1]=initial.plans[1]
  await reload({id:1,revision:5,wearEnabled:false,plans:plans.slice(0,2),finalPlans:finalPlans.slice(0,2)})
  assert.equal(await txt('model'),'M3');assert.equal(await txt('count'),'24')
  assert.equal(await $('wearToggle').getAttribute('aria-checked'),'false')
  await click('markers')
  assert.equal((await read()).revision,6)
  await verify(1,plans,finalPlans)
  console.log('PASS revision 5 two-slot drafts, finals and settings')
  await click('design')
  const selection=$('selection').locator('button')
  for(const [i,[id,name,first,,cap,material,view]] of models.entries()){
   await click(id);assert.equal(await txt('chosen'),first)
   assert.equal(await selection.nth(6).textContent(),i===2?'固定弹仓':'弹匣')
   assert.equal(await $('undo').isDisabled(),true,name+' undo leaked')
   assert.equal(await $('editPreset').isDisabled(),i>=2)
   if(i>=2)assert.equal(await $('editPreset').locator('option:checked').textContent(),i===2?'手动单发':'半自动')
   await $('capInput').selectOption(String(cap));plans[i].capacity=cap
   await click('persp');await click(view);await click('newPlate')
   const r=await $('layer').boundingBox(),x=r.x+r.width*.39,y=r.y+r.height*.45
   for(const [dx,dy] of [[-43,-38],[43,-38],[43,38],[-43,38]])await p.mouse.click(x+dx,y+dy)
   await click('newPlate');await click('drill')
   await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+14,y,{steps:4});await p.mouse.up()
   const board=(await read()).plans[i].items[7]
   assert.equal(board.points.length,4);assert.equal(board.top,view==='top')
   assert.equal(board.holes.length,1);assert.ok(board.holes[0][2]>0)
   await $('materials').locator('[data-material='+material+']').click()
   plans[i].items.push({...board,material})
   await $('depthValue').press('ArrowLeft')
   assert.ok((await read()).plans[i].items[7].depth<board.depth)
   await click('undo');await verify(i,plans,finalPlans)
   await click('lockDraft');finalPlans[i]=structuredClone(plans[i])
   assert.equal(await $('fromSaved').isDisabled(),true)
   await click('remove');plans[i].items.pop()
   await verify(i,plans,finalPlans)
   console.log('PASS',name,view,material,'draw, hole, material, depth, undo, lock, remove')
  }
  for(const i of [3,2,1,0]){
   await click(models[i][0]);await click('undo')
   plans[i]=structuredClone(finalPlans[i]);await verify(i,plans,finalPlans)
   await selection.nth(7).click();await click('remove');plans[i].items.pop()
  }
  await click('m1911');await reload()
  await verify(3,plans,finalPlans)
  assert.equal(await txt('count'),'05')
  console.log('PASS four independent undo stacks and reload')
  for(const [i,[id,name,,,,material]] of models.entries()){
   await click(id);await click('design')
   assert.equal(await $('undo').isDisabled(),true)
   await click('fromSaved');plans[i]=structuredClone(finalPlans[i])
   await verify(i,plans,finalPlans)
   await selection.nth(7).click()
   assert.equal(await $('materials').locator('[data-material='+material+']').getAttribute('aria-pressed'),'true')
   await click('try')
   assert.equal(await txt('version'),'定型稿',name)
   assert.equal(+(await txt('count')),plans[i].capacity)
  }
  await reload();await verify(3,plans,finalPlans)
  const broken=await read()
  broken.id=2;broken.plans[2].mode=2
  await reload(broken);await click('markers')
  plans[2]=initial.plans[2];await verify(2,plans,finalPlans)
  console.log('PASS recover all four finals, reload, reject invalid Kar98k draft in isolation')
  await reload({id:1,plans:initial.plans.slice(0,2).map(a=>({...a,capacity:24})),saved:[true,false]})
  assert.equal(await txt('count'),'30')
  await click('markers');await verify(1,initial.plans,[initial.plans[0],null,null,null])
  assert.deepEqual(errors,[])
  console.log('PASS original unversioned saves, no page errors')
 }finally{await b.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
