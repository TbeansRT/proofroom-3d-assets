import * as T from 'three'
import {group,metal,box,cyl,lathe,plate} from './models.mjs'
import {KAR,gripAngle} from './catalog.mjs'
import {shapes,roundParts,coltRoundRadius} from './dimensions.mjs'

const v=(...a)=>new T.Vector3(...a)
const clamp=x=>Math.min(1,Math.max(0,x))

// Cutaway artwork for the two closed props. Only the game sliders,
// coloured counters and editable envelopes drive contacts.
export function classicParts(kit,id,root,modules,paint,position,bind){
 const rifle=id===KAR,{radius,half,reach,box:tray,socket}=shapes(id)
 const [block,feed,chamber,bore,exit,control]=modules
 const stops=group(root),springSet=group(root),marker=group(root)
 const silver=metal(0xb5b4a9,.46,.67),tip=metal(0xad7c40,.42,.49),line=metal(0x29353b,.64,.42)
 const outline=metal(0x5e6f72,.53,.42)
 const band=(g,m,x,y,z,w,h,d)=>box(g,m,x,y,z,w,h,d)
 function sleeve(g,m,start,end,r,thickness){
  const inner=r-thickness
  return lathe(g,m,[[start,inner],[start,r],[end,r],[end,inner],[start,inner]])
 }
 const near=position(0)
 const race=roundParts(id).guide
 const mist=new T.MeshStandardMaterial({color:0x596465,transparent:true,opacity:.135,depthWrite:false,side:T.DoubleSide})
 const surround=new T.Mesh(race,mist)
 surround.rotation.z=-Math.PI/2
 surround.position.x=near.x+reach/2
 stops.add(surround)
 const r=rifle?.096:coltRoundRadius+.038
 const span=kit.tip-kit.well,lip=rifle?.176:.311,start=rifle?-.045:-.087
 sleeve(chamber,paint[2],start,lip,r,.016)
 for(const x of [start+.003,lip-.025])sleeve(chamber,silver,x,x+.019,r+.008,.021)
 sleeve(bore,paint[3],-(span-lip)/2,(span-lip)/2,rifle?.073:coltRoundRadius+.022,.014)
 for(const i of [2,3]){
  paint[i].transparent=true;paint[i].depthWrite=false;paint[i].opacity=i===2?.31:.74
 }
 // Split rails leave an open centre for a moving token and for drawn parts.
 for(const sign of [-1,1]){
  if(rifle)band(feed,paint[1],sign*.409,-.308,0,.04,.288,.143)
  else band(feed,paint[1],sign*(tray.w/2+.124)+.413*Math.tan(gripAngle),-.413,0,.046,.325,.265).rotation.z=gripAngle
  if(rifle)band(exit,paint[4],0,.106+sign*.171,-.078-sign*.095,.785,.018,.037).rotation.x=-.5
  else band(exit,paint[4],sign*tray.w/2,-.04,0,.021,.624,.042)
 }
 cyl(block,paint[0],0,0,0,radius*.94,half*2)
 for(const end of [-1,1]){
  cyl(block,line,end*(half-.092),0,0,radius*.98,.039)
  cyl(block,silver,end*(half-.033),0,0,radius+.004,.037)
 }
 if(rifle){
  for(const z of [-.094,.094])band(block,paint[0],0,.034,z,.642,.047,.032)
  plate(control,paint[5],[[-.088,.013],[-.063,.217],[.041,.237],[.186,.138],[.135,.061],[.013,.029]],.068)
  cyl(control,silver,0,.087,.037,.04,.092,'z')
  band(stops,outline,-1.914,-.31,-.078,.534,.061,.092)
  cyl(marker,tip,0,0,.022,.041,.38)
  cyl(marker,silver,-.18,0,.022,.077,.086)
 }else{
  band(block,paint[0],0,.135,0,.946,.134,.316)
  for(const z of [-.201,.201])band(block,line,.029,-.11,z,.87,.046,.014)
  band(control,paint[5],-.331,-.094,0,.44,.115,.194)
  for(const s of [-1,1])band(control,line,-1.07,-.064,s*(socket.d/2+.02),1.923,.047,.03)
  plate(control,paint[5],[[-.264,-.32],[-.18,.142],[.015,.129],[-.043,-.121],[.044,-.311]],.153)
  cyl(stops,silver,-2.302,-.682,0,.107,.383,'z')
  plate(marker,tip,[[-.173,-.071],[-.057,.33],[.071,.311],[.124,.093],[.091,-.109]],.145)
  cyl(marker,silver,0,0,0,.081,.197,'z')
 }
 const turns=rifle?13:21,coilRadius=rifle?.061:.134
 const path=Array.from({length:turns*9+1},(_,i)=>{
  const a=i/9*2*Math.PI
  return v(i/(turns*9),Math.sin(a)*coilRadius,Math.cos(a)*coilRadius)
 })
 const wire=new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(path),turns*12,rifle?.011:.021,6,false),silver)
 springSet.add(wire)
 cyl(springSet,line,.5,0,0,coilRadius*.25,1)
 for(const x of [0,1])cyl(springSet,outline,x,0,0,coilRadius*1.2,.021)
 const offset=s=>(s.stroke-1)*reach
 const slider=s=>position(0).add(v(s.stroke*reach,s.rock,0))
 const angle=s=>rifle?-1.19*clamp(s.travel/.24):0
 const moving=['stroke','rock'],handleKeys=rifle?[...moving,'travel']:moving
 bind(block,0,handleKeys,s=>{
  block.position.copy(slider(s))
  block.rotation.x=angle(s)
 })
 const barrelAt=kit.window.position.clone()
 bind(kit.window,rifle?0:3,handleKeys,s=>{
  kit.window.position.copy(barrelAt)
  if(rifle){
   kit.window.position.x+=offset(s)
   kit.window.position.y+=s.rock
   kit.window.rotation.x=angle(s)
  }else{
   const dip=clamp((1-s.stroke)*3)
   kit.window.position.x-=.213*dip
   kit.window.position.y-=.112*dip
   kit.window.rotation.z=.034*dip
  }
 })
 bind(kit.handle,0,handleKeys,s=>{
  kit.handle.position.copy(kit.handleHome).add(v(offset(s),s.rock,0))
  kit.handle.rotation.x=angle(s)
 })
 bind(springSet,-1,['stroke','rock','spring','pad'],s=>{
  const delta=position(0).sub(near)
  if(rifle){
   springSet.position.copy(slider(s)).add(v(-.78,0,0))
   springSet.scale.x=Math.max(.065,.677-.31*s.pad)
  }else{
   springSet.position.set(.108,-.63,0).add(delta)
   springSet.scale.x=Math.max(.083,1.365+reach*(s.spring??s.stroke))
  }
  springSet.scale.y=block.scale.y;springSet.scale.z=block.scale.z
 },true)
 bind(marker,0,rifle?[...moving,'pad']:['pad'],s=>{
  if(rifle)marker.position.copy(slider(s)).add(v(.094-.312*s.pad,0,0))
  else {marker.position.copy(position(5)).add(v(-2.28,.261,0));marker.rotation.z=.94*s.pad}
 })
 if(kit.hammer){
  const home=kit.hammer.position.clone()
  if(kit.hammer.children.length)bind(kit.hammer,0,['pad','stroke'],s=>{
   kit.hammer.position.copy(home)
   kit.hammer.rotation.z=1.19*s.pad
  })
  bind(kit.stop,-1,['catch'],s=>{kit.stop.rotation.z=s.catch?-.129:0})
 }
 for(const node of [control,kit.trigger])bind(node,5,['finger'],s=>{
  node.position.copy(position(5));node.scale.copy(control.scale)
  if(rifle)node.rotation.z=s.finger
  else node.position.x+=s.finger*.69
 })
 return {stops,springSet,marker,contactCenter:()=>position(2),sync(sample){
  marker.visible=block.visible
  tip.emissive.setHex(sample.impact>0?0xa5620a:0)
 }}
}

