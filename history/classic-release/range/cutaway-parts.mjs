import * as T from 'three'
import {group,metal,box,cyl,plate} from './models.mjs'
import {KAR,COLT} from './catalog.mjs'

// Split the existing game actors into selectable surfaces. Small parts are
// deliberately low-detail display pieces riding their parent's game motion.
function wire(parent,paint,turns,radius,thickness,length=1,vertical=false){
 const points=Array.from({length:turns*8+1},(_,j)=>{
  const u=j/(turns*8),a=j*Math.PI/4
  return new T.Vector3(u*length,radius*Math.sin(a),radius*Math.cos(a))
 })
 const g=new T.TubeGeometry(new T.CatmullRomCurve3(points),turns*8,thickness,5,false)
 if(vertical)g.rotateZ(Math.PI/2)
 const mesh=new T.Mesh(g,paint)
 parent.add(mesh)
 return mesh
}
export function cutawayParts(kit,id,modules,rig,diameter){
 const [block,,,,,control,reserve]=modules
 const moreParts={},links={},steel=metal(0x97a5a9,.49,.66),brass=metal(0xab8960,.43,.58),iron=metal(0x434f54,.64,.53)
 const {springSet,marker,seatPad,lever}=rig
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
 }else wire(support,steel,7,diameter*.33,diameter*.045,1,true)
 const classic=id>=KAR,modern=['D074','D164','D181'].includes(kit.code)
 if(!classic){
  key(1,'枪机')
  key(2,id?'左复进簧':'复进簧',springSet.children[0])
  if(id){
   key(3,'右复进簧',springSet.children[2])
   key(4,'托弹板')
   key(5,'左导杆',springSet.children[1])
   key(6,'右导杆',springSet.children[3])
   key(7,'导杆后板',springSet.children[4])
  }else{
   key(3,'托弹板')
   key(4,'复进簧座',springSet.children[1])
  }
  const n=id?8:5
  key(n,'托弹簧',support,'support')
  key(n+1,'阻铁',seatPad,'catchPad')
  key(n+2,'扳机连杆',lever,'link')
  key(n+3,'扳机轴',control.children[2])
  key(n+4,'阻铁簧',coil(seatPad,-.07,-.086,.112,.13,.024),'padSpring')
  key(n+5,'拉壳钩',box(block,iron,.073,.068,.137,.29,.046,.036,.008),'puller')
  key(n+6,'拉壳钩销',pin(block,.017,.066,.136,.021,.086))
  if(!id)key(n+7,'拉壳钩簧',coil(block,-.141,.07,.128,.119,.019))
 }else if(id===KAR){
  key(1,'击针',marker,'striker')
  key(2,'托弹板')
  key(3,'击针簧',springSet.children[0])
  key(4,'托弹簧',support,'support')
  key(5,'阻铁',control.children[0],'catchPad')
  key(6,'扳机轴销',control.children[1])
  key(7,'阻铁簧',coil(control,-.121,.071,-.058,.124,.022),'padSpring')
  key(8,'抛壳片',box(rig.stops,iron,-1.973,-.18,-.13,.398,.036,.024,.006),'ejector')
  key(9,'抛壳片簧',box(rig.stops,steel,-1.981,-.232,-.13,.305,.014,.02))
  if(kit.code==='B047'){
   key(10,'拉壳钩',box(block,iron,.083,.063,.106,.214,.029,.031,.006),'puller')
   key(11,'枪栓头',block.children[3])
  }else if(kit.moreParts?.B7)links.puller='B7'
 }else{
  const compact=kit.code==='D164',ribbed=kit.code==='D181'
  key(compact?2:1,'复进簧',springSet.children[0])
  key(compact||ribbed?3:2,'托弹板')
  key(modern?4:3,'复进簧导杆',springSet.children[1])
  key(modern?5:4,'托弹簧',support,'support')
  const n=modern?6:5
  key(n,'拉壳钩',box(block,iron,.188,.019,.246,.4,.067,.044,.008),'puller')
  key(n+1,'击针',cyl(block,steel,-.155,.021,0,.043,.714),'striker')
  key(n+2,'击针簧',coil(block,-.37,.021,0,.465,.068,10))
  if(modern){
   key(compact?1:ribbed?2:3,compact?'控制组件':'击针座',marker)
   key(9,'击针保险柱',pin(block,-.088,.095,-.131,.062,.201))
   key(11,'扳机连杆',control.children[0],'link')
   key(12,'扳机簧',coil(control,.144,-.17,.075,.165,.043),'padSpring')
   key(13,'弹匣扣簧',coil(control,.226,-.299,.061,.214,.039))
   key(14,'拉壳钩簧',coil(block,-.207,.021,.218,.146,.028))
   if(compact)key(15,'控制组件销',pin(marker,0,0,0,.033,.241))
   if(ribbed)key(15,'后部支承块',box(block,iron,-.355,-.12,0,.16,.07,.36,.01))
  }else key(n+3,'击针挡片',box(block,iron,-.508,.016,0,.052,.307,.206,.009))
  key(n+4,'抛壳挺',box(rig.stops,iron,-1.702,-.251,-.181,.434,.073,.047,.009),'ejector')
  if(n===5){
   key(10,'主簧',coil(rig.stops,-2.678,-1.845,0,1.313,.066,15),'padSpring').rotation.z=-1.909
   key(11,'击锤撑杆',box(marker,brass,-.021,-.248,0,.076,.442,.061,.018))
   key(12,'撑杆销',pin(marker,-.017,-.065,0,.027,.211))
   key(13,'阻铁',plate(rig.stops,iron,[[-2.076,-.857],[-1.879,-.787],[-1.808,-1.032],[-1.94,-1.045]],.108),'catchPad')
   key(14,'隔离子',box(rig.stops,steel,-1.668,-.78,0,.087,.411,.071,.021),'link')
   key(15,'三叶簧',group(rig.stops,-2.478,-1.973,.042))
   const leaf=rig.stops.children.at(-1)
   for(const z of [-.066,0,.066])box(leaf,steel,0,0,z,.028,.7+z,.051,.006).rotation.z=-.31+z
   key(16,'弹匣扣簧',coil(control,.248,-.203,.098,.19,.053))
   key(17,'枪管铰链',box(kit.window,iron,-.683,-.324,0,.217,.304,.122,.04))
   key(18,'铰链销',pin(kit.window,-.683,-.229,0,.06,.229))
  }
 }
 return {moreParts,links,support}
}
