// One unbroken user session. Only real controls, offline storage and exported checkpoints.
const fs=require('node:fs')
module.exports=async({page,key,cd,touch,out,s,hit,txt,wait,shot,tick,entered,settled,layout,step,pause,state,openFile,exportFile,el,check,save,select,leave,menu})=>{
  const part=process.env.UI_PART||'D2'
  const waitSteps=(t,limit=360000)=>wait(t=>+document.getElementById('scrub').value>=t,t,limit)
  const start=performance.now()
  s.part=part;s.frames=[];s.milestones=[]
  const mark=async label=>{
    const row={label,tick:await tick(),ms:Math.round(performance.now()-start)}
    console.log(key,label,row.tick,row.ms)
    s.milestones.push(row);save()
  }
  await page.evaluate(()=>{
    const d=id=>document.getElementById(id)
    const r=window.monitor={frames:[],delay:[],events:[],progress:[],long:[]}
    const now=()=>[Math.round(performance.now()),+d('scrub').value]
    const watch=(id,change)=>new MutationObserver(change).observe(d(id),{childList:true,attributes:true})
    watch('frame',()=>r.frames.push([...now(),d('pause').dataset.label]))
    watch('boot',()=>r.progress.push([...now(),d('boot').hidden,d('boot').innerText]))
    for(const k of ['pointerdown','click','keydown','keyup'])document.addEventListener(k,e=>{
      const b=e.target.closest('button')
      if(b||e.code==='Space')r.events.push([...now(),k,b?.id||b?.dataset.opt||e.code])
    },true)
    new PerformanceObserver(l=>{for(const o of l.getEntries())r.long.push([Math.round(o.startTime),Math.round(o.duration)])}).observe({type:'longtask',buffered:true})
    let last=performance.now()
    const loop=n=>{if(n-last>=34)r.delay.push([Math.round(last),Math.round(n-last)]);last=n;requestAnimationFrame(loop)}
    requestAnimationFrame(loop)
  })
  const checkpoint=async (label,full=false)=>{
    const entry=await exportFile(label,full)
    const o=JSON.parse(fs.readFileSync(out(entry.file))),f=full?o.save.checkpoint:o
    const p=f.parts.find(z=>z.id===part),support=f.contacts.filter(c=>[c.a,c.b].includes(part)&&[c.a,c.b].includes('table')&&c.normalImpulse>0)
    const row={label,tick:f.tick,checkpoint:entry.checkpoint,p:p.p,q:p.q,v:p.v,w:p.w,
      table:support.map(c=>[c.normalImpulse,c.penetration]),joint:f.links.filter(id=>id.split('-').includes(part)),tool:f.tool,
      used:f.stores.filter(u=>u.releases).map(u=>[u.id,u.status,u.spent,u.remaining]),contacts:f.contacts.length,changes:f.changes}
    s.frames.push(row)
    save()
    return {entry,f,row}
  }
  const pauseTrial=async label=>{
    const n=await tick(),at=performance.now()
    await pause()
    const done=await tick()
    ;(s.pauses??=[]).push({label,n,done,ms:Math.round(performance.now()-at)})
    await mark(label)
  }
  try{
    await select(part);await shot('selected');await hit('#remove')
    await waitSteps(1);await mark('开始取下')
    await wait(()=>document.getElementById('stop').parentElement.hidden,null,360000)
    const free=await tick();await mark('牵引停止');await shot('release')
    await waitSteps(free+180)
    await mark('落台检查');await shot('landing')
    await waitSteps(free+600)
    await pauseTrial('落台暂停')
    let rest=await checkpoint('landed')
    for(let extra=1;!rest.row.table.length&&extra<=3;extra++){
      await hit('#pause');await waitSteps(rest.f.tick+150);await pauseTrial('再次落台')
      rest=await checkpoint('landed-'+extra)
    }
    await shot('landed')
    check(!rest.row.tool&&!rest.row.joint.length&&rest.row.table.length>0,'真实受力脱开后与台面接触承载')
    check(!rest.row.used.length,'取下和落桌不误耗储能')
    if(!rest.row.table.length)return
    await menu();await hit('#readings');await shot('loose-reading');await hit('#close');await leave()
    if(key==='desk'||process.argv.includes('--resume')){
      await hit('#save')
      await wait(n=>document.getElementById('notice').textContent.includes('已保存第 '+n+' 步'),rest.f.tick)
      await mark('手动存档')
      await step()
      const first=await checkpoint('landed-next')
      await openFile('load')
      await wait(()=>!document.getElementById('boot').hidden,null,10000)
      await mark('读回开始')
      await page.waitForTimeout(1400);await shot('restore-progress')
      await wait(n=>+document.getElementById('scrub').value===n&&document.getElementById('boot').hidden,rest.f.tick,480000)
      await mark('读回结束')
      const again=await checkpoint('restored')
      check(rest.entry.checkpoint===again.entry.checkpoint,'落桌存档完整恢复')
      await step()
      const next=await checkpoint('restored-next')
      check(next.entry.checkpoint===first.entry.checkpoint,'落桌恢复第一步逐值相同')
    }

    const fitTick=await tick();await menu();await hit('#fit');await waitSteps(fitTick+2);await mark('开始装回')
    await wait(()=>document.getElementById('stop').parentElement.hidden,null,360000)
    await pauseTrial('装回暂停');await shot('restored-part');const mount=await checkpoint('fitted')
    check(!mount.row.tool&&mount.row.joint.length>0&&!mount.row.table.length,'实体装回且原连接恢复')
    check(!mount.row.used.length,'装回前没有误触发')
    await leave()
    const fire=await el('#fire').boundingBox(),points=[{x:fire.x+fire.width/2,y:fire.y+fire.height/2}]
    const press=on=>touch ? cd.send('Input.dispatchTouchEvent',{type:on?'touchStart':'touchEnd',touchPoints:on?points:[]}) : on ? page.mouse.move(points[0].x,points[0].y).then(()=>page.mouse.down()) : page.mouse.up()
    const n=await tick()
    await press(true)
    try{await wait(t=>+document.getElementById('activations').textContent>0||+document.getElementById('scrub').value>=t+90,n,90000)}finally{await press(false)}
    await pauseTrial('试射后暂停');await step();await step();const end=await checkpoint('end',true)
    const inputs=end.entry.commands.map(r=>r.cmd).filter(c=>c.type==='control')
    s.inputs=inputs
    check(inputs.some(c=>c.on)&&inputs.some(c=>!c.on),'实际界面按压及松手均有原输入')
    await shot('after-fire')
    const unit=end.f.stores.find(u=>u.spent>0)
    check(!!unit,'本次拆装后有真实储能支出')
    await hit('#record');await shot('events')
    s.events=await el('#body [data-tick]').evaluateAll(es=>es.map(e=>[+e.dataset.tick,e.innerText]))
    if(!unit)return
    const spec=JSON.parse(fs.readFileSync(out(end.entry.file))).save.design.stores.find(u=>u.id===unit.id)
    const details=f=>({tick:f.tick,energy:spec.energy,unit:f.stores.find(u=>u.id===spec.id),joined:f.links.includes(spec.link),ends:f.parts.filter(p=>[spec.a,spec.b].includes(p.id)).map(({id,p,v})=>({id,p,v}))})
    s.terminal=details(end.f)
    check(!s.terminal.joined,'两端在末帧实际分离')
    const firstEvent=el('#body [data-tick]').filter({hasText:'激活'}).last()
    await firstEvent[touch?'tap':'click']()
    await el('#live').waitFor({state:'visible'})
    let first=await checkpoint('activation')
    for(let i=0;i<10&&!first.row.used.some(u=>u[2]>0);i++){
      await hit('#next');await entered(first.f.tick+1);first=await checkpoint('spend-'+i)
    }
    s.first=details(first.f)
    await hit('#record')
    if(await el('#unitInfo').count()){await el('#unitInfo').scrollIntoViewIfNeeded();s.card=await txt('#unitInfo')}
    await shot('first-spend')
    await hit('#close')
    await hit('#previous');await entered(first.f.tick-1)
    const prior=await checkpoint('before-spend')
    check(s.first.unit.spent>0&&!prior.row.used.some(u=>u[2]>0),'前一帧无支出，事件后首帧有实际支出')
    check(Math.abs(s.first.unit.spent+s.first.unit.remaining-spec.energy)<1e-12,'真实首帧支出和余额相加等于初始储能')
    await hit('#live');await entered(end.f.tick)
    await layout('afterLayout');await mark('回看返回末帧')
  }finally{
    const m=await page.evaluate(()=>window.monitor)
    fs.writeFileSync(out(key+'-timing.json'),JSON.stringify(m))
    const moving=m.frames.flatMap(([t,n],i,a)=>i&&n>a[i-1][1]&&a[i-1][2]==='暂停'?[t-a[i-1][0]]:[]).sort((a,b)=>a-b)
    s.timing={rendered:m.frames.length,p50:moving[Math.floor(.5*moving.length)],p95:moving[Math.floor(.95*moving.length)],max:moving.at(-1),longestTask:Math.max(0,...m.long.map(o=>o[1])),progress:m.progress}
    check(!s.errors.length&&!s.requests.some(url=>/^https?:/i.test(url)),'离线单页无网络请求和页面错误')
    save()
  }
}