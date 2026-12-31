import {createLab,restoreLab} from './engine.mjs'
import {rigs} from './rigs.mjs'
import {aperture} from './benches.mjs'
import {viewport} from './viewport.mjs'
import {icon,paintIcons} from './icons.mjs'
import {$,esc,fmt,badge,key,notify,clearNotice,modal,choose,download,names,rows,plot,stepBudgetMs} from './ui.mjs'
import {editor} from './editor.mjs'
import {sub,norm} from './math.mjs'

import {energyRigs} from './rigs/energy.mjs'
import {materialRigs} from './rigs/materials.mjs'
import {readings,states} from './report.mjs'
import {anomaly,fork} from './record.mjs'

const examples=[...rigs,aperture(),...materialRigs,...energyRigs]
let baseline,first,archived,milestones=[]
let lab,view,edit,selected,scene=examples.indexOf(energyRigs[0]),playing=false,history=[],cursor=null,needsView=true,trace=false
let last=0,debt=0,shown=0,version=0,panelKey='',loading=false,controls=new Map()
const newLab=async (design,save=null,focus)=>{
  if(lab)play(false)
  let restored=[],issue,events=[]
  const candidate=save?await restoreLab(save,{
    observe(l){
      const f=l.snapshot(),event=anomaly(f,l.world.integrationParameters.normalizedAllowedLinearError)
      if(event&&!issue)issue={before:restored.at(-1)??f,now:f,event}
      keepEvents(events,restored,f)
      restored.push(f)
      if(restored.length>2880)restored.shift()
    },
    yieldToUI(tick,total){
      if(total<240)return
      $('boot').textContent='正在复算第 '+tick+' 步，共 '+total+' 步'
      $('boot').hidden=false
      return new Promise(resolve=>setTimeout(resolve,0))
    }
  }):await createLab(design)
  clearNotice()
  view.releaseAll();controls.clear()
  view.install(candidate)
  lab?.dispose();lab=candidate
  const index=examples.findIndex(d=>d.id===lab.design.id)
  if(index!==-1)scene=index
  version++
  history=restored;first=issue;milestones=events;cursor=null;archived=null;debt=0
  $('sceneTitle').textContent=lab.design.name||'我的装置'
  $('picker').title=$('sceneTitle').textContent
  $('count').textContent=lab.bodies.size
  $('rate').textContent=Math.round(1/lab.dt)+' Hz'
  $('prev').disabled=$('next').disabled=false
  setActions()
  select(focus??lab.design.selected??lab.design.parts[0].id)
  if(!save)remember()
  update()
}
async function install(design,save,focus){
  if(loading)return
  loading=true
  try{
    edit?.stop()
    await newLab(design,save,focus)
    $('boot').hidden=true
    if(save)clearForces()
  }catch(error){
    if(lab){$('boot').hidden=true;notify(error.message)}
    else{$('boot').textContent=error.message;console.error(error)}
  }finally{loading=false}
}
function change(i){
  scene=(i+examples.length)%examples.length
  install(examples[scene])
}
function select(id){
  if(!lab.bodies.has(id))id=lab.design.parts[0].id
  selected=id;view.mark(id)
  panelKey='';shown=0;needsView=true
}
function play(on=true){
  if(on&&cursor!==null){cursor=null;panelKey='';needsView=true}
  playing=on;last=performance.now()
  $('play').innerHTML=icon(on?'pause':'play')+(on?'暂停':'运行')
  $('quality').textContent=on?'运行中':cursor===null?'已暂停':'回看中'
  if(!on){debt=0;needsView=true;shown=0}
}
function command(o,run=true){
  if(!lab||loading)return
  if(cursor!==null){cursor=null;needsView=true;panelKey=''}
  lab.command(o)
  if(run&&!playing)play()
}
function control(c,key,on){
  const id=c.id
  if(on){
    controls.set(key,id)
    command({type:'control',id,key,on:true})
  }else{
    if(!controls.has(key))return
    controls.delete(key)
    command({type:'control',id,key,on:false},false)
  }
  for(const b of $('actionDock').children)b.classList.toggle('pressed',[...controls.values()].includes(b.dataset.id))
}
function clearForces(){
  if(!lab)return
  view.releaseAll()
  for(const [k,id] of controls)control({id},k,false)
  // Pending commands from the view, a saved tick or a previous blur are
  // part of the input state. Release each remaining source exactly once.
  const held=new Set(lab.hands.keys()),down=structuredClone(lab.pressing)
  for(const o of lab.pending){
    if(o.type==='grab')held.add(o.key)
    if(o.type==='letGo')held.delete(o.key)
    if(o.type==='control'){
      if(!down.has(o.id))down.set(o.id,new Set())
      down.get(o.id)[o.on?'add':'delete'](o.key??'default')
    }
  }
  for(const key of held)lab.command({type:'letGo',key})
  for(const [id,keys] of down)for(const key of keys)lab.command({type:'control',id,key,on:false})
}
function setActions(){
  const box=$('actionDock')
  box.replaceChildren()
  lab.design.controls.forEach((c,i)=>{
    const b=document.createElement('button')
    b.dataset.id=c.id;b.textContent=c.name??c.id
    if(!i)b.insertAdjacentHTML('beforeend','<kbd>空格</kbd>')
    b.onpointerdown=e=>{
      if(e.button!==0)return
      e.preventDefault();b.setPointerCapture(e.pointerId)
      control(c,'button'+e.pointerId,true)
    }
    for(const event of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(event,e=>control(c,'button'+e.pointerId,false))
    b.oncontextmenu=e=>e.preventDefault()
    box.append(b)
  })
  for(const s of lab.design.stores){
    if(s.sensor)continue
    const b=document.createElement('button')
    b.textContent=s.name??'释放储能'
    b.onclick=()=>command({type:'activate',id:s.id})
    box.append(b)
  }
}
// A long idle tail must not erase the cause of a one-shot event or the
// two sides of the first anomaly. Save observed frames, never live references.
function keepEvents(list,frames,f){
  if(!f.changes.some(e=>['activate','spent','interrupted','fracture'].includes(e.type)))return
  const previous=frames.at(-1)
  if(previous&&previous!==list.at(-1))list.push(previous)
  list.push(f)
}
function retained(){
  const old=history[0].tick
  if(!(old>0))return history
  const events=new Set(milestones.filter(f=>f.tick<old))
  if(first){
    if(first.before.tick<old)events.add(first.before)
    if(first.now.tick<old)events.add(first.now)
  }
  return events.size?[...[...events].sort((a,b)=>a.tick-b.tick),...history]:history
}
function active(){return cursor===null?history.at(-1):archived?.tick===cursor?archived:retained().find(f=>f.tick===cursor)??history[0]}
function report(){
  play(false)
  const f=active()
  const pin=()=>{baseline={name:lab.design.name??'我的装置',save:lab.save(),frames:retained().slice(),selected}}
  readings(lab,f,selected,first,retained(),baseline,{
    seek(frame){
      clearForces();clearNotice()
      archived=frame;cursor=frame.tick
      $('panel').classList.remove('open')
      update()
    },
    pinTrial(){pin();notify('已保留本次记录，可在另一场试验中查看差值')},
    newBranch(){
      pin()
      install(null,fork(baseline.save,f.tick),selected)
      $('panel').classList.remove('open')
    },
    openOriginal(){install(null,baseline.save,baseline.selected)},
    exportOriginal(){download(baseline.save,baseline.name+'对照记录')}
  })
}
function remember(){
  const f=lab.snapshot()
  if(trace)f.debug=lab.inspect(selected)
  if(!first){
    const event=anomaly(f,lab.world.integrationParameters.normalizedAllowedLinearError)
    if(event)first={before:history.at(-1)??f,now:f,event}
  }
  keepEvents(milestones,history,f)
  history.push(f)
  if(history.length>2880)history.shift()
  if(f.changes.some(c=>c.type==='misaligned'))notify('锚点或轴尚未对齐，零件仍可移动')
  for(const c of f.changes){
    if(c.type==='fracture'){
      const link=lab.linkById.get(c.id)
      notify(link.tear?'接面已分离，两件仍可单独拖动':(link.name??c.id)+'已断开，碎片仍在工作台上')
    }
    if(c.type==='broken')notify('该接缝已断裂，不能复用原接头')
    if(c.type==='yield')notify('接头出现永久变形')
    if(c.type==='spent')notify('本次传出 '+fmt(c.spent)+' J，剩余 '+fmt(c.remaining)+' J')
    if(c.type==='interrupted')notify('传能中断，余额已保留')
    if(c.type==='unused')notify('该单元未提供新的能量')
  }
  needsView=true
}
function advance(){
  lab.step()
  remember()
}
function update(){
  panelKey=''
  play(false);needsView=true
  refresh(active())
}
function refresh(f){
  const body=lab.part(selected),s=f.parts.find(p=>p.id===selected)
  const spec=body.spec,mat=body.material
  $('wear').checked=f.wear
  $('now').textContent=f.time.toFixed(3)+' s'
  const scrub=$('time')
  scrub.min=cursor!==null&&cursor<history[0].tick?retained()[0].tick:history[0].tick;scrub.max=history.at(-1).tick
  scrub.value=f.tick
  $('live').textContent=cursor===null?'当前':'返回'
  $('live').classList.toggle('active',cursor!==null)
  const marker=JSON.stringify([version,selected,f.links,cursor!==null])
  if(panelKey!==marker){
    panelKey=marker
    $('partName').textContent=spec.name??spec.id
    $('swatch').style.background=badge(spec.color??mat.color)
    $('desc').textContent=lab.design.note??spec.source??'可直接抓住零件进行试验。'
    $('props').innerHTML=rows([['质量',fmt(s.mass)+' kg'],['密度',fmt(body.density,1)+' kg/m³'],['摩擦系数',fmt(mat.friction,2)],['回复系数',fmt(mat.restitution,2)]])
    const links=lab.design.links.filter(l=>l.a===selected||l.b===selected)
    $('linkCount').textContent=spec.fixed?'台架支承':links.length?links.filter(l=>f.links.includes(l.id)).length+' / '+links.length:'自由刚体'
    $('joints').innerHTML=links.map(l=>{
      const other=lab.part(l.a===selected?l.b:l.a).spec
      const joined=f.links.includes(l.id)
      return '<div class="joint" title="'+esc(l.source)+'"><i>'+icon(joined?'link':'loose')+'</i><span>'+esc(l.name??other.name??other.id)+'<small>'+(l.tear?'弹性接面':names[l.type])+'　'+esc(other.name??other.id)+'</small></span><button data-link="'+esc(l.id)+'">'+(joined?'解除':'接合')+'</button></div>'
    }).join('')
    $('joints').querySelectorAll('button').forEach(b=>b.onclick=()=>{
      if(cursor!==null){notify('请先返回当前时刻或从这一帧继续');return}
      const id=b.dataset.link
      command({type:lab.linked(id)?'detach':'attach',id},false)
      if(!playing){advance();refresh(active())}
    })
  }
  const touching=f.contacts.filter(c=>c.a===selected||c.b===selected)
  const load=touching.reduce((sum,c)=>sum+c.normalImpulse,0)
  const speed=norm(s.v),spin=norm(s.w)
  $('values').innerHTML=rows([['速度',fmt(speed)+' m/s'],['角速度',fmt(spin)+' rad/s'],['动能',fmt(s.kinetic)+' J'],['接触冲量',fmt(load)+' N s']],'b')
  $('detail').hidden=!trace
  if(trace){
    const a=cursor===null?lab.inspect(selected):f.debug?.id===selected?f.debug:null
    const ref=a?.reference?lab.part(a.reference).spec:null
    $('detail').innerHTML=(a?'<b>'+a.dof+' 个相对自由度</b>　'+(ref?'相对'+esc(ref.name??ref.id):'相对世界')+'<div class="six">'+a.axes.map((v,i)=>'<span class="'+(v==='约束'?'locked':v==='自由'?'':'load')+'">'+['Tx','Ty','Tz','Rx','Ry','Rz'][i]+' '+v+'</span>').join('')+'</div>':'本帧未采集该件的约束明细<br>')+'质心位移 '+fmt(norm(sub(s.com,body.start)))+' m<br>最大干涉 '+fmt(Math.max(0,...touching.map(c=>c.penetration)),5)+' m'
  }
  $('contact').textContent=touching.length?'接触 '+[...new Set(touching.map(c=>lab.part(c.a===selected?c.b:c.a).spec.name??'实物'))].join('、'):''
  $('work').hidden=!f.energy
  if(f.energy){
    const values=[['总动能',fmt(f.energy.kinetic)+' J'],['未解释残差',fmt(f.energy.residual,4)+' J']]
    if(f.stores?.length)values.unshift(['剩余储能',fmt(f.energy.remaining)+' J'])
    $('balance').innerHTML='<dl>'+rows(values)+'</dl>'
  }
  $('surfaceReadout').textContent=s.surface.wear||s.surface.heat?'当前摩擦系数 '+fmt(s.surface.friction,4)+'，磨损量 '+fmt(s.surface.wear,5)+'，累计发热 '+fmt(s.surface.heat,4)+' J':''
  $('storeReadout').textContent=f.stores?.map(v=>states[v.status]+'，余 '+fmt(v.remaining)+' J').join('。')??''
  $('storeReadout').hidden=!f.stores?.length
  $('reportTop').textContent=first?.now.tick<=f.tick?'查看事件':'试验记录'
  plot(history.filter(item=>item.tick<=f.tick).slice(-720),selected)
}
function loop(now){
  if(lab){
    let rerender=false
    if(playing&&!document.hidden){
      debt+=(now-last)*.001*Number($('speed').value)
      const limit=performance.now()+stepBudgetMs(now-last)
      while(debt>=lab.dt&&performance.now()<limit){
        advance()
        debt-=lab.dt
      }
      $('quality').textContent=debt>lab.dt*3?'落后 '+debt.toFixed(2)+' s':'运行中'
      rerender=true
    }
    last=now
    if(needsView||view.dirty||rerender){
      const f=active()
      if(!playing||now-shown>60){refresh(f);shown=now}
      view.render(lab,f,trace,needsView)
      edit.preview()
      needsView=false
    }
  }
  requestAnimationFrame(loop)
}
function pick(k,found,xy){
  if(!lab)return false
  if(edit.mode){edit.point(xy,found);return false}
  if(!found)return
  select(found.id)
  if(found.fixed||cursor!==null)return false
  command({type:'grab',key:k,id:found.id,point:found.point,target:found.world})
  return true
}
function openPartList(){
  const options=[...lab.bodies.values()].map(e=>({title:e.spec.name??e.spec.id,info:e.spec.fixed?'台架':fmt(e.body.mass())+' kg',active:selected===e.spec.id,color:e.spec.color??e.material.color}))
  choose('选择零件',options,i=>select(lab.design.parts[i].id))
}
function bind(){
  $('storeReadout').onclick=$('reportTop').onclick=$('report').onclick=report
  $('prev').onclick=()=>change(scene-1)
  $('next').onclick=()=>change(scene+1)
  $('picker').onclick=()=>choose('选择试验装置',examples.map(d=>({title:d.name,note:d.note,active:d.id===lab.design.id,info:d.parts.length+' 件'})),change)
  $('play').onclick=()=>play(!playing)
  $('step').onclick=()=>{
    if(cursor!==null&&cursor<lab.tick){
      clearNotice()
      cursor=retained().find(f=>f.tick>cursor)?.tick??lab.tick
      needsView=true;shown=0;return
    }
    play(false);cursor=null;advance()
  }
  $('reset').onclick=()=>install(lab.design,null,selected)
  for(const m of ['front','top','angle','home'])$(m).onclick=()=>view.orient(m==='home'?'reset':m)
  $('parts').onclick=$('picked').onclick=openPartList
  $('panelToggle').onclick=()=>$('panel').classList.add('open')
  $('closePanel').onclick=()=>$('panel').classList.remove('open')
  $('time').oninput=()=>{
    clearForces();clearNotice()
    const at=Number($('time').value)
    cursor=at<history[0].tick?retained().find(f=>f.tick>=at).tick:at
    play(false);needsView=true
  }
  $('live').onclick=()=>{clearNotice();cursor=null;needsView=true;play(false)}
  $('debug').onchange=()=>{trace=$('debug').checked;needsView=true;shown=0}
  $('wear').onchange=()=>{
    command({type:'wear',on:$('wear').checked},false)
    if(!playing)advance()
  }
  $('save').onclick=()=>{
    try{
      localStorage.setItem(key,JSON.stringify({data:lab.save(),selected}))
      notify('已保存到此浏览器')
    }catch{download(lab.save(),'试验记录');notify('本机空间不足，已改为导出文件')}
  }
  $('files').onclick=()=>choose('存档与蓝图',[
    {title:'读取本机进度',note:'恢复上一次保存的蓝图与物理状态'},
    {title:'导入文件',note:'从本机选择蓝图或试验记录'},
    {title:'导出蓝图',note:'保存设计起点、材料和连接数据'},
    {title:'导出试验记录',note:'包含输入和当前进度，可以从中重放'}
  ],async i=>{
    if(i===0){
      try{
        const s=JSON.parse(localStorage.getItem(key))
        if(s)await install(null,s.data,s.selected)
        else notify('尚未在此浏览器保存进度')
      }catch(e){notify(e.message)}
    }
    if(i===1)$('file').click()
    if(i===2)download(lab.design,lab.design.name+'蓝图')
    if(i===3)download(lab.save(),lab.design.name+'试验记录')
  })
  $('file').onchange=async e=>{
    const f=e.target.files[0]
    if(!f)return
    try{
      const data=JSON.parse(await f.text())
      if(data.design)await install(null,data)
      else await install(data)
    }catch(e){notify('文件未能载入 '+e.message)}
    $('file').value=''
  }
  $('help').onclick=$('info').onclick=()=>modal('试验说明','<h3>'+esc(lab.design.name)+'</h3><p>'+esc(lab.design.note)+'</p><h3>动手试试</h3><p>按住下方施力按钮，或按空格操作第一项。可以同时抓住正在运动的零件，松开就撤力。在右侧检查连接，点解除后原支承消失。重新对齐后点接合。</p><h3>观察与记录</h3><p>在空白处拖动可旋转，滚轮缩放，中键或按住 Shift 拖动可平移。触屏可双指平移缩放。拖动时间轴回看最近的记录，诊断开关在右侧。</p><h3>设计试验</h3><p>画板时按顺序选取轮廓顶点，打孔时先点圆心再点边缘。新设计从初始蓝图运行。重要进度请先保存或导出。</p>')
  $('modal').querySelector('button').onclick=()=>$('modal').close()
  $('modal').onclick=e=>{if(e.target===$('modal')&&!e.target.contains(document.elementFromPoint(e.clientX,e.clientY)?.parentElement))$('modal').close()}
  document.addEventListener('keydown',e=>{
    if(e.code!=='Space'||!lab||$('modal').open||['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName))return
    e.preventDefault()
    if(!e.repeat&&lab.design.controls[0])control(lab.design.controls[0],'space',true)
    else if(!e.repeat){
      const port=lab.design.stores.find(s=>!s.sensor)
      if(port)command({type:'activate',id:port.id})
    }
  })
  document.addEventListener('keyup',e=>{if(e.code==='Space'&&controls.has('space'))control({id:controls.get('space')},'space',false)})
  window.addEventListener('blur',clearForces)
  document.addEventListener('visibilitychange',()=>{if(document.hidden){clearForces();play(false)}last=performance.now()})
}
async function start(){
  paintIcons()
  view=viewport($('surface'),pick,(k,target)=>command({type:'move',key:k,target},false),k=>command({type:'letGo',key:k},false))
  edit=editor({view,get:()=>({lab,selected}),install,pause:()=>play(false),paint:()=>needsView=true})
  bind()
  if(__DEV__)window.testBench={get lab(){return lab},get view(){return view},get frame(){return active()},get options(){return examples},change,install,select,advance,play}
  await install(examples[scene])
  requestAnimationFrame(loop)
}
start().catch(error=>{$('boot').textContent='浏览器未能启动工作台 '+error.message;console.error(error)})
