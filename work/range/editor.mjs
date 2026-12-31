import * as T from 'three'
import {partName,limits} from './sections.mjs'
import {collection as models,KAR,COLT} from './catalog.mjs'
import {finishes,profileOf,properties,ranges,resetSurface} from './materials.mjs'
const v=(...p)=>new T.Vector3(...p)
const copy=o=>JSON.parse(JSON.stringify(o))
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
const round=x=>Math.round(x*1000)/1000
export const boardId=()=>crypto.getRandomValues(new Uint32Array(3)).join('-')
const colors=['#95aab7','#da9c5e','#df995f','#8eacab','#b3b5ab','#d4ac70','#deb66f']
function segmentDistance(p,a,b){
 const x=b[0]-a[0],y=b[1]-a[1],u=p[0]-a[0],w=p[1]-a[1]
 const t=clamp((u*x+w*y)/(x*x+y*y||1),0,1)
 return Math.hypot(u-t*x,w-t*y)
}
function inPart(p,part,r){
 const pts=part.points
 let inside=false
 for(let i=0;i<pts.length;i++){
  const a=pts[i],b=pts.at(i-1)
  if(segmentDistance(p,a,b)<r+.005)return false
  if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<a[0]+(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1]))inside=!inside
 }
 return inside&&part.holes.every(h=>Math.hypot(p[0]-h[0],p[1]-h[1])>r+h[2]+.005)
}
function simple(p){
 const orient=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
 let area=0
 for(let i=0;i<p.length;i++){
  const a=p.at(i-1),b=p[i]
  area+=a[0]*b[1]-b[0]*a[1]
  if(Math.hypot(a[0]-b[0],a[1]-b[1])<.025)return false
  for(let j=i+1;j<p.length;j++){
   const c=p[j-1],d=p[j]
   if(orient(a,b,c)*orient(a,b,d)<0&&orient(c,d,a)*orient(c,d,b)<0)return false
  }
 }
 return Math.abs(area)>.018
}
export function editor(world,$,api){
 const layer=$('layer'),view=$('viewer'),c=layer.getContext('2d')
 const ray=new T.Raycaster()
 let sel=0,action='',points=[],drag=null,cursor=null,enabled=false,history=models.map(()=>[])
 const slot=()=>api.slot?.()??api.id()
 const plan=()=>api.plan(),idx=()=>api.id(),list=()=>plan().items,current=()=>list()[sel]
 let sketchTop=false
 const top=()=>action==='hole'?!!current().top:action==='pen'?sketchTop:world.framing.top,tip=str=>$('tip').textContent=str
 const name=i=>partName(slot(),i)
 const port=i=>i===4&&world.bench.layer[4]===world.bench.layer[0]
 for(const [id,material] of Object.entries(finishes)){
  const btn=document.createElement('button')
  btn.dataset.material=id;btn.textContent=material.name
  btn.onclick=()=>{remember();resetSurface(current(),id);change()}
  $('materials').append(btn)
 }
 function surfaceLabel(){
  const item=port(sel)?list()[0]:current()
  const modified=Object.keys(ranges).some(k=>k in item)
  $('surfaceText').textContent=profileOf(item).name+(modified?'（已微调）':'')+'（游戏相对量）'
 }
 function point(e){
  const b=layer.getBoundingClientRect()
  return {x:e.clientX-b.left,y:e.clientY-b.top}
 }
 function screen({x,y}){
  return v(x/layer.clientWidth*2-1,1-y/layer.clientHeight*2,0).unproject(world.camera)
 }
 function space(pt){
  const p=screen(pt),dir=world.camera.getWorldDirection(v())
  const axis=top()?'y':'z'
  if(Math.abs(dir[axis])<.035)return null
  const height=action==='hole'?current().pos[top()?1:2]:0
  p.addScaledVector(dir,(height-p[axis])/dir[axis])
  return top()?[p.x,-p.z]:[p.x,p.y]
 }
 function project(pos){
  const a=pos.clone().project(world.camera)
  return [(a.x+1)*layer.clientWidth/2,(1-a.y)*layer.clientHeight/2]
 }
 const lift=([x,y])=>top()?v(x,0,-y):v(x,y,0)
 function pixel(p){return project(lift(p))}
 function remember(p=plan()){
  const h=history[slot()]
  h.push(copy(p));if(h.length>24)h.shift()
 }
 function refresh(){
  sel=clamp(sel,0,list().length-1)
  const a=current()
  const picker=$('selection')
  picker.replaceChildren()
  list().forEach((m,i)=>{
   const btn=document.createElement('button')
   btn.textContent=name(i);btn.classList.toggle('dim',!!m.hidden)
   btn.classList.add('cursor-interaction')
   const surface=port(i)?list()[0]:m
   btn.style.setProperty('--swatch',surface.material?'#'+profileOf(surface).color.toString(16).padStart(6,'0'):colors[i%7])
   btn.setAttribute('aria-pressed',String(i===sel))
   btn.onclick=()=>select(i)
   picker.append(btn)
  })
  $('chosen').textContent=name(sel)
  surfaceLabel()
  for(const btn of $('materials').children)btn.setAttribute('aria-pressed',String(btn.dataset.material===(a.material||'steel')))
  const opening=port(sel)
  $('materials').hidden=opening
  $('weightValue').closest('.pairs').hidden=opening
  $('matTip').textContent=opening?
   '抛壳窗是'+name(0)+' '+world.bench.layer[0]+' 上的开口。选择「'+name(0)+'」可调整整件的材质和重量。':profileOf(a).tip
  for(const [k,value] of Object.entries(properties(a))){
   $(k+'Value').value=Math.round(value*100)
   $(k+'Out').textContent=Math.round(value*100)+'%'
  }
  $('widthValue').value=Math.round(a.size*100)
  $('depthValue').value=Math.round(a.depth*100)
  $('widthOut').textContent=$('widthValue').value+'%'
  $('depthOut').textContent=$('depthValue').value+'%'
  const capacity=$('capInput')
  if(capacity.dataset.model!==String(slot())){
   capacity.replaceChildren(...models[slot()].caps.map((n,i)=>new Option(n+(i?'':'（原样）'),n)))
   capacity.dataset.model=slot()
  }
  $('editPreset').options[1].textContent=idx()===1?'自定单发':idx()===KAR?'手动单发':idx()===COLT?'半自动':'单发'
  $('editPreset').disabled=idx()>=KAR
  $('capInput').value=plan().capacity
  $('editPreset').value=plan().mode
  $('hideItem').textContent=a.hidden?'显示':'隐藏'
  $('undo').disabled=!history[slot()].length&&!points.length
  $('cancelDraw').hidden=action!=='pen'
  $('newPlate').textContent=action==='pen'?'完成轮廓':action?'取消':'＋ 绘制板件'
  $('newPlate').disabled=list().length>=limits.items&&!action
  $('drill').textContent=action==='hole'?'结束画孔':'画孔'
  $('drill').disabled=sel<7||a.holes.length>=limits.holes||!!a.hidden||action==='pen'
  $('remove').disabled=sel<7||!!action
  $('resetOne').disabled=!!action
  layer.classList.toggle('draft',!!action)
  if(action==='hole')tip('在板件上按住并拖出圆孔。点「结束画孔」退出。')
  else if(action==='pen')tip('轮廓 '+points.length+' / '+limits.points+' 点。点起点或「完成轮廓」拉伸。')
  else if(a.hidden)tip('此件已隐藏。点「显示」恢复可见。')
  else if(sel>=7)tip('板件 '+(list().length-7)+' / '+(limits.items-7)+'　圆孔 '+a.holes.length+' / '+limits.holes+'。板件已参与内部碰撞，隐藏后退出碰撞。')
  else tip('拖动选框移动零件。拖空白旋转，点「聚焦」放大。')
 }
 function resetTool(){layer.style.cursor="";points=[];cursor=null;action='';drag=null}
 function select(i){
  resetTool();sel=i
  world.inside.select(i);refresh();world.render()
 }
 function change(){
  resetTool()
  world.inside.rebuild(plan());sel=clamp(sel,0,list().length-1)
  world.inside.select(sel);api.changed();refresh();world.render()
 }
 function bounds(){
  const g=world.inside.modules[sel]
  const box=new T.Box2(),vertex=v()
  const view=new T.Matrix4().multiplyMatrices(world.camera.projectionMatrix,world.camera.matrixWorldInverse)
  g.traverse(o=>{
   if(!o.isMesh||!o.visible)return
   const positions=o.geometry.attributes.position,matrix=new T.Matrix4().multiplyMatrices(view,o.matrixWorld)
   for(let i=0;i<positions.count;i++)box.expandByPoint(vertex.fromBufferAttribute(positions,i).applyMatrix4(matrix))
  })
  const w=layer.clientWidth/2,h=layer.clientHeight/2
  return [(box.min.x+1)*w-8,(1-box.max.y)*h-8,(box.max.x+1)*w+8,(1-box.min.y)*h+8]
 }
 function draw(){
  if(!enabled||!current()||!world.inside.modules[sel])return
  Object.assign(layer.style,{top:view.offsetTop+'px',left:view.offsetLeft+'px',width:view.clientWidth+'px',height:view.clientHeight+'px'})
  const d=Math.min(2,devicePixelRatio),w=layer.clientWidth,h=layer.clientHeight
  if(layer.width!==Math.round(w*d)||layer.height!==Math.round(h*d)){layer.width=Math.round(w*d);layer.height=Math.round(h*d)}
  c.setTransform(d,0,0,d,0,0)
  c.clearRect(0,0,w,h)
  if(!current().hidden&&action!=='pen'){
   const [x,y,r,b]=bounds()
   c.strokeStyle='#764820';c.setLineDash([5,3]);c.lineWidth=1.5;c.strokeRect(x,y,r-x,b-y);c.setLineDash([])
   for(const i of [x,r])for(const j of [y,b]){c.fillStyle='#79451b';c.fillRect(i-3,j-3,6,6);c.fillStyle='#ffda93';c.fillRect(i-2,j-2,4,4)}
   const tag=name(sel)
   c.font='bold 12px Microsoft YaHei,sans-serif'
   const tw=c.measureText(tag).width+15,xx=clamp((x+r-tw)/2,1,w-tw-1),yy=clamp(y<61?b+8:y-30,2,h-25)
   c.fillStyle='#3d3023';c.beginPath();c.roundRect(xx,yy,tw,22,3);c.fill()
   c.fillStyle='#ffda93';c.textAlign='center';c.textBaseline='middle';c.fillText(tag,xx+tw/2,yy+11)
  }
  if(action==='pen'&&points.length){
   c.strokeStyle='#603d17';c.fillStyle='#c389414d';c.lineWidth=2
   c.beginPath()
   for(const p of points)c.lineTo(...pixel(p))
   if(cursor)c.lineTo(cursor.x,cursor.y)
   c.fill();c.stroke()
   points.forEach((p,i)=>{c.fillStyle=i?'#ffdb94':'#ef9d45';c.beginPath();c.arc(...pixel(p),i?4:6,0,Math.PI*2);c.fill();c.stroke()})
  }
  if(action==='hole'&&drag?.uv&&cursor&&space(cursor)){
   const r=Math.hypot(...space(cursor).map((x,i)=>x-drag.uv[i]))
   c.beginPath()
   for(let i=0;i<=48;i++){
    const a=i*Math.PI/24,p=lift([drag.uv[0]+r*Math.cos(a),drag.uv[1]+r*Math.sin(a)])
    if(top())p.y=current().pos[1];else p.z=current().pos[2]
    c.lineTo(...project(p))
   }
   c.fillStyle='#f8e0b467';c.fill();c.strokeStyle='#784218';c.stroke()
  }
 }
 function close(){
  if(points.length<3||!simple(points)){tip('至少三个点，轮廓不能相交。可点「撤销」退回上一步。');return}
  const mid=points.reduce((a,b)=>[a[0]+b[0]/points.length,a[1]+b[1]/points.length],[0,0])
  remember()
  const pos=lift(mid).toArray().map(round)
  list().push({uid:boardId(),origin:pos,pos:pos.slice(),size:1,depth:1,top:top(),points:points.map(p=>[round(p[0]-mid[0]),round(p[1]-mid[1])]),holes:[]})
  sel=list().length-1;change()
 }
 function focus(){
  world.framing.focus(new T.Box3().setFromObject(world.inside.modules[sel]))
  world.render()
 }
 $('focusPart').onclick=focus
 function addPoint(p,uv){
  if(points.length>=3&&Math.hypot(p.x-pixel(points[0])[0],p.y-pixel(points[0])[1])<12){close();return}
  if(points.length<limits.points)points.push(uv.map(round))
  cursor=null;refresh();draw()
 }
 layer.oncontextmenu=e=>e.preventDefault()
 layer.onpointerdown=e=>{
  if(!enabled||drag)return
  const p=point(e)
  function camera(pan){
   e.preventDefault();layer.setPointerCapture(e.pointerId)
   cursor=null;drag={camera:true,pan,p}
   layer.style.cursor='grabbing'
  }
  if(e.button===1)return camera(true)
  if(e.button===2)return camera(false)
  if(e.button!==0)return
  const uv=space(p)
  if(action&&!uv){tip('当前绘图面与视线平行，请转动视角后继续。');return}
  if(action==='pen'){
   // A second finger can still turn this touch into a camera gesture.
   if(e.pointerType!=='touch')return addPoint(p,uv)
   layer.setPointerCapture(e.pointerId);drag={pen:true,p,uv};return
  }
  if(!action){
   const [x,y,r,b]=bounds()
   if(current().hidden||p.x<x||p.x>r||p.y<y||p.y>b){
    ray.setFromCamera({x:p.x/layer.clientWidth*2-1,y:1-p.y/layer.clientHeight*2},world.camera)
    const groups=world.inside.modules.filter(m=>m.visible)
    const hit=ray.intersectObjects(groups,true)[0]
    if(!hit)return camera(false)
    let g=hit.object
    while(!groups.includes(g))g=g.parent
    select(g.userData.index)
   }
  }
  layer.setPointerCapture(e.pointerId)
  drag={...p,uv,anchor:screen(p),before:copy(plan()),pos:current().pos.slice()}
 }
 layer.onpointermove=e=>{
  const p=point(e)
  if(drag?.camera){
   if(drag.pan)world.framing.pan(screen(drag.p).sub(screen(p)))
   else{
    const first=world.mode!=='free'
    world.framing.orbit(p.x-drag.p.x,p.y-drag.p.y)
    if(first)api.moved()
   }
   drag.p=p;world.render();return
  }
  if(action){cursor=p;draw();return}
  if(!drag){
   const [x,y,r,b]=bounds()
   layer.style.cursor=p.x>=x&&p.x<=r&&p.y>=y&&p.y<=b?'move':'grab'
   return
  }
  const delta=screen(p).sub(drag.anchor)
  current().pos=drag.pos.map((x,i)=>round(clamp(x+delta.getComponent(i),-5,5)))
  world.render()
 }
 layer.onpointerup=e=>{
  if(!drag)return
  const a=current(),start=drag;drag=null;cursor=null
  if(start.camera){layer.style.cursor='';draw();return}
  if(start.pen)return addPoint(start.p,start.uv)
  if(action==='hole'){
   const center=lift(start.uv).sub(v(...a.pos))
   const q=[center.x/a.size,(top()?-center.z:center.y)/a.size]
   const end=space(point(e))
   if(!end){draw();return}
   const r=Math.hypot(...end.map((x,i)=>x-start.uv[i]))/a.size
   if(a.holes.length>=limits.holes||r<.021||!inPart(q,a,r)){draw();tip('圆孔要完全落在板件内，且与其他孔分开。');return}
   remember();a.holes.push([...q,r].map(round));change();return
  }
  if(!a.pos.every((x,i)=>x===start.pos[i])){remember(start.before);api.changed();refresh()}
  world.render()
 }
 function cancelDrag(){
  if(!drag)return
  if(drag.pos)current().pos=drag.pos
  drag=cursor=null;layer.style.cursor='';world.render()
 }
 layer.onpointercancel=layer.onlostpointercapture=cancelDrag
 layer.onwheel=e=>{
  e.preventDefault()
  const p=point(e),before=screen(p)
  world.zoomBy(Math.exp(-e.deltaY*.001));world.render()
  world.framing.pan(before.sub(screen(p)));world.render()
 }
 $('cancelDraw').onclick=()=>{resetTool();refresh();world.render()}
 $('newPlate').onclick=()=>{
  if(action==='pen'){close();return}
  sketchTop=world.framing.top
  action=action?'':'pen';layer.style.cursor='';refresh();draw()
 }
 $('drill').onclick=()=>{
  action=action==='hole'?'':'hole';layer.style.cursor='';refresh();draw()
 }
 $('remove').onclick=()=>{remember();list().splice(sel,1);sel=Math.max(0,sel-1);change()}
 $('hideItem').onclick=()=>{remember();if(current().hidden)delete current().hidden;else current().hidden=true;change()}
 $('resetOne').onclick=()=>{
  remember()
  const original=sel<7?[0,0,0]:current().origin
  Object.assign(current(),{size:1,depth:1,pos:original?.slice()||current().pos})
  resetSurface(current())
  delete current().hidden
  change()
 }
 $('undo').onclick=()=>{
  if(action==='pen'&&points.length){points.pop();refresh();draw();return}
  const old=history[slot()].pop()
  if(old){api.replace(old);change()}
 }
 for(const [key,k] of [['width','size'],['depth','depth'],...Object.keys(ranges).map(k=>[k,k])]){
  const el=key+'Value'
  if(ranges[k]){
   $(el).min=ranges[k][0]*100;$(el).max=ranges[k][1]*100
  }
  let start
  $(el).oninput=()=>{
   start??=copy(plan());current()[k]=+$(el).value/100
   if(current()[k]===profileOf(current())[k])delete current()[k]
   $(key+'Out').textContent=$(el).value+'%';surfaceLabel();world.render()
  }
  $(el).onchange=()=>{if(start)remember(start);start=null;api.changed();refresh()}
 }
 for(const [el,k] of [['editPreset','mode'],['capInput','capacity']])$(el).onchange=()=>{
  remember();plan()[k]=+$(el).value;change()
 }
 return {draw,remember,refresh,cancelDrag,view(){cursor=null;refresh()},enable(flag){
  enabled=flag;layer.hidden=!flag;resetTool()
  if(flag){world.inside.rebuild(plan());select(0)}
 }}
}
