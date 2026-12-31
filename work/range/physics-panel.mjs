function format(v){
 if(!Number.isFinite(v))return '未采样'
 if(!v)return '0'
 return v<.001||v>=1e4?v.toExponential(3):String(+v.toPrecision(4))
}

export function physicsPanel(world,$){
 const toggle=$('physicsToggle'),target=$('physicsTarget'),data=$('physicsData')
 const axes=data.querySelectorAll('td b'),metrics=data.querySelectorAll('[data-metric]')
 const text=(node,value)=>{if(node.textContent!==value)node.textContent=value}
 let enabled=false,table,key,next=0
 toggle.onclick=()=>{
  enabled=!enabled
  toggle.setAttribute('aria-checked',enabled)
  target.hidden=!enabled
  data.hidden=true
  next=0
  if(!enabled){world.bench.physics?.(null);table=null}
  draw()
 }
 function draw(){
  if(!enabled)return
  // Trial mode hides the selection highlight but keeps the inspected part.
  const t=world.bench,now=performance.now()
  if(table&&(!t.open||table!==t||key&&!t.selected)){
   table.physics?.(null)
   table=null
  }
  if(!t.open)return
  if(table===t&&key===t.selected&&now<next)return
  table=t;key=t.selected;next=now+100
  const part=t.list.get(key)
  text(target,part?key+' '+part.name:'请点选零件')
  data.hidden=!part
  if(!part)return
  const sample=t.physics(key)
  text($('physicsKind'),sample.kind)
  text($('physicsSource'),sample.source)
  axes.forEach((cell,i)=>{
   const state=sample.axes[i]
   if(cell.textContent!==state){cell.textContent=state;cell.dataset.state=state}
  })
  for(const cell of metrics)text(cell,format(sample[cell.dataset.metric]))
 }
 return draw
}
