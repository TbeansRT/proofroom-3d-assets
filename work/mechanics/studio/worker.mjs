import {createLab,restoreLab} from '../engine.mjs'
import {createTape,releaseInputs,capture,restoreSession} from './session.mjs'
import {prepareCache,commitCache,restoreCache} from './cache.mjs'

// One active world, one owner of input order. The renderer never advances
// the simulation or sends a position of a game body back to this worker.
let lab,tape,design,hash,selected,tick=null,live,speed=1,playing=false,busy=false,timer
import {readFrame} from './readings.mjs'
let last=0,debt=0,lastPost=0,original
const parked=new Map()
const post=(type,data={})=>postMessage({type,...data})
const stop=()=>{clearTimeout(timer);playing=false}
function failure(e){
  stop()
  post('error',{message:e.message,active:!!lab})
}
function draw(){
  const frame=tick===null?live:tape.at(tick)
  const info=tape.info()
  const readings=lab.bodies.has(selected)?readFrame(lab,frame,tape.at(0),selected):{detached:[]}
  post('frame',{frame,selected,info,speed,...readings,hasOriginal:!!original,dt:lab.dt,playing,historical:tick!==null})
  lastPost=performance.now()
}
function once(){
  lab.step()
  live=tape.push(lab.snapshot())
}
function run(){
  if(!playing||busy)return
  const start=performance.now()
  debt+=(start-last)*speed/1000
  last=start
  try{
    let due=false,changed=false
    // Yield to input frequently. All unintegrated time is carried forward.
    while(debt>=lab.dt&&performance.now()-start<9){
      once()
      changed=true
      debt-=lab.dt
      if(live.changes.length){due=true;break}
    }
    if(changed&&(due||performance.now()-lastPost>=13))draw()
    timer=setTimeout(run,debt>=lab.dt?0:Math.max(1,(lab.dt-debt)*1000/speed))
  }catch(e){failure(e)}
}
function play(on){
  if(on===playing)return
  if(!on){stop();return}
  playing=true
  last=performance.now()
  timer=setTimeout(run,0)
}
async function reset(entry,local=false,opening){
  busy=true;stop()
  try{
    const target=opening?.design??design,tag=opening?.hash??hash
    const resume=opening&&!entry?parked.get(target.id):null
    let previous
    if(opening&&lab){
      releaseInputs(lab)
      // Keep the true endpoint even when the operator is reviewing an older frame.
      previous={entry:capture(lab,tape,{hash,selected}),tick,original,speed}
    }
    entry??=resume?.entry
    let next
    if(entry){
      next=await restoreSession(entry,{design:target,hash:tag,restoreLab,restoreCache:local||resume?restoreCache:null,
        progress:(tick,total)=>post('progress',{tick,total})})
    }else{
      const initial=await createLab(target)
      const stream=createTape(initial)
      stream.push(initial.snapshot())
      next={lab:initial,tape:stream,selected:target.selected}
    }
    if(opening){
      if(previous)parked.set(design.id,previous)
      parked.delete(target.id)
      design=target;hash=tag
      speed=resume?.speed??1
      original=resume?.original??null
    }
    lab?.dispose()
    ;({lab,tape,selected}=next)
    tick=resume?.tick??null
    live=tape.at(lab.tick)
    debt=0
    post('ready',{resumed:!!resume})
  }finally{busy=false}
  draw()
}
onmessage=async ({data:m})=>{
  if(busy)return
  try{
    if(m.type==='open')return await reset(m.entry,false,m)
    if(!lab)return
    switch(m.type){
      case 'select':selected=m.id;break
      case 'command':
        if(tick!==null)return
        lab.command(m.command)
        if(!playing&&['wear','attach','detach'].includes(m.command.type))once()
        else if(m.start)play(true)
        else return
        break
      case 'play':play(m.on);break
      case 'speed':speed=m.value;break
      case 'step':stop();once();break
      case 'seek':{
        stop()
        const next=tape.at(m.value)?m.value:(m.value>(tick??lab.tick)?tape.next(m.value):tape.previous(m.value))
        if(next!==m.value)post('note',{message:'这一帧已超出记录范围，跳到保留的第 '+next+' 步'})
        tick=next
        break
      }
      case 'previous':stop();tick=tape.previous(tick??lab.tick);break
      case 'next':stop();tick=tape.next(tick??lab.tick);break
      case 'live':tick=null;break
      case 'restore':return await reset(m.entry,!m.entry?.save?.design)
      case 'reset':return await reset()
      case 'pin':
        original=capture(lab,tape,{hash,selected,tick:tick??lab.tick})
        post('note',{message:'已保留第 '+original.save.tick+' 步用于对照'})
        break
      case 'original':if(original)return await reset(original);break
      case 'branch':{
        original??=capture(lab,tape,{hash,selected})
        return await reset(capture(lab,tape,{hash,selected,tick:tick??lab.tick}))
      }
      case 'release':releaseInputs(lab);return
      case 'capture':{
        const entry=capture(lab,tape,{hash,selected,tick:tick??lab.tick,full:m.full})
        const cacheId=m.full?undefined:prepareCache(lab,tape,entry)
        post('record',{entry,full:m.full,cacheId})
        return
      }
      case 'saved':commitCache(m.cacheId);return
      default:throw new Error('无法识别此工作台操作')
    }
    draw()
  }catch(e){failure(e)}
}
