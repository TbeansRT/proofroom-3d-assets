import * as T from 'three'
import {faces} from './faces.mjs'
import {trayModel} from './models.mjs'
import {COLT} from './catalog.mjs'
import {coltOpening} from './dimensions.mjs'

const last=[]
export function trayFit(id,size,depth){
 const old=last[id]
 if(old?.size===size&&old.depth===depth)return old.fit
 const {mag,housing}=trayModel(id)
 const data=faces(mag,new T.Matrix4().makeScale(size,size,depth))
 const fit=sleeve(housing,data,id===COLT?coltOpening():null)
 last[id]={fit,size,depth}
 return fit
}

// The upper face can follow the curved underside of the casing. Project
// its existing facets into the moving part's transverse section.
function upperRim(points,depth){
 if(!points.some(p=>p.z<depth))return
 const edge=[]
 for(const p of points.sort((a,b)=>a.y-b.y||a.z-b.z)){
  if(edge.at(-1)?.y===p.y)continue
  while(edge.length>=2){
   const a=edge.at(-2),b=edge.at(-1)
   if((p.z-a.z)*(b.y-a.y)>(b.z-a.z)*(p.y-a.y))break
   edge.pop()
  }
  edge.push(p)
 }
 return edge.slice(1).map((p,i)=>{
  const a=edge[i],slope=(p.z-a.z)/(a.y-p.y)
  return {slope,h:a.z+slope*a.y}
 })
}
function aperture(housing){
 const {positions:p,indices:ix,box}=faces(housing)
 const a=new T.Vector3(),b=a.clone(),n=a.clone(),planes=[],top=[]
 for(let i=0;i<ix.length;i+=3){
  a.fromArray(p,ix[i]*3)
  b.fromArray(p,ix[i+1]*3).sub(a)
  n.fromArray(p,ix[i+2]*3).sub(a).cross(b).normalize()
  if(n.z<-.5)for(let j=0;j<3;j++)top.push(new T.Vector3().fromArray(p,ix[i+j]*3))
  const h=n.dot(a)
  if(Math.abs(n.z)>.5||h<=0)continue
  if([0,1,2].filter(j=>p[ix[i+j]*3+2]===0).length<2)continue
  const x=n.x,z=-n.y
  if(!planes.some(d=>Math.abs(x-d.x)+Math.abs(z-d.z)<1e-5))planes.push({x,z,h})
 }
 return {planes,depth:box.max.z,rim:upperRim(top,box.max.z)}
}
// Merge identical positions only. Keep every edge, including edges
// between two vertices that lie outside opposite ends of the opening.
function wire(data,minY=-Infinity){
 const p=[],edges=[],points=new Map(),seen=new Set()
 function index(i){
  const a=data.positions.subarray(i*3,i*3+3),key=a.join(',')
  if(!points.has(key)){points.set(key,p.length);p.push(...a)}
  return points.get(key)
 }
 const ix=data.indices
 for(let i=0;i<ix.length;i+=3)for(let j=0;j<3;j++){
  const u=ix[i+j],v=ix[i+(j+1)%3]
  if(Math.max(data.positions[u*3+1],data.positions[v*3+1])<minY)continue
  const a=index(u),b=index(v)
  const k=Math.min(a,b)*data.positions.length+Math.max(a,b)
  if(a!==b&&!seen.has(k)){seen.add(k);edges.push(a,b)}
 }
 return {points:Float64Array.from(p),edges:Uint32Array.from(edges)}
}
function clip(poly,x,z,h){
 const out=[]
 let a=poly.at(-1),u=a.x*x+a.z*z-h
 for(const b of poly){
  const v=b.x*x+b.z*z-h
  if((u>0)!==(v>0)){
   const t=u/(u-v)
   out.push({x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t})
  }
  if(v<=0)out.push(b)
  a=b;u=v
 }
 return out
}
const empty={x0:1,x1:-1,z0:1,z1:-1}
export function sleeve(housing,mesh,grip){
 const {planes,depth,rim}=aperture(housing)
 const all=wire(mesh),{points,edges}=all
 // Cache the subset of edges near the opening. Use it only if the
 // entire discarded region is still outside, including after rotation.
 const cut=-depth/8,near=wire(mesh,cut)
 const X=Math.max(-mesh.box.min.x,mesh.box.max.x),Z=Math.max(-mesh.box.min.z,mesh.box.max.z)
 const W=planes.find(f=>f.x>.99999).h,D=planes.find(f=>f.z>.99999).h
 const corners=planes.filter(f=>f.x&&f.z)
 // At the lip, each mesh edge has a linear height as it crosses a wall.
 // The highest crossing supplies both the first contact and its normal.
 const profiles=planes.map(({x,z,h})=>{
  const lines=[]
  let extreme=-Infinity
  for(let k=0;k<edges.length;k+=2){
   const i=edges[k],j=edges[k+1],y=points[i+1],v=points[j+1]
   if(y<=0&&v<=0)continue
   const a=x*points[i]+z*points[i+2],b=x*points[j]+z*points[j+2]
   extreme=Math.max(extreme,a,b)
   lines.push({a,b,y,v})
  }
  return {x,h,extreme,lines}
 })
 function lip(shift){
  let height=0,slope=0
  for(const {x,h,extreme,lines} of profiles){
   const threshold=h-x*shift
   if(threshold>=extreme)continue
   for(const {a,b,y,v} of lines){
    if(y<=height&&v<=height)continue
    if(a>threshold&&y>height){height=y;slope=0}
    if(b>threshold&&v>height){height=v;slope=0}
    if((a>threshold)===(b>threshold))continue
    const gradient=(v-y)/(b-a),crossing=y+(threshold-a)*gradient
    if(crossing>height){height=crossing;slope=-x*gradient}
   }
  }
  return {height,slope}
 }
 const p=new Float64Array(points.length),section=new Float64Array(points.length*2+edges.length*(rim?3:2))
 let cache=null
 function walls(seat,sway,twist,roll=0,cross=0){
  if(cache&&cache.seat===seat&&cache.sway===sway&&cache.twist===twist&&cache.roll===roll&&(!rim||cache.cross===cross))return cache.w
  const a=Math.sin(sway),b=Math.cos(sway),c=Math.sin(twist),d=Math.cos(twist)
  // Local Y remains free. Project the rolled section before the two tilts.
  const e=Math.sin(roll),f=Math.cos(roll)
  const far=seat+depth,bottom=grip?seat+grip.bottom:seat
  const {points,edges}=b*d>0&&cut*b*d+Math.abs(a*d*f+c*e)*X+Math.abs(a*d*e-c*f)*Z<bottom-1e-7?near:all
  let n=0,x0=-Infinity,x1=Infinity,z0=-Infinity,z1=Infinity
  function add(x,z){
   section[n++]=x;section[n++]=z
   x0=Math.max(x0,-W-x);x1=Math.min(x1,W-x)
   z0=Math.max(z0,-D-z);z1=Math.min(z1,D-z)
  }
  // Include the entire visible channel. Near the end of a drag only
  // one corner may still reach the upper sleeve.
  function channel(x,z){
   x0=Math.max(x0,-grip.w-x);x1=Math.min(x1,grip.w-x)
   z0=Math.max(z0,-grip.d-z);z1=Math.min(z1,grip.d-z)
  }
  for(let i=0;i<points.length;i+=3){
   const X=points[i]*f+points[i+2]*e,Y=points[i+1],Z=points[i+2]*f-points[i]*e,y=X*a+Y*b
   p[i]=X*b-Y*a;p[i+1]=y*d-Z*c;p[i+2]=y*c+Z*d
   if(p[i+1]>=seat-1e-7&&p[i+1]<=far+1e-7&&(!rim||rim.some(r=>p[i+1]-seat<=r.h+r.slope*(p[i+2]+cross)+1e-7)))add(p[i],p[i+2])
   else if(grip&&p[i+1]>=bottom&&p[i+1]<seat)channel(p[i],p[i+2])
  }
  function slice(i,j,plane){
   const t=(plane-p[i+1])/(p[j+1]-p[i+1])
   const x=p[i]+(p[j]-p[i])*t,z=p[i+2]+(p[j+2]-p[i+2])*t
   if(plane<seat)channel(x,z)
   else add(x,z)
  }
  for(let k=0;k<edges.length;k+=2){
   const i=edges[k],j=edges[k+1],y=p[i+1],v=p[j+1]
   if((y<seat)!==(v<seat))slice(i,j,seat)
   if(!rim){
    if((y>far)!==(v>far))slice(i,j,far)
   }else if(Math.min(y,v)<=far&&Math.max(y,v)>seat){
    // Above the curved rim is the intersection of its upper half-spaces.
    // An edge can leave and enter the section even with both ends inside.
    let lo=0,hi=1
    for(const {slope,h} of rim){
     const a=y-seat-h-slope*(p[i+2]+cross),b=v-seat-h-slope*(p[j+2]+cross)
     if(a<=0&&b<=0){lo=hi;break}
     if(a<=0)lo=Math.max(lo,a/(a-b))
     if(b<=0)hi=Math.min(hi,a/(a-b))
    }
    if(lo<hi){
     if(lo>0)add(p[i]+lo*(p[j]-p[i]),p[i+2]+lo*(p[j+2]-p[i+2]))
     if(hi<1)add(p[i]+hi*(p[j]-p[i]),p[i+2]+hi*(p[j+2]-p[i+2]))
    }
   }
   if(grip&&(y<bottom)!==(v<bottom))slice(i,j,bottom)
  }
  if(!n)return null
  let w={x0,x1,z0,z1}
  if(x0<=x1&&z0<=z1){
   let poly
   const cuts=[]
   for(const {x,z,h} of corners){
    const top=x*(x>0?x1:x0)+z*(z>0?z1:z0)
    let limit=top
    for(let i=0;i<n;i+=2)limit=Math.min(limit,h-x*section[i]-z*section[i+1])
    if(limit===top)continue
    cuts.push({x,z,limit})
    poly=clip(poly??[{x:x0,z:z0},{x:x1,z:z0},{x:x1,z:z1},{x:x0,z:z1}],x,z,limit)
    if(!poly.length)return empty
   }
   if(poly){
    w.x0=Math.min(...poly.map(p=>p.x));w.x1=Math.max(...poly.map(p=>p.x))
    w.across=shift=>{
     let lo=z0,hi=z1
     for(const {x,z,limit} of cuts){
      const edge=(limit-shift*x)/z
      if(z>0)hi=Math.min(hi,edge)
      else lo=Math.max(lo,edge)
     }
     return [lo,Math.max(lo,hi)]
    }
   }
  }
  cache={seat,sway,twist,roll,cross,w}
  return w
 }
 walls.curved=!!rim
 return {walls,lip,mouth:mesh.box.max.y}
}
