import {check,norm,v3,zero} from './math.mjs'

const stock={density:800,friction:0.4,restitution:0.05,color:'#33787c'}
const natural=n=>Number.isFinite(n)&&n>=0
function unique(rows,label){
  const ids=new Set()
  for(const row of rows){
    check(typeof row.id==='string'&&row.id.trim()&&!ids.has(row.id),label+'编号缺失或重复 '+row.id)
    ids.add(row.id)
  }
  return ids
}
export function resolveShapes(d){
  for(const p of d.parts){
    if(typeof p.shape!=='string')continue
    check(d.shapes&&Object.hasOwn(d.shapes,p.shape),'找不到对应零件的几何 '+p.id)
    p.shape=d.shapes[p.shape]
  }
  return d
}
export function readDesign(input){
  const d=structuredClone(input)
  check(d.version===1&&Array.isArray(d.parts)&&d.parts.length>0,'需要版本 1 的零件蓝图')
  d.links??=[]
  resolveShapes(d)
  d.controls??=[]
  d.stores??=[]
  d.gravity??=[0,-9.81,0]
  check(v3(d.gravity),'重力须为三维向量')
  d.materials={default:stock,...d.materials}
  for(const [id,m] of Object.entries(d.materials)){
    check(Number.isFinite(m.density)&&m.density>0&&natural(m.friction)&&natural(m.restitution)&&m.restitution<=1,'材质缺少有效的密度、摩擦或回复系数 '+id)
    for(const field of ['slidingFriction','wearRate'])check(m[field]===undefined||natural(m[field]),'表面参数无效 '+field)
    for(const field of ['transitionSpeed','specificHeat'])check(m[field]===undefined||Number.isFinite(m[field])&&m[field]>0,'材质参数无效 '+field)
  }
  const ids=unique(d.parts,'零件')
  for(const s of d.parts){
    s.material??='default'
    const okQ=!s.q||v3(s.q,4)&&Math.abs(norm(s.q)-1)<1e-6
    check(v3(s.p)&&okQ&&v3(s.v??zero)&&v3(s.w??zero),'位置、单位四元数或速度无效 '+s.id)
    check(Object.hasOwn(d.materials,s.material),'缺少材质 '+s.id)
    check(s.mass===undefined||Number.isFinite(s.mass)&&s.mass>0,'质量必须大于零 '+s.id)
    check(s.fixed===undefined||typeof s.fixed==='boolean','世界支承声明无效 '+s.id)
    check(!s.fixed||s.source?.trim(),'世界支承必须注明来源 '+s.id)
    check(!s.fixed||!norm(s.v??zero)&&!norm(s.w??zero),'世界支承不能带初速度 '+s.id)
  }
  if(d.fixture){
    const f=d.fixture
    check(ids.has(f.body)&&f.source?.trim()&&v3(f.point??zero)&&!d.parts.find(p=>p.id===f.body).fixed,'台架须给出活动件、来源和局部握点')
  }
  for(const {id,mount:m} of d.parts)if(m){
    check(Array.isArray(m.ends)&&m.ends.every(a=>ids.has(a)&&a!==id)&&Array.isArray(m.links)&&m.links.every(k=>d.links.some(l=>l.id===k&&(l.a===id||l.b===id))),'装配来源无效 '+id)
    check(v3(m.point??zero)&&(!m.direction||v3(m.direction)&&Math.abs(norm(m.direction)-1)<1e-6)&&
      (m.travel===undefined||natural(m.travel)&&m.travel>0),'工具握点、方向或取出距离无效 '+id)
  }
  unique(d.links,'连接')
  unique(d.stores,'储能')
  unique(d.controls,'操作')
  for(const link of [...d.links,...d.stores]){
    check(ids.has(link.a)&&ids.has(link.b)&&link.a!==link.b&&v3(link.pa)&&v3(link.pb),'需要两端独立零件及局部锚点 '+link.id)
    check(link.source?.trim(),'连接缺少物理依据 '+link.id)
  }
  for(const l of d.links){
    if(l.compound)check(l.type==='fixed'&&!l.fracture&&[l.a,l.b].every(key=>{
      const p=d.parts.find(s=>s.id===key)
      return !p.fixed&&p.shape.type==='sheet'
    }),'只有薄壳之间明确的无断裂固接能组成一个刚体 '+l.id)
    check(['hinge','slider','cylinder','planar','fixed','ball','spring'].includes(l.type),'未知的连接 '+l.type)
    if(['hinge','slider','cylinder','planar'].includes(l.type))check(v3(l.axis)&&Math.abs(norm(l.axis)-1)<1e-6,'关节必须给出局部单位轴 '+l.id)
    if(l.socket!==undefined)check(['slider','cylinder'].includes(l.type)&&typeof l.socket==='boolean','实体接点标记无效 '+l.id)
    if(l.bend){
      const p=l.bend
      check(l.type==='hinge'&&natural(p.stiffness)&&p.stiffness>0&&natural(p.damping)&&Number.isFinite(p.rest??0)&&
        (p.yieldTorque===undefined||natural(p.yieldTorque)&&p.yieldTorque>0),'弹性接头参数无效 '+l.id)
    }
    if(l.tear)check(l.type==='spring'&&natural(l.tear.energy)&&l.tear.energy>0,'拉断功无效 '+l.id)
    if(l.fracture)check(l.type==='fixed'&&natural(l.fracture.energy)&&l.fracture.energy>0,'断裂功无效 '+l.id)
    if(l.type==='spring')check(natural(l.rest)&&natural(l.stiffness)&&natural(l.damping),'缺少弹性元件参数 '+l.id)
  }
  for(const s of d.stores){
    check(natural(s.energy)&&(!('duration' in s)||natural(s.duration)&&s.duration>0),'储能或作用时长无效 '+s.id)
    if(s.ratedForce!==undefined)check(Number.isFinite(s.ratedForce)&&s.ratedForce>0&&s.duration>0,'额定力需要正值和声明的作用时长 '+s.id)
    if(s.link!==undefined)check(d.links.some(l=>l.id===s.link&&[l.a,l.b].includes(s.a)&&[l.a,l.b].includes(s.b)),'储能连接必须属于两端实体 '+s.id)
    if(s.sensor){
      const z=s.sensor
      if(z.supportRadius!==undefined)check(z.axis&&natural(z.supportRadius)&&z.supportRadius>0&&z.supportRadius<=z.radius,'测力盘支承范围无效 '+s.id)
      if(z.window!==undefined)check(z.axis&&natural(z.window)&&z.window>0,'动态测力窗口无效 '+s.id)
      if(z.axis!==undefined)check(v3(z.axis)&&Math.abs(norm(z.axis)-1)<1e-6,'局部传感面需要单位法向 '+s.id)
      check([s.a,s.b].includes(z.on)&&v3(z.center)&&natural(z.radius)&&z.radius>0&&natural(z.speed)&&z.speed>0&&natural(z.minImpulse??0),'局部传感区无效 '+s.id)
    }
  }
  if(d.fixture?.pads)check(Array.isArray(d.fixture.pads)&&
    new Set(d.fixture.pads).size===d.fixture.pads.length&&d.fixture.pads.every(k=>d.links.some(l=>l.id===k&&l.type==='spring')),
    '支承点必须对应实际弹性连接')
  if(d.fixture?.relay){
    const r=d.fixture.relay
    if(r.pickup!==undefined)check(v3(r.pickup)&&Math.abs(norm(r.pickup)-1)<1e-6,'夹具测力方向必须为单位向量')
    check([r.a,r.b,r.output,r.support].every(k=>ids.has(k))&&r.a!==r.b&&r.output!==r.support&&
      v3(r.direction)&&Math.abs(norm(r.direction)-1)<1e-6&&natural(r.rating)&&r.rating>0&&natural(r.gain)&&
      r.connections?.every(k=>d.links.some(l=>l.id===k))&&r.source?.trim(),'台架测力输入或作用点无效')
  }
  for(const c of d.controls)check(ids.has(c.body)&&['force','torque'].includes(c.type)&&v3(c.vector)&&v3(c.point??zero),'操作声明无效 '+c.id)
  return d
}
