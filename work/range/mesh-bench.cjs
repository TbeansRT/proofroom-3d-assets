const {chromium}=require('playwright'),{resolve}=require('path'),{pathToFileURL}=require('url'),fs=require('fs')
const arg=k=>process.argv.includes(k)
let source=fs.readFileSync('work/range/debug.html','utf8')
 .replace('window.inspectGame =','window.labScene=world;window.inspectGame =')
 .replace('function moveColliders(p2) {','function moveColliders(p2) {window.lab={body,world,kit,bank,movement,shellParts,skins,loose,fallMag,get plates(){return plates}};')
 .replace('return impulse / (body.mass() * 11);','if(impulse>body.mass()&&window.capture)window.imp.push([window.f,shellParts.find(s=>s.c===c2)?.index,impulse,body.mass()]);return impulse / (body.mass() * 11);')
if(arg('nostock'))source=source.replace('if (content) {\n          const pose2 = content(state);','if (content) {c2.setEnabled(false);continue; const pose2 = content(state);').replace(/if \(content\) \{\s*const pose2 = content\(state\);/,'if (content) {if(c2.isEnabled())c2.setEnabled(false);continue;const pose2 = content(state);')
if(arg('nocc'))source=source.replaceAll('setCcdEnabled(true)','setCcdEnabled(false)')
if(arg('height'))source=source.replace(/const cuts = \[-50,[\s\S]*?\n      \}/,'world.createCollider(Pg.ColliderDesc.heightfield(80,80,new Float32Array(81*81),vec2(100,1,100),1).setTranslation(0,.22,0).setFriction(.8).setRestitution(.17),ground);')
if(arg('plane'))source=source.replace(/const cuts = \[-50,[\s\S]*?\n      \}/,'world.createCollider(new Pg.ColliderDesc(new Pg.HalfSpace(vec2(0,1,0))).setTranslation(0,.22,0).setFriction(.8).setRestitution(.17),ground);')
if(arg('quads'))source=source.replace('Pg.ColliderDesc.cuboid(w2, 0.22, d2)','Pg.ColliderDesc.trimesh(Float32Array.of(-w2,.22,-d2,-w2,.22,d2,w2,.22,-d2,w2,.22,d2),Uint32Array.of(0,1,2,2,1,3),144)')
if(arg('tiles'))source=source.replace(/const cuts = \[-50,[\s\S]*?\n      \}/,'const xyz=[],ix=[]; for(let x=0;x<=64;x++)for(let z=0;z<=64;z++){const v=xyz.length/3;xyz.push((x-32)*1.5625,0.22,(z-32)*1.5625);if(x<64&&z<64)ix.push(v,v+1,v+65,v+65,v+1,v+66)} world.createCollider(Pg.ColliderDesc.trimesh(Float32Array.from(xyz),Uint32Array.from(ix),144).setFriction(.8).setRestitution(.17),ground);')
if(arg('single'))source=source.replace(/const cuts = \[-50,.*50\];/,'const cuts=[-50,50];')
fs.writeFileSync('work/range/profile.html',source)
;(async()=>{
 const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--enable-unsafe-swiftshader']})
 const p=await b.newPage({viewport:{width:950,height:810},offline:true})
 try{
  p.on('pageerror',e=>console.log(e.message.slice(0,200)))
  await p.goto(pathToFileURL(resolve('work/range/profile.html')).href)
  await p.locator('#loading').waitFor({state:'hidden'})
  for(const id of arg("first")?[0]:arg("second")?[1]:[0,1])for(const mag of (process.argv.includes('swap')?[true]:[false])){
   console.log(await p.evaluate(({id,mag,wear})=>{
    const w=window.labScene;w.reset(id);w.view(id?'right':'top');w.render();w.wearEnabled=wear
    const {body,world}=window.lab
    window.capture=true;window.imp=[]
    const out={id,warm:0,mag,wear,steps:[],worst:0,world:0}
    const step=world.step.bind(world)
    world.step=()=>{const t=performance.now();step();out.world+=performance.now()-t}
    for(let n=0;n<96;n++)w.step()
    if(mag){
     w.releasePad(true);w.holdMag(false);w.moveMag(0,1.9)
     for(let i=0;i<55;i++)w.step()
     w.release(1)
     for(let i=0;i<96;i++)w.step()
     w.holdMag(true);w.moveMag(0,1.2)
     for(let i=0;i<60;i++)w.step()
     w.moveMag(0,0)
     for(let i=0;i<140;i++)w.step()
     w.release(1)
     for(let i=0;i<70;i++)w.step()
    }
    out.installed=w.installed
    const warm=performance.now()
    for(let n=0;n<240;n++)w.step()
    out.warm=Math.round(performance.now()-warm)
    out.world=0
    w.drop()
    let start=performance.now()
    for(let j=0;j<9;j++){
     for(let k=0;k<60;k++){
      window.f=j*60+k
      const t=performance.now()
      w.step()
      out.worst=Math.max(out.worst,performance.now()-t)
     }
     out.steps.push([Math.round(performance.now()-start),Math.round(out.world),+body.translation().y.toFixed(3),window.lab.loose.length])
     out.world=0
     start=performance.now()
    }
    out.imp=window.imp.sort((a,b)=>b[2]-a[2]).slice(0,2);out.wear=w.visual.damage.map(x=>+x.toFixed(4))
    return out
   },{id,mag,wear:!process.argv.includes('off')}))
  }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
