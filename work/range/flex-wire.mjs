import {Vector3,Matrix4,Quaternion} from 'three'
import {metre} from './connections.mjs'

const v=()=>new Vector3(),frame=new Matrix4()
const tangent=(a,b)=>new Vector3(b.y-a.y,a.x-b.x,0)
// One material frame per turn. The original winding has its seam on +Z.
function basis(a,b,x,y,z){
 x.subVectors(b,a)
 const length=x.length()
 x.normalize()
 y.set(-x.y,x.x,0)
 if(!y.lengthSq())y.y=1
 y.normalize();z.crossVectors(x,y)
 return length
}
export function placeTurn(node,a,b){
 const x=v(),y=v(),z=v()
 node.position.copy(a)
 node.scale.x=basis(a,b,x,y,z)
 node.quaternion.setFromRotationMatrix(frame.makeBasis(x,y,z))
}

// Compliance of the 1-D chain, including only the connected end bearings.
// Each component of the 3-D elastic displacement uses the same operator.
function inverse(n,m,k,axial,bottom,top){
 const size=n+1,diag=[],c=[],G=Array.from({length:size},()=>new Float64Array(size))
 for(let i=0;i<=n;i++){
  diag[i]=m+(i===0?k+bottom:i===n?k+top:2*k)-(i?k*c[i-1]:0)
  c[i]=k/diag[i]
 }
 for(let j=0;j<=n;j++){
  const row=G[j]
  row[j]=1/diag[j]
  for(let i=j+1;i<=n;i++)row[i]=c[i]*row[i-1]
  for(let i=n-1;i>=0;i--)row[i]+=c[i]*row[i+1]
 }
 // Rank-one update for the axial force carried between the end turns.
 const diff=G[n].map((x,i)=>x-G[0][i]),scale=axial/(1+axial*(diff[n]-diff[0]))
 for(let j=0;j<=n;j++)for(let i=0;i<=n;i++)G[j][i]-=scale*diff[i]*diff[j]
 return G
}
export const strutDrag=141,strutBearing=8000

