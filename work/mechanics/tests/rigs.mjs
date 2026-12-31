// node work/mechanics/tests/rigs.mjs [geometry] [R1 R2 ...]
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {gzipSync} from 'node:zlib'
import {add,sub,dot,norm,rotate,localToWorld,xyz,xyzw} from '../math.mjs'
import {rigs} from '../rigs.mjs'

const engine=process.env.RIG_ENGINE?pathToFileURL(process.env.RIG_ENGINE):new URL('../engine.mjs',import.meta.url)
const {createLab,restoreLab}=await import(engine.href)
const args=process.argv.slice(2),ids=args.filter(s=>s!=='geometry')
for(const id of ids)assert.ok(rigs.some(r=>r.id===id),'找不到试验台 '+id)
const root=fileURLToPath(new URL('../evidence/rigs/',import.meta.url))
mkdirSync(root,{recursive:true})
const run=mkdtempSync(root+new Date().toISOString().replace(/[:.]/g,'-')+'-')
const write=(file,obj)=>writeFileSync(run+'/'+file,JSON.stringify(obj,null,2))
const sources=['engine','blueprint','geometry','math','inputs','links','timing','materials','energy','stores','record','turned'].map(name=>new URL(name+'.mjs',engine))
const solver=readFileSync(engine,'utf8').match(/import R from '([^']+solver.mjs)'/)
if(solver)sources.push(new URL(solver[1],engine))
sources.push(new URL('../rigs.mjs',import.meta.url),new URL(import.meta.url))
const hashes=()=>Object.fromEntries(sources.map(file=>{
  const bytes=readFileSync(file)
  return [file.href,createHash('sha256').update(bytes).digest('hex')]
}))
const report={start:hashes(),args,results:[]}
console.log(run)
async function check(id,fn){
  const record={id,pass:false},traces=[]
  try{
    await fn(record,traces)
    record.pass=true
  }catch(error){
    record.error=error.stack
    process.exitCode=1
  }finally{
    if(traces.length){
      record.timing=traces.map(t=>t.timing)
      record.peakDepth=traces.map(t=>Math.max(...t.frames.map(f=>Math.max(0,...f.contacts.map(c=>c.penetration)))))
      record.trace=id+'.json.gz'
      writeFileSync(run+'/'+record.trace,gzipSync(JSON.stringify(traces)))
    }
    report.results.push(record)
    write('report.json',report)
    console.log(id,record.pass?'OK':record.error)
  }
}
async function geometry(d,rec){
  const lab=await createLab(d)
  try{
    rec.parts={}
    rec.pairs=[]
    rec.links={}
    rec.colliderPairs=0
    const entries=[...lab.bodies.values()]
    for(const [i,a] of entries.entries()){
      const {body,spec}=a
      const mass=a.volume*a.density,actual=body.mass(),inertia=xyz(body.principalInertia())
      rec.parts[spec.id]={mass,actual,inertia,colliders:a.colliders.length}
      assert.equal(body.isFixed(),!!spec.fixed)
      assert.ok(Math.abs(actual-mass)/mass<.0001&&inertia.every(x=>x>0),'质量或惯量异常 '+spec.id)
      for(const b of entries.slice(i+1)){
        let min=Infinity
        for(const left of a.colliders)for(const right of b.colliders){
          rec.colliderPairs++
          const hit=left.contactCollider(right,.005)
          if(hit)min=Math.min(min,hit.distance)
        }
        if(min<Infinity)rec.pairs.push({a:spec.id,b:b.spec.id,min})
      }
    }
    for(const l of d.links){
      const a=lab.bodies.get(l.a).body,b=lab.bodies.get(l.b).body
      assert.ok(l.source&&l.name,'缺失连接来源或标题 '+l.id)
      const distance=norm(sub(localToWorld(a,l.pa),localToWorld(b,l.pb)))
      rec.links[l.id]={distance}
      if(l.axis){
        const axis=body=>rotate(xyzw(body.rotation()),l.axis)
        rec.links[l.id].directionError=norm(sub(axis(a),axis(b)))
        assert.ok(rec.links[l.id].directionError<1e-6,'连接方向不一致 '+l.id)
      }
      if(l.type==='spring')rec.links[l.id].potential=.5*l.stiffness*(distance-l.rest)**2
      else assert.ok(distance<1e-6,'连接初态不同心 '+l.id)
    }
    assert.ok(rec.pairs.every(p=>p.min>=-2e-6),'实物起始相交')
  }finally{lab.dispose()}
}
const control=(id,on=true)=>({type:'control',id,on})
const detach=id=>({type:'detach',id})
const point=(s,offset)=>add(s.p,rotate(s.q,offset))
const forceBetween=(f,a,b)=>f.contacts.reduce((sum,c)=>sum+((c.a===a&&c.b===b||c.a===b&&c.b===a)?c.normalImpulse:0),0)
async function record(d,traces,steps,inputs,options={}){
  const lab=await createLab(d,{dt:options.dt}),frames=[],observed=options.observe??d.selected,times=[]
  const trace={design:d,dt:lab.dt,events:[],frames}
  traces.push(trace)
  try{
    for(let i=0;i<=steps;i++){
      if(i){
        for(const cmd of inputs[i-1]??[]){
          const value=typeof cmd==='function'?cmd(frames[i-1]):cmd
          trace.events.push({tick:i-1,cmd:value})
          lab.command(value)
        }
        const start=performance.now()
        lab.step()
        times.push(performance.now()-start)
      }
      const {tick,parts,contacts,changes,energy,hands,links}=lab.snapshot()
      const mobile=parts.filter(p=>!lab.bodies.get(p.id).spec.fixed)
      const states=Object.fromEntries(mobile.map(p=>[p.id,p]))
      const f={tick,parts:states,contacts,changes,energy,hands,links}
      if(observed){
        const {displacement,normalImpulse,penetration,axes}=lab.inspect(observed)
        f.watch={id:observed,displacement,normalImpulse,penetration,axes}
      }
      frames.push(f)
      assert.ok(mobile.every(p=>[...p.p,...p.q,...p.v,...p.w,p.kinetic].every(Number.isFinite)),'非有限数值于步 '+tick)
      if(options.saveAt===i)trace.save=lab.save()
    }
    trace.linked=d.links.filter(l=>lab.linked(l.id)).map(l=>l.id)
    const sorted=times.slice(12).sort((a,b)=>a-b)
    trace.timing={steps,totalMs:times.reduce((a,b)=>a+b,0),median:sorted[Math.floor(sorted.length/2)],p95:sorted[Math.floor(sorted.length*.95)]}
    return frames
  }finally{lab.dispose()}
}
async function wheels(d,rec,traces){
  for(const [label,sign] of [['ccw',1],['cw',-1],['slip',1],['open',1]]){
    const variant=structuredClone(d),events={0:[control(sign>0?'ccw':'cw')]}
    if(label==='slip')variant.materials.tread.friction=.004
    if(label==='open')events[0].push(detach('preload'),{type:'impulse',id:'saddle',vector:[3,0,0]})
    const frames=await record(variant,traces,240,events)
    const {drive,idler}=frames.at(-1).parts
    const ratio=idler.w[2]/drive.w[2]
    const loads=frames.filter(f=>forceBetween(f,'drive','idler')>0)
    const gap=idler.p[0]-drive.p[0]-.82
    rec[label]={drive:drive.w[2],idler:idler.w[2],ratio,loaded:loads.length,gap}
    assert.ok(sign*drive.w[2]>.5,'主动轮没有响应 '+label)
    if(label==='open')assert.ok(gap>.05&&loads.every(f=>f.tick<6)&&Math.abs(idler.w[2])<.05,'分离后仍传力')
    else if(label==='slip')assert.ok(loads.length&&Math.abs(ratio)<.55,'低摩擦测试未出现滑动')
    else assert.ok(loads.length&&Math.abs(ratio+24/17)<.03,'轮面速比偏差 '+label)
  }
}
async function crank(d,rec,traces){
  for(const [label,sign] of [['ccw',1],['cw',-1],['left',1],['right',-1],['open',1]]){
    const open=label==='open',push=label==='left'||label==='right'
    const events={0:[control(open?'ccw':label)]}
    if(open)events[0].push(detach('pin'),detach('eccentric'))
    const frames=await record(d,traces,push?55:300,events)
    const limits=frames.map(f=>f.parts.slider.p[0])
    const error=Math.max(...frames.map(({parts:p})=>{
      const [x,y]=point(p.crank,[0,.275,0])
      return Math.abs(x+Math.sqrt(1.21**2-y*y)-p.slider.p[0])
    }))
    const spin=frames[45].parts.crank.w[2],shift=limits[45]-limits[0]
    rec[label]={spin,shift,min:Math.min(...limits),max:Math.max(...limits),closureError:error}
    assert.ok(spin*sign>.25,'转动方向异常 '+label)
    if(open){
      assert.ok(error>.2&&Math.abs(shift)<.001,'连杆拆开后滑块仍同步')
      assert.ok(traces.at(-1).linked.includes('guide')&&frames.at(-1).parts.bar.p[1]<-.3,'拆杆未释放或导轨丢失')
    }else{
      assert.ok(shift*sign<-.01&&error<.001,'曲柄闭合关系偏差 '+label)
      if(!push)assert.ok(Math.min(...limits)<.32&&Math.max(...limits)>.86,'未走完行程 '+label)
    }
  }
}
async function latch(d,rec,traces){
  const release=720
  for(const [label,link] of [['intact',null],['spring','return'],['support','base']]){
    const events={70:[control('press')],[release]:[control('press',false)]}
    if(link)events[release].push(detach(link))
    const frames=await record(d,traces,release+285,events,{observe:'bolt'})
    const hits=frames.filter(f=>forceBetween(f,'bolt','catch')>0)
    const first=hits[0]?.tick,back=hits.find(f=>f.tick>release)?.tick
    const pressed=frames[release].parts.bolt.p[0],end=frames.at(-1).parts
    rec[label]={first,back:back??null,pressed,final:end.bolt.p[0],seatY:end.support.p[1]}
    assert.ok(first<70&&pressed<.06,'未接触或未退扣 '+label)
    assert.equal(traces.at(-1).linked.includes('return'),link!=='return')
    assert.equal(traces.at(-1).linked.includes('base'),link!=='base')
    if(!link)assert.ok(back&&end.bolt.p[0]>.34,'松手未回扣')
    if(link==='return')assert.ok(!back&&end.bolt.p[0]<.1,'拆簧后出现回程')
    if(link==='base')assert.ok(end.support.p[1]<-.4,'拆座后仍有固定支承')
  }
}
async function gears(d,rec,traces){
  for(const [label,sign] of [['ccw',1],['cw',-1],['remove',1]]){
    const events={0:[control(sign>0?'ccw':'cw')]}
    if(label==='remove')events[180]=[detach('middleBearing'),{type:'impulse',id:'middle',vector:[0,0,24]}]
    const frames=await record(d,traces,360,events)
    const first=(a,b)=>frames.find(f=>forceBetween(f,a,b)>0)?.tick
    const travel=id=>frames.slice(1).reduce((sum,f)=>sum+f.parts[id].w[2]/240,0)
    const angles=['input','middle','output'].map(travel)
    const input=first('input','middle'),output=first('middle','output')
    rec[label]={input,output,angles}
    assert.ok(input>0&&output>input,'两级啮合次序')
    if(label!=='remove'){
      const [a,b,c]=angles
      assert.ok(a*sign>1&&Math.abs(b/a+.8)<.025&&Math.abs(c/a-2/3)<.025,'齿轮传动比偏差')
    }else{
      const carried=frames.slice(220).map(f=>f.parts.output.w[2])
      rec[label].coast=[Math.min(...carried),Math.max(...carried)]
      assert.ok(!traces.at(-1).linked.includes('middleBearing')&&frames[220].parts.middle.p[2]>.2,'中间轮未脱离')
      assert.ok(frames.slice(220).every(f=>!forceBetween(f,'middle','output')&&!forceBetween(f,'middle','input')),'移开后仍啮合')
      assert.ok(Math.min(...carried)>.2&&Math.max(...carried)-Math.min(...carried)<.025,'输出轮未保留惯性')
    }
  }
}
async function clock(d,rec,traces){
  const spring=d.links.find(l=>l.id==='winder'),pivot=d.links.find(l=>l.id==='pivot')
  const separation=(link,f)=>norm(sub(point(f.parts[link.a],link.pa),point(f.parts[link.b],link.pb)))
  const potential=f=>.5*spring.stiffness*(separation(spring,f)-spring.rest)**2
  const total=f=>potential(f)+Object.values(f.parts).reduce((sum,p)=>sum+p.kinetic+9.81*p.mass*p.com[1],0)
  const frames=await record(d,traces,1120,{})
  const reversals=frames.filter((f,i)=>i&&f.parts.hand.w[2]*frames[i-1].parts.hand.w[2]<0)
  rec.clock={stored:potential(frames[0]),minStored:Math.min(...frames.map(potential)),decay:total(frames[0])-total(frames.at(-1)),reversals:reversals.map(f=>f.tick)}
  assert.ok(reversals.length>=4&&rec.clock.decay>0&&rec.clock.minStored<rec.clock.stored,'摆动或能量衰减未出现')
  const slack=await record(d,traces,240,{0:[detach('winder')]})
  rec.off=Math.max(...slack.map(f=>Math.abs(f.parts.bob.p[0])))
  assert.ok(rec.off<.002,'拆簧后无初偏仍主动起摆')
  const loose=await record(d,traces,305,{180:[detach('caseSeat'),{type:'torqueImpulse',id:'case',vector:[0,0,13]}]},{saveAt:260})
  const save=JSON.parse(JSON.stringify(traces.at(-1).save))
  const replay=await restoreLab(save)
  try{
    rec.drift=Math.max(...loose.slice(180).map(f=>separation(pivot,f)))
    rec.rotation=loose[260].parts.case.q
    assert.ok(Math.abs(rec.rotation[2])>.15&&rec.drift<.002,'机芯未转动或锚点漂移')
    assert.ok(replay.linked('pivot')&&!replay.linked('caseSeat'),'重载后机芯装配错误')
    for(const expected of loose.slice(260)){
      if(replay.tick!==expected.tick)replay.step()
      const actual=replay.snapshot().parts
      for(const p of Object.values(expected.parts))assert.deepEqual(actual.find(b=>b.id===p.id),p,'旋转组合重载分歧于 '+expected.tick)
    }
    rec.replayed=loose.length-260
  }finally{replay.dispose()}
}
async function sorter(d,rec,traces){
  for(const label of ['normal','widen','shrink','release','jam','clear']){
    const variant=structuredClone(d),s=variant.parts.find(p=>p.id==='sieve')
    const jam=['jam','clear'].includes(label)
    const width=jam?.08:label==='widen'?.1628:.088
    for(const v of s.shape.holes[0])v[1]*=width/.088
    if(label==='shrink')variant.parts.find(p=>p.id==='large').shape.radius=.06
    if(jam){
      variant.parts=variant.parts.filter(p=>p.id!=='small'&&(label==='clear'||p.id!=='large'))
      variant.selected='second'
      const ball=variant.parts.find(p=>p.id==='second')
      ball.shape.radius=.121
      const h=.029+Math.sqrt(ball.shape.radius**2-width**2)
      ball.p=point(s,[.14,0,h])
    }
    const frames=await record(variant,traces,jam?960:720,label==='release'?{0:[detach('hanger')]}:{})
    const parts=frames.at(-1).parts
    const bin=p=>p.p[1]>-.47?'above':p.p[1]<-.72?'lost':p.p[0]>.478?'right':'left'
    const bins=Object.fromEntries(Object.values(parts).filter(p=>p.id!=='sieve').map(p=>[p.id,bin(p)]))
    const hit=frames.find(f=>forceBetween(f,'large','second')>0)?.tick
    rec[label]={bins,sieveY:parts.sieve.p[1],hit}
    if(label==='release'){
      assert.ok(!traces.at(-1).linked.includes('hanger')&&parts.sieve.p[1]<-.25,'解除后筛板仍在原支承')
    }else if(jam){
      const slow=frames.slice(140,225).filter(f=>Math.abs(f.parts.second.v[0])<.1).length
      rec[label].slow=slow
      assert.ok(slow>10,'未出现孔边滞留')
      if(label==='jam')assert.ok(bins.second==='above'&&forceBetween(frames.at(-1),'sieve','second')>0,'单球未被孔边支承')
      else assert.ok(hit>225&&bins.second==='right'&&bins.large==='right','后球接触后未完全疏通')
    }else{
      assert.ok(frames.some(f=>forceBetween(f,'sieve','small')>0),'无真实筛面接触')
      assert.deepEqual(bins,{small:'left',second:'left',large:label==='normal'?'right':'left'})
    }
  }
}
// Fixtures below are explicit test inputs. Each stop uses its own real extruded
// profile, initially clear of the mechanism, bolted to the lab behind the load.
const probes={
  R1:{control:'ccw',body:'drive',p:[.44,0,.064],move:[0,-.18,0],stop:[-.236,0,.084,.028,.028,.021],hits:'driveFace'},
  R2:{control:'ccw',body:'slider',p:[.13,0,.064],move:[.16,0,0],stop:[.245,0,.015,.034,.065,.06],hits:'slider'},
  R3:{control:'press',body:'button',p:[0,.09,.03],move:[.16,0,0],stop:[-.48,.084,.016,.026,.031,.065],hits:'bolt'},
  R4:{control:'ccw',body:'input',p:[.20,0,.048],move:[0,-.18,0],stop:[-.643,0,0,.017,.017,.052],hits:'input'},
  R5:{body:'bob',p:[0,.02,.05],move:[.22,0,0],stop:[-.264,-.44,.132,.023,.053,.054],hits:'bob'},
  R6:{body:'small',p:[0,0,.049],move:[-.22,.1,0],stop:[.45,.18,0,.03,.133,.418],hits:'large'}
}
const driven=p=>p.control?{0:[control(p.control)]}:{}
async function board(d,rec,traces){
  const p=probes[d.id],variant=structuredClone(d)
  const [x,y,z,w,h,depth]=p.stop
  variant.parts.push({id:'stopPlate',name:'试验挡板',material:'brass',source:'挡板紧固在试验台上',fixed:true,
    p:[x,y,z],shape:{type:'plate',outline:[[-w,-h],[w,-h],[w,h*.6],[w*.5,h],[-w,h]],depth}})
  const initial=await createLab(variant)
  try{
    for(const c of initial.part('stopPlate').colliders)for(const [id,e] of initial.bodies){
      if(id==='stopPlate')continue
      for(const b of e.colliders)assert.ok(!c.contactCollider(b,0),'挡板初始已碰到 '+id)
    }
  }finally{initial.dispose()}
  const n=d.id==='R6'?520:250
  const free=await record(d,traces,n,driven(p)),blocked=await record(variant,traces,n,driven(p))
  const hits=blocked.filter(f=>forceBetween(f,p.hits,'stopPlate')>0)
  const delta=(f,i)=>norm(sub(f.parts[p.hits].q,free[i].parts[p.hits].q))+norm(sub(f.parts[p.hits].p,free[i].parts[p.hits].p))
  rec.first=hits[0]?.tick
  rec.hitCount=hits.length
  rec.peak=hits.reduce((max,f)=>Math.max(max,forceBetween(f,p.hits,'stopPlate')),0)
  rec.shift=norm(sub(free.at(-1).parts[p.hits].p,blocked.at(-1).parts[p.hits].p))
  rec.spinDifference=Math.abs(free.at(-1).parts[p.hits].w[2]-blocked.at(-1).parts[p.hits].w[2])
  assert.ok(hits.length&&blocked.some((f,i)=>i>rec.first&&delta(f,i)>.01),'挡板未改变轨迹')
}
async function hands(d,rec,traces){
  const p=probes[d.id],key='pointer'
  const events={...driven(p),
    48:[f=>({type:'grab',id:p.body,key,point:p.p,target:point(f.parts[p.body],p.p)})],
    55:[f=>({type:'move',key,target:add(point(f.parts[p.body],p.p),p.move)})],
    101:[{type:'letGo',key}]}
  const active=await record(d,traces,185,events,{observe:p.body,saveAt:87})
  const work=active.slice(1).map((f,i)=>{
    if(!f.hands?.length)return 0
    const delta=sub(point(f.parts[p.body],p.p),point(active[i].parts[p.body],p.p))
    return dot(delta,f.hands[0].force)
  })
  rec.work=work.reduce((s,v)=>s+v,0)
  rec.peak=Math.max(...active.map(f=>norm(f.hands[0]?.force??[0,0,0])))
  rec.held=active.filter(f=>f.hands.length).length
  rec.release={before:active[101].parts[p.body].v,after:active[102].parts[p.body].v}
  assert.ok(rec.peak>0&&rec.held===53&&active[102].hands.length===0,'抓取未生效或松手后未清除')
  assert.ok(Math.abs(rec.work)>1e-5,'抓取没有产生可测的外功')
  const recipe=Object.fromEntries(traces[0].events.map(e=>[e.tick,[e.cmd]]))
  const clone=structuredClone(d)
  clone.id='other';clone.name='独立试验台'
  for(const part of clone.parts){part.name='零件 '+part.id;part.color='#7b8394'}
  const blind=await record(clone,traces,185,recipe,{observe:false})
  rec.firstDrift=active.findIndex((f,i)=>JSON.stringify(f.parts)!==JSON.stringify(blind[i].parts))
  const replay=await restoreLab(JSON.parse(JSON.stringify(traces[0].save)))
  try{
    for(let i=87;i<active.length;i++){
      if(replay.tick!==i){
        for(const cmd of recipe[i-1]??[])replay.command(cmd)
        replay.step()
      }
      const actual=replay.snapshot().parts
      if(Object.values(active[i].parts).some(p=>JSON.stringify(p)!==JSON.stringify(actual.find(q=>q.id===p.id)))){
        rec.saveDrift=i
        break
      }
    }
  }finally{replay.dispose()}
  assert.ok(rec.firstDrift===-1&&rec.saveDrift===undefined,'重放出现状态差异')
}
const cases={R1:wheels,R2:crank,R3:latch,R4:gears,R5:clock,R6:sorter}
for(const d of rigs){
  if(ids.length&&!ids.includes(d.id))continue
  write(d.id+'-initial.json',d)
  await check(d.id+'-geometry',rec=>geometry(d,rec))
  if(args.includes('geometry'))continue
  await check(d.id+'-motion',(rec,traces)=>cases[d.id](d,rec,traces))
  await check(d.id+'-board',(rec,traces)=>board(d,rec,traces))
  await check(d.id+'-hands',(rec,traces)=>hands(d,rec,traces))
}
report.end=hashes()
report.drift=Object.keys(report.start).filter(file=>report.start[file]!==report.end[file])
write('report.json',report)
if(report.drift.length)console.warn('本轮源文件发生变更',report.drift)
