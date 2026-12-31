const fs=require('node:fs')
module.exports=async({page,cd,key,touch,out,s,hit,txt,wait,shot,tick,entered,settled,menu,leave,state,layout,select,pause,step,openFile,restore,exportFile,importFile,el,check,save})=>{
 const counts=()=>page.evaluate(()=>['stock','used','activations'].map(id=>Number(document.getElementById(id).textContent)))
 const load=row=>JSON.parse(fs.readFileSync(out(row.file)))
 const inspect=async(name,retain=false)=>{
   const row=await exportFile(name,retain)
   const raw=load(row),f=retain?raw.save.checkpoint:raw
   const bars=await counts()
   const used=f.stores.filter(c=>c.status!=='ready')
   const m={name,tick:row.tick,bars,active:used.map(c=>({id:c.id,status:c.status,spent:c.spent,remaining:c.remaining,releases:c.releases})),
     remaining:f.energy.remaining,pressed:f.pressed,bonds:f.links.filter(x=>x.startsWith('bond-')).length,delta:f.changes}
   s.readout.push(m)
   check(bars[0]===f.stores.length-used.length&&bars[1]===used.length&&bars[2]===f.stores.reduce((a,c)=>a+c.releases,0),name+' 页面与导出记录一致')
   console.log(key,JSON.stringify(m).slice(0,500));save()
   return {row,f,m}
 }
 s.readout=[]
 const start=await counts()
 check(start.join('/')==='32/0/0','起始 32 个可用单元')
 if(process.argv.includes('--steps')){
   const source=require('path').join(process.env.UI_TRACE,key+'-post-release.json')
   const file='trace-'+key+'.json'
   fs.copyFileSync(source,out(file))
   const {save:ref}=JSON.parse(fs.readFileSync(source))
   await importFile(file,ref.tick)
   const whole=await inspect('full-checkpoint')
   check(JSON.stringify(whole.f)===JSON.stringify(ref.checkpoint),'完整重放校验')
   await el('#scrub').focus();await page.keyboard.press('Home');await entered(0)
   s.rows=[]
   for(let n=0;n<=10;n++){
     if(n){await hit('#next');await entered(n)}
     const {f}=await inspect('step-'+n)
     const contact=f.changes.find(c=>c.hit)?.hit
     const r={n,contacts:f.contacts.length,pulses:f.pulses??[],hit:contact,unit:f.stores[0],joined:f.links.includes('bond-01'),relay:f.relay,
       pads:ref.design.fixture.pads.map(id=>[id,f.links.includes(id),!!f.seams.find(([k])=>k===id)?.[1]?.broken])}
     s.rows.push(r);save()
     if(n===3||n===6||n===7){
       await hit('#record');await shot('step-'+n)
       if(r.unit.releases){await el('#unitInfo').scrollIntoViewIfNeeded();await shot('unit-'+n)}
       if(r.unit.status==='interrupted')check((await txt('#unitInfo')).includes('分离后停止传能'),'正常分离与余额说明')
       await hit('#close')
     }
   }
   check(s.rows.every((r,i)=>r.n===i),'连续 0 至 10 步均为真实保留帧')
   return
 }
 if(process.argv.includes('--meters')){
   const source=process.env.UI_TRACE||require('path').join(__dirname,'offline-2026-12-30T16-29-12-443Z-f08iU6','space-post-release.json')
   const name='source-'+key+'.json'
   fs.copyFileSync(source,out(name))
   const {save:ref}=JSON.parse(fs.readFileSync(out(name)))
   const spec=ref.design.stores[0],fmt=(x,u)=>Number(x.toPrecision(5))+' '+u
   const checkRecord=async(label,frame)=>{
     const t=performance.now()
     await hit('#record')
     const openMs=performance.now()-t
     const data=await page.evaluate(()=>{
       const v=id=>document.getElementById(id),b=v('body')
       return {relay:v('relayInfo')?.innerText,unit:v('unitInfo')?.innerText,header:b.querySelector('.frameHeading')?.innerText,
          pads:[...b.querySelectorAll('[data-pad]')].map(e=>({text:e.innerText,disabled:e.disabled})),
          overflow:b.scrollWidth-b.clientWidth,selected:b.querySelector('#unitSelect')?.value}
     })
     s.meters.push({label,openMs,data,tick:frame.tick})
     const r=frame.relay
     const u=frame.stores[0],contact=frame.changes.find(c=>c.type==='activate'&&c.id===u.id)?.hit
     if(ref.design.fixture.pads?.length){
       const historical=['before','active','spent','whole-history'].includes(label)
       const pads=ref.design.fixture.pads.map(id=>({id,broken:!!frame.seams.find(([k])=>k===id)?.[1]?.broken,connected:frame.links.includes(id)}))
       check(data.pads.length===pads.length&&pads.every(({broken,connected},i)=>data.pads[i].text.includes(broken?'接点已破裂':connected?'已接通':'已松开')&&
         data.pads[i].disabled===(historical||broken)),label+' 每个支承与当步断裂、连接及可操作状态一致')
       if(label==='spent'||label==='restored')check(pads.some(x=>x.broken&&!x.connected),label+' 真实断裂与接回禁用')
     }
     const speed=id=>fmt(Math.hypot(...frame.parts.find(p=>p.id===id).v),'m/s')
     check(data.header.includes('第 '+frame.tick+' 步')&&!data.overflow,label+' 步号与版面')
     check([r.connected?'已接通':'已断开',fmt(r.input,'N s'),fmt(r.magnitude,'N'),fmt(r.work,'J')].every(v=>data.relay.includes(v)),label+' 夹具接通、输入、力、做功同导出')
     if(u.releases){
       check([fmt(u.energy,'J'),fmt(u.remaining,'J'),fmt(u.spent,'J'),speed(spec.a),speed(spec.b),frame.links.includes(spec.link)?'仍连接':'已分离'].every(q=>data.unit.includes(q)),label+' 能量、两端速度及接面同导出')
       check(contact?[fmt(contact.speed,'m/s'),fmt(contact.impulse,'N s'),spec.sensor.axis?'局部法向冲量投影':'法向冲量'].every(q=>data.unit.includes(q)):!data.unit.includes('触发接触'),label+' 只在真实触发时点显示接触')
       if(contact?.elapsed>0)check(data.unit.includes(fmt(contact.elapsed*1000,'ms')),label+' 采用实际累计时长')
       if(u.status==='interrupted'&&u.spent>0&&!frame.links.includes(spec.link)){
         check(data.unit.includes('分离后停止传能')&&u.remaining>0,label+' 断开后保留剩余储能并说明传能停止')
       }
     }else check(!data.unit,label+' 之前没有激活记录残留')
     await shot('record-'+label)
     if(data.unit){await el('#unitInfo').scrollIntoViewIfNeeded();await shot('unit-'+label)}
     await hit('#close')
     save()
   }
   s.meters=[]
   await importFile(name,ref.tick)
   await checkRecord('restored',ref.checkpoint)
   await hit('#record');await hit('#showEvents');await shot('jump')
   await el('#body [data-tick]').filter({hasText:'激活'}).first()[touch?'tap':'click']()
   await el('#live').waitFor({state:'visible'})
   const activationTick=await tick()
   for(const label of ['active','before','spent']){
     if(label==='before'){await hit('#previous');await entered(activationTick-1)}
     if(label==='spent'){await hit('#next');await entered(activationTick);await hit('#next');await entered(activationTick+1)}
     const checkFrame=await inspect(label)
     await checkRecord(label,checkFrame.f)
   }
   await hit('#live');await entered(ref.tick)
   await hit('#reset');await entered(0);await settled()
   await step();await step()
   const whole=await inspect('whole')
   await checkRecord('whole',whole.f)
   const input=ref.design.fixture.relay.a
   await select(input);await hit('#remove')
   await wait(()=>+document.getElementById('scrub').value>2)
   await pause()
   const cut=await inspect('cut')
   check(!cut.f.relay.connected&&cut.f.relay.magnitude===0&&ref.design.fixture.relay.connections.some(k=>!cut.f.links.includes(k)),'夹具实际断开且输出力为零')
   check((await txt('#status')).includes('夹具已断开'),'状态栏在夹具断开时提示')
   await shot('open-fixture')
   await checkRecord('cut',cut.f)
   await el('#scrub').focus();await page.keyboard.press('ArrowLeft')
   await el('#live').waitFor({state:'visible'})
   while(await tick()>2){const n=await tick();await hit('#previous');await entered(n-1)}
   check(!(await txt('#status')).includes('夹具已断开'),'回看已接通帧消除后来断开的提示')
   await checkRecord('whole-history',whole.f)
   return
 }
 if(key==='idle'&&!process.argv.includes('--continuous-idle')){
   s.stepMs=[]
   for(let n=1;n<=30;n++){
     const t=performance.now()
     await hit('#step')
     await entered(n)
     s.stepMs.push(Math.round(performance.now()-t))
     save()
     if(n===1 || n%5===0){
       await state('idle-'+n)
       console.log('idle',n,s.stepMs.at(-1),await counts())
     }
   }
   await shot('idle-end')
   const {row,m}=await inspect('idle-end')
   check(row.tick===30&&row.commands.length===0&&m.bars.join('/')==='32/0/0','无按压 30 步无激活')
   check(m.bonds===32,'无按压 30 步无分离')
   await hit('#record');await shot('idle-record')
   s.emptyRecord=await txt('#body')
   return
 }
 const observed=await page.evaluateHandle(()=>{
   const now=()=>({t:performance.now(),tick:+document.getElementById('scrub').value,bars:['stock','used','activations'].map(id=>Number(document.getElementById(id).textContent)),note:document.getElementById('notice').textContent})
   const samples=[now()]
   const o=new MutationObserver(()=>samples.push(now()))
   o.observe(document.getElementById('frame'),{childList:true})
   return {o,samples}
 })
 if(key==='idle'){
   const t=performance.now()
   await hit('#pause')
   await wait(()=>+document.getElementById('scrub').value>=30,undefined,120000)
   await pause()
   s.runMs=Math.round(performance.now()-t)
   s.stamps=await observed.evaluate(({o,samples})=>{o.disconnect();return samples})
   await observed.dispose()
   const last=await tick()
   if(last>30){
     await el('#scrub').focus()
     await page.keyboard.press('ArrowLeft')
     await el('#live').waitFor({state:'visible'});await entered(last-1)
     for(let n=last-2;n>=30;n--){await hit('#previous');await entered(n)}
   }
   await shot('continuous-30')
   const end=await inspect('continuous-end')
   check(end.row.tick===30&&end.row.commands.length===0&&end.m.bars.join('/')==='32/0/0'&&end.m.bonds===32,'连续运行第 30 步无按压、激活和分离')
   s.run={last,frames:s.stamps.length-1,ms:s.runMs,longestMs:Math.max(...s.stamps.slice(1).map((p,i)=>p.t-s.stamps[i].t))}
   console.log(key,s.run)
   return
 }
 const button=await el('#fire').boundingBox()
 const x=button.x+button.width/2,y=button.y+button.height/2
 const press=async on=>{
   if(key==='space') await page.keyboard[on?'down':'up']('Space')
   else if(touch)await cd.send('Input.dispatchTouchEvent',{type:on?'touchStart':'touchEnd',touchPoints:on?[{x,y}]:[]})
   else if(on){await page.mouse.move(x,y);await page.mouse.down()}
   else await page.mouse.up()
 }
 const started=performance.now()
 await press(true)
 try{
   await wait(()=>+document.getElementById('scrub').value>0,undefined,30000)
   s.firstStepMs=Math.round(performance.now()-started)
   await wait(()=>+document.getElementById('activations').textContent>0||+document.getElementById('scrub').value>=60,undefined,120000)
   s.firstState=await state('first-signal')
 } finally{await press(false)}
 await pause()
 s.pressPauseMs=Math.round(performance.now()-started)
 await shot('signal')
 const releaseAt=await tick()
 await step()
 const first=await inspect('after-key')
 const cmd=first.row.commands.filter(e=>e.cmd.type==='control')
 check(cmd.length===2&&cmd[0].tick===0&&cmd[0].cmd.on&&!cmd[1].cmd.on&&cmd[1].cmd.key===cmd[0].cmd.key,'第 0 步按下且同一输入源释放')
 const before=await tick()
 for(let i=0;i<6;i++)await step()
 await shot('after')
 const end=await inspect('post-release',true)
 const pair=load(end.row).save.design.stores.find(r=>r.id===end.m.active[0]?.id)
 if(pair){
   const range=f=>{const pos=id=>f.parts.find(p=>p.id===id).p,a=pos(pair.a),b=pos(pair.b);return Math.hypot(...a.map((n,i)=>n-b[i]))}
   s.observed={pair:pair.id,link:pair.link,initial:before,from:range(first.f),to:range(end.f),active:end.m.active.length,
     released:!end.f.links.includes(pair.link),remaining:end.f.energy.remaining,releaseAt}
   check(end.m.active.length===1&&end.m.active[0].spent>0,'储能只发生一次正消耗')
   check(s.observed.released,'激活单元实际解除连接')
 }else check(false,'已激活单元')
 s.stamps=await observed.evaluate(({o,samples})=>{o.disconnect();return samples})
 await observed.dispose()
 await hit('#record');await shot('events')
 s.events=await el('#body [data-tick]').evaluateAll(elements=>elements.map(e=>({text:e.innerText,tick:+e.dataset.tick})))
 console.log(key,s.firstStepMs,s.pressPauseMs,s.events.slice(-6),s.observed)
 await hit('#close')
 save()
 if(process.argv.includes('--slots')){
   const saveNow=async()=>{
     const n=await tick()
     await hit('#save')
     await wait(n=>document.getElementById('notice').textContent==='已保存第 '+n+' 步',n)
   }
   const change=async id=>{
     await hit('#library');await shot('to-'+id)
     await hit('#body [data-opt="'+id+'"]')
     await wait(other=>document.getElementById('model').textContent.includes('第二存档')===other,id==='slotB')
     await settled()
   }
   await saveNow()
   await change('slotB')
   await state('second-model')
   check((await counts()).join('/')==='32/0/0','进入第二测试槽时没有用量串入')
   await step()
   await saveNow()
   const second=await inspect('second')
   await change('C049')
   s.returned=await state('back-to-first')
   await shot('before-load')
   await restore(end.row.tick)
   const re=await inspect('first-loaded')
   check(re.row.checkpoint===end.row.checkpoint&&re.m.bars.join('/')==='31/1/1','切换型号后读取原记录可恢复首发用量')
   await shot('after-load')
   await change('slotB');await restore(second.row.tick)
   const again=await inspect('second-loaded')
   check(again.row.checkpoint===second.row.checkpoint,'第二测试槽记录未被首发记录覆盖')
   await importFile(end.row.file,end.row.tick)
   const cross=await inspect('returned-cross')
   check(cross.row.checkpoint===end.row.checkpoint&&cross.row.model==='C049','从另一槽导入已用记录恢复原有状态')
   return
 }
 if(!process.argv.includes('--replay'))return
 const active=s.events.find(e=>e.text.includes('激活')&&!e.text.includes('未激活'))
 if(!active)return check(false,'回看有真实激活事件')
 const atRecord=async()=>{
   await hit('#record')
   await el('#body [data-tick]').filter({hasText:'激活'}).first().click({trial:true})
   await el('#body [data-tick]').filter({hasText:'激活'}).first()[touch?'tap':'click']()
   await el('#live').waitFor({state:'visible'})
   await entered(active.tick)
 }
 await hit('#library');await hit('#body [data-opt="C049"]')
 await select('A2');await leave()
 await hit('#xray');await hit('#view');await hit('[data-opt="front"]')
 check((await counts()).join('/')==='31/1/1'&&await tick()===end.row.tick,'换选部件、枪库与视角后仍为单次消耗')
 await shot('used-front')
 await hit('#xray');await hit('#view');await hit('[data-opt="home"]')
 await atRecord()
 await shot('event')
 const activation=await inspect('activation')
 const n=active.tick
 check(activation.f.links.includes(pair.link)&&activation.m.active[0].status==='active','激活帧尚未解除连接')
 await hit('#previous');await entered(n-1)
 const pre=await inspect('before-activation')
 check(pre.m.bars.join('/')==='32/0/0'&&pre.m.bonds===32,'上一步尚未激活')
 await hit('#next');await entered(n)
 await hit('#next');await entered(n+1)
 await shot('separation')
 const separated=await inspect('separation')
 check(separated.m.bonds===31&&separated.m.delta.some(c=>c.type==='fracture'&&c.id===pair.link),'下一步确有接缝断开事件')
 await hit('#save')
 await wait(n=>document.getElementById('notice').textContent.includes('已保存第 '+n+' 步'),n+1)
 await hit('#live');await entered(end.row.tick)
 await hit('#record');await hit('#pin')
 await wait(()=>document.getElementById('notice').textContent.includes('已保留'))
 await restore(n+1)
 const restored=await inspect('restored')
 check(restored.row.checkpoint===separated.row.checkpoint,'临近分离帧的本地存档按原状态恢复')
 await step()
 const after=await inspect('first-restored')
 check(!after.f.pressed.some(([id,inputs])=>inputs.length)&&after.m.active.length===1,'恢复后释放上一轮按压且不再次激活')
 if(after.row.tick===first.row.tick)check(after.row.checkpoint===first.row.checkpoint,'相同松开时刻的直接下一步与重载下一步相同')
 await hit('#record');await hit('#original');await entered(end.row.tick);await settled()
 const original=await inspect('original')
 check(end.row.checkpoint===original.row.checkpoint,'完整恢复已保留的记录')
 await hit('#reset');await entered(0);await settled()
 await importFile(end.row.file,end.row.tick)
 const imported=await inspect('imported')
 check(imported.row.checkpoint===end.row.checkpoint&&imported.m.bars.join('/')==='31/1/1','完整文件导入保留存量与记录状态')
 await atRecord()
 await hit('#branch')
 await el('#live').waitFor({state:'hidden',timeout:22000});await settled()
 check(await tick()===n,'从激活帧继续')
 await step()
 const branched=await inspect('branch')
 check(!branched.f.pressed.some(([id,inputs])=>inputs.length)&&branched.m.active.length===1&&branched.m.bonds===31,'分支松开旧输入，接缝仅断开一次')
 await shot('branch')
 save()
}
