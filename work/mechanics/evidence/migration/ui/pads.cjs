const fs = require('node:fs')
module.exports=async({page,key,out,s,hit,txt,wait,shot,tick,entered,settled,layout,step,restore,exportFile,el,check,save})=>{
  const pads=()=>page.locator('[data-pad]').allInnerTexts()
  const first='[data-pad="0"]'
  const read=async name=>{
    const m=await exportFile(name)
    const entry=JSON.parse(fs.readFileSync(out(m.file)))
    return {ids:entry.save.design.fixture.pads,frame:entry.save.checkpoint,log:entry.save.log}
  }
  const overlay=async()=>page.evaluate(()=>{
    const el=document.querySelector('canvas.supports'),src=document.querySelector('#scene')
    if(!el)return {}
    if(el.hidden)return {hidden:true}
    const n=el.getContext('2d').getImageData(0,0,el.width,el.height).data
    let amber=0,teal=0
    for(let i=0;i<n.length;i+=4)if(n[i+3]===255){
      if(n[i]===8&&n[i+1]===103&&n[i+2]===95)teal++
      if(n[i]===173&&n[i+1]===83&&n[i+2]===23)amber++
    }
    return {same:el.width===src.width&&el.height===src.height,pointer:getComputedStyle(el).pointerEvents,teal,amber}
  })
  const before=await read('pads-start')
  s.padStats={ids:before.ids,home:await overlay()}
  const r=s.padStats
  check(r.home.hidden,'普通视图不遮挡主体')
  await hit('#xray')
  check((await overlay()).teal>0,'透视显示支承标记')
  await shot('pads-xray')
  await hit('#xray')
  check((await overlay()).hidden,'退出透视自动收起')
  await hit('#record');await hit('#viewSupports')
  r.start=await overlay()
  check(!r.start.hidden&&!await el('#dialog').isVisible(),'从夹具卡定位实际支承')
  check(r.start.same&&r.start.pointer==='none'&&r.start.teal>0&&!r.start.amber,'支承标记与场景同尺寸且不截获输入')
  await hit('#record');r.initial=await pads();await shot('pads-initial')
  check(r.initial.length===r.ids.length && r.initial.every(q=>q.includes('已接通')),'所有支承起始状态')
  await hit(first);await entered(1);await page.waitForTimeout(110)
  r.released=await pads()
  await shot('pads-released')
  check(r.released[0].includes('已松开')&&r.released.slice(1).every(q=>q.includes('已接通')),'单独松开，其他支承保持')
  await hit('#close')
  r.detached=await overlay()
  check(r.detached.amber>0,'松开时标记变色')
  await shot('pads-world')
  const mid=await read('pads-detached')
  check(!mid.frame.links.includes(r.ids[0])&&mid.log.length===1&&mid.log[0].cmd.id===r.ids[0]&&mid.log[0].cmd.type==='detach','第 1 步确实移除指定连接')
  await hit('#record');await hit(first);await entered(2);await page.waitForTimeout(110)
  r.rejoin=await pads()
  await shot('pads-rejoin');await hit('#close')
  const after=await read('pads-rejoined')
  const joined=after.frame.links.includes(r.ids[0])
  r.joined=joined;r.changes=after.frame.changes
  check(after.log.length===2&&after.log[1].cmd.id===r.ids[0]&&after.log[1].cmd.type==='attach','接回只提交一次实际装夹请求')
  check(r.rejoin[0].includes(joined?'已接通':'两端未对准')&&after.frame.changes.some(c=>c.id===r.ids[0]&&c.type===(joined?'attach':'misaligned')),'真实接点结果与界面逐帧吻合')
  check(await tick()===2,'两次动作后保持暂停')
  await hit('#save');await page.waitForTimeout(150)
  await hit('#record');await hit('[data-tick="1"]');await entered(1)
  await hit('#record');await shot('pads-review')
  check(await el(first).isDisabled()&&(await txt(first)).includes('已松开'),'事件回看时夹具状态只读')
  await hit('#close');await hit('#live');await entered(2)
  await page.reload();await settled();await restore(2)
  await hit('#record');r.loaded=await pads()
  check(JSON.stringify(r.loaded)===JSON.stringify(r.rejoin),'重载恢复支承状态和失配提示')
  await hit('#close')
  const loaded=await read('pads-loaded')
  check(JSON.stringify(loaded.frame)===JSON.stringify(after.frame),'本地重载真实检查帧完全一致')
  await hit('#view');await hit('[data-opt="supports"]')
  check((await overlay()).teal>0,'视角工具显式查看支承')
  await hit('#view');await hit('[data-opt="supports"]')
  check((await overlay()).hidden,'可收起普通视图标记')
  await layout('afterPads')
  save()
}
