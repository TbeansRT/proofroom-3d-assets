import * as T from 'three'
import {SLIDE} from './motion.mjs'
import {KAR,COLT,models} from './catalog.mjs'
const lit=h=>h.object.visible&&!h.object.userData.nonSolid
const v=(...a)=>new T.Vector3(...a)
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))

// Screen picking shares the two rendered cameras, including after orbit or zoom.
export function bindHands(canvas,detail,camera,lens,state,render){
 const root=canvas.closest('#proofroom')
 const touchUI=matchMedia('(any-pointer:coarse)')
 const pins=Array.from(root.querySelectorAll('.pin'))
 const detailHint=root.querySelector('#detailHint')
 const note=root.querySelector('#gesture')
 const releaseMark=root.querySelector('#releaseMark')
 const socketMark=root.querySelector('#socketMark')
 const pick=new T.Raycaster()
 let active=null,hot=-1,events=null,floorItem=null,floorAnchor=null
 const labels=['向左拖动','拖动弹匣','按住扳机']
 function targets(){
  const {kit}=state()
  return [kit.handle,state().id===KAR?null:kit.mag,kit.trigger,kit.cover,kit.releaseButton,kit.spare].map((o,i)=>o&&kit.benchMissing?.(i)?null:o)
 }
 function point(i){
  const {id,kit}=state()
  if(i===5&&id===KAR)return kit.spare.localToWorld(v(0,.238,0))
  if(i===0&&kit.pullPoint)return kit.handle.localToWorld(kit.pullPoint.clone())
  if(i===5||i===7)return (i===5?kit.spare:kit.socket).localToWorld(v(0,-kit.grip,0))
  if(i===4)return kit.releaseButton.localToWorld(id?v(0,0,-kit.button.thickness/2):v(-kit.button.w/2,0,0))
  if(i===SLIDE||i===0&&kit.inside.visible&&events?.recovering())return kit.inside.modules[0].localToWorld(v())
  if(i===3)return state().kit.cover.localToWorld(v(0,0,-.217))
  return targets()[i].localToWorld(i===0?(id?v(-.65,-.45,.32):v(0,0,.195)):i===1?v(0,-kit.grip,0):v(0,-.23,0))
 }
 function project(p,camera,el){
  const a=p.clone().project(camera)
  return {x:(a.x+1)*el.clientWidth/2,y:(1-a.y)*el.clientHeight/2}
 }
 function front(){
  const q=state().kit.root.quaternion.clone().invert()
  return camera.getWorldDirection(v()).applyQuaternion(q).z<0
 }
 function releaseVisible(){
  const {kit}=state()
  if(kit.inside.visible)return true
  const p=point(4)
  pick.setFromCamera(p.clone().project(camera),camera)
  const cover=pick.intersectObject(kit.body,true).find(lit)
  return !cover||cover.distance>=pick.ray.origin.distanceTo(p)-.001
 }
 function onRelease(e,cam,el){
  if(!targets()[4])return false
  const b=el.getBoundingClientRect(),p=project(point(4),cam,el)
  const x=e.clientX-b.left,y=e.clientY-b.top
  const distance=Math.hypot(x-p.x,y-p.y)
  if(distance<(e.pointerType==='touch'?20:cam===lens?16:11)){
   if(cam===camera&&state().id===COLT){
    const t=project(point(2),cam,el)
    if(Math.hypot(x-t.x,y-t.y)<distance)return false
   }
   return cam===lens||releaseVisible()
  }
  if(cam!==lens)return false
  pick.setFromCamera({x:x/b.width*2-1,y:1-y/b.height*2},cam)
  return pick.intersectObject(state().kit.releaseButton,true).length>0
 }
 function detailPart(e){
  const {focus,inspectPull}=state()
  if(focus===1&&state().id===KAR)return targets()[5]?.visible?5:-1
  if(focus===1&&onRelease(e,lens,detail))return 4
  if(focus===3||focus===0&&inspectPull)return state().kit.inside.modules[0].visible&&!state().kit.benchMissing?.(SLIDE)?SLIDE:-1
  if(!targets()[focus]?.visible)return -1
  return focus
 }
 function hit(e){
  const {held,kit,editing}=state()
  if(editing)return -1
  const b=canvas.getBoundingClientRect(),x=e.clientX-b.left,y=e.clientY-b.top
  const items=targets(),shown=kit.modelId===COLT||front()
  const touch=e.pointerType==='touch'
  let nearest=-1,radius=22
  if(held&&onRelease(e,camera,canvas)){
   if(!touch)return 4
   const p=project(point(4),camera,canvas)
   nearest=4;radius=Math.hypot(x-p.x,y-p.y)
  }
  pick.setFromCamera({x:x/b.width*2-1,y:1-y/b.height*2},camera)
  if(!held)return pick.intersectObjects([kit.body,...items.filter(m=>m?.visible)],true).some(lit)?6:-1
  for(const i of [5,2,0,3,1]){
   if((i===0||i===3)&&!shown||!items[i]?.visible)continue
   const p=project(point(i),camera,canvas)
   const distance=Math.hypot(x-p.x,y-p.y)
   if(!touch&&distance<12)return i
   if(touch&&distance<radius){nearest=i;radius=distance}
  }
  if(nearest>=0)return nearest
  if(kit.inside.visible&&kit.inside.modules[0].visible&&pick.intersectObject(kit.inside.modules[0],true).some(lit))return SLIDE
  const picked=pick.intersectObjects(items.filter((m,i)=>m?.visible&&(i!==0||shown)&&(i!==4||!kit.inside.hidden)),true).find(lit)
  const hull=pick.intersectObject(kit.body,true).find(lit)
  const pile=state().loose.filter(e=>e.kind==='mag'&&e.mesh.visible)
  const under=pick.intersectObjects(pile.map(e=>e.mesh),true)[0]
  if(under&&under.distance<Math.min(hull?.distance??Infinity,picked?.distance??Infinity)){
   floorItem=pile.find(e=>e.mesh.getObjectById(under.object.id))
   floorAnchor=state().id===COLT?(floorItem.handLocal?floorItem.mesh.worldToLocal(under.point.clone()).applyMatrix4(floorItem.handLocal):floorItem.mesh.children[0].worldToLocal(under.point.clone())):null
   return 7
  }
  if(picked&&(!hull||picked.distance<=hull.distance+.035)){
   let obj=picked.object
   while(obj&&obj.parent!==kit.root)obj=obj.parent
   return items.indexOf(obj)
  }
  return hull?6:-1
 }
 function highlight(i,draw=true){
  if(hot===i)return
  if((hot===SLIDE||i===SLIDE)&&!state().editing)state().kit.inside.select(i===SLIDE?0:-1)
  hot=i
  targets().forEach((g,j)=>{
   if(!g)return
   g.traverse(o=>{
    if(!o.material?.emissive||o.name==='trim'&&state().kit.inside.visible)return
    o.material.emissive.setHex(i===j?0xa15d1f:0)
    o.material.emissiveIntensity=state().id===COLT&&(j===1||j===5)?.14:.54
   })
   pins[j].classList.toggle('lit',i===j)
  })
  canvas.style.cursor=i>=0?'grab':''
  if(draw)render()
 }
 function positions(){
  const {kit,focus,held,editing}=state(),ready=events?.available()&&held&&!editing
  const W=canvas.clientWidth,H=canvas.clientHeight
  const elevated=kit.modelId===COLT||front()
  const {supported,inspectPull,id,magView,installed,buttonHit,carrying}=state(),crank=id===1
  const recovering=events?.recovering()
  labels[0]=recovering?'拖动排障':supported?(crank?'曲柄':'拉机柄'):(crank?'向左拖曲柄':'向左拖动')
  if(id===KAR)labels[0]=state().kit.inside.visible?'拖动拉柄':'左右拖拉柄'
  if(id===COLT)labels[0]='拖动套筒'
  labels[1]='拖动弹匣'
  labels[2]=state().pressed?'扳机按下':id>=KAR?'扳机':'按住扳机'
  labels[3]=state().closed?'打开防尘盖':'合上防尘盖'
  labels[4]='弹匣释放钮'
  const box=kit.code==='B047'
  labels[5]=id===KAR?(box?'下拉补充弹':'下压桥夹'):'备用弹匣'
  const gripping=!!active?.plane&&!active.plane.waiting
  const target=project(point(7),camera,canvas)
  socketMark.hidden=id===KAR||!ready||!events?.showMark()||!gripping&&(!magView||installed)
  if(!socketMark.hidden){
   socketMark.style.left=canvas.offsetLeft+target.x+'px'
   socketMark.style.top=canvas.offsetTop+target.y+'px'
  }
  if(gripping){
   const label=active.part===4?'拖动弹匣，松手回弹':buttonHit?'碰到释放钮':carrying?(state().bumped?'发生接触':installed?'自由移动':'对准匣口'):'托住弹匣'
   note.textContent=label+'　匣内 '+state().stock
  }else if(active?.part===4){
   note.textContent=installed?'按住让弹匣滑落，拖动可接手':'释放钮受压，松手回弹'
  }else if(active?.part===0||active?.part===SLIDE){
   const name=id>=KAR?models[id].action:active.part===SLIDE?'枪机':crank?'曲柄':'拉机柄'
   note.textContent='抓住'+name+(state().pressed?'　扳机按下':active.touch?'，可同时按扳机':'，可同时按空格')
  }
  if(active?.part===5&&id===KAR)note.textContent=labels[5]+(box?'　弹匣 ':'　弹仓 ')+state().stock
  const items=targets()
  pins.forEach((pin,i)=>{
   if(!items[i]?.visible||i===3&&!crank){pin.hidden=true;return}
   if(pin.firstElementChild.textContent!==labels[i])pin.firstElementChild.textContent=labels[i]
   const p=project(point(i),camera,canvas)
   pin.hidden=!ready||!events?.markers(i)||active!==null||(i===0||i===3)&&!elevated&&!recovering||p.x<15||p.x>W-15||p.y<20||p.y>H-18
   if(i===2&&!pin.hidden&&touchUI.matches)pin.hidden=[0,3,4].some(j=>{
    if(!items[j]?.visible||!events.markers(j)||j!==4&&!elevated)return false
    const near=project(point(j),camera,canvas)
    return Math.hypot(near.x-p.x,near.y-p.y)<28
   })
   if(i===4&&!pin.hidden)pin.hidden=!releaseVisible()||[0,1].some(j=>{
    const near=project(point(j),camera,canvas)
    return Math.hypot(near.x-p.x,near.y-p.y)<26
   })
   if(pin.hidden)return
   pin.style.left=canvas.offsetLeft+p.x+'px'
   pin.style.top=canvas.offsetTop+p.y+'px'
   const above=(i===0&&!inspectPull||i===3||i===4&&!crank||i===1&&!crank&&p.y<project(point(4),camera,canvas).y-65)&&p.y>59||p.y>H-93
   const reach=id===KAR&&i===0?35:id===COLT&&i===4?42:magView?13:i===4&&crank?Math.max(24,project(point(0),camera,canvas).y-p.y+16):!crank&&i===0?44:!crank&&i===1?37:19
   pin.style.setProperty('--reach',reach+'px')
   pin.classList.toggle('offset',crank&&i<2&&!magView)
   pin.classList.toggle('above',above)
   pin.classList.toggle('leanLeft',id===COLT&&i===1?p.x>W*.5:p.x>W-95)
   pin.classList.toggle('leanRight',p.x<95)
  })
  detailHint.hidden=!ready||focus===1&&!kit.mag.visible&&!carrying||focus===3||inspectPull&&focus===0
  releaseMark.hidden=id===KAR||!ready||focus!==1||!events?.showMark()
  if(!releaseMark.hidden){
   const p=project(point(4),lens,detail)
   releaseMark.style.left=p.x+'px';releaseMark.style.top=p.y+'px'
   releaseMark.classList.toggle('pressed',state().opened)
  }
  const hint=focus===1&&id===KAR?(magView?labels[5]:box?'盒形弹匣':'固定弹仓'):focus===1?(gripping?note.textContent:'按住释放钮拖动弹匣'):labels[focus]
  if(hint&&detailHint.textContent!==hint)detailHint.textContent=hint
 }
 function begin(e,part){
  const {held,editing,kit,id}=state()
  if(!events||editing||active||part<0||!events.available())return false
  if(e.currentTarget===canvas&&!held&&e.button===0){
   e.stopImmediatePropagation();e.preventDefault();events.drop();return true
  }
  if(!held||part===6||e.button!==0)return false
  if(part===3){
   e.stopImmediatePropagation();e.preventDefault()
   events.cover()
   return true
  }
  const el=e.currentTarget
  if(part===0&&kit.inside.visible&&events.recovering())part=SLIDE
  const cam=el===detail?lens:camera,frame=el===detail?detail:canvas
  // Keep the original pointer anchor, even as the button and tray separate.
  const clip=id===KAR&&part===5
  const magazine=!clip&&(part===1||part===4||part===5||part===7)
  const crank=part===0&&id===1
  const local=v(0,id?-1:0,id?0:-1)
  if(id===COLT)local.applyQuaternion(kit.socket.quaternion)
  const dir=clip?v(0,-1,0):magazine?(cam===camera?kit.dragD.clone():local):crank?v(-.7,.7,0):v(-1,0,0)
  const a=point(part),b=dir.applyQuaternion(kit.root.quaternion).add(a)
  const from=project(a,cam,frame),to=project(b,cam,frame)
  let x=to.x-from.x,y=to.y-from.y,n=Math.hypot(x,y)
  if(n<6){x=0;y=1;n=1}
  let plane,pickup
  if(magazine){
   const along=cam===camera?kit.dragX.clone():v(1,0,0)
   if(cam!==camera&&id===COLT)along.applyQuaternion(kit.socket.quaternion)
   const side=project(along.applyQuaternion(kit.root.quaternion).add(a),cam,frame)
   let sx=side.x-from.x,sy=side.y-from.y
   if(Math.abs(sx*y-sy*x)<Math.max(100,Math.hypot(sx,sy)*10)){
    sx=frame.clientHeight/5;sy=x=0;y=Math.max(55,sx)
   }
   const axis=id?'y':'z'
   plane={sx,sy,x,y,det:sx*y-sy*x,base:part===5?kit.spareOffset:{x:kit.mag.position.x-kit.socket.position.x,d:kit.socket.position[axis]-kit.mag.position[axis]}}
   if(id===COLT&&part!==5){
    const at=kit.mag.position.clone().sub(kit.socket.position).applyQuaternion(kit.socket.quaternion.clone().invert())
    plane.base={x:at.x,d:-at.y}
   }
   if(part===7){
    // When the loose pistol magazine turns back into the grip plane, keep
    // the point under the cursor there, even if the user picked up an edge.
    const box=frame.getBoundingClientRect()
    const hit=floorAnchor?{x:e.clientX-box.left,y:e.clientY-box.top}:project(floorItem.mesh.position,cam,frame)
    const anchor=floorAnchor?project(kit.socket.localToWorld(floorAnchor),cam,frame):from
    const u=hit.x-anchor.x,w=hit.y-anchor.y
    plane.base={x:(u*y-w*x)/plane.det,d:(sx*w-sy*u)/plane.det}
    pickup={item:floorItem,pos:plane.base}
   }
  }
  if(!events.start(part,pickup))return false
  // start() advances the scene. The tray may already have fallen clear.
  if(part===4&&!state().installed)plane=null
  if(part===4&&plane&&id===COLT)plane.waiting=true
  e.stopImmediatePropagation()
  e.preventDefault()
  active={part,plane,crank,el,touch:e.pointerType==='touch',id:e.pointerId,x:e.clientX,y:e.clientY,dx:x/n,dy:y/n,span:clamp(n*1.2,46,Math.min(frame.clientWidth*.4,199))}
  if(clip)active.span=clamp(n*.63,38,frame.clientHeight*.56)
  if(id===KAR&&(part===0||part===SLIDE))active.lift=true
  el.setPointerCapture(e.pointerId)
  highlight(part===4&&plane&&!plane.waiting?1:part,false)
  if(part!==2)note.hidden=false
  note.textContent=plane?'拖动弹匣':part===4?'释放钮受压，松手回弹':events.recovering()?'拖动枪机，观察虚拟弹':'拖动时施力，松开即放手'
  render()
  return true
 }
 function move(e){
  if(!active||e.pointerId!==active.id)return
  e.stopImmediatePropagation()
  const {x,y,dx,dy,part,span}=active
  if(part===2||part===4&&!active.plane)return
  if(active.plane){
   const m=active.plane,px=e.clientX-x,py=e.clientY-y
   // A stationary press acts only on the button. Ignore touch jitter and
   // the final pointerup sample once the original item has fallen clear.
   if(m.waiting){
    if(!state().installed){active.plane=null;return}
    if(Math.hypot(px,py)<(active.touch?5:2))return
    m.waiting=false
    highlight(1,false)
   }
   events.moveMag(m.base.x+(px*m.y-py*m.x)/m.det,m.base.d+(m.sx*py-m.sy*px)/m.det)
   return
  }
  const up=active.lift?clamp((y-e.clientY)/span,-.24,.24):0
  const delta=(e.clientX-x)*dx+(e.clientY-y)*dy+up*span
  const horizontal=(x-e.clientX)*.93
  events.move(part,(active.crank&&Math.abs(horizontal)>Math.abs(delta)?horizontal:delta)/span)
 }
 function end(){
  if(!active)return
  const {el,id,part}=active
  active=null;note.hidden=true
  if(el.hasPointerCapture(id))el.releasePointerCapture(id)
  events.end(part)
  highlight(-1,false);render()
 }
 for(const el of [canvas,detail]){
  const select=e=>el===canvas?hit(e):detailPart(e)
  el.addEventListener('pointerdown',e=>{begin(e,select(e))},true)
  el.addEventListener('pointermove',e=>{
   if(active){move(e);return}
   if(e.buttons||state().editing||!events?.available())return
   highlight(select(e))
  },true)
  el.addEventListener('pointerleave',()=>{if(!active)highlight(-1)})
  el.addEventListener('lostpointercapture',e=>{
   if(active?.id===e.pointerId&&active.el===el)end()
  })
 }
 // A release outside the frame may only become visible on re-entry.
 for(const type of ['pointerup','pointercancel','pointerover','pointermove','pointerdown']){
  window.addEventListener(type,e=>{
   if(active?.id!==e.pointerId)return
   if(type==='pointerup')move(e)
   if(type==='pointerup'||type==='pointercancel'||type==='pointerdown'||!(e.buttons&1))end()
  },true)
 }
 window.addEventListener('blur',end)
 document.addEventListener('visibilitychange',()=>{if(document.hidden)end()})
 return {positions,hit,end,drop(){if(events?.available())events.drop()},set events(value){events=value},get active(){return active?.part??-1},reset(){end();highlight(-1)}}
}