// A released support has no bearing. Test only its actual moving surfaces.
function contactFrame(body,e){
 if(!e)return
 const home=e.c?null:e.root.matrixWorld.clone().invert().multiply(e.slot.loose[0].matrixWorld).multiply(e.pivot)
 const shape=e.c??e.b,target=e.c?e.c.parent():e.b
 const held=new Quaternion().copy(body.rotation()),free=new Quaternion().copy(shape.rotation()).invert()
 const from=free.clone().multiply(held),to=from.clone().invert()
 const origin=v().copy(body.translation())
 const offset=origin.clone().sub(shape.translation()).applyQuaternion(free)
 if(home)offset.add(v().setFromMatrixPosition(home))
 return {from,to,offset,push(r,h){
  const impulse=r.a.clone().add(r.b).multiplyScalar(h).applyQuaternion(held)
  const point=r.point.clone().applyQuaternion(held).add(origin)
  body.applyImpulseAtPoint(impulse,point,true)
  target.applyImpulseAtPoint(impulse.negate(),point,true)
 }}
}
function faceTest({axis,sign,points}){
 const y=axis==='z'?'y':'z',at=points[0][axis],normal=v()
 normal[axis]=sign
 return (p,best)=>{
  const depth=sign*(at-p[axis])
  if(depth<=best)return
  let inside=false
  for(let i=0,j=points.length-1;i<points.length;j=i++){
   const a=points[j],b=points[i]
   if((a[y]>p[y])!==(b[y]>p[y])&&p.x<a.x+(b.x-a.x)*(p[y]-a[y])/(b[y]-a[y]))inside=!inside
  }
  if(inside)return {normal,depth}
 }
}
export function flexWire(spec){
 const {base,end,pinAt,pivot,turn,rim,radius,skin}=spec,n=skin.length
 const rest={pad:0,strut:0},top=end(rest),chord=top.clone().sub(base)
 const arm=tangent(pinAt(rest),pivot).multiplyScalar(turn)
 // Refer the existing pad elasticity and preload to the finite endpoint
 // travel of the original pivot with the independent strut at rest.
 const travel=chord.length()-end({pad:1,strut:0}).distanceTo(base)
 let natural=chord.length()+travel*.23
 const pitch=chord.length()/n
 const projection=pitch*pitch/(pitch*pitch+(2*Math.PI*radius)**2)
 const walls=[[rim,1,radius,'C3'],[spec.front,-1,spec.depth,'A1']].map(([line,sign,half,key])=>{
  const edges=line.slice(1).map((b,i)=>{
   const a=line[i],d=b.clone().sub(a).normalize().multiplyScalar(sign*Math.sign(b.y-a.y))
   return {normal:new Vector3(d.y,-d.x,0),at:d.y*a.x-d.x*a.y,lo:Math.min(a.y,b.y),hi:Math.max(a.y,b.y)}
  })
  return {key,test(p,best){
   if(Math.abs(p.z)>half)return
   for(const edge of edges)if(p.y>=edge.lo&&p.y<=edge.hi){
    const depth=edge.at-edge.normal.dot(p)
    if(depth>best)return {normal:edge.normal,depth}
    return
   }
  }}
 })
 for(const plane of spec.seat)walls.push({key:'C3',plane,test:faceTest(plane),box:spec.box})
 for(const plane of spec.cheeks)walls.push({key:'B8',plane,test:faceTest(plane),box:spec.sideBox})
 // Enclose every original vertex, including its overhang beyond either
 // end of a turn. Only disjoint portions can skip the exact face query.
 const bounds=skin.map(points=>{
  let radius=0,over=0
  for(let i=0;i<points.length;i+=3){
   radius=Math.max(radius,Math.hypot(points[i+1],points[i+2]))
   over=Math.max(over,-points[i],points[i]-1)
  }
  return {radius,over}
 })
 const start=v(),finish=v()
 const p=Array.from({length:n+1},(_,i)=>base.clone().lerp(top,i/n))
 const gain=new Float64Array(n+1)
 const u=p.map(v),prev=p.map(v),rhs=p.map(v),x=v(),y=v(),z=v()
 let path,version=0,reaction=0,frameLoad=0,force=0,maxDepth=0
 let G,prior,loose,side,freeLoad=0,sideLoad=0
 const loads=walls.map(()=>Array.from({length:n},()=>({f:0,a:v(),b:v(),point:v()})))
 const point=v(),local=v(),normal=v(),a0=v(),b0=v(),da=v(),db=v(),offset=v(),spin=v()
 const solve=(s,h,assembly,gravity,mass,drag)=>{
  const lower=assembly.active?.C3!==false,upper=assembly.active?.E11!==false
  const tip=end(s),pin=pinAt(s)
  const dp=tangent(pin,pivot).multiplyScalar(turn),ds=tangent(tip,pin)
  const I=(assembly.mass?.B1??mass)*arm.lengthSq()
  const J=(assembly.mass?.E11??mass)*spec.strutRadius2
  // Preserve the original total compliance when both end bearings are
  // elastic: 1/Ktotal = 1/Kspan + 2/Kseat, with Kseat = n*Kspan.
  const stiffness=1430*I/(travel*travel)*(1+2/n),k=n*stiffness*projection
  const nodeMass=(assembly.mass?.E10??mass)/(n+1)
  const m=h?nodeMass/(h*h):0,d=h?nodeMass*9*drag/h:0
  // A loaded end is an elastic turn connected to the old bearing. Solve
  // its own inertia even when the bearing has just been reinstalled.
  // The end nodes already carry their share of the distributed drag.
  const seat=n*stiffness,bottom=lower?seat:0,top=upper?seat:0
  if(!prior||prior.k!==k||prior.m!==m+d||prior.bottom!==bottom||prior.top!==top){
   G=inverse(n,m+d,k,stiffness-k/n,bottom,top)
   for(let j=0;j<=n;j++)gain[j]=top*G[j][n]
   prior={k,m:m+d,bottom,top}
  }
  for(let i=0;i<=n;i++)prev[i].copy(p[i])
  // Preserve the axial energy. The additional shear energy is K/2 times
  // the turn-spacing variance projected onto the helical tangent.
  const prestress=v().subVectors(p[n],p[0]).normalize().multiplyScalar(stiffness*natural)
  for(let j=0;j<=n;j++){
   rhs[j].copy(p[j]).multiplyScalar(m+d).addScaledVector(u[j],m*h).addScaledVector(gravity,nodeMass)
   if(!j)rhs[j].sub(prestress)
   else if(j===n)rhs[j].add(prestress)
  }
  if(lower)rhs[0].addScaledVector(base,seat)
  const drive=tip.clone().multiplyScalar(top)
  if(upper)rhs[n].add(drive)
  for(let i=0;i<=n;i++){
   p[i].setScalar(0)
   for(let j=0;j<=n;j++)p[i].addScaledVector(rhs[j],G[i][j])
  }
  // Condense the last link onto its hinge. A contact at any turn can
  // rotate the support while the winding responds during this same step.
  const bearing=lower&&upper?strutBearing:0
  const compliance=upper&&h?1/(J*(mass/(h*h)+strutDrag/h+bearing)+top*(1-gain[n])*ds.lengthSq()):0
  let rotation=0
  if(compliance){
   const free=p[n].clone().multiplyScalar(top).sub(drive)
   rotation=compliance*(J*(mass*s.rate/h-bearing*(s.strut+turn*s.pad))+free.dot(ds))
   for(let j=0;j<=n;j++)p[j].addScaledVector(ds,rotation*gain[j])
  }
  for(const group of loads)for(const r of group){r.f=0;r.a.setScalar(0);r.b.setScalar(0)}
  reaction=frameLoad=freeLoad=sideLoad=maxDepth=0
  // Project actual winding vertices onto the two returns and the three
  // faces forming the original seat. A clear face cannot exert tension.
  for(let it=0;it<(h?6:48);it++){
   let worst=0,change=0
   for(let l=0;l<walls.length;l++){
    const {key,test,plane,box}=walls[l],moving=key==='C3'?loose:key==='B8'?side:null
    if(!moving&&assembly.body?.[key]===false)continue
    for(let i=0;i<n;i++){
     const r=loads[l][i],a=p[i],b=p[i+1]
     if(plane&&!r.f){
      const R=bounds[i].radius+bounds[i].over*a.distanceTo(b)
      const A=moving?start.copy(a).applyQuaternion(moving.from).add(moving.offset):a
      const B=moving?finish.copy(b).applyQuaternion(moving.from).add(moving.offset):b
      if(Math.min(A.x,B.x)>box.max.x+R||Math.max(A.x,B.x)<box.min.x-R||
         Math.min(A.y,B.y)>box.max.y+R||Math.max(A.y,B.y)<box.min.y-R)continue
      const {axis,sign}=plane
      if(Math.min(A[axis]*sign,B[axis]*sign)>plane.points[0][axis]*sign+R)continue
     }
     const points=skin[i],L=basis(a,b,x,y,z)
     let depth=r.f?-Infinity:0,t,vy,vz
     for(let j=0;j<points.length;j+=3){
      const u=points[j],v=points[j+1],w=points[j+2]
      const dx=L*u
      point.set(a.x+x.x*dx+y.x*v+z.x*w,a.y+x.y*dx+y.y*v+z.y*w,a.z+x.z*dx+y.z*v+z.z*w)
      const q=moving?local.copy(point).applyQuaternion(moving.from).add(moving.offset):point
      const hit=test(q,depth)
      if(!hit)continue
      if(moving&&(plane?!box.containsPoint(q):hit.depth>spec.wire))continue
      depth=hit.depth;t=u;vy=v;vz=w;normal.copy(hit.normal);r.point.copy(point)
     }
     if(t==null&&!r.f)continue
     let load=0
     a0.setScalar(0);b0.setScalar(0)
     if(t!=null){
      if(moving)normal.applyQuaternion(moving.to)
      // Contact Jacobian includes the change in winding orientation.
      offset.crossVectors(y,normal).multiplyScalar(vz/L)
      offset.addScaledVector(x,-offset.dot(x))
      spin.crossVectors(normal,x).multiplyScalar(vz).addScaledVector(normal,vy)
      spin.addScaledVector(y,-spin.dot(y))
      const xy=Math.hypot(x.x,x.y)*L
      if(xy){offset.x+=spin.y/xy;offset.y-=spin.x/xy}
      b0.copy(normal).multiplyScalar(t).add(offset)
      a0.subVectors(normal,b0)
      const aa=G[i][i],bb=G[i+1][i+1],ab=G[i][i+1]
      const moment=gain[i]*a0.dot(ds)+gain[i+1]*b0.dot(ds)
      const oldArm=gain[i]*r.a.dot(ds)+gain[i+1]*r.b.dot(ds)
      const mobility=aa*a0.lengthSq()+bb*b0.lengthSq()+2*ab*a0.dot(b0)+moment*moment*compliance
      const old=aa*a0.dot(r.a)+bb*b0.dot(r.b)+ab*(a0.dot(r.b)+b0.dot(r.a))+moment*oldArm*compliance
      load=mobility?Math.max(0,(old+depth)/mobility):0
      worst=Math.max(worst,depth)
     }
     change+=Math.abs(load-r.f)
     da.copy(a0).multiplyScalar(load).sub(r.a)
     db.copy(b0).multiplyScalar(load).sub(r.b)
     const shift=compliance*(gain[i]*da.dot(ds)+gain[i+1]*db.dot(ds))
     rotation+=shift
     for(let j=0;j<=n;j++)p[j].addScaledVector(da,G[i][j]).addScaledVector(db,G[i+1][j]).addScaledVector(ds,shift*gain[j])
     r.f=load;r.a.add(da);r.b.add(db)
    }
   }
   maxDepth=worst
   if(change<1e-7)break
  }
  for(let l=0;l<walls.length;l++)for(const r of loads[l])if(r.f){
   if(walls[l].key==='A1')frameLoad+=r.f
   else if(walls[l].key==='B8'){side?.push(r,h);sideLoad+=r.f}
   else if(loose){loose.push(r,h);freeLoad+=r.f}
   else reaction+=r.f
  }

  for(let i=0;i<=n;i++)if(h)u[i].subVectors(p[i],prev[i]).divideScalar(h)
  const load=p[n].clone().addScaledVector(ds,-rotation).multiplyScalar(top).sub(drive)
  force=upper?load.length()*metre:0
  path=p.map(q=>q.clone());version++
  return {pad:upper?dp.dot(load)/I:0,strut:upper?ds.dot(load)/J:0,ratio:J/I,bearing}
 }
 solve(rest,0,{},v(),1,1)
 // The installed winding is already bent around the return. Its drawn
 // neutral length follows the relaxed turns, not the buried straight chord.
 natural=path.slice(1).reduce((sum,q,j)=>sum+q.distanceTo(path[j]),travel*.23)
 return {solve,contact(body,e,b8){loose=contactFrame(body,e);side=contactFrame(body,b8)},
  sample:(present=true)=>({backPath:path,backVersion:version,backLoad:present?force:0,
   backReaction:present?reaction*metre:0,backLoose:present?freeLoad*metre:0,
   backSide:present?sideLoad*metre:0,backFront:present?frameLoad*metre:0,backDepth:present?maxDepth*metre:0})}
}
