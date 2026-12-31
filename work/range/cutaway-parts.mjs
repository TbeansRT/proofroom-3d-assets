import * as T from 'three'
import {group,metal,box,cyl,plate} from './models.mjs'
import {KAR,COLT} from './catalog.mjs'
import {shapes} from './dimensions.mjs'
import {flexWire,placeTurn} from './flex-wire.mjs'

// The workbench and collision code use the same individual mesh owners.
function winding(turns,radius,thickness,length){
 const points=Array.from({length:turns*8+1},(_,j)=>{
  const u=j/(turns*8),a=j*Math.PI/4
  return new T.Vector3(u*length,radius*Math.sin(a),radius*Math.cos(a))
 })
 return new T.TubeGeometry(new T.CatmullRomCurve3(points),turns*8,thickness,5,false)
}
function wire(parent,paint,turns,radius,thickness,length=1,vertical=false){
 const g=winding(turns,radius,thickness,length)
 if(vertical)g.rotateZ(Math.PI/2)
 const mesh=new T.Mesh(g,paint)
 parent.add(mesh)
 return mesh
}
export function cutawayParts(kit,id,modules,rig,diameter){
 const [block,,,,,control,reserve]=modules
 const moreParts={},links={},steel=metal(0x97a5a9,.49,.66),brass=metal(0xab8960,.43,.58),iron=metal(0x434f54,.64,.53)
 const {springSet,marker,seatPad,lever,actor,slider}=rig
 const key=(n,name,o,role)=>{
  const code='E'+n
  moreParts[code]=name
  if(o)o.userData.bench=code
  if(role)links[role]=code
  return o
 }
 const pin=(parent,x,y,z,r,d)=>cyl(parent,steel,x,y,z,r,d,'z',r,14)
 const coil=(parent,x,y,z,len,r,n=6)=>{
  const a=group(parent,x,y,z)
  wire(a,steel,n,r,r*.19,len)
  return a
 }
 const support=group(reserve)
 if(id===KAR){
  const span=kit.code==='B047'?.089:.23
  const path=new T.CatmullRomCurve3([[span,0],[-span,.32],[span,.68],[-span,1]].map(([x,y])=>new T.Vector3(x,y,0)))
  support.add(new T.Mesh(new T.TubeGeometry(path,20,.012,6,false),steel))
 }else{
  const coil=wire(support,steel,7,diameter*.33,diameter*.045,1,true).geometry
  coil.computeBoundingBox()
  const {min,max}=coil.boundingBox
  coil.translate(0,-min.y,0)
  coil.scale(1,1/(max.y-min.y),1)
 }
 const classic=id>=KAR,modern=['D074','D164','D181'].includes(kit.code)
 if(!classic){
  key(1,'枪机')
  key(2,id?'左复进簧':'复进簧',springSet)
  if(id){
   key(3,'右复进簧',rig.secondSpring)
   key(4,'托弹板')
   key(5,'左导杆',rig.rods[0])
   key(6,'右导杆',rig.rods[1])
   key(7,'导杆后板',rig.backPlate)
  }else{
   key(3,'托弹板')
   key(4,'复进簧座',rig.backPlate)
  }
  const n=id?8:5
  key(n,'托弹簧',support,'support')
  key(n+1,'阻铁',seatPad,'catchPad')
  key(n+2,'扳机连杆',lever,'link')
  key(n+3,'扳机轴',rig.triggerAxis)
  key(n+4,'阻铁簧',rig.padSpring,'padSpring')
  wire(rig.padSpring,steel,6,.024,.024*.19)
  const p=rig.pullPivot,{x,y,z,w,h,d,r,pin:axle,length}=rig.hook
  key(n+5,'拉壳钩',rig.puller,'puller')
  const left=x-p.x-w/2,right=left+w,low=y-p.y-h/2,high=low+h
  const outline=new T.Shape()
  outline.absarc(right-r,low+r,r,-Math.PI/2,0).absarc(right-r,high-r,r,0,Math.PI/2)
   .absarc(left+r,high-r,r,Math.PI/2,Math.PI).absarc(left+r,low+r,r,Math.PI,1.5*Math.PI)
  // The pin touches the lower edge. Follow the rim back to this edge
  // rather than closing a zero-width web across the opening.
  const bore=axle/Math.cos(Math.PI/28)
  for(let i=0;i<28;i++){
   const a=-(2*i+1)*Math.PI/28
   outline.lineTo(bore*Math.sin(a),-bore*Math.cos(a))
  }
  const arm=new T.ExtrudeGeometry(outline,{depth:d,bevelEnabled:false,curveSegments:3})
  arm.translate(0,0,z-p.z-d/2)
  rig.puller.add(new T.Mesh(arm,iron))
  key(n+6,'拉壳钩销',pin(block,p.x,p.y,p.z,axle,length))
  // The first vertex reaching each wall defines the angular interval.
  const pos=arm.attributes.position
  let min=-Infinity,max=Infinity
  for(let i=0;i<pos.count;i++){
   const x=pos.getX(i),y=pos.getY(i),radius=Math.hypot(x,y),initial=Math.atan2(y,x)
   for(const wall of [rig.bottom-p.y,rig.top-p.y]){
    if(Math.abs(wall)>radius)continue
    const angle=Math.asin(wall/radius)
    for(const theta of [angle-initial,Math.PI-angle-initial]){
     const a=Math.atan2(Math.sin(theta),Math.cos(theta))
     if(a<0)min=Math.max(min,a)
     else max=Math.min(max,a)
    }
   }
  }
  ;(kit.jointSpace??={}).pullBounds=[min,max]
  if(!id){
   key(n+7,'拉壳钩簧',rig.pullSpring)
   const coil=wire(rig.pullSpring,steel,6,.019,.019*.19).geometry
   coil.computeBoundingBox()
   const {min,max}=coil.boundingBox
   coil.translate(-min.x,0,0)
   coil.scale(1/(max.x-min.x),1,1)
  }
 }else if(id===KAR){
  key(1,'击针',rig.striker,'striker')
  key(2,'托弹板')
  key(3,'击针簧',springSet.children[0])
  key(4,'托弹簧',support,'support')
  key(5,'阻铁',control.children[0],'catchPad')
  key(6,'扳机轴销')
  const winding=coil(control,-.121,.071,0,.124,.022)
  const pad=control.children[0],wireMesh=winding.children[0]
  pad.geometry.computeBoundingBox()
  wireMesh.geometry.computeBoundingBox()
  winding.position.z=pad.position.z+pad.geometry.boundingBox.min.z-wireMesh.geometry.boundingBox.max.z
  key(7,'阻铁簧',winding,'padSpring')
  const arm=actor(-1,['ejector'],(o,s)=>{
   o.position.set(-1.973-.398/2,-.18,-.13)
   o.rotation.z=s.ejector??0
  })
  box(arm,iron,.398/2,0,0,.398,.036,.024,.006)
  key(8,'抛壳片',arm,'ejector')
  const leaf=actor(-1,['ejector'],(o,s)=>{
   o.position.set(-1.981-.305/2,-.232,-.13)
   o.rotation.z=s.ejector??0
  })
  box(leaf,steel,.305/2,0,0,.305,.014,.02)
  key(9,'抛壳片簧',leaf)
  if(kit.code==='B047'){
   const puller=actor(0,['head','stroke','rock','puller'],(o,s)=>{
    o.position.copy(slider({...s,stroke:s.head??s.stroke})).add(new T.Vector3(.083-.214/2,.063,.106))
    o.rotation.z=s.puller??0
   })
   const lip=box(puller,iron,.214/2,0,0,.214,.029,.031,.006)
   // Only the inner return meets the moving skin. Its supporting plane
   // is tangent at the original lower edge. Keep the exposed rounding.
   const p=lip.geometry.attributes.position,low=.063-.029/2
   const outer=kit.jointSpace.headGuide.sleeve.geometry.parameters.points[1].x
   const z=Math.sqrt(outer*outer-low*low)
   for(let i=0;i<p.count;i++){
    const inside=z-(p.getY(i)+.029/2)*low/z-.106
    if(p.getZ(i)<inside)p.setZ(i,inside)
   }
   lip.geometry.computeVertexNormals()
   key(10,'拉壳钩',puller,'puller')
   key(11,'枪栓头',kit.head)
  }else if(kit.moreParts?.B7)links.puller='B7'
  if(kit.plateCatch){
   const {anchor,span,radius,gap}=kit.plateCatch
   // The spring's two ends follow the support and the solved slider.
   const spring=actor(-1,['plateLift'],(o,s)=>{
    o.position.copy(anchor);o.position.y+=span
    o.rotation.z=-Math.PI/2
    o.scale.x=(span-(s.plateLift??0))/span
   },true)
   const wireRadius=gap/3
   wire(spring,steel,3,radius-gap,wireRadius,span-2*wireRadius).position.x=wireRadius
   key(10,'卡扣回位簧',spring,'floorSpring')
  }
 }else{
  const compact=kit.code==='D164',ribbed=kit.code==='D181'
  key(compact?2:1,'复进簧',springSet.children[0])
  key(compact||ribbed?3:2,'托弹板')
  key(modern?4:3,'复进簧导杆',rig.guide)
  key(modern?5:4,'托弹簧',support,'support')
  const n=modern?6:5
  const puller=actor(0,['stroke','rock','puller'],(o,s)=>{
   o.position.copy(slider(s)).add(new T.Vector3(.188-.4/2,.019,.246))
   o.rotation.z=s.puller??0
  })
  box(puller,iron,.4/2,0,0,.4,.067,.044,.008)
  key(n,'拉壳钩',puller,'puller')
  const {rod,button}=rig
  cyl(rig.striker,steel,rod.x,rod.y,0,rod.radius,rod.length)
  key(n+1,'击针',rig.striker,'striker')
  wire(rig.strikerSpring,steel,10,rod.coil,rod.coil*.19)
  key(n+2,'击针簧',rig.strikerSpring)
  const tabLength=modern?.214:.19,axis=new T.Vector3(...button.direction)
  const tabSeat=new T.Vector3(...button.home).addScaledVector(axis,button.thickness/2+tabLength)
  const tab=actor(-1,['tab'],(o,s)=>{
   o.position.copy(tabSeat)
   o.scale.x=tabLength-kit.jointSpace.tab*(s.tab??0)
  },true)
  tab.quaternion.setFromUnitVectors(new T.Vector3(1,0,0),axis.negate())
  wire(tab,steel,6,modern?.039:.053,(modern?.039:.053)*.19)
  key(modern?13:16,'弹匣扣簧',tab)
  if(modern){
   key(compact?1:ribbed?2:3,compact?'控制组件':'击针座',marker)
   const {x,y,z,r,d}=rig.pillar
   kit.jointSpace.pillar=d/2-r
   const pillar=actor(0,['stroke','rock','pillar'],(o,s)=>{
    o.position.copy(slider(s))
    o.position.z+=kit.jointSpace.pillar*(s.pillar??0)
   })
   pin(pillar,x,y,z,r,d)
   key(9,'击针保险柱',pillar)
   key(11,'扳机连杆',rig.link,'link')
   // Seat the winding alongside the insert, using its actual wire envelope.
   const padWire=coil(control,.144,-.17,.075,.165,.043)
   if(kit.insertSide!=null){
    const mesh=padWire.children[0].geometry
    mesh.computeBoundingBox()
    padWire.position.z=kit.insertSide-mesh.boundingBox.min.z
   }
   key(12,'扳机簧',padWire,'padSpring')
   const wireAnchor=new T.Vector3(-.207,.021,.218)
   const wireMount=actor(0,['stroke','rock','puller'],(o,s)=>{
    o.position.copy(slider(s)).add(wireAnchor)
    o.rotation.z=s.puller??0
   })
   wire(wireMount,steel,6,.028,.028*.19,.146)
   key(14,'拉壳钩簧',wireMount)
   if(compact)key(15,'控制组件销',pin(marker,0,0,0,.033,.241))
   if(ribbed)key(15,'后部支承块',box(block,iron,-.355,-.12,0,.16,.07,.36,.01))
  }else key(n+3,'击针挡片',box(block,iron,-.508,.016,0,.052,.307,.206,.009))
  key(n+4,'抛壳挺',box(rig.stops,iron,-1.702,-.251,-.181,.434,.073,.047,.009),'ejector')
  if(n===5){
   const spec=kit.backWire,turns=15,ring=winding(turns,spec.radius,spec.wire,1)
   const per=ring.parameters.tubularSegments/turns,stride=ring.parameters.radialSegments+1
   const count=per*(stride-1)*6
   spec.skin=[]
   for(let i=0;i<turns;i++){
    const start=per*stride*i,geo=new T.BufferGeometry()
    for(const [name,a] of Object.entries(ring.attributes)){
     const data=a.array.slice(start*a.itemSize,(start+(per+1)*stride)*a.itemSize)
     if(name==='position'){
      for(let k=0;k<data.length;k+=3)data[k]=data[k]*turns-i
      spec.skin.push(data)
     }
     geo.setAttribute(name,new T.BufferAttribute(data,a.itemSize))
    }
    geo.setIndex(Array.from(ring.index.array.slice(i*count,(i+1)*count),j=>j-start))
    geo.computeVertexNormals()
    const segment=actor(-1,['pad','strut','backVersion'],(o,s)=>{
     const p=s.backPath??preview(s)
     placeTurn(o,p[i],p[i+1])
    },true)
    segment.add(new T.Mesh(geo,steel))
    key(10,'主簧',segment,'padSpring')
   }
   ring.dispose()
   const x=-.021+.017,y=-.248+.065,w=.076,h=.442
   box(rig.strut,brass,x,y,0,w,h,.061,.018)
   spec.strutRadius2=x*x+y*y+(w*w+h*h)/12
   // A standalone editor pose has no live solver sample. Evaluate the
   // same elastic equilibrium, once for all turns of that preview.
   const reference=flexWire(spec),zero=new T.Vector3()
   let prevPad=0,prevAngle=0,rest=reference.sample().backPath
   function preview({pad=0,strut=0}){
    if(pad!==prevPad||strut!==prevAngle){
     reference.solve({pad,strut},0,{},zero,1,1)
     rest=reference.sample().backPath
     prevPad=pad;prevAngle=strut
    }
    return rest
   }
   key(11,'击锤撑杆',rig.strut)
   key(12,'撑杆销',pin(marker,-.017,-.065,0,.027,.211))
   const pivot=kit.searPivot
   const pad=actor(5,['lever'],(o,s)=>{
    o.position.copy(pivot)
    o.rotation.z=Math.atan2(kit.jointSpace.lever*(s.lever??0),-1.668-pivot.x)
   })
   const link=actor(5,['disconnect'],(o,s)=>{o.position.y=-kit.jointSpace.lever*(s.disconnect??0)})
   const trim=kit.mag.getObjectByName('trim')
   trim.geometry.computeBoundingBox()
   const side=(trim.position.z+trim.geometry.boundingBox.max.z+shapes(COLT).socket.d/2)/2
   const path=[[-2.076,-.857],[-1.879,-.787],[-1.808,-1.032],[-1.94,-1.045]].map(([x,y])=>[x-pivot.x,y-pivot.y])
   for(const s of [-1,1]){
    plate(pad,iron,path,.108/2,s*side,0)
    box(link,steel,-1.668,-.78,s*side,.087,.411,.071/2,.021/2)
   }
   key(13,'阻铁',pad,'catchPad')
   key(14,'隔离子',link,'link')
   key(15,'三叶簧',group(rig.stops,-2.478,-1.973,.042))
   const leaf=rig.stops.children.at(-1)
   for(const z of [-.066,0,.066])box(leaf,steel,0,0,z,.028,.7+z,.051,.006).rotation.z=-.31+z
   box(rig.hinge,iron,0,-.324+.229,0,.217,.304,.122,.04)
   key(17,'枪管铰链',rig.hinge)
   key(18,'铰链销',pin(kit.window,-.683,-.229,0,.06,rig.hingeWidth))
  }
 }
 return {moreParts,links,support}
}
