const {pathToFileURL}=require('node:url'),path=require('node:path')
const {chromium}=require(require.resolve('playwright',{paths:[__dirname,path.dirname(process.execPath)+'/..']}))
;(async()=>{
 const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
 let issues=[]
 try{
 for(const coarse of [true,false]){
  const p=await b.newPage({viewport:{width:820,height:960},isMobile:coarse,hasTouch:coarse,offline:true})
  p.on('pageerror',e=>issues.push(e.message))
  await p.goto(pathToFileURL(path.join(__dirname,'debug.html')).href)
  await p.waitForFunction(()=>window.inspectGame,null,{timeout:15000})
  await p.click('#teardown')
  for(const operate of [false,true]){
   await p.click(operate?'#tryMode':'#takeMode')
   await p.locator(operate?'#tryMode[aria-pressed=true]':'#takeMode[aria-pressed=true]').waitFor()
   for(const [width,height] of [[320,640],[360,745],[390,844],[430,915],[550,800],[688,360],[755,900],[780,830],[820,960],[844,390],[900,630],[956,700],[1024,760],[1130,800],[1240,695],[1366,886],[1920,1080]]){
    await p.setViewportSize({width,height})
    const report=await p.evaluate(()=>{
     window.scrollTo(0,0)
     const buttons=[...document.querySelectorAll('header button,.views button,.benchMode button,.benchActions button,#partTabs button')].filter(e=>e.offsetWidth&&!e.disabled)
     let errors=[]
     if(!buttons.some(b=>b.id==='takeMode')||!buttons.some(b=>b.id==='tryMode'))errors.push('missing mode switches')
     for(const [i,b] of buttons.entries()){
      const a=b.getBoundingClientRect()
      if(a.right>innerWidth+1||a.left< -1)errors.push(b.id+' out of bounds')
      for(const c of buttons.slice(i+1)){
       const r=c.getBoundingClientRect()
       if(Math.min(a.right,r.right)-Math.max(a.left,r.left)>1&&Math.min(a.bottom,r.bottom)-Math.max(a.top,r.top)>1)
        errors.push((b.id||b.textContent)+' over '+(c.id||c.textContent))
      }
     }
     if(document.body.scrollWidth>innerWidth)errors.push('overflow '+document.body.scrollWidth)
     return errors
    })
    if(report.length)issues.push([coarse,operate,width,report])
    if(process.argv.includes('capture')&&coarse&&operate&&[390,820,844].includes(width))await p.screenshot({path:'layout-'+width+'.png'})
   }
  }
  await p.close()
 }
 }finally{await b.close()}
 console.log(issues.length,'overlap cases',JSON.stringify(issues))
 if(issues.length)process.exitCode=1
})().catch(e=>{console.error(e);process.exitCode=1})
