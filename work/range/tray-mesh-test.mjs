import assert from 'node:assert/strict'
import * as T from 'three'
import {mount} from './motion.mjs'
import {properties} from './materials.mjs'
import {shapes} from './contacts.mjs'
import {wallSection} from './tray-wall-check.mjs'
// Texture paint is immaterial here. Construct the actual two scene meshes.
const noop=()=>{}
const ctx={scale:noop,createImageData:()=>({data:[]}),putImageData:noop,fillText:noop,fillRect:noop,moveTo:noop,lineTo:noop,beginPath:noop,stroke:noop,fill:noop}
globalThis.document={createElement:()=>({getContext:()=>ctx})}
const {sten,m3}=await import('./models.mjs')
const zero={x:0,y:0,z:0}
for(const [id,make] of [sten,m3].entries()){
 const kit=make(),{socket}=shapes(id)
 kit.root.updateMatrixWorld(true)
 const aperture=kit.housing.geometry.parameters.shapes.holes[0].getPoints(5)
 const W=Math.max(...aperture.map(p=>p.x)),D=Math.max(...aperture.map(p=>p.y))
 assert.ok(W===socket.innerW/2&&D===socket.innerD/2)
 const base=kit.mag.position.clone(),home=kit.mag.matrixWorld.clone().invert()
 const point=new T.Vector3()
 const section=id===1?wallSection(kit.housing,socket):null
 let worst=-Infinity,seen=0,uncut=-Infinity,control=0,hits=0
 const check=point=>{worst=Math.max(worst,Math.abs(point.x)-W,Math.abs(point.z)-D)}
 for(const depth of [1,.95]){
  kit.mag.scale.set(1,1,depth)
  for(const load of [{x:0,y:-28,z:0},{x:17,y:18,z:-19},{x:-18,y:-17,z:19}]){
   const m=mount(id)
   const items=Array.from({length:7},()=>({pos:[0,0,0],size:1,depth:1}))
   items[6].depth=depth
   m.surfaces(items.map(properties),items.map(()=>0),items)
   m.hold(1,0)
   for(let i=0;i<300;i++)m.advance(zero,zero,zero,load)
   const p=m.sample()
   assert.ok(!m.separated)
   kit.mag.position.copy(base)
   kit.mag.position.x+=p.lateral
   kit.mag.position[id?'y':'z']-=p.seat
   kit.mag.position[id?'z':'y']+=id?p.cross:-p.cross
   kit.mag.rotation.set((id?0:Math.PI/2)+p.twist,0,p.sway)
   kit.root.updateMatrixWorld(true)
   kit.mag.traverse(o=>{
    if(!o.isMesh)return
    const positions=o.geometry.attributes.position
    const local=home.clone().multiply(o.matrixWorld)
    for(let i=0;i<positions.count;i++){
     point.fromBufferAttribute(positions,i).applyMatrix4(local)
     if(section&&point.y>0&&point.y<socket.length){
      control++
      uncut=Math.max(uncut,Math.abs(point.x)-W,Math.abs(point.z)-D)
     }
     if(point.y>0&&point.y<(section?section.height(point.z):socket.length)){
      seen++
      check(point)
     }
    }
    if(section){
     // Probe the mouth and interior sections as well as the curved end.
     // The old straight extrusion included hidden vertices beyond that end.
     const levels=[0,.25,.5,.75,1].map(t=>section.full*t)
     const ix=o.geometry.index
     const vertex=i=>new T.Vector3().fromBufferAttribute(positions,ix?ix.getX(i):i).applyMatrix4(local)
     const contact=q=>{hits++;check(q)}
     for(let i=0;i<(ix?.count??positions.count);i+=3)for(let j=0;j<3;j++){
      const a=vertex(i+j),b=vertex(i+(j+1)%3)
      section.intersect(a,b,contact)
      for(const y of levels)if((a.y>y)!==(b.y>y))contact(a.clone().lerp(b,(a.y-y)/(a.y-b.y)))
     }
    }
   })
  }
 }
 console.log(id,{checkedMeshVertices:seen,mostOverlap:worst,...section&&{uncut,control,hits}})
 if(section)assert.ok(seen+hits>=control)
 assert.ok(seen>100&&worst<1e-6)
}
