import assert from 'node:assert/strict'
import {Vector3} from 'three'

// Independent section through the rendered upper faces. The cut is
// between the inner and outer walls, away from the control opening.
export function wallSection(housing,socket){
 const {index,attributes:{position:p}}=housing.geometry
 const x=(socket.innerW+socket.w)/4,segments=[]
 const vertex=i=>new Vector3().fromBufferAttribute(p,index?index.getX(i):i)
 for(let i=0;i<(index?.count??p.count);i+=3){
  const q=[vertex(i),vertex(i+1),vertex(i+2)],cut=[]
  if(q.some(a=>a.z<=0))continue
  for(let j=0;j<3;j++){
   const a=q[j],b=q[(j+1)%3]
   if((a.x<x)!==(b.x<x))cut.push(a.clone().lerp(b,(x-a.x)/(b.x-a.x)))
  }
  if(cut.length===2&&cut[0].y!==cut[1].y)segments.push(cut)
 }
 assert.ok(segments.length)
 function height(z){
  for(const [a,b] of segments)if((z+a.y)*(z+b.y)<=0)return a.z+(b.z-a.z)*(z+a.y)/(a.y-b.y)
  return -Infinity
 }
 function intersect(a,b,check){
  for(const [p,q] of segments){
   const dy=q.z-p.z,dz=p.y-q.y
   const u=(a.y-p.z)*dz-(a.z+p.y)*dy,v=(b.y-p.z)*dz-(b.z+p.y)*dy
   if((u>0)===(v>0))continue
   const hit=a.clone().lerp(b,u/(u-v))
   if((hit.z+p.y)*(hit.z+q.y)<=0)check(hit)
  }
 }
 const full=Math.min(...segments.flatMap(pair=>pair.map(v=>v.z)))
 return {height,intersect,full}
}
