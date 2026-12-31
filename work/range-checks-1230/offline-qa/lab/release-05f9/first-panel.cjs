const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url'),{createHash}=require('node:crypto');
const deps=path.join(process.env.USERPROFILE,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules');
const {chromium}=require(path.join(deps,'playwright'));
const file=process.argv[2]?path.resolve(process.argv[2]):path.resolve(__dirname,'../candidate.html');
const url=pathToFileURL(file).href;
const executablePath=[chromium.executablePath(),'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p=>fs.existsSync(p));
const start=()=>chromium.launch({executablePath,headless:true,args:['--disable-background-networking','--enable-unsafe-swiftshader','--no-first-run']});

const label=process.argv[3],out=path.join(__dirname,'lab',label)
fs.mkdirSync(out,{recursive:true})
const log=(...a)=>{const s=a.map(x=>typeof x==='string'?x:JSON.stringify(x)).join(' ');console.log(s);fs.appendFileSync(path.join(out,'panel.log'),s+'\n')}
let failures=0
function check(key,ok){if(!ok)failures++;log(key,ok?'PASS':'FAIL')}
async function test(touch){
 const b=await start()
 const kind=touch?'mob':'desk',p=await b.newPage({offline:true,isMobile:touch,hasTouch:touch,viewport:touch?{width:390,height:844}:{width:1366,height:900}})
 p.setDefaultTimeout(7000)
 const act=s=>p.locator(s)[touch?'tap':'click'](),row=k=>act('[data-piece="'+k+'"]'),tab=v=>act('#partTabs [value="'+v+'"]')
 const snap=key=>p.screenshot({path:path.join(out,kind+'-'+key+'.png'),fullPage:true})
 const info=()=>p.evaluate(()=>{
  const $=s=>document.querySelector(s),r=$('#partRows [aria-pressed=true]'),rect=$('#partRows').getBoundingClientRect(),box=r?.getBoundingClientRect()
  return {selected:r?.dataset.piece,visible:!!box?.height&&box.bottom<=rect.bottom+1&&box.top>=rect.top-1,inViewport:!!box?.height&&box.bottom<=innerHeight+1&&box.top>=-1,active:document.querySelectorAll('#partRows [aria-pressed=true]').length,
    filter:$('#partTabs [aria-pressed=true]')?.value,keys:[...document.querySelectorAll('#partRows button')].filter(x=>x.offsetWidth).map(x=>x.dataset.piece),top:$('#partRows').scrollTop,
    item:$('#partSelected').innerText,state:$('#partStatus').innerText,hint:$('#benchHint').innerText,action:$('#partAction').innerText,disabled:$('#partAction').disabled,turn:!$('#turnPart').disabled,
    rows:[...document.querySelectorAll('#partRows button.free')].map(x=>[x.dataset.piece,x.innerText,x.title]),contact:!$('#contactPart').hidden,div:$('#partRows').scrollWidth-$('#partRows').clientWidth,over:document.documentElement.scrollWidth-innerWidth}
 })
 const dump=async key=>{await p.waitForTimeout(180);const d=await info();log(kind,key,{...d,keys:d.keys.length});await snap(key);return d}
 const load=async model=>{await act('#library');await act('[data-sample="'+model+'"]')}
 const wait=(s,fn)=>p.waitForFunction(fn,s)
 p.on('pageerror',e=>{failures++;log(kind,e.message)})
 try{
  await p.goto(url);await p.locator('#loading').waitFor({state:'hidden'})
  await act('#teardown');await load('smle');await tab('E');await row('E11');await tab('*')
  let d=await dump('scroll');check(kind+' selected remains in view after filter',d.visible&&d.inViewport)
  await tab('A');d=await dump('other');check(kind+' no actions for invisible selection',d.visible||d.disabled)
  await row('A1');await act('#partAction');await p.locator('#contactPart').waitFor();await row('A2');await row('A1')
  d=await dump('contact');check(kind+' selecting blocked item again',d.contact&&/碰到|受阻/.test(d.hint)&&!d.hint.includes('自由'))
  await act('#contactPart');d=await dump('blocker');check(kind+' contact row visible',d.visible&&d.inViewport&&d.active===1)
  await act('#tryMode');d=await dump('try');check(kind+' no pressed row in try',d.active===0&&d.disabled)
  await act('#takeMode');await tab('-');d=await dump('blockedfilter');check(kind+' blocked mark',d.rows.some(x=>/松开|受阻/.test(x[1])))
  await load('sten');await row('B2');await act('#partAction');await p.waitForTimeout(1300);await tab('-')
  d=await dump('pack');check(kind+' parent explains bundle',d.hint.includes('随匣')&&d.rows.some(x=>x[1].includes('随匣')))
  const child=d.rows.find(x=>x[2].includes('随匣'))[0];await row(child);d=await dump('child');check(kind+' child action',d.action==='拆出'&&!d.turn&&d.state.includes('随匣'))
  await act('#partAction');await p.waitForTimeout(1500);d=await dump('split')
  if(d.action==='装回'){await act('#partAction');await p.waitForTimeout(1500)}
  d=await dump('rejoin');check(kind+' rejoined child action',d.action==='拆出'&&d.state.includes('随匣')&&d.hint.includes('拆出'))
  await row('B2');await act('#partAction');await p.waitForTimeout(1500);d=await dump('return');check(kind+' filter emptied',d.filter==='*'&&d.visible&&d.rows.length===0)
  await load('kar98k');await tab('C');await row('C3');await act('#partAction')
  await p.waitForTimeout(2200);await snap('kar')
  await load('smle');await tab('C');await row('C5');await act('#partAction')
  await p.waitForTimeout(2200);await snap('smle')
 }catch(e){failures++;log(kind,e.stack);await snap('error')}finally{await b.close()}
}
Promise.all([test(false),test(true)]).then(()=>{log('Failures',failures);if(failures)process.exitCode=1})

