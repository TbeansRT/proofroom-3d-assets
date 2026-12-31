import {$,modal,esc,fmt,rows} from './ui.mjs'
import {compare} from './record.mjs'
import {norm} from './math.mjs'

const labels={detach:'解除连接',attach:'恢复连接',fracture:'接缝断裂',misaligned:'接点未对齐',broken:'接缝已断开',yield:'首次屈服',balance:'能量残差超出参考范围',overlap:'表面压入超过观察阈值',activate:'储能开始释放',spent:'本次释能结束',interrupted:'释能中断',impact:'区域受到撞击',unused:'未再次供能'}
export const states={ready:'未激活',active:'释放中',spent:'释能结束',interrupted:'已中断'}
const block=list=>'<dl class="reportRows">'+rows(list)+'</dl>'
const name=(lab,id)=>lab.bodies.get(id)?.spec.name??lab.linkById.get(id)?.name??lab.design.stores.find(s=>s.id===id)?.name??id
const number=(v,n=4)=>fmt(v,n)+' J'
const action=(id,caption,primary=false)=>'<button id="'+id+'" class="'+(primary?'primary':'subtle')+'">'+esc(caption)+'</button>'
const iv=(s,unit)=>fmt(s,5)+' '+unit

export function readings(lab,f,selected,first,history,baseline,handlers){
  const e=f.energy,s=f.parts.find(p=>p.id===selected)
  let html='<p>第 '+f.tick+' 步，经过 '+fmt(f.time)+' 秒。本步分为 '+f.intervals+' 个求解区间。</p>'
  const issue=first?.now.tick<=f.tick?first:null
  const spot=issue?.event
  if(issue){
    const separation=spot.reason==='fracture'&&lab.linkById.get(spot.id)?.tear
    html+='<h3>'+(separation?'首次分离':'首次异常')+'</h3><p>第 '+issue.now.tick+' 步，'+esc(labels[spot.reason])+
      (spot.id?'，'+esc(name(lab,spot.id)):'')+(spot.other?' 与 '+esc(name(lab,spot.other)):'')+'。</p>'
    const delta=compare(issue.before,issue.now)
    html+=block([['动能变化',number(delta.energy)],['外功变化',number(delta.work)],['储能变化',number(delta.remaining)]])
    html+='<div class="reportActions">'+action('showBefore','查看前一步')+action('showAfter','查看发生时')+'</div>'
  }
  if(f.stores?.length){
    html+='<h3>储能记录</h3>'
    for(const v of f.stores){
      const rows=[[name(lab,v.id),states[v.status]],['剩余',number(v.remaining)],['已传出',number(v.spent)],['启动次数',v.releases],['事件编号',v.event??'尚未触发']]
      const trigger=x=>x.type==='activate'&&x.id===v.id
      const frame=v.releases&&history.find(x=>x.tick<=f.tick&&x.changes.some(trigger))
      const hit=frame&&frame.changes.find(trigger).hit
      if(hit)rows.push(['接触双方',name(lab,hit.other)+' 与 '+name(lab,hit.on)],['接近速度',iv(hit.speed,'m/s')],['触发接触冲量',iv(hit.impulse,'N s')])
      html+=block(rows)
      if(frame)html+='<div class="reportActions"><button class="subtle" data-tick="'+frame.tick+'">'+(hit?'回看撞击':'回看启动')+'　'+frame.tick+' 步</button></div>'
    }
  }
  html+='<h3>能量核对</h3>'+block([
    ['起始总能量',number(e.initial)],['外界累计净功',number(e.work)],['动能',number(e.kinetic)],
    ['重力势能',number(e.potential)],['弹性势能',number(e.elastic)],['未释放储能',number(e.remaining)],
    ['已知消耗和移出',number(e.lost)],['约束与接触数值功损',number(e.numerical)],['未解释残差',number(e.residual,6)]])
  html+='<details><summary>各项累计损失</summary>'+block([
    ['碰撞耗散',number(f.loss.impact)],['滑动摩擦',number(f.loss.slip)],['弹性阻尼',number(f.loss.damping)],
    ['断裂与损伤',number(f.loss.fracture)],['反向功吸收',number(f.loss.absorbed)],['永久变形',number(f.loss.plastic)],['移除弹性连接',number(f.loss.removed)],
    ['约束数值功损',number(f.numerical.joints)],['接触数值功损',number(f.numerical.contact)]
  ])+'<p>数值功损为带符号的求解器读数，不计入发热。势能以工作台坐标原点为零点。</p></details>'
  html+='<h3>'+esc(name(lab,selected))+'</h3>'+block([
    ['质心位移',iv(norm(s.com.map((x,i)=>x-lab.part(selected).start[i])),'m')],
    ['表面摩擦系数',fmt(s.surface.friction,5)],['累计发热',number(s.surface.heat)],['磨损量',fmt(s.surface.wear,6)],
    ['温升',s.surface.temperatureRise==null?'未指定比热容':iv(s.surface.temperatureRise,'K')]])
  const links=lab.design.links.filter(l=>l.a===selected||l.b===selected)
  for(const l of links){
    const t=f.transfers.find(x=>x.id===l.id),j=f.bends.find(x=>x[0]===l.id)?.[1],m=f.seams.find(x=>x[0]===l.id)?.[1]
    const items=[]
    if(t)items.push(['传递冲量',iv(t.impulse,'N s')],['本步传出净功',number(t.loss)])
    if(j)items.push(['当前转角',iv(j.angle,'rad')],['弯矩',iv(j.torque,'N m')],['永久转角',iv(j.plastic,'rad')])
    if(m)items.push(['已消耗断裂功',number(m.damage)],['断裂功上限',number((l.fracture??l.tear).energy)])
    html+='<h4>'+esc(l.name??l.id)+'　'+(f.links.includes(l.id)?'已连接':m?.broken?'已断裂':'已解除')+'</h4><p>'+esc(l.source)+'</p>'+block(items)
  }
  const actions=history.filter(x=>x.tick<=f.tick&&x.changes.length).flatMap(x=>x.changes.map(c=>({tick:x.tick,...c}))).slice(-12).reverse()
  if(actions.length)html+='<h3>最近事件</h3><div class="events">'+actions.map(x=>'<button data-tick="'+x.tick+'"><span>第 '+x.tick+' 步</span>'+esc(labels[x.type]??x.type)+'　'+esc(name(lab,x.id))+'</button>').join('')+'</div>'
  html+='<h3>试验对照</h3>'
  if(baseline){
    const old=baseline.frames.find(x=>x.tick===f.tick)??baseline.frames.at(-1),diff=compare(old,f)
    html+='<p>对照为「'+esc(baseline.name)+'」第 '+old.tick+' 步，以下为当前值减去对照值。</p>'
    html+=block([['动能差',number(diff.energy)],['净功差',number(diff.work)],['剩余储能差',number(diff.remaining)],...(diff.moved?[['位移差最大',name(lab,diff.moved.id)],['质心位置差',iv(diff.moved.position,'m')]]:[])])
  }else html+='<p>保留这次试验，再换材料或调整零件。回看时可以从选中时刻另开分支。</p>'
  html+='<div class="reportActions">'+action('pinTrial','保留作对照')+action('newBranch','从本帧继续',true)+(baseline?action('openOriginal','恢复对照')+action('exportOriginal','导出对照'):'')+'</div>'
  const box=modal('试验记录',html)
  const wire=(el,fn)=>{if(el)el.onclick=()=>{$('modal').close();fn()}}
  wire($('showBefore'),()=>handlers.seek(issue.before))
  wire($('showAfter'),()=>handlers.seek(issue.now))
  for(const b of box.querySelectorAll('button[data-tick]'))wire(b,()=>handlers.seek(history.find(x=>x.tick===Number(b.dataset.tick))))
  for(const key of ['pinTrial','newBranch','openOriginal','exportOriginal'])wire($(key),handlers[key])
}
