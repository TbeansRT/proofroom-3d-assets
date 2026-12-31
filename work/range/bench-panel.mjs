const groupTitles={A:'主体与外壳',B:'可动部件',C:'握持与支承',D:'瞄具',E:'内部件',P:'手绘板件'}
const marks={'随匣取下':'随匣','随组取下':'随组','已松开':'已松开','已隐藏':'已隐藏','已离位':'已离位'}
export function benchPanel(world,$,wake){
 let current=null,rows=new Map(),prev=null,filter='*'
 const tabs=$('partTabs'),shelves=$('partRows')
 function select(key){
  const t=world.bench
  if(t.operate)t.operate=false
  t.select(key);draw(true);world.render()
 }
 function setFilter(k){
  filter=k
  for(const btn of tabs.children)btn.setAttribute('aria-pressed',btn.value===filter)
  for(const [key,row] of rows)row.hidden=filter!=='*'&&(filter==='-'?!world.bench.off(key):filter!==key[0])
  for(const shelf of shelves.children)shelf.hidden=![...shelf.children].some(x=>x.tagName==='BUTTON'&&!x.hidden)
 }
 function populate(t){
  current=t;rows.clear();prev=null
  shelves.replaceChildren();tabs.replaceChildren();shelves.scrollTop=0
  let family,group
  for(const {key,name} of t.list.values()){
   if(family!==key[0]){
    family=key[0];group=document.createElement('div');group.className='shelf'
    const title=document.createElement('h3')
    title.textContent=groupTitles[family]
    group.append(title);shelves.append(group)
   }
   const row=document.createElement('button'),id=document.createElement('b'),mark=document.createElement('i')
   row.dataset.piece=key;id.textContent=key
   row.append(id,name,mark)
   row.onclick=()=>select(key)
   group.append(row);rows.set(key,row)
  }
  const filters=[['*','全部'],['A','主体'],['B','活动'],['C','握持'],['D','瞄具'],['E','内件'],['P','手绘'],['-','已拆']]
  for(const [id,label] of filters){
   if(id==='P'&&!t.list.has('P1'))continue
   const button=document.createElement('button')
   button.value=id;button.textContent=label
   button.onclick=()=>{
    setFilter(id);shelves.scrollTop=0;prev=null
    if(rows.get(t.selected)?.hidden){t.select(null);world.render()}
    draw(true)
   }
   tabs.append(button)
  }
  setFilter('*')
 }
 function draw(reveal=false){
  const t=world.bench
  if(!t.open)return
  if(t!==current)populate(t)
  const offBtn=tabs.lastElementChild
  offBtn.disabled=!t.free.size
  if(filter==='-'){
   setFilter(offBtn.disabled?'*':'-')
   if(offBtn.disabled)prev=null
   else if(prev&&prev===t.selected&&!t.off(prev))t.select(null)
  }
  const k=t.operate?null:t.selected,s=t.list.get(k),status=t.status(k)
  const e=t.free.get(t.ownerOf(k)),child=e&&e.key!==k,blocked=!child&&e?.blocker
  const unavailable=!e&&status!=='在位'
  if(k&&rows.get(k).hidden)setFilter('*')
  let attached=0
  for(const [id,row] of rows){
   const tag=t.status(id)
   if(tag==='在位')attached++
   const mark=row.lastElementChild,label=marks[tag]||''
   if(mark.textContent!==label)mark.textContent=label
   row.classList.toggle('free',t.off(id))
   row.classList.toggle('unavailable',!t.off(id)&&tag!=='在位')
   row.setAttribute('aria-pressed',id===k)
   row.title=t.list.get(id).name+'（'+tag+'）'
  }
  $('partCount').textContent=attached+' / '+t.list.size+' 在位'
  $('partSelected').textContent=t.operate?$('state').textContent||'试动模型':s?s.name:'选取零件'
  $('partStatus').textContent=t.operate?'余量 '+world.ammo:!child&&e?.returning?'对位中':status
  $('takeMode').setAttribute('aria-pressed',!t.operate);$('tryMode').setAttribute('aria-pressed',t.operate)
  let hint=t.notice
  if(t.operate)hint=$('message').textContent||'拖动活动件，用空格或屏幕扳机试射。'
  else if(!s)hint=filter==='-'?'点选一件，查看可用操作。':'直接拖出部件，或在清册点选后取下。'
  else if(unavailable)hint=status==='已隐藏'?'此件已隐藏，无法在台上操作。':'此件已离位，当前无法从模型取下。'
  else if(child)hint=e.returning?'正在随 '+e.key+' 对位，仍可单独拆出。':'随 '+e.key+' 移动。点「拆出」单独取下。'
  else if(blocked)hint='碰到'+t.list.get(blocked).name+'，可换个方向拖动。'
  else if(e?.caught)hint='已松开，尚未脱离。可换个方向拖动。'
  else if(e?.returning)hint='正在对位，拖动可打断。'
  else if(!hint&&e?.bundle?.length)hint='共 '+(e.bundle.length+1)+' 件，含 '+e.bundle.length+' 件'+(k===t.reg.pack?'随匣':'随组')+'部件。'
  $('benchHint').textContent=hint||(e?'金色是选中件，绿色是原位。拖动拿起，松手放下。':'拖出金色部件或点「取下」。可切换透视观察内层。')
  $('contactPart').hidden=!blocked
  if(blocked){
   $('contactPart').textContent='选中碰到的部件　'+blocked+' '+t.list.get(blocked).name
   $('contactPart').onclick=()=>{select(blocked);rows.get(blocked).focus({preventScroll:true})}
  }
  $('partAction').textContent=child?'拆出':e?.returning?'松手':e?'装回':'取下'
  $('turnPart').disabled=!e
  $('locatePart').disabled=unavailable
  $('partAction').disabled=unavailable
  $('tableView').setAttribute('aria-pressed',world.mode==='table')
  if(k&&prev!==k){
   const r=rows.get(k).getBoundingClientRect(),p=shelves.getBoundingClientRect()
   if(r.bottom>p.bottom||r.top<p.top)shelves.scrollTop+=r.top-p.top-p.height*.45
   if(reveal)rows.get(k).scrollIntoView({block:'nearest'})
  }
  prev=k
 }
 for(const [id,action] of Object.entries({
  takeMode:t=>{t.operate=false},tryMode:t=>{t.operate=true},
  locatePart:t=>{const box=t.focus();if(box&&!box.isEmpty())world.framing.focus(box)},
  turnPart:t=>t.rotate(),
  partAction:t=>t.free.has(t.selected)?t.fit():t.remove()
 }))$(id).onclick=()=>{
  wake();action(world.bench);draw();world.render()
 }
 return draw
}
