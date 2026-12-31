import {vec,quat,sub,norm,rotate,inv} from '../math.mjs'
import {linkInfo} from '../links.mjs'

// All readouts are computed from this frame, even when scrubbing a history
// in which the assembly or the inventory differed from the present one.
export function readFrame(lab,frame,first,id){
  const records=new Map(frame.parts.map(p=>[p.id,p]))
  const active=new Set(frame.links)
  const part=k=>{
    const p=records.get(k)
    return {spec:lab.part(k).spec,body:{rotation:()=>quat(p.q),translation:()=>vec(p.p),
      worldCom:()=>vec(p.com),isFixed:()=>!!lab.part(k).spec.fixed,localCom:()=>vec(rotate(inv(p.q),sub(p.com,p.p)))}}
  }
  const contacts=frame.contacts.filter(c=>c.a===id||c.b===id)
  const result=linkInfo({design:lab.design,linked:k=>active.has(k),part},part(id),contacts)
  const row=records.get(id),spec=lab.part(id).spec
  const detail={name:spec.name,mass:row.mass,speed:norm(row.v),spin:norm(row.w),kinetic:row.kinetic,
    impulse:contacts.reduce((v,c)=>v+c.normalImpulse,0),penetration:contacts.reduce((v,c)=>Math.max(v,c.penetration),0),
    displacement:norm(sub(row.com,first.parts.find(p=>p.id===id).com)),axes:result.axes,dof:result.dof,
    source:result.sources.map(s=>s.source).join('。')||(spec.mount?.kind==='L'?spec.mount.source:'当前无关节连接')}
  const detached=new Set()
  for(const p of lab.design.parts){
    const m=p.mount
    if(!m)continue
    if(m.links.some(k=>!active.has(k)))detached.add(p.id)
    // For a loose fit the reference is geometric, not a hidden latch flag.
    // Separation is reported only after clearing every supporting envelope.
    if(m.kind==='L'&&m.ends.length&&m.ends.every(key=>{
      const a=records.get(key),b=records.get(p.id)
      const relative=rotate(inv(a.q),sub(b.p,a.p))
      const A=lab.part(key).geometry,B=lab.part(p.id).geometry
      if(!A.boundingBox)A.computeBoundingBox()
      if(!B.boundingBox)B.computeBoundingBox()
      const L=A.boundingBox.min.toArray(),H=A.boundingBox.max.toArray()
      const u=B.boundingBox.min.toArray(),v=B.boundingBox.max.toArray()
      const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity]
      for(let n=0;n<8;n++){
        const q=rotate(inv(a.q),rotate(b.q,u.map((x,i)=>n&(1<<i)?v[i]:x)))
        q.forEach((x,i)=>{min[i]=Math.min(min[i],x);max[i]=Math.max(max[i],x)})
      }
      return L.some((x,i)=>relative[i]+max[i]<x||relative[i]+min[i]>H[i])
    }))detached.add(p.id)
  }
  let size
  do{
    size=detached.size
    for(const {id,mount:m} of lab.design.parts){
      if(m?.ends.length&&m.ends.every(k=>detached.has(k)))detached.add(id)
    }
  }while(size!==detached.size)
  return {detail,detached:[...detached]}
}
