import {compactStock,stockPose,centeredMeshes} from './extract/stock-compact.mjs'
import {makeSurface} from '../surface.mjs'
import {check,norm,sub,rotate,inv,identity,add} from '../math.mjs'

// Original project's areal mass in kilograms per square metre. The active
// element and break work are test game data and have no manufacturing scale.
const arealMass=9.416/11.149735642497497
export function addStock(design,stock,poses){
  const data=compactStock(stock,design.textures)
  Object.assign(design.textures,data.textures)
  design.shapes??={}
  const specs=data.parts.map(g=>{
    const meshes=centeredMeshes(g)
    const shape={type:'sheet',meshes,cells:true}
    const drawing=makeSurface(shape,1)
    const mass=drawing.area*arealMass
    drawing.geometry.dispose()
    const key='unit-'+g.id
    design.shapes[key]=shape
    return {shape:key,mass}
  })
  const [a,b]=data.parts
  check(a.id==='shell'&&b.id==='tip','虚拟单元必须有两端')
  const rear=Math.min(...a.meshes.flatMap(m=>m.vertices.filter((_,i)=>i%3===0)))-a.center[0]
  // The legacy drawing starts at the centre of the coloured pressure pad.
  // Read its first radial edge, not the outside of the surrounding rim.
  const face=a.meshes[0].vertices
  check(face[0]-a.center[0]===rear&&face[3]===face[0]&&Math.hypot(face[1],face[2])<=Number.EPSILON,'原测力盘缺少中心面')
  const supportRadius=Math.hypot(face[4]-face[1],face[5]-face[2])
  const radius=Math.max(...a.meshes.flatMap(m=>m.vertices.filter((_,i)=>i%3===0).map((_,j)=>Math.hypot(m.vertices[3*j+1],m.vertices[3*j+2]))))
  check(supportRadius>0&&supportRadius<radius,'原测力面边界无效')
  const minImpulse=(specs[0].mass+specs[1].mass)*.1
  const distance=norm(sub(b.center,a.center))
  poses.forEach((pose,i)=>{
    const key=String(i+1).padStart(2,'0')
    const pair=data.parts.map((g,k)=>{
      const id=g.id+'-'+key
      design.parts.push({id,name:(k?'虚拟弹体 ':'虚拟壳体 ')+key,...stockPose(g,pose),material:'sheet',...specs[k]})
      return id
    })
    const link='bond-'+key
    const ends={a:pair[0],b:pair[1],pa:[0,0,0],pb:[0,0,0]}
    design.links.push({id:link,type:'spring',...ends,rest:distance,stiffness:12,damping:.009,tear:{energy:.00004},
      source:'虚拟两端的柔性接面，受拉做功达到游戏断裂功后分离'})
    design.stores.push({id:'unit-'+key,name:'虚拟弹 '+key,...ends,link,energy:.012,duration:1/240,
      sensor:{on:pair[0],center:[rear,0,0],axis:[-1,0,0],radius,supportRadius,speed:.006,minImpulse},
      source:'单次游戏储能。读取端面合冲量及其在中央支承盘上的作用点，按两端实际功结算'})
  })
}
export function bench(design,raw,options){
  for(const p of design.parts){
    if(options.directions?.[p.id])p.mount.direction=options.directions[p.id]
    if(options.points?.[p.id])p.mount.point=options.points[p.id]
  }
  // A visible work surface, independent of the camera or viewport.
  const bottom=Math.min(...raw.parts.map(p=>p.bounds[0][1]))-.1
  design.materials.desk={color:'#aea99b',density:630,friction:.52,restitution:.09,metalness:.05,roughness:.83}
  design.parts.push({id:'table',name:'工作台',material:'desk',shape:{type:'box',size:[2.4,.04,1.6]},
    p:[0,bottom-.02,0],fixed:true,source:'工作台的外部静止支承面。物件与桌面由实际碰撞传力'})
  design.controls=options.controls??[]
  if(options.testContact){
    const r=options.testContact
    const connections=[r.a,r.b,r.output].flatMap(k=>design.parts.find(p=>p.id===k).mount.links)
    design.fixture.relay={...r,connections,source:options.source}
  }
  return design
}

// Optional workshop equipment. Anchor offsets are the active drawing's
// endpoints expressed in the live support's local frame. The mount never
// follows the camera. All contact calculations remain active under it.
export function cradle(design,settings){
  if(!settings)return
  const find=id=>design.parts.find(p=>p.id===id)
  const load=design.fixture.relay
  const [unit]=design.stores
  // The game sensor reads the transient over one pad damping time m/c.
  for(const u of design.stores)u.sensor.window=1/settings.cushion.damping
  const pads=design.fixture.pads=[]
  const support=(base,member,local,material,share)=>{
    const a=find(base),b=find(member)
    const point=add(b.p,rotate(b.q??identity,local))
    const pa=rotate(inv(a.q??identity),sub(point,a.p))
    const id='pad-'+(pads.length+1),mass=b.mass/share
    design.links.push({id,type:'spring',a:base,b:member,pa,pb:local,rest:0,
      stiffness:mass*material.rate**2,damping:mass*material.damping,
      ...(material.tear?{tear:{energy:mass*material.tear}}:{}),
      source:'试射台可拆弹性支承，载荷由两端实际相对运动产生'})
    pads.push(id)
  }
  for(const id of [unit.a,unit.b]){
    const xs=design.shapes[find(id).shape].meshes.flatMap(m=>m.vertices.filter((_,i)=>i%3===0))
    for(const x of [Math.min(...xs),Math.max(...xs)])support(settings.base,id,[x,0,0],settings.cushion,2)
  }
  if(settings.probe)support(settings.probe.base,load.b,[0,0,0],settings.probe,1)
  if(settings.bend){
    const bearing=design.links.find(l=>l.b===load.a&&l.type==='hinge')
    check(bearing,'弹性测力表需要原转动支承')
    bearing.bend=settings.bend
    bearing.source+='，试验夹具的弹性回位和阻尼作用于原轴'
  }
}
