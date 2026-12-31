import * as T from 'three'
import {RoomEnvironment} from '../node_modules/three/examples/jsm/environments/RoomEnvironment.js'
import R from '@dimforge/rapier3d-compat'
import {sten,m3,group,seeded} from './models.mjs'
const clamp=(x,a,b)=>Math.min(Math.max(x,a),b)
import {tickets} from './tickets.mjs'
import {KAR,COLT,gripAngle,collection} from './catalog.mjs'
import {kar98k,m1911} from './classic-art.mjs'
import {smle} from './gallery-long.mjs'
import {glock17,p320,pdp} from './gallery-short.mjs'
import {classicLens,clipDisplay} from './classic-section.mjs'
import {mount} from './motion.mjs'
import {shapes,passesLip} from './contacts.mjs'
import {plateContacts} from './plates.mjs'
import {faces,actorFaces,looseFaces,meshDesc} from './faces.mjs'
import {bindHands} from './hands.mjs'
import {section} from './sections.mjs'
import {worktable} from './worktable.mjs'
import {properties,profileOf,wearCost} from './materials.mjs'
const V=T.Vector3, Q=T.Quaternion
const vec=(x=0,y=0,z=0)=>new V(x,y,z)
// Mounted and in-hand pieces already meet through the local sweeps. Both
// must also meet loose pieces in the shared dynamics world.
const mountedGroup=0x0001ffff,looseGroup=0x0002ffff,handGroup=0x0004001a
function radial(fire){
 const c=document.createElement('canvas')
 c.width=c.height=128
 const g=c.getContext('2d'),fade=g.createRadialGradient(64,64,0,64,64,64)
 for(const [x,color] of fire?[[0,'#fffde6'],[.14,'#fffad1'],[.34,'#ffd38b'],[.65,'#e5722c70'],[1,'#ec7c1600']]:[[0,'#08060366'],[.33,'#13080339'],[.72,'#1308030c'],[1,'#08060300']])fade.addColorStop(x,color)
 g.fillStyle=fade;g.fillRect(0,0,128,128)
 const t=new T.CanvasTexture(c)
 t.colorSpace=T.SRGBColorSpace
 return t
}
function spawnModel(mesh,scene){
 // Cache local bounds for pointer rays on the merged exterior meshes.
 mesh.root.traverse(o=>{if(o.isMesh&&!o.geometry.boundingBox)o.geometry.computeBoundingBox()})
 for(const piece of [mesh.handle,mesh.trigger,mesh.mag,mesh.cover,mesh.releaseButton].filter(Boolean))piece.traverse(o=>{
  if(o.material?.emissive){
   const material=o.material
   o.material=material.clone()
   o.material.onBeforeCompile=material.onBeforeCompile
  }
 })
 mesh.magHome=mesh.mag.position.clone()
 mesh.handleHome=mesh.handle.position.clone()
 scene.add(mesh.root)
 mesh.root.visible=false
 return mesh
}
export async function stage(canvas,detail){
 const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'high-performance'})
 renderer.setPixelRatio(Math.min(2,devicePixelRatio))
 renderer.setClearColor(0x000000,0)
 renderer.toneMapping=T.ACESFilmicToneMapping
 renderer.toneMappingExposure=1.04
 renderer.shadowMap.enabled=true
 renderer.shadowMap.type=T.PCFSoftShadowMap
 const scene=new T.Scene(), cam=new T.OrthographicCamera(-6,6,3,-3,.01,90)
 const studio=new RoomEnvironment(),pmrem=new T.PMREMGenerator(renderer)
 scene.environment=pmrem.fromScene(studio,.04).texture
 scene.environmentIntensity=.75
 studio.dispose();pmrem.dispose()
 function light(x,y,z,power,color){
  const l=new T.DirectionalLight(color,power)
  l.position.set(x,y,z);scene.add(l)
  return l
 }
 const key=light(-3,8,5,2.55,0xfff3da)
 key.castShadow=true
 Object.assign(key.shadow.camera,{left:-6,right:6,bottom:-5,top:5,near:.1,far:22})
 key.shadow.mapSize.set(1536,1536)
 key.shadow.bias=-.00027
 key.shadow.normalBias=.009
 key.shadow.radius=2
 light(4,4,-6,1.85,0xdbe8ff)
 light(4,-3,2,.58,0xffdec0)
 const shadow=new T.Mesh(new T.PlaneGeometry(11,2.95),new T.MeshBasicMaterial({map:radial(false),transparent:true,depthWrite:false}))
 scene.add(shadow)
 const builders=[sten,m3,kar98k,m1911,smle,glock17,p320,pdp],kits=[]
 function prepareKit(n,index){
  const k=spawnModel(builders[index](),scene)
  k.code=collection[index].code
  k.inside=section(k,n)
  if(k.releaseButton)k.detailCenter=new T.Box3().setFromObject(k.releaseButton.getObjectByName('contactFace')).getCenter(vec())
  k.spare=n===KAR?clipDisplay(k):k.mag.clone()
  k.carried=k.mag.clone()
  if(n!==KAR){
   // Reuse the cutaway mesh at the top of the free tray.
   const first=k.inside.rounds[0].clone()
   if(n!==COLT)first.position.y=shapes(n).socket.length
   k.spare.add(first)
   k.firstRound=first.clone()
  }
  k.socket=group()
  k.socket.position.copy(k.magHome)
  k.socket.quaternion.copy(k.mag.quaternion)
  k.spare.traverse(o=>{
   if(!o.material)return
   const mat=o.material
   o.material=mat.clone()
   o.material.onBeforeCompile=mat.onBeforeCompile
  })
  k.root.add(k.spare,k.carried,k.socket)
  k.spareOffset={x:2.14,d:.8}
  k.dragX=vec();k.dragD=vec();k.grip=1.26
  const {box,button}=shapes(n)
  k.box=box;k.button=button
  return k
 }
 const lens=cam.clone(),profileView=new T.OrthographicCamera(-.073,.073,.073,-.073,.83,1.08),ctx=detail.getContext('2d')
 let focus=0,editing=false,see=false,hideShell=false,editor=null
 const flare=new T.Sprite(new T.SpriteMaterial({map:radial(true),transparent:true,depthWrite:false,blending:T.AdditiveBlending}))
 const spark=new T.PointLight(0xffa554,0,3)
 scene.add(spark,flare)
 flare.visible=false
 const muzzle=new T.Mesh(new T.ConeGeometry(.145,1.24,9),new T.MeshBasicMaterial({color:0xfff8ce,transparent:true,depthWrite:false}))
 scene.add(muzzle)
 muzzle.visible=false
 const floorShadow=new T.Mesh(new T.PlaneGeometry(45,45),new T.ShadowMaterial({opacity:.28}))
 let floor
 floorShadow.rotation.x=-Math.PI/2
 floorShadow.receiveShadow=true;scene.add(floorShadow)
 await R.init()
 let kit,id,body,world,ground,loose=[],clock=0,flashTime=-2,loadTime=-2,span,yaw,pitch,held,mode='persp',tw,th,ring=null
 let movement,dust=false,resistance=false,installed=true,lastVelocity,ringTime=-2,shook=-2
 const axis=vec(1),muzzleAxis=vec(0,1)
 let drag=null,playhead=null,tape=[],flyers=[],grab=null,onGrab=null,recording=false,noise=0,events=0
 const replayScene=group(scene)
 const pointMark=new T.Mesh(new T.SphereGeometry(.033,12,8),new T.MeshBasicMaterial({color:0xffb546,depthTest:false,depthWrite:false}))
 pointMark.renderOrder=100
 scene.add(pointMark)
 let skins=[],contact=-1,plates=null,bench=null,benchEvent=null,benchQueue=null
 const onBench=()=>bench?.open&&!bench.operate
 let bank,maxSupply=32,closed=false,inspectPull=false,opened=false
 let carry=null,aimMag=null,carrier=null,spares=false,wearEnabled=true
 let surfaces=[],damage=[],shellParts=[],flexible=[],fracture=-1
 function stockCount(){
  return installed?bank.ammo:0
 }
 function illustration(){
  return {...bank.view(),clip:id===KAR&&spares,boardHit:plates?.metrics.hit,pressed:movement.pressed,weight:surfaces[0].weight,fracture,damage:damage.slice(),ammo:stockCount(),showMag:installed,carried:carry&&{x:carry.x,d:carry.d,stock:carry.stock},buttonHit:movement.buttonHit,pressure:opened}
 }
 function supply(n,max){
  maxSupply=max;bank=tickets(kit.inside.arena(),n,max)
  const {items}=kit.inside.layout
  surfaces=items.map(properties)
  damage=surfaces.map(()=>0);fracture=-1
  movement?.surfaces(surfaces,damage,items)
  kit.trigger.position.copy(kit.inside.position(5))
  kit.trigger.scale.set(items[5].size,items[5].size,items[5].depth)
  for(const obj of [kit.mag,kit.socket,kit.spare,kit.carried])obj.scale.set(items[6].size,items[6].size,items[6].depth)
 }
 function cover(val){
  closed=id===1&&val
  movement.closed=closed
  shook=clock
 }
 function animateView(on,hide,edit){
  see=on;hideShell=hide;editing=edit
  bench?.unclothe()
  kit.inside.show(on,hide)
  if(!editing)kit.inside.select(-1)
  render()
 }
 function clearTape(){
  bank?.clearReading()
  recording=false;tape=[];flyers=[];playhead=null;replayScene.clear();replayScene.visible=false
  for(const {mesh} of loose)mesh.visible=true
 }
 function beginLog(append=false){
  if(!append){
   clearTape()
   for(const e of loose)track(e)
  }
  recording=true
  record()
 }
 function track(e){
  flyers.push(e)
  replayScene.add(e.mesh.clone())
 }
 function record(){
  if(!recording)return
  if(tape.length>=1600)tape.splice(250,400)
  const flying=flyers.map(e=>e.b.isValid()?[e.b.translation(),e.b.rotation()]:null)
  tape.push({bench:bench.record(),pos:body.translation(),rot:body.rotation(),flying,clock,motion:movement.sample(),noise,flash:clock-flashTime,visible:installed,events,contact,illustration:illustration()})
 }
 function seek(frame){
  const pos=frame===null||!tape.length?null:Math.min(frame,tape.length-1)
  if(pos===playhead)return
  playhead=pos
  render()
 }
 const pivot=vec()
 let planView=false,fitOverview=false
 function overviewWidth(ratio){
  if(id===KAR)return Math.max(11.88,3.24*ratio)
  if(id===COLT)return Math.max(9.25,8.82*ratio)
  return Math.max(11.78,(id?5.06:5.2)*ratio)
 }
 function zoomBy(scale){
  fitOverview=false
  span=clamp(span/scale,1.1,42)
 }
 function view(v){
  mode=v
  planView=v==='top'||v==='section'&&!id
  pitch=v==='persp'?(id?.202:.319):v==='top'?Math.PI/2-.00001:0
  yaw=v==='persp'?(id?-.43:.39):v==='left'?Math.PI:0
  // The main camera owns its framing. Only explicit overview and close-up
  // commands reframe the scene. Orthogonal views just change direction.
  const ratio=canvas.clientWidth/Math.max(1,canvas.clientHeight)
  if(v==='table'){
   fitOverview=false
   pitch=.405;yaw=id===COLT?Math.PI-.17:.18
   pivot.set(id===KAR?-.48:0,floor*.48,0)
   span=Math.max(id===KAR?13.1:12.3,(Math.abs(floor)+3.3)*ratio)
  }else if(v==='persp'){
   fitOverview=id===COLT||matchMedia('(any-pointer:coarse)').matches
   pivot.set(0,(id?-1.19:-.91)*Math.cos(pitch),0)
   span=overviewWidth(ratio)
   if(id===KAR){
    pitch=.209;yaw=.265;pivot.set(0,-.445,0)
   }else if(id===COLT){
    pitch=.119;yaw=Math.PI-.234;pivot.set(0,-3.24,0)
   }
  }else if(v==='section'){
   fitOverview=false
   pitch=id?.77:1.21
   pivot.set(id?.53:1.15,-.33,id?0:-.43)
   span=Math.max(5.64,2.73*ratio)
   if(id===KAR){pitch=.229;pivot.set(-1.234,-.082,0);span=Math.max(4.84,2.11*ratio)}
   if(id===COLT){pitch=.191;pivot.set(-.854,-.39,0);span=Math.max(6.544,3.23*ratio)}
  }
 }
 const framing={
  orbit(dx,dy){
   mode='free';yaw-=dx*.011;pitch+=dy*.011
  },
  pan(offset){pivot.add(offset)},
  focus(box){
   box.getCenter(pivot)
   const size=box.getSize(vec()).length()
   zoomBy(Math.min(cam.top,cam.right)*1.28/Math.max(.3,size))
  },
  get top(){return planView}
 }
 // Track motion since the last drawing, independently of the solver. Static
 // contact can have a nonzero reaction without a visible displacement.
 let lastTray=null,trayDirty=false
 function moveColliders(p){
  if(!lastTray||Math.abs(p.tab-lastTray.tab)>.002||
   installed&&['seat','lateral','cross','twist','sway'].some(k=>Math.abs(p[k]-lastTray[k])>.00012))trayDirty=true
  const state=bank.view()
  plates?.contents(state)
  kit.inside.placeTray(p)
  for(const part of shellParts){
   const {actor,c,index,content}=part
   const absent=part.key&&bench.off(part.key)||id<KAR&&actor?.node===kit.window&&bench.off(bench.layer[4])
   if(content){
    const pose=!absent&&content(state)
    if(c.isEnabled()!==!!pose)c.setEnabled(!!pose)
    if(pose){
     if(part.scaled&&Math.abs(part.height-pose.sy)>1e-5){
      const {positions,indices}=part.scaled
      const points=positions.slice()
      for(let j=1;j<points.length;j+=3)points[j]*=pose.sy
      c.setShape(new R.TriMesh(points,indices,R.TriMeshFlags.DELETE_DEGENERATE_TRIANGLES))
      part.height=pose.sy
     }
     if(part.last&&part.last.p.distanceToSquared(pose.p)<1e-14&&1-Math.abs(part.last.q.dot(pose.q))<1e-15)continue
     c.setTranslationWrtParent(pose.p)
     c.setRotationWrtParent(pose.q)
     part.last={p:pose.p,q:pose.q.clone()}
    }
    continue
   }
   if(!actor)continue
   if(absent){if(c.isEnabled())c.setEnabled(false);continue}
   const enabled=damage[index]!==1&&(index!==6||installed)
   if(c.isEnabled()!==enabled)c.setEnabled(enabled)
   if(!enabled||part.last&&actor.keys.every(k=>Math.abs(p[k]-part.last[k])<1e-7))continue
   part.last=p
   actor.apply(p)
   if(actor.stretch)part.target=actor.node.scale.x
   c.setTranslationWrtParent(actor.node.position)
   c.setRotationWrtParent(actor.node.quaternion)
  }
 }
 // Same-body contacts always use the deforming mesh in local space.
 // Rebuild its external copy only when an outside body could reach it.
 function syncFlexible(){
  if(!flexible.some(a=>a.target!==a.scale))return
  const dt=world.timestep
  let top=floor
  for(const {b,radius} of bench.free.values())top=Math.max(top,b.translation().y+radius+Math.max(0,b.linvel().y)*dt)
  for(const {b,radius} of loose)top=Math.max(top,b.translation().y+radius+Math.max(0,b.linvel().y)*dt)
  const q=new Q().copy(body.rotation()),origin=body.translation()
  const turn=vec().copy(body.angvel()).length()*dt,drop=Math.max(0,-body.linvel().y)*dt
  for(const part of flexible){
   const {c,actor,scale,target,data}=part
   if(target===scale||!c.isEnabled())continue
   if(held){
    const {position,quaternion}=actor.node
    const p=position.clone().applyQuaternion(q).add(origin)
    const matrix=new T.Matrix4().compose(p,q.clone().multiply(quaternion),vec(Math.max(target,scale),1,1))
    const low=data.box.clone().applyMatrix4(matrix).min.y
    const reach=position.length()+data.radius*Math.max(1,scale,target)
    if(low-drop-turn*reach>top+.01)continue
   }
   const {positions,indices}=data
   const vertices=positions.slice()
   for(let k=0;k<vertices.length;k+=3)vertices[k]*=target
   c.setShape(part.convex?new R.ConvexPolyhedron(vertices,indices):new R.TriMesh(vertices,indices))
   part.scale=target
  }
 }
 function fitPlates(){
  plates?.dispose()
  plates=null;movement.plates=null
  for(const {c} of [...skins,...shellParts])world.removeCollider(c,true)
  skins=[];shellParts=[];contact=-1
  sync()
  const {modules,actors,layout:{items}}=kit.inside
  function attach(node,index,actor){
   if(node.parent===kit.inside.root&&!node.visible)return
   const keys=bench.reg.groups(node)
   if(actor)actor.data=actorFaces(actor)
   for(const key of keys){
    const include=m=>bench.reg.owners.get(m)===key
    const data=faces(node,undefined,include)
    if(!data.indices.length)continue
    const split=actor?.stretch?faces(node,new T.Matrix4().makeScale(1,node.scale.y,node.scale.z),include):data
    // A single closed rod already has convex faces. Keep the source
    // triangles and shared vertices as it stretches, avoiding a dense
    // triangle-pair search against every turn of a moving wire.
    const group=actor?.stretch&&bench.list.get(key).loose
    const geo=group?.length===1&&group[0].geometry
    const convex=geo?.type==='CylinderGeometry'&&!geo.parameters.openEnded&&geo.parameters.thetaLength===2*Math.PI
    if(convex)Object.assign(split,looseFaces(node,vec(1,node.scale.y,node.scale.z),include)[0])
    const descriptors=node===kit.mag||convex?looseFaces(node,node.scale,include).map(({positions,indices})=>R.ColliderDesc.convexMesh(positions,indices)):[meshDesc(R,data)]
    for(const desc of descriptors){
     const c=world.createCollider(desc.setTranslation(...node.position.toArray()).setRotation(node.quaternion),body)
     const volume=actor?.stretch||node===kit.inside.stops?0:c.volume()
     shellParts.push({c,actor,index,key,convex,data:split,volume,scale:node.scale.x,target:node.scale.x})
    }
   }
  }
  attach(kit.body,-1)
  attach(kit.inside.stops,-1)
  for(const i of [1,2,3,4])attach(modules[i],i)
  for(const actor of actors)attach(actor.node,actor.index,actor)
  flexible=shellParts.filter(part=>part.actor?.stretch)
  // Preserve the original total game mass. Allocate it by mesh volume
  // before applying each player's independent weight and surface edits.
  const density=(id?1.18:1.156)/shellParts.reduce((v,part)=>v+part.volume,0)
  // Cache each mesh's local inertia once. Rapier can then recombine
  // moving parts without integrating all of their triangles on every tick.
  const sample=world.createRigidBody(R.RigidBodyDesc.dynamic())
  for(const {c,index,volume} of shellParts){
   const mat=surfaces[index]
   const mass=volume*density*(mat?.weight??1)
   if(mass>0){
    const probe=world.createCollider(new R.ColliderDesc(c.shape).setMass(mass),sample)
    sample.recomputeMassPropertiesFromColliders()
    c.setMassProperties(mass,sample.localCom(),sample.principalInertia(),sample.principalInertiaLocalFrame())
    world.removeCollider(probe,false)
   }else c.setMassProperties(0,vec(),vec(),new Q())
   c.setFriction(.66*(mat?.friction??1));c.setRestitution(.13*(mat?.bounce??1))
  }
  world.removeRigidBody(sample)
  function payload(pieces,content,key){
   // Each closed convex child keeps its own indexed surface. No hull is
   // computed across parts, and the spaces between them stay open.
   for(const {positions,indices} of pieces){
    const desc=R.ColliderDesc.convexMesh(positions,indices)
    const c=world.createCollider(desc.setMassProperties(0,vec(),vec(),new Q()),body)
    shellParts.push({c,index:-1,content,key})
   }
  }
  if(!items[6].hidden){
   const shape=looseFaces(kit.inside.rounds[0],kit.mag.scale)
   kit.inside.rounds.forEach((_,i)=>payload(shape,s=>installed&&damage[6]<1&&i<s.stack&&kit.inside.stockPose(i,s.lift,s.stack),bench.reg.pack))
   const {follower,support,stockPartPose}=kit.inside
   for(const node of [follower,support]){
    const data=faces(node,new T.Matrix4().makeScale(...kit.mag.scale.toArray()))
    const c=world.createCollider(meshDesc(R,data).setMassProperties(0,vec(),vec(),new Q()),body)
    const key=node===follower?bench.reg.follow:bench.reg.support
    shellParts.push({c,key,index:6,scaled:node===support?data:null,height:1,
     content:s=>installed&&damage[6]<1&&stockPartPose(node,s.stack,s.lift)})
   }
  }
  if(id===KAR&&bench.reg.code==='C027'){
   const data=faces(kit.spare,undefined,m=>bench.reg.owners.has(m))
   const c=world.createCollider(meshDesc(R,data).setMassProperties(0,vec(),vec(),new Q()),body)
   shellParts.push({c,key:bench.reg.keys.clip,index:-1,
    content:()=>kit.spare.visible&&{p:kit.spare.position.clone(),q:kit.spare.quaternion}})
  }
  for(const used of [false,true]){
   const shape=looseFaces(used?kit.inside.spent:kit.inside.token)
   payload(shape,s=>s.counter?.used===used&&kit.inside.counterPose(s.counter))
  }
  for(let i=7;i<modules.length;i++){
   const node=modules[i]
   if(!node.visible)continue
   node.updateMatrix()
   const data=faces(node,node.matrix),f=surfaces[i]
   const desc=meshDesc(R,data).setDensity(.23*f.weight).setFriction(.5*f.friction).setRestitution(.19*f.bounce)
   skins.push({c:world.createCollider(desc,body),key:bench.layer[i],index:i,data})
  }
  for(const {c} of [...shellParts,...skins])c.setCollisionGroups(mountedGroup)
  remount(bench.assembly())
 }
 function partColliders(key){
  return key?[...shellParts,...skins].filter(p=>p.key===key):[...shellParts,...skins]
 }
 function partAvailable(slot,saved){
  if(slot.key===bench.reg.pack&&!installed)return false
  if([bench.reg.follow,bench.reg.support,kit.basePlate].includes(slot.key)&&!installed&&!saved)return false
  if(slot.index<0)return true
  return damage[slot.index]<1&&!kit.inside.layout.items[slot.index].hidden
 }
 function takeStock(e,saved){
  if(e.key!==bench.reg.pack)return
  const stock=Number.isInteger(saved?.stock)?clamp(saved.stock,0,maxSupply):bank.stock
  e.wear=damage[6]
  installed=false;movement.detach();bank.replace(0)
  return stock
 }
 function returnStock(e){
  if(e.key!==bench.reg.pack)return true
  if(installed||bench.off(bench.layer[1]))return false
  const origin=movement.bounds.initial
  installed=true;bank.replace(e.stock)
  damage[6]=e.wear??0
  movement.enter(origin.seat??0,0,origin.lateral??0,0)
  return true
 }
 function remount(a){
  plates?.dispose()
  if(tape.length){const keep=recording;clearTape();if(keep)beginLog()}
  movement.assembly=a
  for(const {c,key,index,content} of [...shellParts,...skins]){
   if(content){if(bench.off(key))c.setEnabled(false);continue}
   const enabled=!bench.off(key)&&damage[index]!==1&&(index!==6||installed)
   if(c.isEnabled()!==enabled)c.setEnabled(enabled)
  }
  for(const actor of kit.inside.actors){
   const {node,stretch}=actor
   actor.data=faces(node,stretch?new T.Matrix4().makeScale(1,node.scale.y,node.scale.z):undefined,m=>!kit.benchOff(m))
  }
  plates=plateContacts(R,kit,id,skins.filter(s=>!a.missing[s.index]),surfaces,damage,strike)
  movement.plates=plates
  moveColliders(movement.sample())
  body.recomputeMassPropertiesFromColliders()
  body.wakeUp();shook=clock
 }
 function reset(n=id,orientation=true,keep=false,layout,saved=null,index=n){
  const open=!!bench?.open
  bench?.dispose();bench=null
  benchQueue?.free();benchQueue=null
  const rest=keep?movement.sample():null
  if(kit)hands.reset()
  clearTape()
  if(kit)kit.root.visible=false
  if(world)world.free()
  for(const e of loose)scene.remove(e.mesh)
  loose=[]
  id=n;kit=kits[index]??=prepareKit(n,index)
  if(layout)kit.inside.rebuild(layout)
  floorShadow.position.y=floor=id===COLT?-7.31:id===1?-5.55:-4.25
  kit.root.visible=true;kit.inside.show(see,hideShell)
  aimMag=carry=carrier=null;opened=false
  movement=null
  supply(kit.inside.layout.capacity,kit.inside.layout.capacity)
  held=true;drag=null;grab=null
  if(orientation)view('persp')
  clock=0;flashTime=-2;loadTime=-2;shook=ringTime=-2;installed=true
  movement=mount(id,rest);movement.dust=dust;closed=false
  movement.resistance=resistance;events=noise=0
  movement.surfaces(surfaces,damage,kit.inside.layout.items)
  lastVelocity=[vec(),vec(),vec()]
  world=new R.World(vec(0,-28,0))
  world.timestep=1/240
  // Coplanar faces keep broad-phase queries local. There must be no
  // vertical walls between tiles to catch an object sliding on the floor.
  ground=world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(0,floor,0))
  const cuts=[-50,...Array.from({length:17},(_,i)=>(i-8)*1.25),50]
  for(let x=1;x<cuts.length;x++)for(let z=1;z<cuts.length;z++){
   const w=(cuts[x]-cuts[x-1])/2,d=(cuts[z]-cuts[z-1])/2
   const quad=R.ColliderDesc.trimesh(Float32Array.of(-w,0,-d,-w,0,d,w,0,-d,w,0,d),Uint32Array.of(0,1,2,2,1,3),R.TriMeshFlags.FIX_INTERNAL_EDGES)
   world.createCollider(quad.setCollisionGroups(0x0001ffe7).setTranslation(cuts[x]-w,0,cuts[z]-d).setFriction(.8).setRestitution(.17),ground)
  }
  body=world.createRigidBody(R.RigidBodyDesc.dynamic().setCanSleep(true))
  body.setGravityScale(0,true)
  world.createCollider(R.ColliderDesc.cuboid(50,.15,50).setTranslation(0,-.15,0).setCollisionGroups(0x00200018).setFriction(.8).setRestitution(.17),ground)
  benchQueue=new R.EventQueue(true)
  shellParts=[];skins=[]
  bench=worktable({R,world,body,kit,id,scene,cam,canvas,floor,code:kit.code,parts:partColliders,
   material:slot=>surfaces[slot.index],available:partAvailable,leave:takeStock,join:returnStock,
   changed:remount,notify:()=>benchEvent?.(),sound:s=>ring?.(s)})
  bench.open=open
  fitPlates()
  if(Array.isArray(saved?.parts)){
   if((saved.capacity==null||saved.capacity===maxSupply)&&Number.isInteger(saved.stock)&&saved.stock>=0&&saved.stock<=maxSupply)bank.replace(saved.stock)
   // Freeze contents at the saved inventory before copying any detached tray.
   const pack=saved.parts.find(s=>s?.key===bench.reg.pack)
   kit.inside.sync(movement.sample(),{...illustration(),...(Number.isInteger(pack?.stock)?{stack:clamp(pack.stock,0,maxSupply)}:{})})
   bench.restore(saved.parts)
  }
 }
 function debris(mesh,mass,p,q,v,w,kind,surface){
  scene.add(mesh)
  const b=world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(...p.toArray()).setRotation(q).setLinvel(...v.toArray()).setAngvel(w).setAngularDamping(.7).setCcdEnabled(true))
  let radius=0
  const pieces=looseFaces(mesh).map(({positions,indices})=>{
   for(let j=0;j<positions.length;j+=3)radius=Math.max(radius,Math.hypot(positions[j],positions[j+1],positions[j+2]))
   const desc=R.ColliderDesc.convexMesh(positions,indices)
   return world.createCollider(desc.setCollisionGroups(looseGroup).setFriction(.6*(surface?.friction??1)).setRestitution(kind==='shell'?.52:.23*(surface?.bounce??1)),b)
  })
  const total=pieces.reduce((sum,c)=>sum+c.volume(),0)
  for(const c of pieces)c.setMass(mass*c.volume()/total)
  // Loose magazines often have many resting contacts. Predict short
  // steps, switching to a full continuous sweep for fast translation or spin.
  const prediction=kind==='mag'?Math.min(movement.socket.width,movement.socket.depth)/8:0
  if(prediction)b.setSoftCcdPrediction(prediction)
  const item={b,mesh,radius,prediction,birth:clock,kind,hit:false}
  loose.push(item)
  if(recording)track(item)
 }
 const chipShape=new T.IcosahedronGeometry(1,0),chipPaint=new Map()
 function chips(index,broken){
  const part=kit.inside.layout.items[index],wood=part.material==='wood'
  const small=part.material==='ceramic',count=broken?(small?17:12):2
  const module=kit.inside.modules[index]
  kit.inside.sync(movement.sample(),illustration())
  const box=new T.Box3().setFromObject(module),size=box.getSize(vec()),center=box.getCenter(vec())
  const scale=clamp(size.length()*.14,.075,.29)
  const rnd=seeded(83+index+Math.floor(damage[index]*100)),jitter=()=>rnd()-.5
  for(let j=0;j<count;j++){
   const color=wood?[0x86431c,0xc58a48,0xebbe7a][j%3]:profileOf(part).color
   if(!chipPaint.has(color))chipPaint.set(color,new T.MeshStandardMaterial({color,flatShading:true,roughness:wood?.9:.54}))
   const mesh=new T.Mesh(chipShape,chipPaint.get(color))
   mesh.castShadow=true
   const radius=scale*(.35+rnd()*.55)*(broken?1:.5)
   mesh.scale.set(radius*(wood?1.7:1),radius*(wood?.21:.62),radius*(small?.22:.32))
   const p=vec(jitter(),jitter(),jitter()).multiply(size).add(center)
   const rot=new Q().setFromEuler(new T.Euler(jitter()*2,jitter(),jitter()))
   const v=vec(jitter()*7,1+rnd()*5,jitter()*9).add(body.linvel())
   const spin=vec(jitter()*27,jitter()*24,jitter()*25)
   debris(mesh,.003,p,rot,v,spin,'chip',surfaces[index])
  }
  ring?.(wood?'splinter':'snap')
 }
 function strike(i,amount){
  if(!wearEnabled)return
  const old=damage[i]
  if(old>=1)return
  const next=Math.min(1,old+wearCost(amount,surfaces[i]))
  if(next===old)return
  if(next===1){
   chips(i,true)
   fracture=i
   if(i>=7)skins.find(s=>s.index===i)?.c.setEnabled(false)
   else for(const part of shellParts)if(part.index===i)part.c.setEnabled(false)
   if(i===6&&installed){movement.detach();installed=false;bank.replace(0)}
  }else if(Math.floor(next*4)>Math.floor(old*4))chips(i,false)
  damage[i]=next
 }
 function floorContacts(c,fn){
  world.contactPairsWith(c,other=>{
   if(other.parent()?.handle===ground.handle)world.contactPair(c,other,fn)
  })
 }
 function floorHit(c){
  let impulse=0
  floorContacts(c,m=>{
   for(let k=0;k<m.numContacts();k++)impulse+=m.contactImpulse(k)
  })
  return impulse/(body.mass()*11)
 }
 function shoot(){
  if(!bank.score())return false
  const q=new Q().copy(body.rotation()),p=vec().copy(body.translation())
  const impulse=vec(-[3.04,3.45,4.81,2.43][id],.08,0).applyQuaternion(q)
  const point=vec(3.69,id?.46:.62,0).applyQuaternion(q).add(p)
  body.applyImpulseAtPoint(impulse,point,true)
  flashTime=clock;movement.shoot();events++
  return true
 }
 function castPiece(c){
  const pose=kit.inside.counterPose(c),q=new Q().copy(body.rotation())
  const out=pose.p.applyQuaternion(q).add(body.translation())
  const mesh=c.used?kit.inside.spent.clone():kit.inside.releaseToken()
  mesh.visible=true
  mesh.userData.index=c.key
  const speed=c.w*.34,spin=vec(5,9,c.w*1.4)
  const rot=q.clone().multiply(pose.q)
  const velocity=c.used?vec(-.9,.38*speed,speed):vec(0,0,speed)
  if(id===KAR)velocity.y+=Math.max(speed*.86,1.46)
  debris(mesh,.008,out,rot,velocity.applyQuaternion(q),spin,c.used?'shell':'round')
 }
 function releasePad(on){
  movement.releasePad=opened=on
  loadTime=clock
 }
 function inHandPosition(x,d){
  return kit.socket.position.clone().addScaledVector(kit.dragX,x).addScaledVector(kit.dragD,d)
 }
 function showStock(hand){
  if(!kit.firstRound)return
  if(!hand.stock)kit.firstRound.removeFromParent()
  else if(!kit.firstRound.parent)kit.carried.add(kit.firstRound)
 }
 function arrangeMag(inHand){
  if(id===KAR)return
  const local=cam.quaternion.clone().invert().multiply(kit.root.quaternion)
  const u=kit.dragX.set(1,0,0),v=kit.dragD.set(0,id?-1:0,id?0:-1)
  if(id===COLT){u.applyQuaternion(kit.socket.quaternion);v.applyQuaternion(kit.socket.quaternion)}
  u.applyQuaternion(local);v.applyQuaternion(local)
  // Edge-on, the two drag axes project onto a line. Use the screen plane
  // for the loose item and the pointer together. The socket stays put.
  if(Math.abs(u.x*v.y-u.y*v.x)<.18){
   if(Math.abs(v.z)>Math.abs(u.z))v.set(u.y,-u.x,0).normalize()
   else u.set(-v.y,v.x,0).normalize()
  }
  local.invert();u.applyQuaternion(local);v.applyQuaternion(local)
  if(inHand){
   showStock(inHand)
   kit.carried.position.copy(inHandPosition(inHand.x,inHand.d))
  }
  // Use the same visible point on the magazine, spare and insertion outline.
  // At close zoom the geometric middle can be completely outside the frame.
  const project=p=>p.applyQuaternion(kit.root.quaternion).add(kit.root.position).project(cam)
  const base=project(kit.socket.position.clone())
  const step=vec(0,-kit.socket.scale.y,0).applyQuaternion(kit.socket.quaternion)
  const delta=project(kit.socket.position.clone().add(step)).sub(base)
  // Leave room to move the spare sideways clear of the visible lip,
  // even when the edge of the screen shortens the available grip.
  const clear=Math.max(.8,movement.socket.mouth+.03)
  const free=project(inHandPosition(0,clear))
  let start=.08,end=kit.box.length-.08
  for(const [key,limit] of [['x',.86],['y',.58]]){
   if(Math.abs(delta[key])<1e-6)continue
   const mid=-base[key]/delta[key],extent=limit/Math.abs(delta[key])
   start=Math.max(start,mid-extent);end=Math.min(end,mid+extent)
   if(spares)end=Math.min(end,-free[key]/delta[key]+.78/Math.abs(delta[key]))
  }
  kit.grip=clamp(start<=end?clamp(1.26,start,end):end,.08,kit.box.length-.08)
  if(id===COLT)kit.grip=kit.box.length
  if(!kit.spare.visible)return
  const offset=kit.spareOffset
  const center=step.multiplyScalar(kit.grip)
  const places=[[2.14,clear],[-2.14,clear],[1.4,clear],[-1.4,clear],[1.2,clear],[-1.2,clear],[0,clear+.8]]
  if(id===COLT)places.unshift([3.82,1.89],[-3.04,clear])
  const screen=canvas.getBoundingClientRect()
  const controls=Array.from(canvas.parentElement.querySelectorAll('.views button'),b=>b.getBoundingClientRect())
  let best=Infinity
  for(const [x,d] of places){
   const p=project(inHandPosition(x,d).add(center))
   const u=screen.x+(p.x+1)*screen.width/2,v=screen.y+(1-p.y)*screen.height/2
   const covered=controls.some(b=>b.width&&u>b.left-14&&u<b.right+14&&v>b.top-14&&v<b.bottom+14)
   const overflow=Math.max(0,Math.abs(p.x)-.85,Math.abs(p.y)-.78)+(covered?1:0)
   if(overflow<best){offset.x=x;offset.d=d;best=overflow}
   if(!best)break
  }
  kit.spare.position.copy(inHandPosition(offset.x,offset.d))
 }
 function syncCarrier(){
  if(!carry||!loose.length&&!bench.free.size){
   if(carrier)world.removeRigidBody(carrier)
   carrier=null
   return
  }
  const rotation=new Q().copy(body.rotation())
  const point=inHandPosition(carry.x,carry.d).applyQuaternion(rotation).add(body.translation())
  rotation.multiply(kit.socket.quaternion)
  if(!carrier){
   showStock(carry)
   carrier=world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(...point.toArray()).setRotation(rotation))
   for(const {positions,indices} of looseFaces(kit.carried)){
    const desc=R.ColliderDesc.convexMesh(positions,indices)
    world.createCollider(desc.setCollisionGroups(handGroup).setFriction(.6*surfaces[6].friction),carrier)
   }
  }else{
   carrier.setNextKinematicTranslation(point)
   carrier.setNextKinematicRotation(rotation)
  }
 }
 function holdMag(fresh,pickup){
  const pose=movement.sample()
  const pos=pickup?.pos??(fresh?kit.spareOffset:{x:pose.lateral,d:pose.seat})
  aimMag={...pos}
  if(pickup){
   const e=pickup.item
   if(bench.free.get(bench.reg.pack)===e)bench.passMagazine(true)
   else {loose.splice(loose.indexOf(e),1);world.removeRigidBody(e.b);scene.remove(e.mesh)}
   carry={...pos,vx:0,vd:0,stock:e.mesh.userData.stock,wear:e.mesh.userData.wear}
  }else if(fresh)carry={...pos,vx:0,vd:0,stock:maxSupply}
  else moveMag(pos.x,pos.d)
 }
 function moveMag(x,d){
  aimMag={x,d}
  if(!carry){
   movement.hold(1,d,x)
  }
 }
 function unseat(){
  const pose=movement.sample()
  carry={x:pose.lateral,d:pose.seat,cross:pose.cross,twist:pose.twist,sway:pose.sway,vx:movement.sideSpeed,vd:movement.seatSpeed,stock:bank.stock,wear:damage[6]}
  movement.detach()
  installed=false;bank.replace(0)
 }
 // The cursor moves a spring anchor on the drawing plane. Contact with the
 // tray walls constrains side motion. Only an empty slot admits a second item.
 function advanceMag(){
  if(id===KAR){
   if(installed&&movement.classic.take()){bank.addOne();ring?.('tap')}
   return
  }
  const {length,mouth,edge}=movement.socket
  const pose=movement.sample()
  if(installed&&movement.separated){
   if(bench.open&&!aimMag&&!carry&&movement.assembly.missing[1]){
    kit.inside.placeTray(pose)
    const e=bench.remove(bench.reg.pack,true)
    if(e){e.b.setLinvel(vec(movement.sideSpeed,id?-movement.seatSpeed:0,id?0:-movement.seatSpeed).applyQuaternion(kit.root.quaternion),true);return}
   }
   const spare=carry
   unseat()
   if(!aimMag||spare){fallMag(true);carry=spare;spares=true}
   return
  }
  if(!aimMag||!carry)return
  const m=carry
  m.contact=false
  for(let i=0;i<4;i++){
   const h=1/960,prev=m.x,depth=m.d,vx=m.vx,vd=m.vd
   // Use the same compliant grip as the guided tray. A large mouse jump
   // applies a hand force to the edited mass instead of launching the pile.
   const inv=1/surfaces[6].weight
   m.vx+=(clamp(2300*(aimMag.x-m.x),-450,450)-80*m.vx)*h*inv
   m.vd+=(clamp(2300*(aimMag.d-m.d),-450,450)-80*m.vd)*h*inv
   m.x+=m.vx*h
   plates.carried(m,prev,'x','vx',vx,installed&&pose)
   m.d+=m.vd*h
   plates.carried(m,depth,'d','vd',vd,installed&&pose)
   movement.dragContact({x:prev,d:depth},m)
   if(!installed&&!movement.assembly?.missing?.[1]&&depth>0&&Math.abs(m.x)<edge&&m.d<mouth&&m.d> -length&&passesLip(m,movement.socket)){
    const previous=bench.passMagazine()
    if(previous)loose.push(previous)
    installed=true;bank.replace(m.stock)
    damage[6]=m.wear??0
    if(fracture===6)fracture=damage.findIndex(d=>d>=1)
    movement.enter(m.d,m.vd,m.x,m.vx)
    carry=null;moveMag(aimMag.x,aimMag.d);break
   }
  }
 }
 function fallMag(free=false){
  const {offset}=movement.socket
  const m=carry,q=new Q().copy(body.rotation())
  const rotation=new Q().setFromEuler(new T.Euler((id?0:Math.PI/2)+(free?m.twist:0),0,free?m.sway:0))
  const lateral=free?vec(1):kit.dragX,outward=free?(id?vec(0,-1):vec(0,0,-1)):kit.dragD
  if(id===COLT){
   rotation.setFromEuler(new T.Euler(free?m.twist:0,0,gripAngle+(free?m.sway:0),'ZXY'))
   if(free){lateral.applyQuaternion(kit.socket.quaternion);outward.applyQuaternion(kit.socket.quaternion)}
  }
  const center=kit.socket.position.clone().addScaledVector(lateral,m.x).addScaledVector(outward,m.d)
  if(free)center[id?'z':'y']+=id?m.cross:-m.cross
  center.add(vec(0,offset).applyQuaternion(rotation)).applyQuaternion(q).add(body.translation())
  showStock(m)
  const holder=group(),mesh=kit.carried.clone()
  holder.userData.stock=m.stock
  holder.userData.wear=m.wear
  holder.add(mesh);mesh.visible=true;mesh.position.set(0,-offset,0);mesh.rotation.set(0,0,0)
  const rot=q.clone().multiply(rotation)
  const velocity=lateral.clone().multiplyScalar(m.vx).addScaledVector(outward,m.vd).clampLength(0,6).applyQuaternion(q).add(body.linvel())
  debris(holder,.15*surfaces[6].weight,center,rot,velocity,vec(),'mag',surfaces[6])
  carry=null;loadTime=clock
 }
 function release(part){
  let fell=false
  if(part===1&&aimMag){
   if(carry){fallMag();fell=true}
   aimMag=null
  }
  movement.release()
  return fell
 }
 function drop(){
  body.wakeUp()
  if(!held){
   held=true;lastVelocity=[vec(),vec(),vec()]
   body.setGravityScale(0,true)
   body.setTranslation(vec(),true);body.setRotation(new Q(),true)
   body.setLinvel(vec(),true);body.setAngvel(vec(),true)
   return
  }
  held=false;drag=null
  body.setGravityScale(1,true)
 }
 function updateMounts(){
  const q=new Q().copy(body.rotation()),inv=q.clone().invert(),p=body.translation()
  const deltas=[kit.handleHome,kit.magHome,kit.trigger.position].map((point,index)=>{
   const at=point.clone().applyQuaternion(q).add(p)
   const now=vec().copy(body.velocityAtPoint(at))
   const prev=lastVelocity[index]
   lastVelocity[index]=now
   return now.clone().sub(prev).applyQuaternion(inv)
  })
  const gravity=vec(0,-28,0).applyQuaternion(inv)
  if(plates)plates.metrics.hit=null
  movement.classic?.inventory(installed,bank.ammo,maxSupply)
  noise=movement.advance(...deltas,gravity,carry)
  advanceMag()
  const pose=movement.sample()
  const exit=bank.tick(pose,installed&&damage[1]<1&&!movement.assembly?.missing?.[1]&&movement.assembly?.follower!==false,plates,movement)
  moveColliders(movement.sample())
  if(exit)castPiece(exit)
  if(id>=KAR?pose.impact>0:movement.arrived){
   strike(0,pose.impact/32)
   if(bank.inGoal)strike(2,pose.impact/35)
  }
  if(noise>1.05&&clock-ringTime>.047){ringTime=clock;ring?.('knock')}
 }
 function step(){
  clock+=1/240
  if(held){
   const p=vec().copy(body.translation()),v=vec().copy(body.linvel()),q=body.rotation(),w=vec().copy(body.angvel())
   // A workbench grip resists the moment of a large loose part against a
   // very light partial assembly. Release the extra support for trial use.
   const steadied=onBench()&&bench.free.size>0
   const corrective=p.multiplyScalar(steadied?-7200:-411).addScaledVector(v,steadied?-147:-31).multiplyScalar(body.mass()/240)
   if(corrective.lengthSq())body.applyImpulse(corrective,true)
   if(grab){
    shook=clock
    const aim=vec(grab.x,grab.y,0).applyQuaternion(cam.quaternion)
    const force=aim.multiplyScalar(body.mass()*1.55)
    body.applyImpulseAtPoint(force,vec(1.74,-.23,0).add(body.translation()),true)
   }
   const rot=vec(q.x,q.y,q.z).multiplyScalar(-2*Math.sign(q.w)*(steadied?5800:218)).addScaledVector(w,steadied?-131:-17)
   // Scale the restoring couple by approximate principal moments.
   if(rot.lengthSq()){
    if(bench.free.size){
     const i=body.effectiveAngularInertia(),{x,y,z}=rot
     rot.set(i.m11*x+i.m12*y+i.m13*z,i.m21*x+i.m22*y+i.m23*z,i.m31*x+i.m32*y+i.m33*z)
    }else rot.multiply(id?vec(.7,4,4.5):vec(1.14,4,4.7))
    body.applyTorqueImpulse(rot.multiplyScalar(1/240),true)
   }
  }

  syncFlexible()
  syncCarrier()
  for(const {b,radius,prediction} of loose){
   if(!prediction||b.isSleeping())continue
   const speed=vec().copy(b.linvel()).length()+radius*vec().copy(b.angvel()).length()
   const sweep=(speed+28*world.timestep)*world.timestep>prediction
   if(sweep!==b.isCcdEnabled())b.enableCcd(sweep)
  }
  bench.before()
  if(bench.hooks)world.step(benchQueue,bench.hooks)
  else world.step()
  for(const e of loose.slice()){
   if(e.permanent||loose.length<=28&&(e.kind!=='shell'||clock-e.birth<=5))continue
   loose.splice(loose.indexOf(e),1)
   scene.remove(e.mesh);world.removeRigidBody(e.b)
  }
  for(const e of loose){
   if(e.hit)continue
   for(let i=0;i<e.b.numColliders()&&!e.hit;i++)floorContacts(e.b.collider(i),m=>{
    if(e.hit||!m.numSolverContacts())return
    e.hit=true
    if(e.kind!=='chip')ring?.(e.kind==='round'?'shell':e.kind)
   })
  }
  updateMounts()
  contact=plates?.metrics.hit?.index??-1
  for(const {c,index} of skins){
   if(damage[index]>=1)continue
   world.contactPairsWith(c,other=>{
    world.contactPair(c,other,m=>{if(m.numSolverContacts())contact=index})
   })
   if(contact===index)strike(index,floorHit(c))
  }
  if(!held&&!body.isSleeping())for(const {c,index} of shellParts){
   if(index<0||!c.isEnabled())continue
   const hit=floorHit(c)
   if(hit>0)strike(index,hit)
  }
  record()
  // Preserve the impact frame before applying its response, even if a
  // surface fractured on this tick. Recording never decides the outcome.
  if(bank.hitNow){
   if(bank.failed)return 'weak'
   return shoot()?'shot':'empty'
  }
 }
 function sync(){
  bench?.unclothe()
  const frame=tape[playhead]
  const time=frame?.clock??clock
  kit.root.position.copy(frame?.pos??body.translation())
  kit.root.quaternion.copy(frame?.rot??body.rotation())
  const f=frame?.flash??(time-flashTime)
  const sample=frame?.motion??movement.sample()
  const wear=frame?.illustration.damage??damage
  kit.handle.visible=id===1||wear[0]<1
  if(kit.hammer)kit.hammer.visible=wear[0]<1
  kit.trigger.visible=wear[5]<1
  kit.window.visible=wear[id===COLT?3:0]<1
  if(kit.cover)kit.cover.visible=wear[4]<1
  kit.mag.visible=frame?.visible??installed
  const inHand=frame?frame.illustration.carried:carry
  kit.carried.visible=!!inHand
  kit.spare.visible=spares&&!editing&&held&&!aimMag&&!frame
  if(id===KAR){
   const state=frame?.illustration
   kit.spare.visible=(frame?state.clip:spares||onBench()&&kit.code==='C027')&&!editing&&held&&!bench.off(bench.reg.keys.clip)
   kit.spare.display(sample,state?.ammo??bank.ammo,maxSupply)
  }
  kit.inside.sync(sample,frame?.illustration??illustration())
  bench?.sync(frame?.bench)
  const boardHit=frame?frame.illustration.boardHit:plates?.metrics.hit
  const point=boardHit?.point??(frame?frame.illustration.buttonHit:movement.buttonHit)?.point
  pointMark.visible=!!point&&!editing
  if(pointMark.visible)pointMark.position.fromArray(point).applyQuaternion(kit.root.quaternion).add(kit.root.position)
  const amt=Math.max(0,1-f/.043)
  flare.visible=muzzle.visible=amt>0
  spark.intensity=amt*8
  if(amt>0){
   const aim=axis.clone().applyQuaternion(kit.root.quaternion)
   spark.position.copy(kit.root.position).addScaledVector(aim,kit.tip+.265)
   flare.position.copy(spark.position)
   flare.material.opacity=amt
   flare.scale.setScalar(1.65*amt+.4)
   muzzle.position.copy(kit.root.position).addScaledVector(aim,kit.tip+.633*amt)
   muzzle.quaternion.setFromUnitVectors(muzzleAxis,aim)
   muzzle.scale.setScalar(amt)
   muzzle.material.opacity=.82*amt
  }
  replayScene.visible=!!frame
  if(frame)replayScene.children.forEach((m,i)=>{
   const pose=frame.flying[i]
   m.visible=!!pose
   if(pose){m.position.copy(pose[0]);m.quaternion.copy(pose[1])}
  })
  for(const {mesh,b} of loose){
   mesh.visible=!frame
   mesh.position.copy(b.translation())
   mesh.quaternion.copy(b.rotation())
  }
 }
 // Secondary camera follows the main rigid body. Local motion stays visible.
 function closeup(W,H){
  const w=detail.clientWidth,h=detail.clientHeight,dpr=renderer.getPixelRatio()
  if(!w||!h)return
  if(detail.width!==Math.round(w*dpr)||detail.height!==Math.round(h*dpr)){
   detail.width=Math.round(w*dpr);detail.height=Math.round(h*dpr)
  }
  const trace=(focus===3||focus===0)&&inspectPull
  const replayHit=focus===3&&tape[playhead]?.illustration.boardHit
  const bearing=focus===1&&see&&id!==KAR
  const [target,eye,height]=id>=KAR&&!replayHit?classicLens(id,focus,see,kit):bearing?(id?
   [vec(1.68,-.81,0),vec(1,-.21,-.46),.89]:
   [vec(1.975,-.04,-.633),vec(-1,-.39,-.19),.88]):replayHit?
   [vec(...replayHit.point),kit.inside.layout.items[replayHit.index].top?vec(.13,1,.21):vec(.13,.16,1),.94]:trace?
   [kit.inside.contactCenter(),vec(.05,-.14,1),.93]:focus===3?(id?
   [vec(1.47,-.095,.042),vec(.23,.14,1),.89]:
   [vec(2.28,0,-.064),vec(.014,1,.22),1.01]):focus===0?(id?
   [vec(.864,-.41,.38),vec(.39,.28,1),1.14]:
   [vec(.395,.03,.249),vec(.19,.285,1),.92]):focus===1?(id?
   [vec(1.62,-.691,0),vec(.48,-.18,-1),1.18]:
   [vec(2.21,0,-.512),vec(-.29,1,-.31),1.21]):
   [vec(id?-.461:-.723,id?-.796:-1,.052),vec(-.25,-.2,1),.84]
  const q=kit.root.quaternion
  target.applyQuaternion(q).add(kit.root.position)
  const visual=tape[playhead]?.illustration??illustration()
  if(focus===3&&!replayHit&&visual.unfired&&visual.phase===5){
   const followed=playhead===null?loose.findLast(e=>e.kind==='round')?.mesh:
    replayScene.children.findLast((m,i)=>m.visible&&flyers[i].kind==='round')
   if(followed)target.copy(followed.position)
  }
  const size=Math.max(height,(id>=KAR?(id===KAR?2.36:4.67):bearing?1.24:trace?2.22:focus===3?1.81:focus===1?2.1:focus===0?2.28:1.2)*h/w)
  lens.position.copy(target).add(eye.normalize().multiplyScalar(12).applyQuaternion(q))
  if(focus===1&&!id)lens.up.set(0,0,-1).applyQuaternion(q)
  else lens.up.set(0,1,0).applyQuaternion(q)
  lens.lookAt(target);lens.top=size/2;lens.bottom=-size/2;lens.left=-size*w/h/2;lens.right=-lens.left;lens.updateProjectionMatrix()
  const sh=shadow.visible,fl=floorShadow.visible
  shadow.visible=floorShadow.visible=false
  renderer.setScissorTest(true);renderer.setScissor(0,0,w,h);renderer.setViewport(0,0,w,h)
  const omit=(bearing?[kit.inside.root,kit.spare,kit.handle,kit.window,kit.cover]:
   focus===3||trace?[kit.body,kit.handle,kit.window,kit.mag,kit.spare]:focus===1&&id!==KAR?[kit.spare]:[]).filter(obj=>obj?.visible)
  for(const obj of omit)obj.visible=false
  renderer.render(scene,lens)
  // A light-space shadow map can be shared if the set of casters is the same.
  if(!omit.length)renderer.shadowMap.autoUpdate=false
  ctx.clearRect(0,0,detail.width,detail.height)
  ctx.drawImage(canvas,0,canvas.height-detail.height,detail.width,detail.height,0,0,detail.width,detail.height)
  // A second orthographic view of the very same faces. Leave the contact
  // marker out of this crop so it doesn't obscure the gap under load.
  if(bearing&&id!==COLT&&w>=360){
   const center=kit.detailCenter.clone().applyQuaternion(q).add(kit.root.position)
   profileView.position.copy(center).add(vec(id?1:-1,0,0).applyQuaternion(q))
   profileView.up.copy(lens.up);profileView.lookAt(center)
   const size=Math.floor(Math.min(w*.29,h-24)),d=Math.round(size*dpr),x=detail.width-d-10*dpr
   const mark=pointMark.visible
   kit.body.visible=pointMark.visible=false
   renderer.shadowMap.autoUpdate=false
   renderer.setScissor(0,0,size,size);renderer.setViewport(0,0,size,size)
   renderer.render(scene,profileView)
   renderer.shadowMap.autoUpdate=true
   kit.body.visible=true;pointMark.visible=mark
   ctx.clearRect(x,9*dpr,d,d)
   ctx.drawImage(canvas,0,canvas.height-d,d,d,x,9*dpr,d,d)
   ctx.lineWidth=dpr;ctx.strokeStyle='#383c3580';ctx.strokeRect(x,9*dpr,d,d)
  }
  for(const obj of omit)obj.visible=true
  renderer.setScissorTest(false);renderer.setViewport(0,0,W,H)
  shadow.visible=sh;floorShadow.visible=fl
 }
 function render(){
  sync()
  const W=canvas.clientWidth,H=canvas.clientHeight
  if(W<1||H<1)return
  if(W!==tw||H!==th){renderer.setSize(W,H,false);tw=W;th=H}
  const ratio=W/H
  // Only the overview tracks the available space. Preserve a manual zoom.
  if(fitOverview)span=overviewWidth(ratio)
  const width=held?span:Math.max(span,7.13*ratio)
  cam.left=-width/2;cam.right=width/2;cam.top=width/ratio/2;cam.bottom=-cam.top
  const center=held?pivot:vec(kit.root.position.x,id===COLT?-3.45:-2.55,kit.root.position.z)
  cam.position.copy(center).addScaledVector(vec(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)),25)
  cam.up.set(-Math.sin(yaw)*Math.sin(pitch),Math.cos(pitch),-Math.cos(yaw)*Math.sin(pitch))
  cam.lookAt(center);cam.updateProjectionMatrix()
  cam.updateMatrixWorld()
  arrangeMag(playhead===null?carry:tape[playhead]?.illustration.carried)
  shadow.visible=held&&!see&&!bench.open
  shadow.quaternion.copy(cam.quaternion)
  shadow.scale.set(id===COLT?.746:1,id===KAR?.58:1,1)
  shadow.position.copy(center).add(vec(0,0,-6).applyQuaternion(cam.quaternion)).add(vec(0,[-1.537,-1.7,-1.075,-.8][id],0).applyQuaternion(cam.quaternion))
  shadow.material.opacity=.63
  floorShadow.visible=bench.open||!held||(!see&&(loose.length>0||bench.free.size>0))
  if(!editing&&!bench.open)closeup(W,H)
  renderer.render(scene,cam)
  renderer.shadowMap.autoUpdate=true
  hands.positions()
  if(playhead===null){lastTray=movement.sample();trayDirty=false}
  editor?.draw()
 }
 const hands=bindHands(canvas,detail,cam,lens,()=>({kit,id,held,focus,editing:editing||onBench(),closed,inspectPull,opened,installed,loose:bench.free.has(bench.reg.pack)&&id!==KAR?[...loose,bench.free.get(bench.reg.pack)]:loose,pressed:movement.pressed,stock:carry?.stock??bank.stock,carrying:!!carry,bumped:carry?.contact,buttonHit:movement.buttonHit,magView:spares,supported:movement.supported}),render)
 // The two canvases share a camera. Ignore controls and the separate detail view.
 const fingers=new Map()
 let pinching=false,tap=null
 function midpoint(){
  const [a,b]=fingers.values()
  return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(8,Math.hypot(a.x-b.x,a.y-b.y))}
 }
 function gesture(e){
  if(e.pointerType!=='touch')return
  const key=e.pointerId,el=e.target
  if(e.type==='pointerdown'){
   if(el!==canvas&&el.id!=='layer')return
   fingers.set(key,{x:e.clientX,y:e.clientY})
   if(fingers.size===2){
    pinching=true;drag=grab=tap=null;bench.end()
    if(el===canvas)hands.end()
    else editor.cancelDrag()
    for(const id of fingers.keys())el.setPointerCapture(id)
   }
  }else if(!fingers.has(key))return
  else if(e.type==='pointermove'){
   const from=fingers.size===2&&midpoint()
   fingers.set(key,{x:e.clientX,y:e.clientY})
   if(!from)return
   const to=midpoint(),b=canvas.getBoundingClientRect(),before=span
   zoomBy(to.d/from.d)
   // Keep the point under the old midpoint under the new midpoint.
   const x=from.x-b.left-b.width/2,y=b.top+b.height/2-from.y
   const shift=vec(x*(before-span)+(from.x-to.x)*span,y*(before-span)+(to.y-from.y)*span,0)
   if(held)framing.pan(shift.multiplyScalar(1/b.width).applyQuaternion(cam.quaternion))
   render()
  }else fingers.delete(key)
  if(pinching){e.stopPropagation();e.preventDefault()}
  if(!fingers.size)pinching=false
 }
 for(const type of ['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture'])
  canvas.parentElement.addEventListener(type,gesture,true)
 for(const type of ['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture'])
  canvas.parentElement.addEventListener(type,e=>{if(!editing&&playhead===null)bench.pointer(e)},true)
 canvas.oncontextmenu=e=>e.preventDefault()
 canvas.onpointerdown=e=>{
  if(hands.active>=0||editing)return
  if(e.button===0&&hands.hit(e)===6&&held){
   if(!onGrab?.())return
   grab={sx:e.clientX,sy:e.clientY,x:0,y:0,at:e.timeStamp}
   canvas.setPointerCapture(e.pointerId)
   return
  }
  if(e.button>2||drag)return
  const hit=e.button===2&&held?hands.hit(e):-1
  e.preventDefault()
  drag={x:e.clientX,y:e.clientY,pan:e.button===1,drop:hit>=0&&hit!==5&&hit!==7}
  canvas.setPointerCapture(e.pointerId)
 }
 canvas.onpointermove=e=>{
  if(grab){
   if(Math.hypot(e.clientX-grab.sx,e.clientY-grab.sy)>8)grab.at=-Infinity
   grab.x=clamp((e.clientX-grab.sx)/165,-1,1)
   grab.y=clamp((grab.sy-e.clientY)/165,-.72,.72)
   return
  }
  if(!drag)return
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y
  if(drag.drop&&Math.hypot(dx,dy)<4)return
  drag.drop=false
  if(drag.pan)framing.pan(vec(-dx,dy,0).multiplyScalar(2*cam.right/canvas.clientWidth).applyQuaternion(cam.quaternion))
  else framing.orbit(dx,dy)
  drag.x=e.clientX;drag.y=e.clientY
  render()
 }
 canvas.onpointerup=e=>{
  let drop=drag?.drop&&e.button===2
  if(grab&&e.pointerType==='touch'&&e.timeStamp-grab.at<270){
   drop=tap&&e.timeStamp-tap.at<350&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)<24
   tap=drop?null:{at:e.timeStamp,x:e.clientX,y:e.clientY}
  }else tap=null
  drag=grab=null
  if(drop)hands.drop()
 }
 canvas.onpointercancel=canvas.onlostpointercapture=()=>{drag=grab=null}
 function resetGesture(){bench.end();fingers.clear();pinching=false;grab=drag=tap=null;editor?.cancelDrag()}
 window.addEventListener('blur',resetGesture)
 document.addEventListener('visibilitychange',()=>{if(document.hidden)resetGesture()})
 canvas.addEventListener('wheel',e=>{
  e.preventDefault()
  const b=canvas.getBoundingClientRect(),before=span
  zoomBy(Math.exp(-.001*e.deltaY))
  const offset=vec(e.clientX-b.left-b.width/2,b.top+b.height/2-e.clientY,0)
  if(held)framing.pan(offset.multiplyScalar((before-span)/b.width).applyQuaternion(cam.quaternion))
  render()
 },{passive:false})
 reset(0)
 return {get bench(){return bench},set benchEvent(fn){benchEvent=fn},framing,fitPlates,hands,cover,get bounds(){return movement.bounds},get fracture(){return fracture},get closed(){return closed},get arrived(){return movement.arrived},get supported(){return movement.supported},get reached(){return bank.inGoal},get blocked(){return bank.obstructed},
  get ejected(){return bank.ejected},get retained(){return bank.retained},get missed(){return bank.missed},get ammo(){return stockCount()},get resting(){return movement.resting},get buttonHit(){return movement.buttonHit},get buttonGap(){
   const frame=tape[playhead],hand=frame?frame.illustration.carried:carry
   if(id===KAR||!hand&&!(frame?.visible??installed))return
   return plates?.gap(frame?.motion??movement.sample(),hand)
  },get installed(){return installed},get opened(){return opened},holdMag,moveMag,releasePad,set inspectPull(v){inspectPull=v},animateView,supply,get motion(){return tape[playhead]?.motion??movement.sample()},get visual(){return tape[playhead]?.illustration??illustration()},get inside(){return kit.inside},get camera(){return cam},set editor(e){editor=e},hold(i,v){if(id===KAR&&i===5&&v===0&&hands.active!==5)movement.classic.start(bank.ammo);movement.hold(i,v)},release,beginLog,stopLog(){recording=false},get tape(){return tape},set focus(i){focus=i},set onGrab(fn){onGrab=fn},get grabbing(){return !!grab},get pressed(){return movement.pressed},set pressed(v){movement.pressed=v},set dust(v){dust=v;movement.dust=v},set resistance(v){resistance=v;movement.resistance=v},get deviation(){const q=body.rotation();return Math.hypot(q.y,q.z)},seek,clearTape,reset,view,step,render,drop,zoomBy,get spares(){return spares},set spares(v){spares=v;if(id===KAR&&!v)movement.classic.start(bank.ammo)},set wearEnabled(v){wearEnabled=v},set ring(v){ring=v},get held(){return held},get mode(){return mode},
  get idle(){return !this.active&&movement.idle&&body.isSleeping()&&!aimMag&&!bank.view().counter},
  get active(){return bench.active||!!grab||trayDirty||recording||!movement.resting||clock-shook<1.65||loose.some(e=>e.kind==='shell'||!e.b.isSleeping())||clock-flashTime<1.6||clock-loadTime<1.6||(!held&&!body.isSleeping())},get state(){
   let restingOnTray=false
   if(!held)for(const e of loose){
    if(e.kind!=='mag'||!e.hit)continue
    for(let i=0;i<e.b.numColliders();i++)world.contactPairsWith(e.b.collider(i),other=>{
     if(other.parent()?.handle===body.handle)world.contactPair(other,e.b.collider(i),m=>{
      if(m.numSolverContacts())restingOnTray=true
     })
    })
   }
   return {bench:bench.state(),restingOnTray,replayed:replayScene.visible?replayScene.children.filter(m=>m.visible).length:0,motion:movement.sample(),played:tape[playhead]?.motion,pos:body.translation(),rot:body.rotation(),loose:loose.map(e=>[e.kind,e.hit,e.b.translation().y,e.mesh.userData.index,e.mesh.userData.stock,e.mesh.position.clone().project(cam).toArray()]),events}}}
}
