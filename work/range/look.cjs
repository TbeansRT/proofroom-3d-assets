const {chromium}=require('playwright')
;(async()=>{
 let b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--enable-unsafe-swiftshader']})
 try{
 const p=await b.newPage({viewport:{width:1120,height:500},offline:true})
 p.on('pageerror',e=>console.log(e.stack?.slice(0,450)))
 p.on('console',m=>console.log(m.text().slice(0,360)))
 await p.addScriptTag({path:'work/range/prev.js'})
 await p.waitForFunction(()=>window.s,{},{timeout:9000})
 for(let i=0;i<2;i++){
  for(const v of ['persp','right','left']){
   await p.evaluate(([i,v])=>{s.reset(i);s.view(v);s.render()},[i,v])
   await p.waitForTimeout(120)
   await p.screenshot({path:'work/range/look'+i+v+'.png'})
  }
  console.log(await p.evaluate(()=>{
   let data=[];for(let t=0;t<270;t++){if(t%27===0&&t<150)s.shoot(.2);s.step();if(t%45===0)data.push([s.state.pos.x,s.state.rot.z])}
   s.drop();for(let t=0;t<520;t++)s.step();return [data,s.state.pos.y,s.state.loose.length]
  }))
 }
 }finally{await b.close()}
})()
