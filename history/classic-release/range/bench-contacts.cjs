const assert=require('node:assert/strict')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {chromium}=require(require.resolve('playwright',{paths:[__dirname,path.resolve(path.dirname(process.execPath),'..')]}))

;(async()=>{
 const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
 try{
  const page=await browser.newPage({offline:true,viewport:{width:1366,height:948}})
  await page.goto(pathToFileURL(path.join(__dirname,'debug.html')).href)
  await page.locator('#loading').waitFor({state:'hidden'})
  await page.click('#teardown')
  // Pull a long piece by one end. Move the pointer at fixed simulation
  // intervals to exercise the instant the centre clears the original joint.
  await page.click('#sten');await page.click('#tableView')
  const canvas=page.locator('#viewer'),bounds=await canvas.boundingBox()
  const px=bounds.x+bounds.width*.198,py=bounds.y+bounds.height*.37
  await page.mouse.move(px,py);await page.mouse.down()
  try{
   const trace=await page.evaluate(({px,py})=>{
    const w=window.proofWorld,t=w.bench,el=document.querySelector('#viewer')
    if(t.selected!=='C1'||!t.grabbed)throw Error('did not grab C1')
    let peak=0,contacts=0,table=false
    for(let i=0;i<480;i++){
     if(i<25&&i%5===0){
      const f=(1+i/5)/5
      el.dispatchEvent(new PointerEvent('pointermove',{pointerId:1,pointerType:'mouse',buttons:1,
       clientX:px+.09*f*el.clientWidth,clientY:py+.22*f*el.clientHeight,bubbles:true}))
     }
     if(i===160)t.end()
     w.step()
     if(i%6===0)w.render()
     const e=t.free.get('C1'),v=e.b.linvel()
     peak=Math.max(peak,Math.hypot(v.x,v.y,v.z))
     if(i%3===0){
      const p=t.state().parts[0]
      table||=p.table
      if(!p.table)contacts=Math.max(contacts,p.contacts)
     }
     if(peak>32||contacts>2000)break
    }
    t.end()
    return {peak,contacts,table}
   },{px,py})
   console.log('off-centre drag',trace)
   assert.ok(trace.peak<32&&trace.contacts<2000&&trace.table,'joint restored inside an intersecting face')
  }finally{await page.mouse.up()}
  await page.click('#m3')
  const result=await page.evaluate(()=>{
   const w=window.proofWorld,parts=()=>window.inspectGame().pose.bench.parts
   w.reset(1)
   // A predictive contact may precede its impulse by a few substeps.
   function follow(){for(let i=0;i<4;i++)w.step()}
   // The bench creates the real bodies. Only the initial pose and velocity
   // are prescribed. No mouse grip or automatic lift acts during the test.
   function free(key,x,y,z,v=0){
    const {b}=w.bench.remove(key,true)
    b.setTranslation({x,y,z},true)
    b.setLinvel({x:0,y:0,z:v},true)
    return b
   }
   const a=free('C5',0,1,3,3),b=free('C6',0,1,3.65)
   let pair
   for(let i=0;i<90;i++){
    const before=[a.linvel().z,b.linvel().z]
    w.step()
    const p=parts()
    if(p.length===2&&p.every(x=>x.contacts&&x.other&&!x.table&&!x.source)){
     follow()
     pair={step:i,before,after:[a.linvel().z,b.linvel().z]}
     break
    }
   }
   // Use the editor's ordinary top-view contour, isolated from the model.
   const layout=structuredClone(w.inside.layout)
   layout.items.push({size:1,depth:1,pos:[0,-1,3],top:true,holes:[[0,0,.35]],points:[[-1,-1],[1,-1],[1,1],[-1,1]]})
   function drop(x){
    w.reset(1,true,false,layout)
    const body=free('C6',x,0,3)
    for(let i=0;i<170;i++){
     const before=body.linvel().y
     w.step()
     const [p]=parts()
     if(!p.contacts)continue
     follow()
     return {step:i,y:p.p[1],table:p.table,other:p.other,before,after:body.linvel().y}
    }
   }
   return {pair,rim:drop(.7),hole:drop(0)}
  })
  console.log(result)
  const {pair,rim,hole}=result
  assert.ok(pair&&pair.before[0]-pair.after[0]>.2&&pair.after[1]-pair.before[1]>.2,'no momentum transfer between loose parts')
  assert.ok(rim&&!rim.table&&!rim.other&&Math.abs(rim.y+1)<.2&&rim.after>rim.before+1,'solid plate did not arrest the drop')
  assert.ok(hole&&hole.table&&hole.y< -4&&hole.step>rim.step&&hole.after>hole.before+1,'the open hole must lead to the table')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
