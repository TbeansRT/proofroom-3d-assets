const fs=require('fs'),assert=require('assert/strict'),crypto=require('node:crypto')
module.exports=async({page,key,cd,touch,out,s,hit,txt,wait,shot,tick,entered,settled,layout,step,pause,state,restore,exportFile,el,check,save,select,leave})=>{
  const hash=b=>crypto.createHash('sha256').update(b).digest('hex')
  const change=async id=>{
    await hit('#library');await hit('[data-opt="'+id+'"]')
    await wait(b=>document.getElementById('model').textContent.includes('第二存档')===b,id==='slotB',90000)
    await settled();await page.waitForTimeout(190)
  }
  const pickView=async value=>{await hit('#view');await hit('[data-opt="'+value+'"]')}
  const screen=async (name)=>{
    await el('#notice').waitFor({state:'hidden'})
    await page.waitForTimeout(250)
    const c=await el('#scene').boundingBox()
    const marker=await page.evaluate(()=>{const m=document.querySelector('canvas.supports');return m&&!m.hidden&&m.toDataURL()})
    if(marker)(s.projections??={})[name]=hash(marker)
    if(process.argv.includes('--diagnose')){
      const data=await page.evaluate(()=>[projectionCheck(),projectionCheck(),projectionCheck()])
      const {pixels,...observed}=data[0]
      fs.writeFileSync(out(key+'-'+name+'-state.json'),JSON.stringify(observed))
      ;(s.observed??={})[name]={state:hash(JSON.stringify(observed)),frames:data.map(d=>hash(d.pixels))}
    }
    const shot=await page.screenshot({clip:{x:c.x,y:c.y+Math.round(c.height*.28),width:c.width,height:Math.floor(c.height*.36)}})
    fs.writeFileSync(out(key+'-'+name+'.png'),shot)
    return hash(shot)
  }
  const slots=()=>page.evaluate(()=>Object.fromEntries(Object.keys(localStorage).map(k=>[k,localStorage.getItem(k)])))
  const read=async name=>{const r=await exportFile(name,false);return {r,f:JSON.parse(fs.readFileSync(out(r.file)))}}
  const press=async()=>{
    if(!touch)await page.keyboard.down('Space')
    else{
      const a=await el('#fire').boundingBox()
      await cd.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:a.x+a.width/2,y:a.y+a.height/2}]})
    }
    await wait(()=>+document.getElementById('activations').textContent>0)
    if(touch)await cd.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    else await page.keyboard.up('Space')
    await pause()
  }
  await hit('#save')
  await wait(()=>document.getElementById('notice').textContent.includes('已保存第 0 步'))
  const disk=await slots()
  check(Object.keys(disk).length===1,'独立手动保存零步')
  await press();await step()
  await select('B8');await leave();await pickView('front')
  if(!touch){
    const c=await el('#scene').boundingBox()
    await page.mouse.move(c.x+c.width*.62,c.y+c.height*.23)
    await page.mouse.down();await page.mouse.move(c.x+c.width*.71,c.y+c.height*.28,{steps:6});await page.mouse.up()
    await page.mouse.wheel(0,-88)
  }
  await hit('#xray')
  const a=await read('first-before')
  check(a.r.tick>=7&&a.r.active===1,'原款已消耗一份')
  await hit('#record');await hit('#pin')
  await wait(()=>document.getElementById('notice').textContent.includes('已保留'))
  const h=s.sceneHashes={a:await screen('first-before')}
  await change('slotB')
  check(await tick()===0&&(await txt('#used'))==='0','新款独立开局')
  await pickView('top')
  await hit('#record');await hit('[data-pad="0"]');await entered(1);await hit('#close')
  const b=await read('second-before')
  check(!b.f.links.includes('pad-1'),'第二款松开一个支承')
  h.b=await screen('second-before')
  await change('C049')
  const a2=await read('first-after')
  check(a2.r.tick===a.r.tick&&a2.r.selected===a.r.selected&&a2.r.active===1&&a2.r.checkpoint===a.r.checkpoint,'切回原款保留进度、选择和试射状态')
  h.a2=await screen('first-after')
  if(process.argv.includes('--compare')){
    await hit('#xray');await hit('#xray')
    h.a3=await screen('first-redraw')
    save()
  }
  check(h.a===h.a2,'原款视角与构图逐像素一致')
  check((await el('#xray').getAttribute('aria-pressed'))==='true','原款透视状态恢复')
  if(a2.r.tick!==a.r.tick)return
  await hit('#record')
  check(await el('#original').isVisible(),'对照保留')
  await el('[data-tick]').filter({hasText:'激活'}).first()[touch?'tap':'click']()
  await entered(6)
  await change('slotB')
  const b2=await read('second-after')
  h.b2=await screen('second-after')
  check(h.b===h.b2&&b2.r.checkpoint===b.r.checkpoint,'第二款保持视角与拆装')
  await change('C049')
  check(await tick()===6&&await el('#live').isVisible(),'原款保留历史帧')
  await hit('#live');await entered(a.r.tick)
  check((await read('live')).r.checkpoint===a.r.checkpoint,'回看后仍可返回原终点')
  assert.deepEqual(await slots(),disk)
  check(true,'自动切换未覆盖任何手动存档')
  await restore(0)
  check((await txt('#used'))==='0','手动读取仍恢复显式保存的零步')
  await change('slotB');await page.reload();await settled();await change('slotB')
  check(await tick()===0,'页面刷新不恢复未保存现场')
  await layout('switch-end');save()
}
