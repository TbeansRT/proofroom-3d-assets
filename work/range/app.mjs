import {stage} from './stage.mjs'
import {benchPanel} from './bench-panel.mjs'
import {physicsPanel} from './physics-panel.mjs'
import {library} from './library.mjs'
import {SLIDE} from './motion.mjs'
import {minMomentum} from './tickets.mjs'
import {audio} from './sound.mjs'
import {def,validLayout,phases,original,partName as nameOf} from './sections.mjs'
import {models as primary,collection as models,KAR,COLT} from './catalog.mjs'
import {profileOf,ranges} from './materials.mjs'
import {editor,boardId} from './editor.mjs'
const root=document.getElementById('proofroom')
const $=id=>root.querySelector('#'+id)
const text=(key,val)=>{if($(key).textContent!==val)$(key).textContent=val}
const pressed=(key,val)=>$(key).setAttribute('aria-pressed',String(val))
const button=(key,fn)=>$(key).addEventListener('click',fn)
const touchUI=matchMedia('(any-pointer:coarse)').matches
const fmt=v=>String(v).padStart(2,'0')
const sound=audio(),names=models.map(m=>m.name)
const titles=['拉机柄','弹匣','扳机']
const storeKey='proofroom-physics-v3'
const dt=1/240
function measure(m,focus,kind,carried,id){
 if(!focus)return kind==='晃动'||kind==='跌落'?m.rock:m.travel
 if(focus===1&&id===KAR)return m.strip
 if(focus===3&&id>=KAR)return m.pad
 if(focus===1)return kind==='换匣'||kind==='弹匣'?(carried?.d??m.seat):m.sway
 return focus===2?m.finger:m.stroke
}
function graph(c,values,at){
 const w=c.clientWidth,h=c.clientHeight,d=Math.min(2,devicePixelRatio)
 if(!w||!h)return
 if(c.width!==Math.round(w*d)||c.height!==Math.round(h*d)){c.width=Math.round(w*d);c.height=Math.round(h*d)}
 const ctx=c.getContext('2d')
 ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,w,h)
 const max=Math.max(.001,...values.map(Math.abs))
 const x=i=>7+(w-14)*i/Math.max(1,values.length-1)
 const y=v=>h/2-v/max*(h/2-10)
 ctx.lineWidth=1;ctx.strokeStyle='#ffffff16';ctx.beginPath()
 for(let i=0;i<7;i++){
  const u=Math.round(8+(w-16)*i/6)+.5
  ctx.moveTo(u,4);ctx.lineTo(u,h-4)
 }
 for(const v of [h*.25,h*.5,h*.75]){ctx.moveTo(8,v);ctx.lineTo(w-8,v)}
 ctx.stroke()
 if(!values.length)return
 ctx.strokeStyle='#efb164';ctx.lineWidth=2.05
 ctx.beginPath()
 values.forEach((val,i)=>ctx.lineTo(x(i),y(val)))
 ctx.stroke()
 const u=x(at)
 ctx.beginPath();ctx.moveTo(u,3);ctx.lineTo(u,h-3);ctx.strokeStyle='#fffc';ctx.lineWidth=1;ctx.stroke()
 ctx.beginPath();ctx.arc(u,y(values[at]),3.5,0,Math.PI*2);ctx.fillStyle='#ffda99';ctx.fill()
}
async function init(){
 const world=await stage($('viewer'),$('detail'),touchFrame)
 let capacity=32,room=0,hide=false,board,oldFocus=0,benchSee=false
 let tables={},ready=false,redrawTable=false,lastSave=0
 const drawTable=benchPanel(world,$,()=>{sound.open();if(review){review=playing=false;world.seek(null)}})
 const drawPhysics=physicsPanel(world,$)
 world.benchEvent=()=>{redrawTable=true}
 const plans=models.map((_,i)=>def(i)),finalPlans=models.map(()=>null),clone=x=>JSON.parse(JSON.stringify(x))
 const plan=()=>plans[slot]
 let id=0,slot=0,focus=0,slow=false,dust=false,resistance=false,fault='',ammo=capacity,kind='',running=false,count=0,tail=0
 let wearEnabled=true,markers=true,heldPart=-1,playing=false,review=false,at=0,peakAt=0,playTime=0
 const inputs=new Set()
 const modal=()=>!$('guide').hidden||$('libraryDialog').open
 const recovering=()=>world.missed&&!world.blocked&&world.visual.damage[0]<1
 const watchPull=()=>id<KAR&&room===1&&!world.visual.unfired&&(!['试射','换匣'].includes(kind)||focus===0)
 const total=()=>Math.max(0,world.tape.length-1)
 const fixed=()=>JSON.stringify(finalPlans[slot])===JSON.stringify(plan())
 const clean=()=>JSON.stringify(plan())===JSON.stringify(def(slot))
 function rememberTable(){
  if(!ready||room===2||world.bench.reg.code!==models[slot].code)return
  const t=world.bench,parts=t.snapshot(),separate=t.separateSnapshot(),installed=world.installed
  const extra=separate.groups.length||separate.extras.length||separate.vacant.length
  if(parts.length||extra||!installed||world.ammo!==capacity||t.open||!world.held)
   tables[slot]={parts,installed,stock:world.ammo,capacity,separate:extra?separate:undefined,support:t.supportState()}
  else delete tables[slot]
 }
 function data(){
  rememberTable()
  const last=Math.max(4,...models.map((_,i)=>finalPlans[i]||i===slot||JSON.stringify(plans[i])!==JSON.stringify(def(i))?i+1:0))
  return {revision:6,wearEnabled,id:slot,focus,slow,dust,resistance,plans:plans.slice(0,last),finalPlans:finalPlans.slice(0,last),markers,audio:sound.enabled,...(Object.keys(tables).length?{tables}:{})}
 }
 function hydrate(input){
  if(!input)return
  tables=Object.fromEntries(Object.entries(input.tables??{}).filter(([i,t])=>models[i]&&Array.isArray(t?.parts)))
  for(const n of models.keys()){
   const restore=p=>{
    const layout=clone(p)
    for(let i=7;i<layout.items.length;i++){
     const a=layout.items[i],old=plans[n].items[i]
     if(!a.uid)a.uid=JSON.stringify(old&&{...old,uid:undefined})===JSON.stringify(a)?old.uid:boardId()
    }
    if(!input.revision&&layout.capacity===24&&layout.mode===0&&JSON.stringify(layout.items)===JSON.stringify(def(n).items))layout.capacity=original(n)
    return layout
   }
   if(validLayout(input.plans?.[n],n))plans[n]=restore(input.plans[n])
   if(validLayout(input.finalPlans?.[n],n))finalPlans[n]=restore(input.finalPlans[n])
   else if(input.saved?.[n])finalPlans[n]=def(n)
  }
  slot=Number.isInteger(input.id)&&models[input.id]?input.id:0;id=models[slot].base;focus=[0,1,2].includes(input.focus)?input.focus:0
  wearEnabled=input.wearEnabled!==false;markers=input.markers!==false;slow=!!input.slow;dust=!!input.dust;resistance=!!input.resistance;sound.enabled=input.audio!==false
 }
 // STORAGE
 const stageButtons=[1,2,3,4,5].map(i=>$('step'+i))
 const partName=i=>nameOf(slot,i)
 const striker=()=>id===COLT?(slot===COLT?'击锤':'击针'):'冲击块'
 const clipName=()=>slot===4?'补充弹':'桥夹'
 const arrived=v=>v.counter?.hit&&!v.counter.used
 const percent=x=>Math.round(x*100)+'%'
 const contactName=hit=>hit.index>=7?'板件接触':'零件接触'
 const movingName=hit=>hit.label??({carry:'手持弹匣',stack:id===KAR?'仓内虚拟弹':'匣内虚拟弹',spring:'弹簧',window:partName(id===COLT?3:0),stroke:partName(0),rock:partName(0),travel:titles[0],pad:id>=KAR?striker():'接触块',finger:'扳机',lid:'防尘盖',tab:'释放钮',seat:partName(6),lateral:partName(6),cross:partName(6),sway:partName(6),twist:partName(6),roll:partName(6),strip:clipName(),token:'虚拟弹'})[hit.key]??'活动件'
 function showWear(v){
  let i=v.fracture
  if(i<0)i=plan().items.findIndex(a=>a.material||Object.keys(ranges).some(k=>k in a))
  const most=Math.max(...v.damage)
  if(v.fracture<0&&most>Math.max(.1,v.damage[i]||0))i=v.damage.indexOf(most)
  $('wear').hidden=room===2||i<0
  if($('wear').hidden)return
  const life=Math.round(100*(1-v.damage[i]))
  const broken=v.damage[i]>=1
  text('wearText',profileOf(plan().items[i]).name+'　'+partName(i)+(broken?'破裂':'　耐久 '+life+'%'+(wearEnabled?'':'（已暂停）')))
  $('life').value=life;$('life').hidden=broken
  $('retry').hidden=review||!broken
  $('wear').classList.toggle('alert',life<50)
 }
 function displayTray(v){
  if(id===KAR){
   text('partTitle',slot===KAR?'固定弹仓':'盒形弹匣')
   text('rangeLabel','余量 '+v.ammo+' / '+capacity+'　'+clipName()+'行程 '+percent(world.motion.strip))
   return
  }
  const m=world.motion,{space,depthSpace}=world.bounds.socket
  const distance=world.buttonGap
  const label=v.buttonHit?'释放钮接触　'+(v.buttonHit.surface==='trim'?'横边':'匣体')+'受力 '+m.padForce.toFixed(1):
   !v.showMag&&!v.carried?'匣座空置':distance==null?'释放钮未接触':
   distance>1e-5?'按钮间距 '+distance.toFixed(4):'释放钮接触'
  text('partTitle',label)
  const gap=x=>Math.max(0,2*x).toFixed(3)
  const angle=Math.acos(Math.cos(m.sway)*Math.cos(m.twist))*180/Math.PI
  text('rangeLabel','间隙（宽 × 厚）'+gap(space)+' × '+gap(depthSpace)+(v.showMag?'　偏角 '+angle.toFixed(2)+'°':''))
 }
 function display(){
  const v=world.visual
  showWear(v)
  if(focus===1)displayTray(v)
  if(id>=KAR&&(focus===0||focus===3)){
   const m=world.motion
   const progress=focus===0?'行程 '+percent(m.travel):'后移 '+percent(1-m.stroke)
   text('rangeLabel',(m.catch?'空仓挂机':progress)+'　'+striker()+'蓄力 '+percent(m.pad))
  }
  text('triggerState',v.pressed?'扳机按下':'扳机松开')
  $('triggerState').classList.toggle('on',v.pressed)
  text('mouseHint',review?'回看碰撞与输入':!world.held?'点枪身拾起':touchUI?'单指拖动，双指平移或缩放':'左键拖动，右键松手，空格控制扳机')
  const left=review?v.ammo:ammo
  text('count',fmt(left));text('capacity',capacity)
  $('ammo').style.setProperty('--fill',left*100/capacity+'%')
  $('ammo').style.setProperty('--slots',capacity)
  text('momentum','动量 '+(v.momentum??'—')+' / '+minMomentum)
  $('momentum').classList.toggle('weak',v.momentum!==null&&v.momentum<minMomentum)
  if(room!==1)return
  const serial=v.index||Math.min(capacity,capacity-v.ammo+1)
  text('serial','虚拟弹 '+fmt(serial))
  const unspent=v.unfired||id>=KAR&&v.momentum===null&&v.phase>=4
  const label=i=>unspent&&i===4?'抽弹':unspent&&i===5?'抛出':phases[i]
  text('zoomTitle',review&&focus===3&&v.boardHit?partName(v.boardHit.index)+'接触点':v.damage[0]>=1?(id>=KAR?partName(0)+'破裂':'弹簧回弹'):watchPull()?'接触特写':v.unfired&&v.phase===5?'未击发弹　'+fmt(serial):v.phase?'弹膛特写　'+label(v.phase):'弹膛特写')
  stageButtons.forEach((btn,i)=>{
   if(btn.textContent!==label(i+1))btn.textContent=label(i+1)
   const now=v.phase===i+1
   if(btn.getAttribute('aria-pressed')!==String(now))btn.setAttribute('aria-pressed',String(now))
   btn.disabled=world.pressed||!world.tape.some(f=>f.illustration.phase===i+1)
  })
  if(id>=KAR){
   const m=world.motion
   const stage=v.damage[0]>=1?partName(0)+'破裂':m.catch?'空仓挂机':v.phase>=4?label(v.phase):v.unfired?'未击发':arrived(v)?'虚拟弹到位':v.phase?label(v.phase):partName(0)
   text('cycleHint',stage+'　'+striker()+'蓄力 '+percent(m.pad))
  }else text('cycleHint',v.damage[0]>=1?'枪机破裂，'+(id?'双簧保留':'单簧保留'):watchPull()?'铜色亮起表示发生接触':v.unfired?'未击发，'+label(v.phase):v.phase?label(v.phase)+'　'+(id?'双簧':'单簧'):'试射后点阶段回看')
 }
 function setPlan(){
  titles[0]=models[slot].action;titles[1]=slot===KAR?'弹仓':'弹匣'
  $('karGuide').hidden=slot!==KAR;$('coltGuide').hidden=slot!==COLT
  $('variantGuide').hidden=slot<primary.length
  if(slot>=primary.length)text('variantGuide',id===KAR?'SMLE Mk III　向左拖拉柄，再拖回。透视可查看盒匣。点「补充弹」后下拉标记，补充游戏中的虚拟弹。':names[slot]+'　拖动套筒，松手观察回位。可以在拆装台单独选取握持件与内件。')
  $('magGuide').hidden=id===KAR;$('autoGuide').hidden=id>=KAR
  capacity=plan().capacity
  ammo=capacity
  world.reset(id,false,false,plan(),tables[slot],slot)
  ammo=world.ammo
 }
 function designChange(){
  capacity=plan().capacity;ammo=capacity;world.supply(ammo,capacity);world.preset=plan().mode
  update();persist()
 }
 board=editor(world,$,{plan,moved:update,id:()=>id,slot:()=>slot,changed:designChange,replace:p=>plans[slot]=p})
 world.editor=board
 function changeView(k){
  if(room===2)board.view()
  world.view(k);world.render();update()
 }
 function changeRoom(n){
  if(n===room||heldPart>=0)return
  const editing=n===2,leaving=room===2
  if(editing&&world.pressed)return
  if(review&&n===3){review=playing=false;world.seek(null)}
  if(editing||leaving){
   rememberTable()
   board.enable(false);releaseTrigger();clear();setPlan()
  }
  if(room===0||room===1&&focus!==3)oldFocus=focus
  room=n;focus=room?3:oldFocus;hide=false;benchSee=false
  world.hands.reset()
  world.bench.open=n===3
  root.classList.toggle('dismantling',n===3)
  $('benchPanel').hidden=n!==3
  if(n===3&&world.mode==='persp')world.view('table')
  root.classList.toggle('designing',editing)
  root.querySelector('.studio').classList.toggle('revealed',n===1||editing)
  $('designer').hidden=!editing
  $('cycleBar').hidden=n!==1
  world.animateView(n===1||editing,hide,editing)
  if(editing)board.enable(true)
  if(!running&&!review)idle()
  update();world.render()
 }
 function message(label,detail,attention=false){
  text('state',label);text('message',detail)
  $('lamp').classList.toggle('warn',attention)
 }
 function classicIdle(){
  const m=world.motion
  if(id===KAR){
   if(world.spares&&ammo===capacity&&focus===1)return message('弹仓已满','再次点「'+clipName()+'」可收起标记，继续拖动拉柄。')
   if(world.spares&&ammo<capacity&&m.stroke>.14)return message(clipName()+'行程受限','把拉柄标记拖到左端，再下拉补充标记。')
   if(world.spares&&ammo<capacity)return message(slot===KAR?'桥夹补充':'补充弹匣','向下拖动'+clipName()+'标记，观察余量。松手可中断。')
   if(!ammo)return message('弹仓已空','将拉柄标记拖到左端，点「'+clipName()+'」显示补充标记。')
   if(m.travel>.01)return message('拉柄停留　'+percent(m.travel),'向右拖动拉柄，观察虚拟弹和冲击块的变化。')
  }else if(m.catch)return message('空仓挂机',ammo?'轻拖套筒再松手，观察回弹。':'点「备用匣」查看补充选项。换匣后可轻拖套筒再松手。')
  if(arrived(world.visual)&&world.supported)return message('可以试射','按一次扳机，观察'+striker()+'的动作。')
  if(id===COLT&&!ammo)return message('弹匣已空','点「备用匣」显示备用弹匣。')
  message('手动操作',id===KAR?'向左拖动拉柄，再向右拖回。松手时拉柄停在当前位置。':'向握把方向拖动套筒，松手观察回弹。按住释放钮让弹匣滑落，拖动可接手。')
 }
 function idle(){
  if(world.fracture>=0){
   const result=world.missed?'动量不足，未击发。':count?'已击发 '+count+' 发。':''
   message(partName(world.fracture)+'破裂',result+'可点「破裂帧」回看。重试会保留编辑设置。',true)
  }
  else if(!world.held)message('已松手','左键点击落下的枪身拾起。拖动空白区域可旋转视角。')
  else if(fault){
   const info=world.blocked?'可回看出口处的接触帧，或继续操作模型。':recovering()?'动量 '+world.visual.momentum+' / '+minMomentum+'。拖动'+(room===1?'透视图中的'+partName(0):'模型上的'+titles[0])+'，观察未击发弹。':fault==='未能接触'?'活动件走完行程，没有碰到虚拟弹。可回看这次运动。':'物体保留在接触处。'
   const frame=boardFrame(),hit=world.tape[frame]?.illustration.boardHit
   message(fault,hit?movingName(hit)+'碰到'+partName(hit.index)+'。点「'+contactName(hit)+'」回看。':info,true)
  }
  // A resting factory surface stays in the contact trace. Only an
  // impact or a player plate takes the place of the live action prompt.
  else if(world.visual.boardHit&&(world.visual.boardHit.speed>0||world.visual.boardHit.index>=7)){
   const hit=world.visual.boardHit
   message(partName(hit.index)+' 接触',movingName(hit)+'正在抵住'+partName(hit.index)+'。可从运动记录回看。',true)
  }
  else if(world.visual.unfired&&world.visual.phase===5)message('未击发弹已抛出','未计入发射数。可逐帧回看这次拖动。')
  else if(id===KAR)classicIdle()
  else if(world.opened)message('释放钮受压',heldPart===1?'继续拖动弹匣，松手时释放钮回弹。':world.installed?'按住让弹匣滑落，拖动可接手。':'匣座空置，松手时释放钮回弹。')
  else if(!world.installed)message('匣座空置',world.spares?'将备用匣拖到匣口。可用手托住，松手后观察是否滑落。':'可拾取落下的弹匣，或点「备用匣」。')
  else if(id===COLT&&world.motion.catch&&ammo)classicIdle()
  else if(world.spares||focus===1)message('手动换匣',room===1?'金色是释放钮总成，蓝灰色是弹匣横边。黄点标出接触位置。':'按住释放钮直接拖出弹匣，松手时按钮回弹。直接拉弹匣可检查卡合。')
  else if(id===COLT)classicIdle()
  else if(!world.supported)message('手动操作','向左拖动'+titles[0]+'，松手后观察下方特写。')
  else if(!ammo)message('弹匣已空','点「备用匣」，将新弹匣拖向匣口。')
  else message('可以试射',room===1?'按住扳机试射，松开后可回看。':'拖动枪身晃动，按住扳机试射。')
 }
 function boardFrame(){
  const tape=world.tape
  let found=-1
  for(let i=0;i<tape.length;i++){
   const hit=tape[i].illustration.boardHit
   if(hit&&(found<0||hit.speed>tape[found].illustration.boardHit.speed))found=i
  }
  return found
 }
 function touchFrame(){
  const t=world.tape
  const crack=t.findIndex((f,i)=>i>0&&f.illustration.fracture!==t[i-1].illustration.fracture)
  if(crack>=0)return crack
  const plate=boardFrame()
  if(plate>=0)return plate
  const blocked=t.findIndex(f=>f.illustration.contact===4)
  if(blocked>=0)return blocked
  const miss=t.findIndex(f=>f.illustration.phase===2&&f.illustration.unfired)
  if(miss>=0)return miss
  const impact=t.findLastIndex(f=>f.illustration.contact===2)
  if(impact>=0)return impact
  if(kind===titles[0])return t.findIndex(f=>f.motion.contact>0)
  if(kind==='弹匣'||kind==='换匣'){
   let peak=-1
   for(const [i,f] of t.entries())if(f.illustration.buttonHit&&(peak<0||f.motion.padForce>t[peak].motion.padForce))peak=i
   return peak
  }
  return t.findIndex(f=>f.contact>=7)
 }
 function chart(){
  display()
  const v=[]
  const spring=id<KAR&&focus===3&&world.visual.damage[0]>=1
  let peak=0;peakAt=0
  for(const f of world.tape){
   const val=spring?f.motion.spring:kind==='防尘盖'?f.motion.lid:measure(f.motion,focus,kind,f.illustration.carried,id)
   v.push(val)
   if(Math.abs(val)>peak){peak=Math.abs(val);peakAt=v.length-1}
  }
  at=Math.min(at,total())
  $('empty').hidden=!!v.length
  $('time').max=String(Math.max(total(),1));$('time').value=String(at)
  text('frame',at+' / '+total())
  text('play',playing?'暂停':'回放')
  if(!v.length)text('number','等待记录')
  else text('number',kind+(count||world.visual.momentum!==null||kind==='试射'||kind==='排障'?'　'+fmt(count)+' 发':review?'逐帧回看':''))
  const internal=id>=KAR?striker()+'蓄力':'枪机位移'
  text('result',(spring?'弹簧末端位移':kind==='防尘盖'?'盖板转角':focus===3?internal:focus===1&&id===KAR?clipName()+'行程':!focus&&['晃动','跌落'].includes(kind)?titles[0]+'垂向位移':titles[focus]+'相对位移')+(review?'　回看':''))
  if(!v.length)text('inspect',id===KAR?'拖动拉柄、'+clipName()+'或试射后可逐帧回看':'试射、晃动或换匣后可逐帧回看')
  else if(world.visual.boardHit&&(review||focus!==1||!world.visual.carried&&!world.motion.tab)){
   const hit=world.visual.boardHit
   text('inspect',partName(hit.index)+'与'+movingName(hit)+'接触，相对速度 '+hit.speed.toFixed(2))
  }
  else if(focus===1&&id===KAR)text('inspect',clipName()+'行程 '+percent(world.motion.strip)+'　弹仓余量 '+world.visual.ammo)
  else if(world.visual.momentum!==null){
   const hit=world.tape.findLast((f,i)=>i<=at&&f.illustration.contact===2)?.illustration
   const input=hit?(hit.pressed?'　扳机按下':'　扳机松开'):''
   text('inspect','碰撞时重量 '+Math.round(100*world.visual.weight)+'%'+input)
  }
  else if(focus===1&&(world.visual.showMag||world.visual.carried)){
   const m=world.motion
   text('inspect','释放钮行程 '+Math.round(100*m.tab)+'%　弹匣位移 '+(world.visual.carried?.d??m.seat).toFixed(3))
  }
  else if(id>=KAR)text('inspect',partName(0)+'后移 '+percent(1-world.motion.stroke)+'　'+striker()+'蓄力 '+percent(world.motion.pad))
  else if(kind==='防尘盖')text('inspect','拖动时间条查看防尘盖开合')
  else if(focus===3)text('inspect','拖动时间条，逐帧查看透视动作')
  else text('inspect','拖动时间条，切换部位查看同一帧')
  const touch=touchFrame()
  $('touch').hidden=touch<0
  if(touch>=0)text('touch',(world.tape[touch].illustration.fracture>=0?'破裂帧':world.tape[touch].illustration.boardHit?contactName(world.tape[touch].illustration.boardHit):world.tape[touch].illustration.phase===2?'碰撞':'接触')+'　'+touch+' 帧')
  graph($('trace'),v,at)
 }
 function update(){
  pressed('markers',markers)
  pressed('touchTrigger',world.pressed)
  $('touchTrigger').disabled=review
  world.wearEnabled=wearEnabled
  $('wearToggle').setAttribute('aria-checked',String(wearEnabled))
  text('wearState',wearEnabled?'开':'关')
  world.dust=dust;world.resistance=resistance;world.focus=focus;world.inspectPull=watchPull()
  text('part0',titles[0]);text('part1',titles[1])
  text('model',names[slot]);text('caliber',models[slot].caliber);text('country',room===0?models[slot].country:room===1?models[slot].section:room===3?'拆装台　'+world.bench.list.size+' 个分件':(world.mode==='free'||world.mode==='persp'?'自由视角':world.mode==='top'?'俯视':'侧视')+'　游戏布局')
  text('mag',id===KAR?clipName():'备用匣')
  $('mag').hidden=room===2||room===3&&!world.bench.operate
  $('tableView').hidden=$('benchSee').hidden=room!==3
  $('markers').hidden=room===3&&!world.bench.operate
  pressed('benchSee',benchSee)
  drawTable()
  $('mag').disabled=!world.held||heldPart>=0||review
  pressed('mag',world.spares)
  for(const [i,key] of ['outside','xray','design','teardown'].entries())pressed(key,room===i)
  $('design').disabled=world.pressed
  $('cameraHint').hidden=$('focusPart').hidden=room!==2
  $('section').hidden=room!==1
  $('shellHide').hidden=!room||room===3;pressed('shellHide',hide)
  text('shellHide',hide?'显示外壳':'隐去外壳')
  $('part3').hidden=room!==1;pressed('part3',focus===3)
  const custom=plan().mode===2||id===1&&plan().mode===1
  const single=id===KAR?'手动单发':id===COLT?'半自动':'单发'
  if($('preset').options[1].textContent!==single)$('preset').options[1].textContent=single
  $('preset').options[0].hidden=id>=KAR
  $('preset').options[1].hidden=id===1&&plan().mode!==1
  $('preset').options[2].hidden=plan().mode!==2
  $('preset').value=plan().mode
  $('preset').disabled=world.pressed||id>=KAR||id===1&&!custom
  $('preset').classList.toggle('custom',custom)
  $('preset').setAttribute('aria-label',custom?'自定试射模式':'原样射击模式')
  const bounds=world.bounds
  const [lo,hi]=focus===2?bounds.finger:bounds.rock
  if(focus!==1)text('rangeLabel',focus===2?'转动范围 '+((hi-lo)*180/Math.PI).toFixed(1)+'°':
   '上下间隙 '+(hi-lo).toFixed(3)+'　相对值')
  $('fromSaved').disabled=!finalPlans[slot]||!!fixed()
  $('lockDraft').disabled=!!fixed()
  const stock=clean()||!id&&plan().mode===1&&JSON.stringify(plan())===JSON.stringify({...def(slot),mode:1})
  text('version',(fixed()?'定型稿':stock?'原样':'试制稿')+(custom?'　自定':''))
  $('zoomTitle').hidden=focus!==3&&!(watchPull()&&focus===0)
  text('partTitle',focus===3?(id>=KAR?models[slot].section:id?'双簧枪机':'单簧枪机'):titles[focus])
  for(const key of ['persp','left','right','top','section'])pressed(key,world.mode===key)
  for(let i=0;i<3;i++)pressed('part'+i,focus===i)
  pressed('dust',dust);pressed('highDrag',resistance);pressed('clean',!dust&&!resistance);pressed('sound',sound.enabled);pressed('slow',slow)
  $('restore').disabled=$('recover').disabled=world.pressed
  $('save').disabled=!!fixed()
  $('restore').disabled||=clean()
  $('recover').disabled||=!finalPlans[slot]||!!fixed()
  root.classList.toggle('extracting',recovering())
  $('releasePin').classList.toggle('down',world.opened)
  for(const key of ['time','play','impact'])$(key).disabled=world.pressed||total()===0
  $('exit').hidden=!review
  chart()
 }
 function releaseTrigger(){
  inputs.clear();world.pressed=false
 }
 function finish(){
  running=false;world.stopLog()
 }
 function clear(){
  finish();review=playing=false;world.seek(null);world.clearTape()
  kind='';count=at=tail=0;fault=''
 }
 let loadedId=0
 function load(i){
  const changed=i!==loadedId
  if(changed)rememberTable()
  if(changed)world.spares=false
  board.enable(false);releaseTrigger();clear();slot=i;id=models[i].base;fault=''
  root.classList.toggle('rifle',id===KAR)
  root.classList.toggle('pistol',id===COLT)
  primary.forEach((m,i)=>pressed(m.key,slot===i))
  pressed('library',slot>=primary.length)
  setPlan()
  if(room===3&&changed)world.view('table')
  else if(changed&&(id>=KAR||models[loadedId].base>=KAR))world.view('persp')
  ready=true
  loadedId=slot
  if(room===2)board.enable(true)
  idle();update();world.render()
 }
 function start(name){
  const append=(world.retained||heldPart>=0||world.grabbing)&&world.tape.length>0
  if(!append)clear()
  else {finish();review=playing=false;world.seek(null)}
  kind=name;running=true;world.beginLog(append)
 }
 function settings(){
  if(review){playing=review=false;world.seek(null)}
  if(!running&&!world.retained)clear()
  update();idle();world.render();persist()
 }
 function begin(source='pointer'){
  if(room===2||review||modal())return
  advanceTime()
  if(!inputs.size){
   sound.open();start('试射')
   world.pressed=true;tail=170
   message('扳机按下',heldPart===1?'弹匣仍可移动，松开扳机后继续抓取。':id>=KAR?'每次按下均记录一次输入。松开后可再次按下。':'可随时拖动活动件，松手后观察后续运动。')
  }
  inputs.add(source)
  update()
 }
 function stop(source='pointer'){
  if(!inputs.has(source))return
  advanceTime(true)
  inputs.delete(source)
  if(!inputs.size){
   releaseTrigger()
   if(id===COLT&&world.motion.catch&&heldPart<0)idle()
   else if(running&&!fault&&world.fracture<0)message('扳机松开','运动仍在继续。可在记录中查看碰撞时的输入。')
   update()
  }
 }
 function magView(){
  if(review||room===2||!world.held||heldPart>=0)return
  world.spares=!world.spares
  if(world.spares)focus=1
  update();idle();world.render()
 }
 function startGrab(){
  if(!world.held||review||modal())return false
  sound.open()
  if(!inputs.size&&(!running||kind!=='晃动'||total()>820))start('晃动')
  tail=185
  message('晃动测试','松手后，观察各部件的余摆和停稳过程。')
  update();return true
 }
 function fail(reason){
  fault=reason;at=total();tail=Math.max(tail,120)
  if(recovering())focus=room===1?3:0
  idle();update()
 }
 function step(){
  const before=world.supported,installed=world.installed,contact=!!world.buttonHit,fracture=world.fracture
  const caught=id===COLT&&!!world.motion.catch
  const outcome=world.step()
  ammo=world.ammo
  if(outcome==='shot'){
   fault=''
   sound.play('shot',id)
   count++
   tail=103
   if(heldPart===1)message('已试射 '+count+' 发','弹匣仍在手中。可以继续拖动，或松手观察。')
   else if(id>=KAR)message('已试射 '+count+' 发',id===KAR?'可再次拖动拉柄，或回看这次试射。':'可观察套筒和'+striker()+'的动作，松开扳机后可再次按下。')
   else if(!world.pressed)message('碰撞击发 '+count+' 发','扳机已松开，继续记录后续运动。')
   update()
  }
  if(world.fracture!==fracture){
   tail=Math.max(260,tail);idle();update()
  }
  if(heldPart===1&&world.buttonHit&&!contact)sound.play('tap')
  if(installed!==world.installed){
   if((heldPart<0||heldPart===4)&&!inputs.size)idle()
   update()
  }
  if(outcome==='weak')fail('动量不足')
  else if(outcome==='empty')fail('未能击发')
  else if(world.blocked&&fault!=='出口受阻')fail('出口受阻')
  else if(!world.blocked&&fault==='出口受阻'||world.ejected){fault='';idle();update()}
  else if(id<KAR&&world.arrived&&!outcome&&!world.reached&&!world.blocked&&kind==='试射'){
   if(count&&!ammo&&world.installed){
    message('弹匣已空','已记录 '+count+' 发。')
   }else fail('未能接触')
  }
  // The moving subassembly can change support while other bodies are
  // still moving. Update its readout without stopping the recorder.
  if(id===COLT&&caught!==!!world.motion.catch&&heldPart<0){idle();update()}
  if(before!==world.supported&&!world.pressed&&heldPart<0){
   // Report a change of support immediately, even while the recorder
   // continues sampling the rest of a manual stroke.
   if(id<KAR&&kind===titles[0]&&!count&&!fault)idle()
   update()
  }
  if(!running)return
  at=total()
  if(world.grabbing||heldPart>=0||inputs.size){tail=Math.max(170,tail);return}
  if(--tail<=0&&world.resting){
   finish()
   // A transient touch stays on the timeline. Once the manual stroke is
   // supported, report the live contacts and stock instead of a past peak.
   const supportedStroke=world.supported&&!count&&(id<KAR?kind===titles[0]:arrived(world.visual))
   if(supportedStroke||id===COLT&&world.motion.catch||world.fracture>=0||fault||world.visual.unfired&&world.visual.phase===5)idle()
   else if(boardFrame()>=0){
    const hit=world.tape[boardFrame()].illustration.boardHit
    message(partName(hit.index)+' 接触',movingName(hit)+'碰到'+partName(hit.index)+'。点「'+contactName(hit)+'」回看。',true)
   }
   else if(id>=KAR&&kind!=='晃动')idle()
   else if(kind==='试射'&&count)message('试射完成','已记录 '+count+' 发。可拖动时间条或切换部位查看同一时刻。')
   else if(count)message('发生击发','本次操作记录到 '+count+' 发。点「碰撞」回看。',true)
   else if(kind===titles[0])idle()
   else if(kind==='晃动')message('晃动记录完成','拖动时间条，观察活动件在换向、碰撞和停稳时的位移。')
   else idle()
   update()
  }
 }
 function scrub(n){
  if(world.pressed||heldPart>=0||!total())return
  finish();playing=false;review=true;at=Math.min(total(),Math.max(0,n));world.seek(at);update()
 }
 function command(){
  const choose=i=>{if(i!==slot){load(i);persist()}}
  primary.forEach((m,i)=>button(m.key,()=>choose(i)))
  library($,()=>slot,choose,()=>{releaseTrigger();update()})
  for(const key of ['persp','left','right','top','section'])button(key,()=>changeView(key))
  for(const [n,k] of ['outside','xray','design','teardown'].entries())button(k,()=>changeRoom(n))
  button('try',()=>changeRoom(1))
  button('tableView',()=>changeView('table'))
  button('benchSee',()=>{
   benchSee=!benchSee;world.animateView(benchSee,false,false)
   root.querySelector('.studio').classList.toggle('revealed',benchSee)
   update()
  })
  button('retry',()=>load(slot))
  button('shellHide',()=>{hide=!hide;world.animateView(!!room,hide,room===2);update()})
  button('part3',()=>{focus=3;update();world.render()})
  $('preset').onchange=()=>{plan().mode=+$('preset').value;world.preset=plan().mode;update();persist()}
  stageButtons.forEach((btn,i)=>btn.onclick=()=>{
   const tape=world.tape
   const idx=world.visual.index
   let t=tape.findIndex(f=>f.illustration.phase===i+1&&f.illustration.index===idx)
   if(t<0)t=tape.findIndex(f=>f.illustration.phase===i+1)
   if(t>=0){
    let end=t
    while(i!==4&&tape[end+1]?.illustration.phase===i+1)end++
    focus=3;scrub(Math.round((end+t)/2));world.render()
   }
  })
  button('touch',()=>scrub(touchFrame()))
  $('trace').onpointerdown=e=>{
   if(!total()||world.pressed)return
   if(!$('trace').hasPointerCapture(e.pointerId))$('trace').setPointerCapture(e.pointerId)
   const b=$('trace').getBoundingClientRect()
   scrub(Math.round(total()*(e.clientX-b.left-7)/(b.width-14)))
  }
  $('trace').onpointermove=e=>{if($('trace').hasPointerCapture(e.pointerId))$('trace').onpointerdown(e)}
  $('viewer').addEventListener('pointermove',e=>{if(e.buttons&3)for(const key of ['persp','left','right','top','section'])pressed(key,world.mode===key)})
  button('in',()=>{world.zoomBy(1.16);world.render()})
  button('out',()=>{world.zoomBy(1/1.16);world.render()})
  function drop(){
   advanceTime()
   if(world.held){if(!inputs.size)start('跌落');tail=390}
   else finish()
   world.drop()
   idle();world.render();update()
  }
  world.onGrab=startGrab
  function toggleCover(){
   if(id!==1||!world.held||room===2||review||heldPart>=0)return
   const shut=!world.closed
   if(!inputs.size){start('防尘盖');tail=138}
   world.cover(shut);sound.open();sound.play('tap')
   idle();update();world.render()
  }
  button('markers',()=>{markers=!markers;update();world.render();persist()})
  world.hands.events={
   drop,cover:toggleCover,recovering,showMark:()=>markers,
   markers:i=>markers&&(room!==3||world.bench.operate)&&(id===KAR?i===0||i===2||i===5&&world.spares:world.spares?[1,4,5].includes(i):room===0||i===0||i===3||(i===1||i===4)&&focus===1),
   available:()=>!review&&room!==2&&(room!==3||world.bench.operate)&&!modal(),
   start(part,pickup){
    if(!this.available())return false
    advanceTime()
    if(id===KAR&&part===5){
     focus=1
     if(!inputs.size)start(clipName())
     heldPart=5;world.hold(5,0)
     tail=180;sound.open()
     message(slot===KAR?'桥夹补充':'补充弹匣','向下拖动标记，观察弹仓余量。松手时结束本次拖动。')
     update();return true
    }
    if(part===1&&!world.installed)return false
    if(id!==KAR&&(part===1||part===4||part===5||part===7)){
     focus=1
     if(!inputs.size)start(part===5?'换匣':'弹匣')
     heldPart=part===4&&(id===COLT||!world.installed)?4:1
     if(heldPart===1)world.holdMag(part===5,pickup)
     tail=180;sound.open()
     if(part===4){world.releasePad(true);sound.play('tap');idle()}
     else message('手动换匣','托住弹匣时也能按扳机，松手后观察弹匣是否滑落。')
     update();return true
    }
    sound.open()
    if(part===2){if(room===0)focus=2;begin();return true}
    if(part!==0&&part!==SLIDE)return false
    const name=part===SLIDE?partName(0):titles[0]
    if(!running||kind!=='试射')start(recovering()?'排障':name)
    heldPart=0
    if(part===SLIDE||room===1&&focus!==0)focus=3
    else focus=0
    world.hold(part,0);tail=130
    message('手动操作 '+name,id===KAR?'向左拖开，向右拖回。松手可停在中途。':id===COLT?'松手后观察套筒回弹和'+striker()+'动作。':'拖动时可同时按扳机。松手后，活动件继续运动。')
    update();return true
   },
   moveMag(x,d){
    // Settle the previous drag target before a new pointer sample replaces it.
    if(heldPart===4){heldPart=1;idle()}
    else advanceTime(true)
    world.moveMag(x,d)
   },
   move(part,amount){world.hold(part,id===KAR&&part===5?Math.max(0,Math.min(1,amount)):amount)},
   end(part){
    if(part===2){stop();return}
    advanceTime(true)
    if(part===4)world.releasePad(false)
    const held=heldPart
    heldPart=-1
    if(held===5){
     world.release(5);ammo=world.ammo;tail=155
     idle();update();return
    }
    if(held===4){idle();update();return}
    if(held===1){
     const fell=world.release(1)
     ammo=world.ammo;tail=185
     if(!world.installed&&world.held)world.spares=true
     if(fault)idle()
     else if(!fell)message('已松手','观察弹匣位移和释放钮间距。')
     else if(world.installed){if(kind!=='试射')kind='弹匣落下';message('弹匣落下','原匣仍在。可重新抓取落下的弹匣。')}
     else message('弹匣已脱离','可重新抓起落下的弹匣，或将备用匣拖向匣口。')
     update();return
    }
    world.release(part)
    tail=155
    if(id===KAR||world.fracture>=0||fault||world.visual.unfired&&world.visual.phase===5||id<KAR&&world.supported)idle()
    else message('松开'+(part===SLIDE?partName(0):titles[0]),'正在记录运动和接触。')
    update()
   }
  }
  button('wearToggle',()=>{wearEnabled=!wearEnabled;update();persist()})
  button('slow',()=>{slow=!slow;update();persist()})
  button('sound',()=>{sound.enabled=!sound.enabled;sound.open();sound.play('tap');persist();update()})
  button('help',()=>{releaseTrigger();update();$('guide').hidden=false;$('guide').querySelector('section').scrollTop=0;$('close').focus({preventScroll:true})})
  button('close',()=>{$('guide').hidden=true;$('help').focus({preventScroll:true})})
  for(const key of ['clean','dust','highDrag'])button(key,()=>{
   if($(key).getAttribute('aria-pressed')==='true')return
   dust=key==='dust';resistance=key==='highDrag';settings()
   if(resistance)message('高阻工况','运动阻力增大。试射后可检查碰撞动量。')
   if(dust)message('积尘工况','活动件的阻力已增加。拖动枪身观察运动变化。')
  })
  for(let i=0;i<3;i++)button('part'+i,()=>{focus=i;if(!running&&!review)idle();update();world.render();persist()})
  function applyPlan(layout){
   if(room===2)board.remember()
   rememberTable();plans[slot]=layout;load(slot);persist()
  }
  for(const k of ['restore','basePlan'])button(k,()=>applyPlan(def(slot)))
  for(const k of ['save','lockDraft'])button(k,()=>{
   finalPlans[slot]=clone(plan())
   const ok=persist()
   if(room===2)text('tip',ok?'已定型。可在修改后取回这一版。':'只在本次打开期间保留。')
   update();message('已定型',ok?'已保存 '+names[slot]+' 的布局、材质和模式。':'浏览器未提供本地存储，仅在本次打开期间保留。')
  })
  for(const k of ['recover','fromSaved'])button(k,()=>applyPlan(clone(finalPlans[slot])))
  button('play',()=>{
   if(playing){playing=false;update();return}
   finish();if(at===total())at=0
   playing=review=true;playTime=0;world.seek(at);update()
  })
  button('impact',()=>scrub(peakAt))
  button('exit',()=>{at=total();review=playing=false;world.seek(null);idle();update()})
  $('time').oninput=()=>scrub(+$('time').value)
  button('mag',magView)
  const trigger=$('touchTrigger')
  trigger.onpointerdown=e=>{
   if(e.button!==0)return
   e.preventDefault()
   trigger.setPointerCapture(e.pointerId)
   begin(e.pointerId)
  }
  trigger.onpointerup=trigger.onpointercancel=trigger.onlostpointercapture=e=>stop(e.pointerId)
  window.addEventListener('keydown',e=>{
   if(e.code!=='Space'||e.ctrlKey||e.metaKey||e.altKey||room===2||modal())return
   e.preventDefault()
   if(!e.repeat)begin('space')
  })
  window.addEventListener('keyup',e=>{if(e.code==='Space')stop('space')})
  function releaseAll(){if(inputs.size){releaseTrigger();idle();update()}}
  window.addEventListener('blur',releaseAll)
  window.addEventListener('pagehide',()=>{if(world.bench.open||!world.held||world.bench.dirty||world.bench.free.size||tables[slot]||world.ammo!==capacity)persist()})
  document.addEventListener('visibilitychange',()=>{if(document.hidden)releaseAll()})
 }
 command();world.ring=kind=>sound.play(kind)
 $('loading').hidden=true
 load(slot)
 const resize=new ResizeObserver(()=>{world.render();chart()})
 resize.observe(root);resize.observe($('viewer'))
 let last=performance.now(),balance=0
 function advanceTime(flush=false){
  const limit=heldPart===1?.5:.1
  const now=performance.now(),elapsed=Math.min(limit,(now-last)/1000)
  last=now
  if(room!==2&&!review&&!modal()&&!world.idle){
   // Preserve a missed render interval for an input change. When the
   // solver is slower than wall time, slow the simulation clock instead
   // of accumulating work that blocks the next pointer event.
   balance=Math.min(limit,balance+elapsed*(slow?.25:1))
   while(balance>=dt){
    balance-=dt;step()
    if(!flush&&performance.now()-now>=7){
     // A tray gesture can turn a corner while frames are missing. Keep
     // that target's remaining time until the next movement samples it.
     if(heldPart!==1)balance%=dt
     break
    }
   }
   // A synchronous input flush must not charge its own CPU time to the
   // following pointer sample. Every physics step still has duration dt.
   if(flush)last=performance.now()
  }else balance=0
  return elapsed
 }
 function frame(){
  const redraw=world.active,elapsed=advanceTime()
  if(modal()){requestAnimationFrame(frame);return}
  if(room!==2&&!review){
   if(redrawTable){redrawTable=false;ammo=world.ammo;update();world.render()}
   else if(redraw||world.active)world.render()
   if(world.bench.dirty&&!world.bench.grabbed&&performance.now()-lastSave>850){
    lastSave=performance.now()
    if(persist()&&!world.bench.active)world.bench.saved()
   }
   if(running)chart()
   else if(focus===1&&(redraw||world.active))displayTray(world.visual)
  }
  if(playing){
   playTime+=elapsed*(slow?.0625:.25)
   const n=Math.floor(playTime/dt)
   if(n){playTime-=n*dt;at=Math.min(total(),at+n);if(at===total())playing=false;world.seek(at);chart()}
  }
  drawPhysics()
  requestAnimationFrame(frame)
 }
 requestAnimationFrame(frame)
 // TEST_HOOK
}
init().catch(error=>{
 $('loading').hidden=false
 text('loading','载入失败。请用支持 WebGL 2 的浏览器打开，确认硬件加速已启用。')
 console.error(error)
})
