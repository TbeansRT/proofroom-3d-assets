import {mount} from '../../../studio/panel.mjs'
import {createView} from '../../../studio/view.mjs'
import {createLab,restoreLab} from '../../../engine.mjs'
import {createTape,capture,saveLocal,loadLocal,exportRecord,importRecord,restoreSession} from '../../../studio/session.mjs'
import design from '../../../migration/blueprints/C049.json'
async function start(){
  const lab=await createLab(design)
  const frame=lab.snapshot()
  const calls=window.calls=[]
  const hash=__TEST_HASH__,tape=createTape(lab)
  tape.push(frame)
  async function checkArchive(kind,entry){
    const restored=await restoreSession(entry,{design,hash,restoreLab})
    const data=restored.lab.snapshot()
    calls.push([kind,restored.selected,JSON.stringify(frame)===JSON.stringify(data)])
    restored.lab.dispose()
  }
  const flags={selected:design.selected,xray:false,isolate:false,detached:[],historical:false}
  function update(changes){
    Object.assign(flags,changes)
    view.paint(frame,flags)
    ui.paint(flags)
  }
  const actions=new Proxy({
    choose:id=>calls.push(['choose',id]),
    select:id=>{calls.push(['select',id]);update({selected:id})},
    focus:id=>{calls.push(['focus',id]);view.focus(id)},
    view:mode=>{view.view(mode);update({view:mode})},
    isolate:isolate=>update({isolate}),xray:xray=>update({xray}),
    save:()=>{saveLocal(capture(lab,tape,{hash,selected:flags.selected}));calls.push(['saved'])},
    load:()=>checkArchive('loaded',loadLocal(design.id)),
    exportFile:()=>exportRecord(capture(lab,tape,{hash,selected:flags.selected,full:true})),
    importFile:async file=>checkArchive('imported',await importRecord(file)),
    command:o=>{calls.push(['command',o]);lab.command(o)},
    interactive:()=>!flags.historical
  },{get:(obj,id)=>obj[id]||((...a)=>calls.push([id,...a]))})
  const ui=mount(actions)
  const view=createView(document.getElementById('scene'),actions)
  const parts=lab.design.parts.filter(p=>p.mount)
  ui.setCatalog([{id:design.id,name:design.name,count:parts.length}])
  ui.setDesign({id:design.id,name:design.name,parts})
  view.setLab(lab)
  update(flags)
  ui.busy(false)
  window.testing={initial:frame,read:()=>lab.snapshot(),queue:()=>lab.pending,flags,update,
    preview:()=>ui.setThumb(design.id,view.thumb()),end:()=>{view.dispose();lab.dispose()}}
}
start().catch(e=>{console.error(e);document.getElementById('boot').innerText=e.stack})