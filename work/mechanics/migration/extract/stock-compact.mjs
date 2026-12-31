// Pure asset helpers, no legacy runtime. Preserve every authored attribute.
import {add,sub,rotate,v3,check} from '../../math.mjs'

function boundsCenter(meshes){
  const lo=[Infinity,Infinity,Infinity],hi=lo.map(x=>-x)
  for(const mesh of meshes){
    const {vertices}=mesh
    check(vertices.length%3===0,'Incomplete drawing')
    for(let i=0;i<vertices.length;i++){
      const j=i%3
      lo[j]=Math.min(lo[j],vertices[i])
      hi[j]=Math.max(hi[j],vertices[i])
    }
  }
  const center=lo.map((x,i)=>(x+hi[i])/2)
  check(v3(center),'Invalid drawing bounds')
  return center
}

// One shared group per appearance. The consumer looks up sharedTextures in
// the same asset's texture library, and local textures in this packet first.
export function compactStock(stock,sharedTextures={}){
  check(stock.unit==='m'&&stock.frame==='kit'&&stock.instances.length===stock.count,'Incompatible drawing')
  const textures={},shared=[]
  for(const [id,t] of Object.entries(stock.textures)){
    if(JSON.stringify(t)===JSON.stringify(sharedTextures[id]))shared.push(id)
    else textures[id]=t
  }
  for(const {p,q} of stock.instances)
    check(v3(p)&&v3(q,4)&&Math.abs(Math.hypot(...q)-1)<1e-10,'Invalid instance transform')
  const parts=stock.parts.map(g=>({...g,center:boundsCenter(g.meshes)}))
  return {...stock,parts,textures,shared,center:boundsCenter(parts.flatMap(g=>g.meshes))}
}

// The centre is a drawing origin, not a mass property. Use either the
// original unmodified meshes + instance pose or the following two helpers.
export function stockPose(group,{p,q}){
  return {p:add(p,rotate(q,group.center)),q:[...q]}
}
export function centeredMeshes(group){
  return group.meshes.map(m=>({...m,
    vertices:m.vertices.map((x,i)=>x-group.center[i%3])}))
}
export function stockOrigin(group,{p,q}){
  return {p:sub(p,rotate(q,group.center)),q:[...q]}
}
