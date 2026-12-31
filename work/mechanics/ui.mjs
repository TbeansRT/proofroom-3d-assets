import {icon} from './icons.mjs'
export const $=id=>document.getElementById(id)
export const esc=text=>String(text??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
export const fmt=(n,places=3)=>Number.isFinite(n)?(n!==0&&Math.abs(n)<10**-places?n.toExponential(1):n.toFixed(places)):'未取得'
export const badge=(m)=>/^#[\da-f]{6}$/i.test(m)?m:'#327b80'
export const key='mechanical-table-v1'
// Milliseconds of wall time available for a batch, never a simulation step.
// At 30 Hz eight steps are due. Reserve part of the frame for input and drawing,
// keep the old allowance on fast displays and yield promptly after a long stall.
export const stepBudgetMs=frameMs=>Math.min(25,Math.max(10,frameMs*.75))
let timer
export function clearNotice(){
  clearTimeout(timer)
  $('status').textContent=''
}
export function notify(message){
  clearNotice()
  $('status').textContent=message
  timer=setTimeout(()=>$('status').textContent='',4000)
}
export function modal(title,content){
  const d=$('modal')
  d.querySelector('h2').textContent=title
  $('modalBody').innerHTML=content
  if(!d.open)d.showModal()
  d.scrollTop=0
  return $('modalBody')
}
export function choose(title,rows,done){
  const field=modal(title,'<div class="options">'+rows.map(r=>'<button'+(r.active?' class="active"':'')+'>'+(r.color?'<i class="swatch" style="background:'+badge(r.color)+'"></i>':'')+'<span>'+esc(r.title)+(r.note?'<small>'+esc(r.note)+'</small>':'')+'</span>'+(r.info?'<b>'+esc(r.info)+'</b>':icon('next'))+'</button>').join('')+'</div>')
  field.querySelectorAll('button').forEach((b,i)=>b.onclick=()=>{$('modal').close();done(i)})
}
export function download(value,name){
  const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}))
  const a=document.createElement('a')
  a.download=name+'.json';a.href=url;a.click()
  setTimeout(()=>URL.revokeObjectURL(url),1500)
}
export const names={fixed:'固定连接',hinge:'转动副',slider:'滑动副',cylinder:'圆柱副',planar:'平面副',ball:'球副',spring:'弹簧'}
export function rows(entries,tag='dd'){
  return entries.map(([k,v])=>'<dt>'+esc(k)+'</dt><'+tag+'>'+esc(v)+'</'+tag+'>').join('')
}
export function plot(frames,id){
  const plot=$('plot'),c=plot.getContext('2d')
  const w=plot.width=plot.clientWidth*2,h=plot.height=124
  if(!w)return
  const last=frames.at(-1)
  const points=frames.filter(f=>f.time>=last.time-3&&f.tick%3===0).map(f=>[f.time,Math.hypot(...f.parts.find(s=>s.id===id).v)])
  const max=Math.max(.01,...points.map(p=>p[1]))
  c.strokeStyle='#dae7e7';c.lineWidth=1
  for(let i=1;i<6;i++){c.beginPath();c.moveTo(i*w/6,0);c.lineTo(i*w/6,h);c.stroke()}
  for(let i=1;i<=3;i++){c.beginPath();c.moveTo(0,i*(h-12)/3);c.lineTo(w,i*(h-12)/3);c.stroke()}
  c.beginPath()
  for(const [t,v] of points)c.lineTo(w*(1-(last.time-t)/3),h-12-v*(h-32)/max)
  c.strokeStyle='#168377';c.lineWidth=3;c.stroke()
  c.fillStyle='#446564';c.font='21px Segoe UI, Microsoft YaHei';c.fillText('速度   3 s',12,25)
}
