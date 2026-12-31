const fs=require('fs'),path=require('path')
const {chromium}=require(path.join(process.env.USERPROFILE,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'))
function evaluate({x,y,start}){
 const angle=Math.atan2(y,x),delta=angle-start
 const s=Math.sin(delta),c=Math.cos(delta),step=Math.atan2(s,c)
 return {angle,delta,s,c,step,end:start+step}
}
;(async()=>{
 const {inv,identity,unit,rotate,dot,cross}=await import('../../../math.mjs')
 const base=process.argv[2]
 const read=n=>JSON.parse(fs.readFileSync(path.join(base,n+'.json')))
 const design=read('trace-space').save.design,frame=read('space-step-6')
 const [id,bend]=frame.bends[0]
 const {a,b,axis:u}=design.links.find(x=>x.id===id)
 const side=unit(cross(u,Math.abs(u[0])<.8?[1,0,0]:[0,1,0]))
 const q=(rows,id)=>rows.parts.find(o=>o.id===id).q??identity
 const ref=rotate(inv(q(design,b)),rotate(q(design,a),side))
 const now=rotate(inv(q(frame,a)),rotate(q(frame,b),ref))
 const args={x:dot(side,now),y:dot(u,cross(side,now)),start:bend.start}
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'})
 try{
   const page=await browser.newPage({offline:true})
   const result={args,expected:bend.angle,chrome:browser.version(),node:process.version,
     direct:{chrome:await page.evaluate(evaluate,args),node:evaluate(args)}}
   const file=path.join(__dirname,'angle-'+new Date().toISOString().replace(/[.:]/g,'-')+'.json')
   fs.writeFileSync(file,JSON.stringify(result,null,2))
   console.log(file,result)
 }finally{await browser.close()}
})()