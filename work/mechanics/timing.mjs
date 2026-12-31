import {xyz,com,xyzw,add,sub,mul,dot,norm,cross,rotate,inv} from './math.mjs'

// Conservative broad bounds in body space are generated from the actual
// collider vertices. They only select candidates, never produce impulses.
function bounds(c,spec){
  let center=[0,0,0],half,vertices
  if(spec.shape.type==='box'){
    half=mul(spec.shape.size,.5)
    vertices=[]
    for(let i=0;i<8;i++)for(let k=0;k<3;k++)vertices.push((i&(1<<k))?half[k]:-half[k])
  }
  else if(spec.shape.type==='ball')half=Array(3).fill(spec.shape.radius)
  else{
    vertices=c.vertices()
    const points=vertices,min=[Infinity,Infinity,Infinity],max=mul(min,-1)
    for(let k=0;k<points.length;k++){
      const i=k%3
      min[i]=Math.min(min[i],points[k]);max[i]=Math.max(max[i],points[k])
    }
    center=mul(add(min,max),.5);half=mul(sub(max,min),.5)
  }
  // Convex support planes do not bound a concave sheet. The native mesh BVH
  // performs its own triangle sweeps. Never project its remote vertices onto
  // an unrelated face to choose a timestep.
  return {c,center,half,vertices:spec.shape.type==='sheet'?null:vertices,box:spec.shape.type==='box',sheet:spec.shape.type==='sheet'}
}
function projected(e,dt){
  const b=e.body
  const p=xyz(b.translation()),q=xyzw(b.rotation()),o=com(b)
  const v=xyz(b.linvel()),w=xyz(b.angvel())
  const ws=norm(w),speed=norm(v)
  const x=rotate(q,[1,0,0]).map(Math.abs),y=rotate(q,[0,1,0]).map(Math.abs),z=rotate(q,[0,0,1]).map(Math.abs)
  const parts=e.bounds??=e.colliders.map(c=>bounds(c,e.spec))
  for(const a of parts){
    a.p=add(p,rotate(q,a.center))
    a.angular=ws===0||e.spec.shape.type==='ball'?0:ws*(norm(sub(o,a.p))+norm(a.half))
    const padding=(speed+a.angular)*dt
    a.x=dot([x[0],y[0],z[0]],a.half)+padding
    a.y=dot([x[1],y[1],z[1]],a.half)+padding
    a.z=dot([x[2],y[2],z[2]],a.half)+padding
  }
  return {v,w,o,p,q,parts,fixed:b.isFixed()}
}
// A thin mesh has zero solid thickness. Always scheduling a complete
// nonlinear mesh x mesh TOI query for any nonzero velocity costs seconds
// even under uniform gravity. Use the solver's swept distance while it covers
// the whole motion. Travel beyond the mesh radius keeps the hard TOI query.
export function sweepMode(lab,h){
  lab.advanceIndex=(lab.advanceIndex??0)+1
  for(const e of lab.sheets){
    const b=e.body.root??e.body
    if(b.sweepTick===lab.advanceIndex)continue
    b.sweepTick=lab.advanceIndex
    if(!b.sweepRadius){
      const o=xyz(b.worldCom())
      let r=0
      for(let k=0;k<b.numColliders();k++){
        const c=b.collider(k),points=c.vertices()
        const centre=rotate(inv(xyzw(c.rotation())),sub(o,xyz(c.translation())))
        for(let i=0;i<points.length;i+=3)r=Math.max(r,Math.hypot(points[i]-centre[0],points[i+1]-centre[1],points[i+2]-centre[2]))
      }
      b.sweepRadius=r
      b.setSoftCcdPrediction(r)
    }
    const a=norm(lab.design.gravity)+norm(xyz(b.userForce()))*b.invMass()
    const t=norm(xyz(b.userTorque()))/Math.min(...xyz(b.principalInertia()))
    const travel=h*(norm(xyz(b.linvel()))+h*a+b.sweepRadius*(norm(xyz(b.angvel()))+h*t))
    const hard=travel>b.sweepRadius
    if(b.isCcdEnabled()!==hard)b.enableCcd(hard)
  }
}
function overlaps(a,b,pad){
  return Math.abs(a.p[0]-b.p[0])<=a.x+b.x+pad&&Math.abs(a.p[1]-b.p[1])<=a.y+b.y+pad&&Math.abs(a.p[2]-b.p[2])<=a.z+b.z+pad
}
function velocity(e,p){return add(e.v,cross(e.w,sub(xyz(p),e.o)))}

