import * as T from 'three'
import {shapes} from './contacts.mjs'
// Omit texture painting in the CPU tests. Geometry comes from the game.
const noop=()=>{}
const ctx={scale:noop,createImageData:()=>({data:[]}),putImageData:noop,fillText:noop,fillRect:noop,moveTo:noop,lineTo:noop,beginPath:noop,stroke:noop,fill:noop}
globalThis.document={createElement:()=>({getContext:()=>ctx})}
const {sten,m3}=await import('./models.mjs')
const {kar98k,m1911}=await import('./classic-art.mjs')
const {smle}=await import('./gallery-long.mjs')
const {glock17,p320,pdp}=await import('./gallery-short.mjs')
const {section,original}=await import('./sections.mjs')
export function makeKit(id,slot=id){
 const kit=[sten,m3,kar98k,m1911,smle,glock17,p320,pdp][slot]()
 kit.slot=slot
 kit.modelId=id
 kit.magHome=kit.mag.position.clone()
 kit.handleHome=kit.handle.position.clone()
 kit.inside=section(kit,id)
 kit.dragX=new T.Vector3(1)
 kit.dragD=id?new T.Vector3(0,-1):new T.Vector3(0,0,-1)
 kit.socket=kit.mag.clone()
 kit.button=shapes(id).button
 return kit
}
export function prepare(kit,items,pose){
 const capacity=kit.modelId>=2?original(kit.slot):30
 kit.inside.rebuild({items,mode:kit.modelId>=2?1:0,capacity})
 kit.mag.scale.set(items[6].size,items[6].size,items[6].depth)
 kit.inside.sync(pose,{showMag:true,lift:-1,stack:capacity,damage:items.map(()=>0)})
}