// Loose counters on a short, removable presentation strip. Its on-screen
// travel follows the recorded hand spring, including partially filled cases.
export function clipDisplay(kit){
 const strip=group(),rail=metal(0x666866,.51)
 if(kit.code==='B047'){
  const display=kit.inside.rounds.slice(0,5).map(r=>r.clone())
  strip.add(...display)
  strip.position.set(kit.feedX,.31,0)
  strip.display=(pose,n,max)=>{
   for(const [i,r] of display.entries()){
    r.visible=i<Math.min(5,max-n)
    r.position.set(0,i*kit.inside.diameter-.13*((pose.strip*max-pose.stripCount)||0),0)
   }
  }
  return strip
 }
 strip.position.set(kit.feedX,.276,0)
 const back=kit.inside.heel-.016,pitch=kit.inside.diameter
 box(strip,rail,back,.244,0,.032,.565,.143,.008)
 for(const z of [-.073,.073])box(strip,rail,back+.028,.241,z,.071,.566,.015,.006)
 const tokens=kit.inside.rounds.map(round=>{
  const r=round.clone()
  strip.add(r)
  return r
 })
 const cap=box(strip,rail,back+.192,.51,0,.369,.042,.157,.011)
 strip.display=(pose,n,max)=>{
  const left=Math.max(0,max-n)
  const depth=Math.max(0,pose.strip*max-pose.stripCount)*pitch
  tokens.forEach((r,i)=>{
   r.visible=i<left;r.position.set(0,i*pitch-depth,0)
  })
  cap.position.y=Math.max(.02,(left-.5)*pitch-depth+.021)
 }
 return strip
}
export function classicLens(id,focus,inside,kit){
 const rifle=id===KAR
 if(focus===0){
  const center=kit.handle.localToWorld(kit.pullPoint.clone())
  return [kit.root.worldToLocal(center),rifle?v(.4,.36,1):v(.14,.28,1),rifle?1.02:1.91]
 }
 if(focus===1){
  if(rifle)return [v(kit.feedX,.032,0),v(.11,.323,1),1.706]
  if(inside)return [kit.detailCenter.clone().add(v(-.123,.032,0)),v(1,-.217,-.45),1.38]
  return [kit.releaseButton.position.clone().add(v(-.412,-.25,.23)),v(.14,-.12,-1),1.794]
 }
 if(focus===2)return [kit.trigger.position.clone().add(v(.091,-.16,0)),v(.083,-.102,1),rifle?.737:1.39]
 return rifle?[v(-1.16,-.07,0),v(.06,.24,1),1.32]:[v(-.944,-.187,0),v(.086,.155,1),2.23]
}
