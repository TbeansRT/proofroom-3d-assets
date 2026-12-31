// Offline asset adapter. Only the serializable design is read by the game.
import {existsSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {Matrix4,Vector3} from 'three'
import {addStock,bench,cradle} from './loadout.mjs'
import {add,sub,mul,norm,unit,check} from '../math.mjs'

const kindType={R:'hinge',T:'slider',C:'cylinder',F:'fixed',S:'spring',P:'planar'}
const sources={F:'原连接面的可拆紧固件',T:'游戏件的导向轴',C:'原圆柱轴承',R:'原支承上的转轴',P:'成对承托面',S:'弹性件的实物端点',L:'逐面接触，无固定连接',B:'工作台可释放的柔性支承'}
const center=([a,b])=>mul(add(a,b),.5)
function partOf(p){
  const origin=center(p.bounds)
  const meshes=p.meshes.map(m=>({...m,
    vertices:m.vertices.map((x,i)=>Math.fround(x-origin[i%3])),
    normals:m.normals?.map(Math.fround),uv:m.uv?.map(Math.fround)}))
  return {id:p.id,name:p.name,p:origin,shape:{type:'sheet',meshes},material:'sheet',mass:p.mass,
    mount:{kind:p.kind,ends:p.ends,links:[],source:sources[p.kind]}}
}
// Read endpoints from the original drawing or from certified end sections.
// A short coil can be wider than its length. Bounding boxes alone neither
// identify its axis nor tell us which seat a terminal belongs to.
function terminals(p,record){
  if(!record)return null
  const points=[0,1].map(i=>{
    if(record.points)return record.points[i]
    // A segmented drawing keeps its two original end sections.
    const m=p.meshes[(i?record.endMesh:undefined)??record.mesh??0],v=m.vertices
    if(record.span!==undefined||record.localBounds!==undefined){
      const matrix=new Matrix4().fromArray(m.originalLocalFromMetres)
      check(Math.abs(matrix.determinant())>0,'原接点坐标系不可逆 '+p.id)
      const point=new Vector3()
      if(record.span!==undefined)point.setComponent(record.span,i)
      else{
        const lo=new Vector3(Infinity,Infinity,Infinity),hi=lo.clone().negate()
        for(let j=0;j<v.length;j+=3){
          point.fromArray(v,j).applyMatrix4(matrix)
          lo.min(point);hi.max(point)
        }
        const axis=record.localBounds
        point.lerpVectors(lo,hi,.5).setComponent(axis,(i?hi:lo).getComponent(axis))
      }
      return point.applyMatrix4(matrix.invert()).toArray()
    }
    if(record.rings){
      const n=record.rings,base=i?v.length-3*n:0
      check(n>3&&m.indices[1]===n&&v.length%(3*n)===0,'截面点序不符 '+p.id)
      const c=new Vector3()
      for(let j=0;j<n-1;j++)c.add(new Vector3().fromArray(v,base+3*j))
      return c.divideScalar(n-1).toArray()
    }
    const t=center(p.bounds)
    t[record.bounds]=p.bounds[i][record.bounds]
    return t
  })
  check(norm(sub(points[0],points[1]))>0,'弹性支承端点重合 '+p.id)
  return record.reverse?points.reverse():points
}
export function convert(raw,settings){
  const d={id:raw.code,version:1,revision:1,name:raw.name,gravity:[0,-2.8,0],
    selected:raw.parts.find(p=>p.kind==='B').id,
    materials:{sheet:{color:'#515451',density:800,friction:.66,restitution:.13,wearRate:1e-5,specificHeat:465}},
    textures:raw.textures,parts:raw.parts.map(partOf),links:[],controls:[],stores:[]}
  d.fixture={body:d.selected,source:'工作台的可释放柔性握持，握点在主件质心，支承可随载荷变形'}
  const byId=id=>d.parts.find(p=>p.id===id)
  for(const p of raw.parts){
    const type=kindType[p.kind],b=byId(p.id)
    if(!type){check(['B','L'].includes(p.kind),'未知连接 '+p.kind);continue}
    const pair=type==='spring'?terminals(p,settings?.terminals?.[p.id]):null
    if(type==='spring')check(pair&&p.ends.length===2,'待确认弹性件端点 '+raw.code+' '+p.id)
    for(const [i,key] of p.ends.entries()){
      const a=byId(key)
      check(type!=='hinge'||p.pivot,'转动件缺少原轴心 '+p.id)
      const pin=pair?pair[i]:(p.pivot??b.p)
      const link={id:'joint-'+key+'-'+p.id,type,a:key,b:p.id,pa:sub(pin,a.p),pb:sub(pin,b.p),
        source:key+' '+a.name+'与'+p.id+' '+p.name+'的'+sources[p.kind]}
      if(type==='fixed')link.compound=true
      if(type==='slider'||type==='cylinder')link.socket=true
      if(['slider','cylinder','hinge','planar'].includes(type)){
        check(norm(p.axis)>0,'缺轴 '+p.id)
        link.axis=unit(p.axis)
      }
      if(type==='spring'){
        // Game surface compliance. Both ends have their own reduced mass.
        const mu=1/(1/a.mass+1/b.mass)
        Object.assign(link,{rest:0,stiffness:mu*120**2,damping:mu*2*120})
      }
      b.mount.links.push(link.id)
      d.links.push(link)
    }
  }
  return d
}
// All identifiers live in assets. The same converter handles an empty
// workbench, a fixture, or a test setup with physically present inventory.
export function compiled(code){
  const file=(type,key=code)=>new URL('./'+type+'/'+key+'.json',import.meta.url)
  const get=f=>JSON.parse(readFileSync(f))
  const config=file('catalog')
  const settings=existsSync(config)?get(config):null
  const revised=file('raw',code+'-adjusted')
  const original=get(settings?.model?file('raw',settings.model):existsSync(revised)?revised:file('raw'))
  const d=convert(original,settings)
  if(settings){
    bench(d,original,settings)
    const inventory=file('raw',code+'-stock')
    if(settings.testPose||existsSync(inventory)){
      const stock=get(inventory)
      addStock(d,stock,settings.testPose?[settings.testPose,...stock.instances.slice(1)]:stock.instances)
      if(settings.testPose)cradle(d,settings.cradle)
    }
  }
  return d
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  for(const code of process.argv.slice(2)){
    const d=compiled(code)
    mkdirSync(new URL('./blueprints/',import.meta.url),{recursive:true})
    writeFileSync(new URL('./blueprints/'+code+'.json',import.meta.url),JSON.stringify(d))
    console.log(d.id,d.parts.length,d.links.length)
  }
}