// A rotating face can arrive at the opposite corner first, even when its
// nearest vertex is receding. Use the support plane only to request an
// earlier time sample. The actual solver still needs a finite face contact.
// An earlier time sample is unnecessary if a true support half-space
// separates the vertex from the other convex cell throughout the interval.
// The projected maximum accounts for roundoff at almost planar vertices.
function axes(m){
  const t=m.vertices,idx=m.c.indices(),planes=[]
  for(let i=0;i<idx.length;i+=3){
    const get=j=>t.subarray(3*idx[i+j],3*idx[i+j]+3)
    const a=get(0),b=get(1),c=get(2)
    const n=cross(sub(b,a),sub(c,a)),length=norm(n)
    if(!length)continue
    const [x,y,z]=mul(n,1/length)
    let d=-Infinity
    for(let j=0;j<t.length;j+=3)d=Math.max(d,x*t[j]+y*t[j+1]+z*t[j+2])
    planes.push([x,y,z,d])
  }
  return planes
}
function separated(a,b,m,other,i,h,tol,gravity){
  // Use the conservative full-plane time sampling for single-cell pairs
  // and fixed supports. Only refine the costliest compound moving pairs.
  if(!other.vertices||a.fixed||b.fixed||a.parts.length===1||b.parts.length===1)return false
  const w=add(a.p,rotate(a.q,m.vertices.slice(i,i+3))),r=sub(w,a.o),s=sub(w,b.o)
  const q=inv(b.q),p=rotate(q,sub(w,b.p)),v=sub(a.v,b.v)
  const e=add(p,mul(rotate(q,add(v,sub(cross(a.w,r),cross(b.w,s)))),h))
  const wa=norm(a.w),wb=norm(b.w)
  const eps=tol+.5*h*h*(gravity+wa*wa*norm(r)+wb*wb*norm(s)+2*wb*(norm(v)+wa*norm(r)))
  for(let j=0;j<3;j++){
    const c=other.center[j],pad=other.half[j]+eps
    if(Math.min(p[j],e[j])-c>pad||Math.max(p[j],e[j])-c< -pad)return true
  }
  if(other.box)return false
  const planes=other.planes??=axes(other)
  for(const [x,y,z,d] of planes)if(x*p[0]+y*p[1]+z*p[2]>d+eps&&x*e[0]+y*e[1]+z*e[2]>d+eps)return true
  return false
}
function corners(a,b,m,other,n,site,gap,g,sign,limit,tol,burst){
  if(!m.vertices||!m.angular||m.angular*limit<tol)return limit
  // The direct closest-point gradient may tilt across a wide support.
  // Use the box's real, finite face for corner prediction.
  if(other.box){
    const local=rotate(inv(b.q),n),values=local.map(Math.abs)
    const j=values.indexOf(Math.max(...values)),axis=[0,0,0]
    axis[j]=Math.sign(local[j])
    n=rotate(b.q,axis)
    site=b.p
    gap=-other.half[j]
  }
  const accel=-sign*dot(g,n)
  const r=sub(a.p,a.o),s=sub(a.p,b.o)
  const d0=gap+dot(n,sub(other.box?site:xyz(site),a.p))
  const v0=dot(n,sub(add(a.v,cross(a.w,r)),add(b.v,cross(b.w,s))))
  const x=rotate(inv(a.q),n),y=rotate(inv(a.q),cross(n,sub(a.w,b.w)))
  const t=m.vertices
  for(let i=0;i<t.length;i+=3){
    const d=d0-x[0]*t[i]-x[1]*t[i+1]-x[2]*t[i+2]
    const rate=v0+y[0]*t[i]+y[1]*t[i+1]+y[2]*t[i+2]
    if(rate<=0||d>limit*(rate+.5*Math.max(0,accel)*limit))continue
    if(d<=tol){
      if(20*tol/rate<burst.step&&!separated(a,b,m,other,i,limit,tol,norm(g)))burst.step=20*tol/rate
      continue
    }
    const k=rate*rate+2*accel*d
    if(k>0){
      const tHit=2*d/(rate+Math.sqrt(k))
      if(tHit<limit&&!separated(a,b,m,other,i,tHit,tol,norm(g)))limit=tHit
    }
  }
  return limit
}

// Find the next closing pair, using the derivative of the separation of its
// actual closest points. Advance the entire world to that time. Existing
// contacts are left to the coupled solver. Native CCD still handles tunnelling.
export function nextImpact(lab,span,burst){
  const tol=lab.world.integrationParameters.normalizedAllowedLinearError
  const gravity=lab.design.gravity
  const extra=norm(gravity)*span*span
  const shapes=[]
  for(const e of lab.bodies.values()){
    if(e.spec.fixed)shapes.push(e.envBounds??=projected(e,span))
    else shapes.push(projected(e,span))
  }
  let earliest=span
  for(let i=0;i<shapes.length;i++){
    const a=shapes[i]
    for(let j=0;j<i;j++){
      const b=shapes[j]
      if(a.fixed&&b.fixed)continue
      const forceSign=Number(a.fixed)-Number(b.fixed)
      const relative=norm(sub(a.v,b.v))
      for(const m of a.parts)for(const n of b.parts){
        if(!overlaps(m,n,extra))continue
        const bound=span*(relative+m.angular+n.angular)+extra
        if(bound<=tol)continue
        if(m.sheet||n.sheet)continue
        const contact=m.c.contactCollider(n.c,bound)
        if(!contact)continue
        const normal=xyz(contact.normal1)
        const rate=dot(normal,sub(velocity(a,contact.point1),velocity(b,contact.point2)))
        const accel=-forceSign*dot(gravity,normal)
        earliest=corners(a,b,m,n,normal,contact.point1,contact.distance,gravity,forceSign,earliest,tol,burst)
        earliest=corners(b,a,n,m,mul(normal,-1),contact.point2,contact.distance,gravity,-forceSign,earliest,tol,burst)
        if(contact.distance<=tol){
          // A new impact can reverse the velocity of a third body that was
          // separating. Rebuild all contacts throughout the high-speed interval.
          // Resolve at most 20 solver error lengths of *incident* travel per pass.
          if(rate>0)burst.step=Math.min(burst.step,20*tol/rate)
          continue
        }
        const disc=rate*rate+2*accel*contact.distance
        if(disc<0||rate+Math.sqrt(disc)<=0)continue
        const hit=2*contact.distance/(rate+Math.sqrt(disc))
        if(hit<earliest&&hit>0)earliest=hit
      }
    }
  }
  return earliest
}
