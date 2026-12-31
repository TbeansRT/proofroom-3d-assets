import {resolveShapes} from '../blueprint.mjs'
import {createView} from './view.mjs'
import {mount} from './panel.mjs'
import {saveLocal,loadLocal,exportRecord,importRecord} from './session.mjs'
import {shapeOf} from '../surface.mjs'

const catalog=JSON.parse(document.getElementById('catalog').textContent)
const workerUrl=URL.createObjectURL(new Blob([document.getElementById('physics').textContent],{type:'text/javascript'}))
let worker,design,scene,opening,shown,busy=true,blocked=null,preview=false,loading=0
const viewpoints=new Map()
const defaultFlags=()=>({supports:false,isolate:false,xray:false,view:'home',highlight:false})
let flags=defaultFlags()
const send=(type,data={})=>worker?.postMessage({type,...data})
function command(command,start=true){
  if(busy||shown?.historical)return
  send('command',{command,start})
}
function message(text){busy=!!text;panel.busy(text)}
function report(error){
  if(opening){
    for(const {geometry} of opening.bodies.values())geometry.dispose()
    opening=null
  }
  message(false)
  panel.notify(error.message||String(error))
}
function release(){
  panel.release()
  view.release()
  send('release')
}
function restore(type,entry){
  if(!worker||!design)return open(entry?.id??design?.id??catalog[0].id,entry).catch(report)
  release()
  message('正在恢复试验')
  send(type,{entry})
}
function drag(id,mode){command({type:'pull',id,mode})}
function render(m){
  if(!m)return
  const {frame:f,selected,info,historical,detail,detached}=m
  if(f.tool)blocked=null
  if(!historical&&shown?.frame.tick!==f.tick){
    for(const c of f.changes){
      if(c.type==='tool'){
        blocked=c.result==='blocked'?c.id:null
        const other=c.lastContact&&(c.lastContact.a===c.id?c.lastContact.b:c.lastContact.a)
        panel.notify(c.id+({separated:' 已离位',fitted:' 已装回',stop:' 已停止牵引',blocked:' 牵引受阻'+(other?'，接触 '+other:'')}[c.result]||''))
      }
      if(c.type==='activate')panel.notify('虚拟弹已激活')
    }
  }
  shown=m
  const stores=f.stores,trial=[]
  const speed=id=>Math.hypot(...f.parts.find(p=>p.id===id).v)
  for(const [i,s] of stores.entries()){
    const spec=design.stores[i],separated=!!spec.link&&!f.links.includes(spec.link)
    if(s.status!=='ready'||separated)trial.push({...s,label:spec.name,separated,
      caseSpeed:speed(spec.a),tipSpeed:speed(spec.b)})
  }
  const stock=stores.length-trial.length
  const activated=stores.reduce((sum,s)=>sum+s.releases,0)
  const status=historical?'回看记录':f.tool?f.tool.mode==='fit'?'正在装回':'正在取下':m.playing?'运行中':'已暂停'
  panel.paint({...flags,...info,selected,detached,held:f.held,tick:f.tick,dt:m.dt,playing:m.playing,speed:m.speed,wear:f.wear,
    historical,pulling:f.tool?.id,blocked:historical?null:blocked,status,detail,hasOriginal:m.hasOriginal,
    fixture:!!design.fixture?.relay,relay:f.relay??null,trial,
    pads:(design.fixture?.pads??[]).map(id=>({id,connected:f.links.includes(id),
      broken:!!f.seams.find(([k])=>k===id)?.[1]?.broken})),
    capacity:stores.length||null,stock:stores.length?stock:null,used:stores.length?stores.length-stock:null,
    activations:stores.length?activated:null,impulse:detail?.impulse,speedMS:detail?.speed})
  view.paint(f,{...flags,selected,detached})
  if(!preview){
    preview=true
    panel.setThumb(design.id,view.thumb())
  }
}
function toggle(k,on){
  flags[k]=on
  render(shown)
}
const actions={
  pad:cmd=>command(cmd,false),
  interactive:()=>!busy&&!shown?.historical,
  choose:id=>{if(!worker||id!==design?.id)open(id).catch(report)},
  select:id=>{flags.highlight=true;send('select',{id})},
  focus:id=>view.focus(id),view:mode=>{view.view(mode);toggle('view',mode)},
  supports:on=>toggle('supports',on),
  xray:on=>toggle('xray',on),isolate:on=>toggle('isolate',on),
  command:cmd=>command(cmd,cmd.type==='grab'),
  remove:id=>drag(id,'remove'),fit:id=>drag(id,'fit'),stop:()=>drag(shown.frame.tool.id,'stop'),
  fire:(on,key)=>{
    if(design?.controls?.length)command({type:'control',id:design.controls[0].id,key,on},on)
  },
  hold:on=>command({type:'hold',on}),wear:on=>command({type:'wear',on},false),
  reset:()=>restore('reset'),play:on=>send('play',{on}),step:()=>send('step'),
  speed:value=>send('speed',{value}),seek:value=>{release();send('seek',{value})},
  branch:()=>restore('branch'),pin:()=>send('pin'),original:()=>restore('original'),
  previous:()=>send('previous'),next:()=>send('next'),live:()=>send('live'),
  save:()=>send('capture'),exportFile:()=>send('capture',{full:true}),
  load:()=>{try{restore('restore',loadLocal(design?.id??catalog[0].id))}catch(e){report(e)}},
  async importFile(file){
    try{
      const entry=await importRecord(file)
      if(entry.id===design?.id)restore('restore',entry)
      else await open(entry.id,entry)
    }catch(e){report(e)}
  }
}
const panel=mount(actions)
const view=createView(document.getElementById('scene'),actions)
panel.setCatalog(catalog.map(({id,name,count})=>({id,name,count})))
function received({data:m}){
  try{
    switch(m.type){
      case 'error':return report(m)
      case 'progress':return message('正在重放第 '+m.tick+' 步，共 '+m.total+' 步')
      case 'ready':
        if(opening)install(m.resumed)
        else blocked=null
        shown=null
        return message(false)
      case 'frame':return render(m)
      case 'note':return panel.notify(m.message)
      case 'record':
        if(m.full)exportRecord(m.entry)
        else {saveLocal(m.entry);if(m.cacheId)send('saved',{cacheId:m.cacheId});panel.notify('已保存第 '+m.entry.save.tick+' 步')}
    }
  }catch(e){report(e)}
}
async function open(id,entry){
  const spec=catalog.find(m=>m.id===id)
  if(!spec||entry&&entry.hash!==spec.hash)throw Error('当前工作台没有这份蓝图，请用对应的版本打开')
  const number=++loading
  release()
  send('play',{on:false})
  message('正在装入 '+spec.name)
  const bytes=Uint8Array.from(atob(spec.data),s=>s.charCodeAt(0))
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  const next=await new Response(stream).json()
  if(number!==loading)return
  resolveShapes(next)
  const cache=new Map()
  const bodies=new Map(next.parts.map(spec=>{
    const {geometry}=shapeOf(spec,cache)
    return [spec.id,{spec,geometry,material:next.materials[spec.material]}]
  }))
  if(!worker){
    worker=new Worker(workerUrl)
    worker.onerror=e=>{
      e.preventDefault()
      worker.terminate()
      worker=null
      report(Error('物理线程已中断，请重开或读取存档'))
    }
    worker.onmessage=received
  }
  opening={design:next,bodies}
  send('open',{design:next,hash:spec.hash,entry})
}
function install(resumed){
  if(scene){
    viewpoints.set(design.id,{camera:view.cameraState(),flags,blocked})
    for(const {geometry} of scene.bodies.values())geometry.dispose()
  }
  scene=opening
  opening=null
  design=scene.design
  const saved=resumed?viewpoints.get(design.id):null
  viewpoints.delete(design.id)
  flags=saved?.flags??defaultFlags()
  blocked=saved?.blocked??null
  preview=false
  shown=null
  panel.setDesign({id:design.id,name:design.name,fire:!!design.controls?.length,hold:!!design.fixture,parts:design.parts.filter(p=>p.mount).map(p=>({
    id:p.id,name:p.name,kind:p.mount.kind,mount:p.mount,source:p.mount.source,mass:p.mass}))})
  view.setLab(scene,saved?.camera)
}
window.addEventListener('blur',release)
document.addEventListener('visibilitychange',()=>{if(document.hidden){release();send('play',{on:false})}})
open(catalog[0].id).catch(report)
