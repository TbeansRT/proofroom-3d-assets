import * as T from 'three'
import {KAR,COLT,gripAngle} from './catalog.mjs'
import {shapes} from './contacts.mjs'
import {scaleWorld} from './connections.mjs'
import {faces,actorFaces,probe,initialOverlap,sweep,looseFaces,meshDesc} from './faces.mjs'
export function profile(part){
 const shape=new T.Shape(part.points.map(a=>new T.Vector2(...a)))
 for(const [x,y,r] of part.holes){
  const p=new T.Path();p.absarc(x,y,r,0,2*Math.PI,false);shape.holes.push(p)
 }
 const geo=new T.ExtrudeGeometry(shape,{depth:.085,bevelEnabled:false,curveSegments:18})
 geo.translate(0,0,-.0425)
 return geo
}

// Rapier skips two colliders attached to the same body. Sweep the actual
// scene meshes in local space and apply the impact to the moving coordinate.
const v=(...xyz)=>new T.Vector3(...xyz),turn=Math.PI/2
const pose=({node,stretch})=>({p:node.position.clone(),q:node.quaternion.clone(),sx:stretch?node.scale.x:undefined})
export function stockFaces(kit){
 return faces(kit.inside.rounds[0],new T.Matrix4().makeScale(...kit.mag.scale.toArray()))
}
export function plateContacts(R,kit,id,skins,materials,damage,strike){
 const {button}=shapes(id),{items}=kit.inside.layout
 const local=scaleWorld(new R.World(v())),axes={},metrics={hit:null}
 const include=kit.benchOff?mesh=>!kit.benchOff(mesh):undefined
 function attached(node){
  if(!include||!node)return true
  let present=false
  node.traverse(m=>{if(m.isMesh&&!m.userData.nonSolid&&include(m))present=true})
  return present
 }
 const targets=skins.filter(({index,data})=>data.positions.length&&attached(kit.inside.modules[index]))
  .map(({index,data})=>({index,...probe(R,local,data)}))
 const hasDrawings=targets.length>0
 const hinges={}
 // Lever arms and the width of each contact patch come from the same
 // local triangles used for a sweep, measured about its actual pivot.
 for(const index of [1,2,3,4]){
  const node=kit.inside.modules[index]
  if(!node.visible)continue
  node.updateMatrix()
  const data=faces(node,node.matrix,include)
  if(data.positions.length)targets.push({index,...probe(R,local,data)})
 }
 const shapesOf=node=>probe(R,local,faces(node))
 const token=shapesOf(kit.inside.token),spent=shapesOf(kit.inside.spent)
 const stock=probe(R,local,stockFaces(kit))
 let tray,release,amount=0,rise=-1
 for(const actor of kit.inside.actors){
  const {node,keys,index,data}=actor
  if((node.parent===kit.inside.root||node===kit.inside.modules[0])&&!node.visible)continue
  if(node===kit.mag&&include&&!include(kit.mag.children[0]))continue
  // The cosmetic shell and cutaway are two views of the same moving piece.
  // Only the cutaway engages its own internals. Both can touch drawn meshes.
  const shell=id>=KAR&&(node===kit.window||node===kit.wing||node===kit.handle||node===kit.trigger)
  if(shell&&!hasDrawings||data&&!data.positions.length||!attached(node))continue
  const moving=probe(R,local,data??actorFaces(actor))
  moving.shell=shell
  for(const key of ['puller','ejector'])if(keys.includes(key)&&!hinges[key]){
   const {min,max}=moving.box
   hinges[key]={arm:Math.max(Math.abs(min.x),Math.abs(max.x)),width:max.y-min.y}
  }
  for(const wall of targets)if(!shell||wall.index>=7)initialOverlap(moving,wall,pose(actor))
  if(node===kit.mag)tray=moving
  if(node===kit.releaseButton)release=actor
  for(const key of keys)(axes[key]??=[]).push({actor,moving})
 }
 // The second copy is stationary at its own origin. Transform a dragged
 // copy into that frame, including both the installed tilt and the hand pose.
 // A spare is a distinct copy, even if the mounted tray was removed.
 const carriedTray=id===KAR?null:tray??shapesOf(kit.mag)
 const occupied=id!==KAR&&tray?probe(R,local,tray.data):null
 kit.housing?.updateMatrix()
 const walls=kit.housing&&faces(kit.housing,kit.housing.matrix,include)
 const housing=walls?.positions.length?probe(R,local,walls):null
 // Query each closed mesh in the moving button's frame separately so
 // contact on a side face cannot mask the load on another face.
 function components(node){
  return looseFaces(node,node.scale,node===kit.mag&&!tray?undefined:include).map(data=>{
   const box=new T.Box3().setFromArray(data.positions)
   // An open shell has neither end cap. Preserve that aperture for
   // queries as well as for external contacts on the same triangles.
   // On a narrow sloping face a convex query can jump between distant
   // witnesses under a small roll. Use its original triangles directly.
   const surface=data.name==='openTray'||data.name==='contactFace'
   const c=local.createCollider(surface?meshDesc(R,data):R.ColliderDesc.convexMesh(data.positions,data.indices))
   return {c,box,data,radius:box.getBoundingSphere(new T.Sphere()).radius+box.getCenter(v()).length()}
  })
 }
 const parts=release?components(kit.mag):[],controls=release?components(kit.releaseButton):[]
 function pairs(from,to,margin,visit){
  const a=new T.Matrix4().makeRotationFromQuaternion(from.q).setPosition(from.p)
  const b=new T.Matrix4().makeRotationFromQuaternion(to.q).setPosition(to.p)
  const angle=from.q.angleTo(to.q),box=new T.Box3(),last=new T.Box3()
  for(const part of parts){
   box.copy(part.box).applyMatrix4(a)
   if(from!==to)box.union(last.copy(part.box).applyMatrix4(b))
   box.expandByScalar(margin+part.radius*angle*angle/8)
   for(const button of controls)if(box.intersectsBox(button.box))visit(part,button)
  }
 }
 function relative(s,hand){
  release.apply(s)
  const base=kit.releaseButton.position.clone()
  if(hand&&hand.cross!=null){
   kit.inside.placeTray({...hand,seat:hand.d,lateral:hand.x})
   return {p:kit.mag.position.clone().sub(base),q:kit.mag.quaternion.clone(),base}
  }
  if(hand)return {p:kit.magHome.clone().addScaledVector(kit.dragX,hand.x).addScaledVector(kit.dragD,hand.d).sub(base),q:kit.socket.quaternion,base}
  kit.inside.placeTray(s)
  return {p:kit.mag.position.clone().sub(base),q:kit.mag.quaternion.clone(),base}
 }
 // Readout only. Reuse the query shapes without driving the simulation.
 function gap(s,hand){
  if(!release||!tray&&!hand)return
  const t=relative(s,hand)
  let distance=.5
  pairs(t,t,distance,(a,b)=>{
   a.c.setTranslation(t.p);a.c.setRotation(t.q)
   const hit=a.c.contactCollider(b.c,Math.max(0,distance))
   if(hit)distance=Math.min(distance,hit.distance)
  })
  return distance<.5?distance:undefined
 }
 // Project the relative point velocity onto the contact normal. Only a
 // compressive impulse produces friction. The button has finite travel.
 function press(old,next,tab,coords,weight,friction,before,hand){
  if(!release||!tray&&!hand)return
  const from=relative(old,before),to=relative(next,hand)
  const impacts=[]
  pairs(from,to,5e-6,(a,b)=>{
   a.c.setTranslation(from.p);a.c.setRotation(from.q)
   const start=a.c.contactCollider(b.c,0)
   if(start&&start.distance<0){
    const point=v().copy(start.point1).sub(from.p).applyQuaternion(from.q.clone().invert())
    const path=point.applyQuaternion(to.q).add(to.p).sub(start.point1)
    impacts.push({surface:a.data.name,normal:v().copy(start.normal1),path,at:0,depth:-start.distance,point:v().copy(start.point2)})
   }else{
    const hit=sweep(a,b,from,to)
    if(hit)impacts.push({...hit,surface:a.data.name,depth:0})
   }
  })
  let best=null
  const start=[...coords,tab].map(q=>q.x)
  for(const hit of impacts.sort((a,b)=>a.at-b.at)){
   const result=resolve(hit,from,to,old,next,tab,coords,weight,friction,hand,start)
   if(!best||best.force<result.force)best=result
  }
  return best
 }
 function resolve(hit,from,to,old,next,tab,coords,weight,friction,hand,start){
  const base=from.base.clone().lerp(to.base,hit.at)
  hit.point.add(base)
  const arm=hit.point.clone().sub(base).sub(from.p.clone().lerp(to.p,hit.at))
  const {normal:n,at}=hit
  const axes=hand?[kit.dragX,kit.dragD]:[
   v(1),id?v(0,-1):v(0,0,-1),id?v(0,0,1):v(0,-1),
   v(1).cross(arm),v(0,0,1).applyAxisAngle(v(1),(id?0:turn)+old.twist+(next.twist-old.twist)*at).cross(arm)]
  if(id===COLT&&!hand){
   axes[0].applyAxisAngle(v(0,0,1),gripAngle)
   axes[1].applyAxisAngle(v(0,0,1),gripAngle)
   axes[3]=axes[0].clone().cross(arm)
   axes[4]=v(0,0,1).applyAxisAngle(axes[0],old.twist+(next.twist-old.twist)*at).cross(arm)
  }
  if(!hand&&coords.length>5){
   const axis=v(0,1,0).applyQuaternion(from.q.clone().slerp(to.q,at))
   axes.push(axis.cross(arm))
  }
  const terms=axes.map((dir,i)=>({dir,q:coords[i],mass:weight}))
  terms.push({dir:v(...button.direction).negate(),q:tab,mass:.04})
  const matrix=new T.Matrix3()
  // Solve normal and friction together. Applying friction afterwards
  // reintroduces closing speed whenever the two masses differ.
  function project(key){
   const move=key==='v'?v():hit.path.clone().multiplyScalar(1-at).addScaledVector(n,hit.depth)
   matrix.elements.fill(0)
   for(let i=0;i<terms.length;i++){
    const {dir,q,mass}=terms[i]
    move.addScaledVector(dir,key==='v'?q.v:q.x-start[i])
    const {x,y,z}=dir,e=matrix.elements
    e[0]+=x*x/mass;e[1]+=x*y/mass;e[2]+=x*z/mass
    e[4]+=y*y/mass;e[5]+=y*z/mass;e[8]+=z*z/mass
   }
   const e=matrix.elements
   e[3]=e[1];e[6]=e[2];e[7]=e[5]
   const inv=n.clone().applyMatrix3(matrix).dot(n),inward=move.dot(n)
   if(inward<=0||inv<1e-10)return 0
   const normal=inward/inv
   const impulse=n.clone().multiplyScalar(normal)
   if(friction>0&&matrix.determinant()>1e-9){
    const hold=move.applyMatrix3(matrix.invert())
    const load=hold.dot(n)
    const shear=hold.clone().addScaledVector(n,-load).length()
    const f=shear<=friction*load?1:friction*normal/(shear+friction*(normal-load))
    impulse.lerp(hold,f)
   }
   for(const {dir,q,mass} of terms)q[key]-=dir.dot(impulse)/mass
   return impulse.dot(n)
  }
  project('x')
  const limit=Math.max(0,Math.min(button.travel,tab.x))
  if(limit!==tab.x){
   const dir=terms.pop().dir
   tab.x=limit
   hit.path.addScaledVector(dir,(limit-start[coords.length])/Math.max(1-at,1e-8))
   project('x')
   tab.v=0
  }
  const impulse=project('v')
  return {force:impulse*240,point:hit.point.toArray(),surface:hit.surface}
 }
 // The guide can reject some of the angular impulse. Project any residual
 // overlap back onto the two sliding axes after that reaction.
 function correct(s,seat,tab,weight){
  if(!release||!tray)return
  const outward=id?v(0,-1):v(0,0,-1),axis=v(...button.direction)
  if(id===COLT)outward.applyAxisAngle(v(0,0,1),gripAngle)
  for(let i=0;i<3;i++){
   const t=relative(s)
   let changed=false
   pairs(t,t,0,(a,b)=>{
    a.c.setTranslation(t.p);a.c.setRotation(t.q)
    const h=a.c.contactCollider(b.c,0)
    if(!h||h.distance>=-1e-6)return
    const n=h.normal1,u=outward.dot(n),w=-axis.dot(n)
    const inv=u*u/weight+w*w/.04
    if(inv<1e-5)return
    const delta=Math.max(-tab.x,Math.min(button.travel-tab.x,h.distance*w/(inv*.04)))
    tab.x+=delta
    if(Math.abs(u)>1e-4)seat.x+=(h.distance-delta*w)/u
    s.tab=tab.x/button.travel;s.seat=seat.x
    changed=true
   })
   if(!changed)break
  }
 }
 function first(moving,from,to){
  let best=null
  for(const target of targets){
   if(damage[target.index]>=1||moving.shell&&target.index<7)continue
   if(from.sx===undefined){
    const reach=moving.radius+from.p.distanceTo(to.p)
    if(target.box.distanceToPoint(from.p)>reach+1e-5)continue
   }
   const hit=sweep(moving,target,from,to)
   if(hit&&(!best||best.at>hit.at))best={...hit,index:target.index}
  }
  return best
 }
 function firstStock(from,to,a,b,count){
  if(!tray||!count||items[6].hidden||damage[6]>=1)return null
  let best=null
  for(let i=0;i<count;i++){
   const prev=kit.inside.stockPose(i,a,count,from.p,from.q)
   const next=kit.inside.stockPose(i,b,count,to.p,to.q)
   const hit=first(stock,prev,next)
   if(hit&&(!best||hit.at<best.at))best=hit
  }
  return best
 }
 function lift(pose,count,old,next,v0,v){
  kit.inside.placeTray(pose)
  const at={p:kit.mag.position,q:kit.mag.quaternion}
  const hit=firstStock(at,at,old,next,count)
  if(!hit)return null
  const axis={x:next,v}
  respond({...hit,part:-1,name:'stack'},'token',axis,old,v0,1)
  return axis
 }
 function limit(key,axis,prior,s,previous,rate){
  if(Math.abs(axis.x-prior)<1e-9)return false
  const start={...s,[key]:key==='tab'?prior/button.travel:prior}
  let hit=null
  for(const {actor,moving} of axes[key]??[]){
   const {index:part,node,apply}=actor
   if(damage[part]>=1)continue
   apply(start)
   const from=pose(actor)
   apply(s)
   const to=pose(actor),result=first(moving,from,to)
   if(result&&(!hit||result.at<hit.at))hit={...result,part,label:actor.contactLabel,name:node===kit.inside.springSet||actor.keys.includes('spring')?'spring':node===kit.window?'window':key}
   if(moving===tray){
    const other=firstStock(from,to,rise,rise,amount)
    if(other&&(!hit||other.at<hit.at))hit={...other,part,name:'stack'}
   }
  }
  if(!hit)return false
  return respond(hit,key,axis,prior,previous,rate)
 }
 function respond(hit,key,axis,prior,previous,rate){
  const delta=axis.x-prior
  const {part,index,at,distance}=hit,other=materials[part]??materials[6],plate=materials[index]
  // Interpolate kinetic energy to the instant of contact, before the
  // constraint cancels the rest of the step's acceleration.
  const incoming=previous*delta>0?previous:0
  const velocity=Math.sqrt(incoming**2*(1-at)+axis.v**2*at)
  const speed=velocity*rate*distance/Math.abs(delta)
  const incident=speed*Math.sqrt(key==='token'?.08:other.weight)
  // Wear uses incoming kinetic energy and the plate's section. A static
  // constraint has no incident velocity and therefore cannot grind itself away.
  const load=incident/(17*Math.sqrt(items[index].depth)*plate.weight)
  strike(index,load)
  if(part>=0&&damage[index]<1)strike(part,speed/36)
  if(!metrics.hit||speed>metrics.hit.speed)metrics.hit={index,key:hit.name??key,label:hit.label,speed,point:hit.point.toArray()}
  axis.x=prior+delta*at
  if(damage[index]>=1){
   const spent=2.2*plate.toughness/(load*Math.sqrt(plate.weight))
   axis.v=Math.sign(delta)*velocity*Math.sqrt(Math.max(0,1-spent*spent))
  }else{
   const bounce=Math.min(.65,.12*plate.bounce*other.bounce)
   axis.v=-Math.sign(delta)*(speed>.9?velocity*bounce:0)
  }
  return true
 }
 function counter(c,key,prior,previous){
  if(c[key]===prior)return false
  const angle=c.turn
  const before={...c,[key]:prior}
  const orient=t=>new T.Quaternion().setFromAxisAngle(v(0,0,1),t)
  const from={p:kit.inside.counterPoint(before),q:orient(angle)}
  const to={p:kit.inside.counterPoint(c),q:orient(angle+(key==='z'?(c.z-prior)*1.4:0))}
  const hit=first(c.used?spent:token,from,to)
  if(!hit)return false
  const vel=key==='x'?'v':'w',axis={x:c[key],v:c[vel]}
  respond({...hit,part:-1},'token',axis,prior,previous,1)
  c[key]=axis.x;c[vel]=axis.v
  return damage[hit.index]<1
 }
 function carried(m,prev,axis,velocity,before,installed){
  if(!carriedTray||m[axis]===prev)return
  const p=kit.magHome.clone().addScaledVector(kit.dragX,m.x).addScaledVector(kit.dragD,m.d)
  const start=p.clone().addScaledVector(axis==='x'?kit.dragX:kit.dragD,prev-m[axis])
  const q=kit.socket.quaternion
  let hit=first(carriedTray,{p:start,q},{p,q})
  // The lip projection handles approach from the open end. Coming
  // across the outside, use the visible wall and its actual opening.
  if(housing&&(m.d<=0||axis==='d'&&prev<=0)){
   const side=sweep(carriedTray,housing,{p:start,q},{p,q})
   if(side&&(!hit||side.at<hit.at)){
    m[axis]=prev+(m[axis]-prev)*side.at
    m[velocity]=0;m.contact=true
    return
   }
  }
  if(installed&&occupied){
   kit.inside.placeTray(installed)
   const inv=kit.mag.quaternion.clone().invert()
   const relative=p=>({p:p.clone().sub(kit.mag.position).applyQuaternion(inv),q:inv.clone().multiply(q)})
   const other=sweep(carriedTray,occupied,relative(start),relative(p))
   if(other&&(!hit||other.at<hit.at)){
    other.point.applyQuaternion(kit.mag.quaternion).add(kit.mag.position)
    hit={...other,index:6}
   }
  }
  if(!hit)return
  const coord={x:m[axis],v:m[velocity]}
  respond({...hit,part:-1},'carry',coord,prev,before,1)
  m[axis]=coord.x;m[velocity]=coord.v;m.contact=true
 }
 return {hinges,metrics,limit,counter,carried,lift,press,correct,gap,contents(state){amount=state.stack;rise=state.lift},dispose(){local.free()}}
}
