// Render the actual unmodified collection in the local studio, offline.
const {chromium}=require('playwright'),{pathToFileURL}=require('node:url'),path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict')
;(async()=>{
 const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
 const out={},errors=[]
 try{
  const p=await b.newPage({viewport:{width:1320,height:844},offline:true})
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.stack.slice(0,400))})
  p.setDefaultTimeout(10000)
  await p.goto(pathToFileURL(path.join(__dirname,'debug.html')).href)
  await p.waitForFunction(()=>window.inspectGame)
  await p.addStyleTag({content:'#proofroom .studio #viewer{width:656px!important;height:270px!important}'})
  const codes=await p.evaluate(()=>{document.getElementById('library').click();return Array.from(document.querySelectorAll('[data-sample]'),o=>o.dataset.sample)})
  for(const [index,key] of codes.entries()){
   if(index)await p.click('#library')
   await p.click('[data-sample="'+key+'"]')
   const {code,src,count,capacity,actual}=await p.evaluate(()=>{
    const {id,slot,ammo}=inspectGame(),w=proofWorld,t=w.bench
    const canvas=document.getElementById('viewer'),root=w.inside.root.parent
    w.view(id===3?'left':'right');w.render()
    const bounds=root.children.flatMap(g=>g.children).find(m=>m.isMesh&&m.geometry.boundingBox).geometry.boundingBox.clone().makeEmpty()
    root.updateMatrixWorld(true)
    root.traverseVisible(m=>{if(m.isMesh&&!m.userData.nonSolid)bounds.expandByObject(m,true)})
    const size=bounds.getSize(root.position.clone())
    w.framing.focus(bounds)
    const side=t.reg.code==='C049'
    w.framing.orbit(side?-20:-5,side?23:8);w.render()
    w.zoomBy(Math.min((1.81*w.camera.right)/(size.x+(side?.22:.08)*size.z),(1.66*w.camera.top)/(size.y+(side?.25:.11)*size.z)))
    w.render()
    const c=document.createElement('canvas');c.width=canvas.width;c.height=canvas.height
    c.getContext('2d').drawImage(canvas,0,0)
    return {code:t.reg.code,src:c.toDataURL('image/webp',.92),count:t.list.size,capacity:ammo,actual:slot}
   })
   assert.equal(actual,index)
   assert.ok(count>0&&src.length>2200)
   console.log(code,key,count,capacity,src.length)
   out[code]={src,count}
  }
  assert.deepEqual(errors,[])
  fs.writeFileSync(path.join(__dirname,'gallery-preview.json'),JSON.stringify(out))
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
