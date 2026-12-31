import * as T from 'three'
import {applySeat} from './contact-surfaces.mjs'
import {carrierSeat} from './carrier-seat.mjs'
import {carrierSlot} from './carrier-slot.mjs'
import {elasticSeat} from './elastic-seat.mjs'
import {trimSeat} from './trim-seat.mjs'
import {crownSeats} from './crown-seats.mjs'
import {portView} from './port-view.mjs'
import {common,group,add,metal,cyl,plate,box,stamp,muzzle,flatten,magBody} from './models.mjs'
import {seatPair} from './guide-windows.mjs'
import {feedRails,controlBands} from './classic-section.mjs'
import {COLT,gripAngle} from './catalog.mjs'
import {coltRoundRadius,coltOpening,shapes} from './dimensions.mjs'

// Three game exteriors share slot 3's artwork origins and tray. The A–D
// keys describe the removable artwork, independently of its moving parent.
const oxide=metal(0x1b1e21,.63),edge=metal(0x646b70,.42),steel=metal(0x393e42,.53)
const polymer=metal(0x26282a,.75,.1),dot=metal(0xd8dcbe,.68,.04)
const graphite=metal(0x35393e,.54),slate=metal(0x424549,.49),carbon=metal(0x292f37,.51)
function part(parent,key,...position){
 const node=group(parent,...position)
 node.userData.bench=key
 return node
}
function model(code,body,slide,pipe,control,mag,foot){
 const k=common(),o=coltOpening()
 k.code=code
 k.basePlate=foot
 k.body.userData.bench=body
 k.handle.userData.bench=slide
 k.window.userData.bench=pipe
 k.trigger.userData.bench='B4'
 k.mag.userData.bench=mag
 k.stop=part(k.root,control,.1,-.66,-.414)
 k.trigger.position.set(-.224,-.936,0)
 k.mag.position.set(o.home.x,o.home.y,0)
 k.mag.rotation.z=gripAngle
 magBody(k,COLT)
 k.releaseButton.userData.bench='B2'
 for(const cap of k.releaseButton.children)if(cap.isMesh)cap.material=graphite
 const {length}=shapes(COLT).box
 const bottom=k.mag.children.find(m=>m.position.y<-length)
 bottom.userData.bench=foot
 const casing=code==='D074'?polymer:code==='D164'?slate:carbon
 for(const child of k.mag.children)if(child===k.mag.children[0]||child.userData.sideSheet)child.material=casing
 bottom.material=code==='D074'?fine:polymer
 return {...k,port:[-1.18,0,.407],tip:3.54,well:-.496,pullPoint:new T.Vector3(-1.725,-.119,.396),
  feedX:o.home.x+o.home.y*Math.tan(gripAngle),spacing:2*coltRoundRadius/Math.cos(gripAngle)}
}
function shape(points){
 const path=new T.Shape()
 path.moveTo(...points[0])
 for(const p of points.slice(1)){
  if(p.length===2)path.lineTo(...p)
  else if(p.length===4)path.quadraticCurveTo(...p)
  else path.bezierCurveTo(...p)
 }
 return path
}
function outline(parent,mat,points,depth,z=0,r=.01,hole=null){
 const path=shape(points)
 if(hole)path.holes.push(shape(hole))
 const geo=new T.ExtrudeGeometry(path,{depth,curveSegments:6,bevelEnabled:r>0,bevelSegments:2,bevelSize:r,bevelThickness:r})
 return add(parent,geo,mat,0,0,z-depth/2)
}
// Both cheeks keep the drawn profile and the original outer bevel. The
// opening through the middle is the bounding section of the separate
// insert, measured from the same finished triangles used for contact.
function fork(k,path,width,round,detail,thickness){
 const leaf=outline(part(k.trigger,'B6'),steel,detail,thickness)
 leaf.updateMatrix()
 leaf.geometry.computeBoundingBox()
 const {min,max}=leaf.geometry.boundingBox.clone().applyMatrix4(leaf.matrix)
 const depth=width/2-max.z-round
 for(const sign of [-1,1])outline(k.trigger,polymer,path,depth,sign*(width-depth)/2,round)
 // A continuous back and the two original shoulders connect the cheeks.
 // Clip in the drawing plane so no box spans the opening.
 function clip(points,axis,line,sign){
  const out=[]
  let a=points.at(-1)
  for(const b of points){
   const u=sign*(a[axis]-line),t=sign*(b[axis]-line)
   if((u<0)!==(t<0))out.push(a.clone().lerp(b,u/(u-t)))
   if(t>=0)out.push(b)
   a=b
  }
  return out
 }
 const border=shape(path).getPoints(6)
 const mid=clip(clip(border,'y',max.y,-1),'y',min.y,1)
 for(const p of [clip(border,'y',max.y,1),clip(border,'y',min.y,-1),clip(mid,'x',min.x,-1)]){
  if(p.length>2)outline(k.trigger,polymer,p.map(x=>x.toArray()),2*max.z,0,0)
 }
 k.insertSide=max.z
}
// Both visible ends belong to one pickable piece. The plain stem is only
// an exterior display shape, with no dependency on the animated cutaway.
function crossPin(parent,key,x,y,z,r){
 const pin=part(parent,key,x,y,0)
 cyl(pin,steel,0,0,0,r*.8,2*z,'z',r*.8,20)
 for(const side of [-1,1]){
  cyl(pin,oxide,0,0,z*side,r,.021,'z',r,24)
  cyl(pin,graphite,0,0,(z+.012)*side,r*.78,.013,'z',r*.78,24)
 }
 flatten(pin)
}
// Grain lives in object space, so no decal or grip overlay can be left
// behind on the workbench. The relief on the PDP slide is actual geometry.
function moulding(color,pattern){
 const mat=metal(color,.72,.12),base=mat.onBeforeCompile
 mat.onBeforeCompile=s=>{
  base(s)
  s.uniforms.grainStyle={value:pattern}
  s.vertexShader='varying vec3 shell;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n shell=position;')
  s.fragmentShader='varying vec3 shell; uniform float grainStyle;\n'+s.fragmentShader.replace('#include <color_fragment>',`
   #include <color_fragment>
   float x=shell.x-.306*shell.y+1.256;
   float y=-shell.y;
   float taper=smoothstep(1.36,1.74,y);
   float bound=grainStyle<.5||grainStyle>2.5?1.26:.637+.144*taper;
   float border=abs(x+.027*sin(5.*y))-bound;
   float mask=(1.-smoothstep(-.014,0.,border))*smoothstep(1.29,1.32,y-.29*abs(x));
   vec2 p=vec2(x+.63*shell.z,y+.07*shell.z);
   float grain=texture2D(roughnessMap,p*.235).g-.71;
   vec2 tile=fract(p*vec2(23.,31.)+vec2(.5*mod(floor(p.y*31.),2.),0.))-.5;
   float diamond=1.-smoothstep(.16,.49,abs(tile.x)+abs(tile.y));
   float emboss=grainStyle>1.5?.62*diamond-.16:grain*.36;
   diffuseColor.rgb*=1.+mask*(grain*1.21+emboss-.09);
  `)
 }
 return mat
}
const fine=moulding(0x303233,0),pebble=moulding(0x383b3d,1)
const diamond=moulding(0x2d3235,2),wrap=moulding(0x31363a,3)
function frame(k,mat,front,rear,guard,gap,width,axle){
 const o=coltOpening(),bevel=.025,skin=width-o.d-bevel
 const a=[o.end.toArray(),...front,o.front.toArray()],b=[o.rear.toArray(),...rear,o.start.toArray()]
 // Derive the port and the attachment centre from the same section.
 // The two outer skins accept the wider heads, the middle carries the stem.
 k.armAxis=new T.Vector3(axle.x,axle.y,axle.z??0)
 if(axle.stem)k.barFace=axle.x+axle.stem[0]/2
 function bore(s){
  if(axle.stem){
   const {x,y}=axle,[w,h]=s?axle.cap:axle.stem
   const dx=w/2+(s?bevel:0),dy=h/2+(s?bevel:0)
   return [[x-dx,y-dy],[x+dx,y-dy],[x+dx,y+dy],[x-dx,y+dy]]
  }
  const radius=((s<0?axle.rim:axle.r)+(s?bevel:0))/Math.cos(Math.PI/axle.n)
  return Array.from({length:axle.n},(_,i)=>{
   const t=i*2*Math.PI/axle.n
   return [axle.x+radius*Math.cos(t),axle.y+radius*Math.sin(t)]
  })
 }
 for(const s of [-1,1])outline(k.body,mat,[...a,...b],skin,s*(o.d+bevel+skin/2),bevel,bore(s))
 outline(k.body,mat,[o.top(o.w),...a,o.lower.toArray()],2*o.d,0,0,bore(0))
 outline(k.body,mat,[o.back.toArray(),...b,o.top(-o.w)],2*o.d,0,0)
 outline(k.body,mat,guard,.388,0,.016,gap)
 k.deck=box(k.body,oxide,.217,-.472,0,5.935,.038,.712,.007)
 if(k.code==='D164'){
  k.carrier=part(k.body,'E1')
  controlBands(k.carrier,oxide,shapes(COLT).socket)
  for(const strip of k.carrier.children)strip.position.add(k.trigger.position)
 }
 // Keep the face on the moving button. No duplicate trim on the frame.
 const cap=k.releaseButton
 if(k.code==='D074'){
  box(cap,polymer,0,0,.029,.294,.228,.086,.018)
  box(cap,graphite,0,0,-.026,.282,.219,.032,.012)
 }else if(k.code==='D164'){
  plate(cap,graphite,[[-.176,-.107],[.02,-.161],[.145,.064],[.069,.149],[-.124,.077]],.104,.008,.009)
 }else{
  cyl(cap,polymer,0,0,.016,.149,.113,'z',.149,28)
  cyl(cap,graphite,0,0,-.043,.133,.013,'z',.133,28)
 }
 // Exposed cap faces sit past the bevel of the side skin.
 return width+bevel
}
// Flat seats use through-holes so the small pins can be seen on their own.
function seat(g,mat,a,b,w,bottom,top,holes){
 const face=shape([[a,-w],[b,-w],[b,w],[a,w]])
 for(const x of holes){
  const cut=new T.Path()
  cut.absarc(x,0,.029,0,2*Math.PI,true)
  face.holes.push(cut)
 }
 add(g,new T.ExtrudeGeometry(face,{depth:top-bottom,curveSegments:9,bevelEnabled:false}),mat,0,bottom,0).rotation.x=-Math.PI/2
}
function sights(k,mat,start,end,y){
 const front=part(k.handle,'D1'),back=part(k.handle,'D2')
 const blade=k.code==='D181'?part(k.handle,'D3'):back
 outline(front,mat,[[end-.094,y],[end-.094,y+.113],[end+.048,y+.113],[end+.119,y]],.106,0,.008)
 if(blade===back)box(back,mat,start,y+.012,0,.265,.058,.644,.014)
 else seat(back,mat,start-.133,start+.133,.322,y,y+.041,[start-.072,start+.061])
 for(const s of [-1,1]){
  outline(blade,mat,[[start-.117,y+.053],[start-.117,y+.145],[start+.045,y+.145],[start+.121,y+.053]],.196,s*.194,.012)
 }
 if(blade!==back){
  seat(blade,mat,start-.121,start-.023,.276,y+.041,y+.064,[start-.072])
  flatten(blade)
  for(const [key,offset,base] of [['D4',.061,.041],['D5',-.072,.064]]){
   const adjust=part(k.handle,key,start+offset,y+base,0)
   cyl(adjust,graphite,0,-.021,0,.025,.042,'y',.025,18)
   if(key==='D4')applySeat(adjust.children[0].geometry,crownSeats[k.code+key])
   cyl(adjust,steel,0,.012,0,.043,.024,'y',.043,24)
   box(adjust,oxide,0,.025,0,.072,.004,.012)
  }
 }
 if(k.code!=='D164'){
  const early=k.code==='D074',pin=part(k.handle,early?'D3':'D6',end,y,0)
  const length=early?.105:.119,r=early?.032:.049
  cyl(pin,steel,0,-length/2,0,.022,length,'y',.022,16)
  cyl(pin,early?mat:graphite,0,-length-.0095,0,r,.019,'y',r,early?16:6)
 }
 flatten(front);flatten(back)
 // The existing upper faces and end fittings define each contact patch.
 applySeat(front.children[0].geometry,crownSeats[k.code+'D1'])
 applySeat(back.children[0].geometry,crownSeats[k.code+'D2'])
 // Paint is carried by its own surface, never by a detached collision body.
 cyl(front,dot,end-.099,y+.066,0,.032,.009,'x',.032,16).userData.nonSolid=true
 if(k.code==='D074'){
  for(const s of [-1,1])box(back,dot,start-.13,y+.086,s*.137,.006,.112,.034).userData.nonSolid=true
  box(back,dot,start-.135,y+.033,0,.006,.029,.307).userData.nonSolid=true
 }else{
  for(const s of [-1,1])cyl(blade,dot,start-.13,y+.093,s*.176,.039,.01,'x',.039,16).userData.nonSolid=true
 }
}
// A clipping plane must round outwards when stored in the drawing's float32
// buffer. Take the adjacent representable value only if nearest rounds in.
function outward(value,sign){
 const a=new Float32Array([value])
 if((a[0]-value)*sign<0)new Uint32Array(a.buffer)[0]+=Math.sign(value)*sign
 return a[0]
}
// Project the existing housing through this plate in its own drawing frame.
// The stroke and the vertical entrance have different projected envelopes.
 // In the latter keep the same lateral play as the two visible contact faces.
function opening(plate,sources,{reach,rock,entry,clearance},bearing){
 plate.updateWorldMatrix(true,false)
 const inv=plate.matrixWorld.clone().invert()
 plate.geometry.computeBoundingBox()
 const {min,max}=plate.geometry.boundingBox
 const floor=bearing.floor({x:0,y:0,z:0},-reach)
 const lo=min.y+Math.max(rock[0],floor),hi=max.y+rock[1]
 const edges=[],levels=new Set()
 function edge(a,b,span){
  if(a.z===b.z)return
  if(a.z>b.z)[a,b]=[b,a]
  levels.add(a.z);levels.add(b.z)
  edges.push({a,b,span,x:z=>a.x+(b.x-a.x)*(z-a.z)/(b.z-a.z)})
 }
 function project(tri,offset=0){
  for(const [y,sign] of offset?[[lo,1]]:[[lo,1],[hi,-1]]){
   const clipped=[]
   for(const [j,a] of tri.entries()){
    const b=tri[(j+1)%tri.length]
    if((a.y-y)*sign>=0)clipped.push(a)
    if((a.y-y)*(b.y-y)<0)clipped.push(a.clone().lerp(b,(y-a.y)/(b.y-a.y)))
   }
   tri=clipped
  }
  const shifted=(a,s)=>({x:a.x-offset,z:Math.fround(a.z+s*clearance.z)})
  for(const [j,a] of tri.entries()){
   const b=tri[(j+1)%tri.length]
   if(offset){
    edge(shifted(a,-1),shifted(a,1),offset)
    for(const s of [-1,1])edge(shifted(a,s),shifted(b,s),offset)
   }else edge(shifted(a,0),shifted(b,0),reach)
  }
 }
 for(const mesh of sources){
  mesh.updateWorldMatrix(true,false)
  const into=inv.clone().multiply(mesh.matrixWorld)
  const {index,attributes:{position:p}}=mesh.geometry
  for(let i=0;i<(index?.count??p.count);i+=3){
   const tri=()=>[i,i+1,i+2].map(j=>new T.Vector3().fromBufferAttribute(p,index?index.getX(j):j).applyMatrix4(into))
   project(tri())
   project(tri(),entry+clearance.x)
  }
 }
 // Each horizontal sweep spans this section. Keep both ends at every
 // change of section so an inward step in the original rim stays intact.
 const rows=[...levels].sort((a,b)=>a-b),left=[],right=[]
 function push(side,x,z){
  const p=new T.Vector2(x,z),a=side.at(-2),b=side.at(-1)
  if(b&&p.equals(b))return
  if(a&&(b.x-a.x)*(p.y-a.y)===(b.y-a.y)*(p.x-a.x))side.pop()
  side.push(p)
 }
 for(let i=1;i<rows.length;i++){
  const line=edges.filter(e=>e.a.z<=rows[i-1]&&e.b.z>=rows[i])
  for(const z of [rows[i-1],rows[i]]){
   const xs=line.map(e=>e.x(z))
   push(left,outward(Math.min(...xs),-1),z)
   push(right,outward(Math.max(...line.map((e,j)=>xs[j]+e.span)),1),z)
  }
 }
 // The individual outside arcs are convex. A new guide can introduce a
 // real step at the same depth. Never bridge it while rounding one arc.
 const outer=[]
 let begin=0
 for(const p of left){
  if(outer.at(-1)?.y===p.y)begin=outer.length
  while(outer.length>begin+1){
   const a=outer.at(-2),b=outer.at(-1)
   if((b.x-a.x)*(p.y-a.y)<(b.y-a.y)*(p.x-a.x))break
   outer.pop()
  }
  outer.push(p)
 }
 return [...right,...outer.reverse()]
}
// Replace just the planar triangles, retaining every outside bevel vertex.
// The return wall joins the two cuts in the same rendered and colliding mesh.
function cutSheet(plate,hole){
 const geo=plate.geometry,p=geo.attributes.position
 const {min,max}=geo.boundingBox
 const position=[...p.array],normal=[...geo.attributes.normal.array],uv=[...geo.attributes.uv.array]
 const index=[],caps=new Map([[min.y,[]],[max.y,[]]])
 for(let i=0;i<geo.index.count;i+=3){
  const tri=[i,i+1,i+2].map(j=>geo.index.getX(j)),y=p.getY(tri[0])
  if(caps.has(y)&&tri.every(j=>p.getY(j)===y)){
   const ring=caps.get(y)
   for(const j of tri)if(!ring.some(q=>q.x===p.getX(j)&&q.y===p.getZ(j)))ring.push(new T.Vector2(p.getX(j),p.getZ(j)))
  }else index.push(...tri)
 }
 const at=(p,y)=>new T.Vector3(p.x,y,p.y)
 function face(a,b,c){
  const n=new T.Triangle(a,b,c).getNormal(new T.Vector3())
  for(const q of [a,b,c]){
   index.push(position.length/3);position.push(...q.toArray());normal.push(...n.toArray());uv.push(q.x,q.z)
  }
 }
 for(const [y,ring] of caps){
  ring.sort((a,b)=>a.angle()-b.angle())
  const points=ring.concat(hole).map(p=>at(p,y))
  for(const [a,b,c] of T.ShapeUtils.triangulateShape(ring,[hole]))
   if(y===min.y)face(points[a],points[b],points[c])
   else face(points[c],points[b],points[a])
 }
 for(const [i,a] of hole.entries()){
  const b=hole[(i+1)%hole.length]
  face(at(a,min.y),at(b,min.y),at(b,max.y))
  face(at(a,min.y),at(b,max.y),at(a,max.y))
 }
 for(const [key,data] of Object.entries({position,normal,uv}))
  geo.setAttribute(key,new T.Float32BufferAttribute(data,key==='uv'?2:3))
 geo.setIndex(index)
}

function upper(k,mat,label,front,back,crown,width,post){
 const {handle:g,window:w}=k,y=front.at(-1).at(-1),end=front[1][0],start=front[0][0]
 const wall=width-.307-.024,z=width-.012-wall/2
 const opposite=outline(g,mat,[...front,...back],wall,-z,.012)
 stamp(g,label,.774,-.077,-width-.003,1.435,.116,-1)
 const edge=[[.145,y],[.145,.005],[.121,-.079,.033,-.079],
  [-.83,-.079],[-.949,-.079,-.949,.028],[-.949,y]]
 const sidewall=outline(g,mat,[...front,...edge,...back],wall,z,.012)
 k.mergePort=portView(g,sidewall,edge)
 // Two short crowns leave an actual opening between them in the game view.
 for(const [a,b] of [[back[0][0],-.95],[.143,front.at(-1)[0]]]){
  if(post&&a>0){
   const top=crown[1][1]+.008,bottom=crown[5][1]-.008
   seat(g,mat,a,b,.16,bottom,top,[post])
   for(const s of [-1,1]){
    const side=[[crown[3][0]*s,crown[3][1]],[crown[2][0]*s,top],[.16*s,top],
     [.16*s,bottom],[crown[5][0]*s,bottom],[crown[4][0]*s,crown[4][1]]]
    const wing=outline(g,mat,side,b-a,0,0)
    wing.rotation.y=Math.PI/2;wing.position.set(a,0,0)
   }
  }else{
   const roof=outline(g,mat,crown,b-a,0,.008)
   roof.rotation.y=Math.PI/2;roof.position.set(a,0,0)
  }
 }
 const bed=box(g,oxide,0,0,0,end-start,.091,.635,.014)
 bed.geometry.translate((end+start)/2,-.404,0)
 // These same two meshes are mounted on the editable section in classicParts.
 const rails=group(null,k.feedX)
 feedRails(rails,oxide,shapes(COLT).box)
 k.feedRails=rails.children.slice()
 k.bearing=seatPair(k,bed,[opposite,sidewall],shapes(COLT).reach,elasticSeat[k.code].window)
 cutSheet(bed,opening(bed,[k.housing,...k.feedRails],k.bearing.guide,k.bearing))
 box(g,mat,start+.098,-.046,0,.189,.73,.636,.024)
 const face=shape([[-width+.022,-.432],[width-.022,-.432],[width-.022,y],
  [width-.111,.347],[-width+.111,.347],[-width+.022,y]])
 const cut=new T.Path()
 // The moving artwork dips slightly relative to the shell during a stroke.
 cut.absarc(0,-.021,.257,0,2*Math.PI,true)
 face.holes.push(cut)
 const cap=add(g,new T.ExtrudeGeometry(face,{depth:.079,curveSegments:18,bevelSegments:2,bevelSize:.006,bevelThickness:.006}),mat,end-.079,0,0)
 cap.rotation.y=Math.PI/2
 cyl(g,oxide,end+.006,-.359,0,.077,.024)
 cyl(g,steel,end+.02,-.359,0,.056,.014)
 const side=.602/2,top=.057+.605/2,base=.057-.605/2,lip=.058
 const profile=shape([[-side+lip,base],[side-lip,base],[side,base,side,base+lip],
  [side,top-lip],[side,top,side-lip,top],[-side+lip,top],[-side,top,-side,top-lip],
  [-side,base+lip],[-side,base,-side+lip,base]])
 const hole=new T.Path()
 hole.absarc(0,0,coltRoundRadius+.038,0,2*Math.PI,true)
 profile.holes.push(hole)
 const window=add(w,new T.ExtrudeGeometry(profile,{depth:1.058,curveSegments:12,bevelEnabled:false}),steel,-.415-1.058/2)
 window.rotation.y=Math.PI/2
 muzzle(w,.019,k.tip,.227,steel)
}
function rail(g,start,count,step){
 const span=count*step
 box(g,polymer,start+span/2,-.884,0,span,.144,.624,.022)
 for(let i=0;i<count;i++){
  const x=start+step*(i+.5)
  plate(g,polymer,[[x-step*.356,-.91],[x+step*.356,-.91],[x+step*.356,-.988],[x-step*.356,-.988]],.78,0,.008)
 }
}
function finish(k){
 for(const g of [k.body,k.handle,k.trigger,k.window,k.stop])flatten(g)
 const bodyMaterial={D074:fine,D164:pebble,D181:diamond}[k.code]
 const shell=k.body.children.find(m=>m.material===bodyMaterial).geometry
 // Give E1 only the material removed from the grip shell and seat.
 if(k.carrier){
  applySeat(shell,carrierSeat)
  applySeat(k.carrier.children[0].geometry,carrierSlot)
 }
 // The elastic seat and the opening above share the same swept outline.
 applySeat(shell,elasticSeat[k.code].frame)
 k.portView=k.mergePort()
 delete k.mergePort
 return k
}

// D074 — continuous stippling, straight front edge and an unbroken lower nose.
export function glock17(){
 const k=model('D074','A1','A2','A3','B1','B3','C1'),{body:g,handle:s}=k
 const post=3.155,axle={x:.322,y:-.704,stem:[.114,.128],cap:[.169,.176]}
 k.moreParts={
  A3:'枪管',A4:'套筒后盖',A5:'扳机横销',A6:'框架后销',
  B1:'套筒止动片',B3:'弹匣壳体',B4:'扳机',B5:'分解卡板',B6:'扳机保险片',D3:'准星固定销'
 }
 const surface=frame(k,fine,
  [[3.34,-.497],[3.34,-.819],[3.281,-.883],[1.173,-.883],[1.031,-.927],
   [-.323,-.939],[-.494,-1.018,-.682,-1.506],[-.847,-1.889],[-1.464,-3.562]],
  [[-3.357,-3.404],[-3.315,-3.069,-3.051,-2.459],[-2.376,-1.188,-2.569,-1.017,-2.884,-.911],
   [-3.027,-.862,-3.04,-.746],[-3.034,-.605],[-2.891,-.567]],
  [[-.514,-.899],[1.174,-.889],[1.042,-.963,.995,-1.181],[.97,-1.772],
   [1.059,-1.951],[.969,-1.969],[.779,-1.873],[-.695,-1.873],[-.991,-1.91,-1.109,-2.322]],
  [[-.32,-.965],[.563,-.965],[.852,-.965,.86,-1.218],[.852,-1.573],
   [.835,-1.74,.61,-1.74],[-.387,-1.74],[-.638,-1.71,-.59,-1.387],[-.493,-1.024,-.32,-.965]],.413,axle)
 upper(k,graphite,'G17    AUSTRIA',
  [[-2.842,-.441],[3.432,-.441],[3.432,.253],[3.403,.295]],
  [[-2.817,.295],[-2.842,.259]],
  [[-.375,.286],[-.304,.379],[.304,.379],[.375,.286],[.307,.256],[.277,.289],[-.277,.289],[-.307,.256]],.392,post)
 const back=part(s,'A4')
 box(back,polymer,-2.8655,-.042,0,.054,.68,.591,.024)
 for(let i=0;i<13;i++)box(back,oxide,-2.896,-.327+i*.045,0,.007,.018,.51)
 flatten(back)
 crossPin(g,'A5',-.23,-.778,surface-.004,.068)
 k.triggerPivot=new T.Vector3(-.23,-.778,0)
 crossPin(g,'A6',-2.423,-.749,surface-.004,.048)
 const catchBar=part(g,'B5')
 box(catchBar,steel,axle.x,axle.y,0,...axle.stem,.826,.008)
 for(const sign of [-1,1]){
  for(let i=0;i<7;i++){
   const x=-2.389+.122*i
   box(s,oxide,x,-.074,sign*.394,.065,.706,.011)
   box(s,edge,x+.031,-.074,sign*.401,.009,.699,.005)
  }
  box(catchBar,polymer,axle.x,axle.y,sign*.417,...axle.cap,.061,.018)
  for(let i=0;i<4;i++)box(catchBar,oxide,.322,-.748+i*.031,sign*.448,.129,.012,.016)
 }
 flatten(catchBar)
 outline(k.stop,steel,[[-1.477,-.082],[-1.178,-.082],[-1.076,.018],[-.762,.019],
  [-.729,.089],[-1.262,.089],[-1.372,.035],[-1.477,.035]],.061,-.033,.012)
 for(let i=0;i<4;i++)box(k.stop,oxide,-1.345,-.063+.032*i,-.079,.235,.017,.035)
 fork(k,[[-.174,.044],[.131,.044],[.207,-.421,.435,-.638,.55,-.708],
  [.467,-.741],[.173,-.651,-.101,-.337,-.174,.044]],.254,.014,
  [[.112,-.093],[.221,-.378,.427,-.649],[.54,-.67],[.263,-.119]],.045)
 sights(k,polymer,-2.416,post,.386)
 return finish(k)
}

// D164 — round-shouldered full-length slide and a flared grip shell.
export function p320(){
 const k=model('D164','A3','A1','A2','B3','B1','C1'),{body:g,handle:s}=k
 const axle={x:.027,y:-.738,z:.003,r:.093,rim:.151,n:28}
 k.moreParts={
  A1:'套筒',A2:'枪管',A4:'套筒后盖',B1:'弹匣壳体',B2:'弹匣释放钮',
  B3:'双侧套筒止动杆',B4:'扳机',B5:'分解杆',B6:'弹匣扣止块'
 }
 const surface=frame(k,pebble,
  [[3.185,-.497],[3.137,-.716],[3.018,-.888],[1.497,-.888],[1.254,-.962],
   [-.277,-.962],[-.482,-.981,-.696,-1.482],[-.97,-2.011,-.937,-2.163],
   [-1.264,-3.287],[-1.31,-3.411,-1.417,-3.455],[-1.438,-3.594]],
  [[-3.312,-3.405],[-3.304,-3.126,-3.118,-2.963,-3.128,-2.627],
   [-3.133,-2.335,-2.858,-1.915,-2.642,-1.604],[-2.434,-1.234,-2.468,-1.079,-2.858,-.976],
   [-3.19,-.898,-3.328,-.621],[-3.342,-.573,-3.233,-.557],[-2.992,-.612,-2.821,-.565]],
  [[-.628,-.922],[1.493,-.901],[1.351,-.948,1.276,-1.121,1.237,-1.473],
   [1.218,-1.738,1.071,-1.917,.762,-1.942],[-.567,-1.913],[-.847,-1.966,-1.011,-2.315]],
  [[-.215,-1.018],[.701,-1.018],[1.086,-1.018,1.098,-1.234,1.067,-1.53],
   [1.044,-1.745,.936,-1.783,.639,-1.795],[-.349,-1.783],[-.646,-1.773,-.61,-1.444],
   [-.476,-1.018,-.215,-1.018]],.42,axle)
 rail(g,1.415,5,.323)
 upper(k,slate,'SIG SAUER   P320',
  [[-2.972,-.441],[3.474,-.441],[3.474,.116],[3.47,.211,3.398,.245]],
  [[-2.916,.245],[-2.979,.182,-2.987,.02],[-2.987,-.383]],
  [[-.397,.235],[-.357,.363,-.241,.417,-.148,.43],[.148,.43],
   [.241,.417,.357,.363,.397,.235],[.292,.228],[.253,.321,.162,.332],[-.162,.332],
   [-.253,.321,-.292,.228]],.421)
 const back=part(s,'A4'),leverArm=part(g,'B5'),cap=part(g,'B6')
 box(back,graphite,-2.992,-.048,0,.047,.637,.51,.02)
 plate(cap,graphite,[[-.812,-1.265],[-.619,-1.321],[-.504,-1.112],[-.572,-1.038],[-.762,-1.099]],.031,surface-.007,.006)
 // Retain the complete exposed trim. Its back follows the actual grip bevel.
 flatten(cap)
 applySeat(cap.children[0].geometry,trimSeat)
 // Each two-sided control is one display piece even away from its frame.
 box(k.stop,steel,-.699,.025,.414,.063,.089,.825,.009)
 for(const sign of [-1,1]){
  const z=.423*sign
  // Thin recessed-looking cuts at either end, with a polished trailing lip.
  for(const [start,n] of [[-2.718,9],[2.143,6]])for(let i=0;i<n;i++){
   const x=start+i*.137
   box(s,oxide,x,-.099,z,.071,.617,.012).rotation.z=-.293
   box(s,edge,x+.034,-.099,z+.007*sign,.009,.604,.006).rotation.z=-.293
  }
  box(s,oxide,.222,-.388,z,4.955,.018,.009)
  box(s,edge,.222,-.374,z+.004*sign,4.951,.006,.006)
  outline(g,polymer,[[.483,-.626],[1.437,-.626],[1.853,-.793],[.844,-.793]],.026,z,.009)
  outline(g,polymer,[[-2.376,-1.035],[-1.325,-.957],[-1.083,-.988,-.987,-1.29],
   [-1.107,-1.211,-1.509,-1.194],[-2.004,-1.244,-2.376,-1.035]],.019,z,.008)
  cyl(g,polymer,-2.333,-3.057,z,.204,.025,'z',.204,36)
  cyl(g,pebble,-2.333,-3.057,z+.014*sign,.176,.014,'z',.176,36)
  stamp(g,'SIG',-2.333,-3.057,z+.024*sign,.262,.117,sign)
  const lever=sign<0?-.036:.864
  box(k.stop,steel,-.906,.025,.414+.411*sign,.451,.089,.052,.009)
  outline(k.stop,steel,[[-1.495,-.091],[-1.125,-.091],[-1.06,-.045],[-1.035,.066],
   [-1.278,.099],[-1.461,.024]],.049,lever,.012)
  for(let i=0;i<4;i++)box(k.stop,oxide,-1.286,-.073+i*.037,lever+.039*sign,.336,.014,.027)
 }
 cyl(leverArm,oxide,axle.x,axle.y,-.435,axle.rim,.049,'z',axle.rim,32)
 const bevel=.021,outer=.48+.067/2+bevel
 outline(leverArm,steel,[[.12,-.827],[-.227,-.83],[-.501,-.748],[-.421,-.598],[.052,-.601],[.141,-.669]],
  outer-surface-2*bevel,-(outer+surface)/2,bevel)
 for(let i=0;i<6;i++)box(leverArm,oxide,-.418+i*.059,-.72,-.512,.023,.115,.052).rotation.z=-.236
 flatten(leverArm)
 k.armShaft=cyl(leverArm,steel,axle.x,axle.y,axle.z,axle.r,.862,'z',axle.r,axle.n)
 outline(k.trigger,steel,[[-.044,.053],[.315,.053],[.147,-.192,.154,-.516,.452,-.748],
  [.359,-.767],[.034,-.669,-.121,-.393,-.044,.053]],.247,0,.023)
 sights(k,oxide,-2.568,3.063,.437)
 return finish(k)
}

// D181 — broad removable backstrap and lid. The two banks of sloped ribs
// stay with A1, including when the complete slide is resting on its side.
export function pdp(){
 const k=model('D181','A4','A1','A2','B3','B1','C2'),{body:g,handle:s}=k
 const post=3.118,axle={x:.14,y:-.721,stem:[.113,.168],cap:[.183,.231]}
 k.moreParts={
  A2:'枪管',A3:'瞄具接口盖板',A5:'套筒后盖',A6:'盖板左螺钉',A7:'盖板右螺钉',
  A8:'框架前销',A9:'框架后销',B1:'弹匣壳体',B2:'弹匣释放钮',B3:'双侧套筒止动杆',
  B4:'扳机',B5:'分解卡板',B6:'扳机保险片',C3:'握背横销',
  D2:'照门座',D3:'照门片',D4:'照门前调节螺钉',D5:'照门后调节螺钉',D6:'准星固定螺钉'
 }
 const seam=[[-3.122,-3.369],[-2.797,-2.264],[-2.393,-1.156]]
 const surface=frame(k,diamond,
  [[3.341,-.497],[3.228,-.824],[2.987,-.906],[1.287,-.906],[1.075,-.968],
   [-.369,-.941],[-.584,-1.118,-.739,-1.562],[-.88,-1.812,-.851,-2.077,-.979,-2.242],
   [-1.068,-2.414,-1.028,-2.639,-1.149,-2.752],[-1.265,-2.944,-1.251,-3.161,-1.393,-3.362],
   [-1.422,-3.453],[-1.378,-3.571]],
  [[-3.257,-3.383],...seam,[-2.423,-1.045,-2.782,-.984],[-3.144,-.888,-3.225,-.669],
   [-3.175,-.617],[-2.902,-.607]],
  [[-.501,-.907],[1.42,-.902],[1.292,-1.055,1.186,-1.408],[1.223,-1.831],[1.125,-1.882],
   [.897,-1.823],[-.609,-1.876],[-.796,-1.9,-.929,-2.103]],
  [[-.289,-1.018],[.895,-1.018],[1.086,-1.018,1.063,-1.303],[1.037,-1.667],
   [.928,-1.702],[-.354,-1.726],[-.609,-1.696,-.549,-1.351],[-.491,-1.083,-.289,-1.018]],.434,axle)
 const back=part(g,'C1'),lid=part(s,'A3')
 outline(back,wrap,[...seam,[-2.621,-1.251,-2.695,-1.504],[-2.848,-1.775,-3.309,-2.074,-3.331,-2.667],
  [-3.343,-3.051,-3.228,-3.318],[-3.22,-3.354]],.754,0,.044)
 rail(g,1.228,5,.385)
 upper(k,carbon,'WALTHER    PDP',
  [[-2.772,-.441],[3.448,-.441],[3.448,.112],[3.41,.198],[3.375,.234]],
  [[-2.721,.234],[-2.772,.108]],
  [[-.428,.221],[-.321,.419],[.321,.419],[.428,.221],[.32,.202],[.24,.315],[-.24,.315],[-.32,.202]],.451,post)
 const cover=shape([[-2.247,-.311],[-1.056,-.311],[-1.043,-.286],[-1.043,.286],
  [-1.056,.311],[-2.247,.311],[-2.256,.292],[-2.256,-.292]])
 box(part(s,'A5'),polymer,-2.7915,-.043,0,.046,.618,.541,.02)
 crossPin(g,'A8',-.199,-.796,surface-.004,.078)
 k.triggerPivot=new T.Vector3(-.199,-.796,0)
 crossPin(g,'A9',-2.255,-.79,surface-.004,.046)
 crossPin(g,'C3',-3.166,-3.234,.419,.044)
 const catchBar=part(g,'B5')
 box(catchBar,steel,axle.x,axle.y,0,...axle.stem,.887,.012)
 cyl(k.stop,steel,-.684,.066,.414,.043,.928,'z',.043,24)
 for(const sign of [-1,1]){
  const hole=new T.Path()
  hole.absarc(-1.999,-.177*sign,.044,0,2*Math.PI,true)
  cover.holes.push(hole)
  const screw=part(s,sign<0?'A6':'A7',-1.999,.476,.177*sign)
  cyl(screw,oxide,0,-.035,0,.034,.067,'y',.034,16)
  cyl(screw,oxide,0,0,0,.071,.016,'y',.071,24)
  cyl(screw,steel,0,.009,0,.05,.009,'y',.05,16)
  cyl(screw,oxide,0,.014,0,.024,.005,'y',.024,6)
  flatten(screw)
  const z=sign*.449
  for(const [start,n] of [[-2.445,6],[1.943,5]])for(let i=0;i<n;i++){
   const x=start+i*.245
   plate(s,graphite,[[x-.177,-.372],[x-.06,-.372],[x+.183,.211],[x+.056,.211]],.078,z,.017)
  }
  plate(s,steel,[[-1.124,-.401],[1.542,-.401],[1.575,-.324],[-1.089,-.324]],.027,z,.006)
  outline(g,polymer,[[.298,-.682],[1.747,-.596],[1.213,-.863],[.549,-.891]],.023,sign*.437,.014)
  box(catchBar,polymer,axle.x,axle.y,z,...axle.cap,.036,.017)
  for(let i=0;i<4;i++)box(catchBar,oxide,.14,-.774+i*.036,z+.019*sign,.147,.014,.019)
  const lever=sign<0?-.051:.879
  outline(k.stop,steel,[[-1.733,-.158],[-1.251,-.158],[-1.012,-.05],[-.711,-.016],[-.611,.093],
   [-.716,.117],[-1.133,.101],[-1.377,-.011],[-1.741,-.017]],.052,lever,.016)
  for(let i=0;i<4;i++)box(k.stop,oxide,-1.498,-.135+i*.031,lever+.052*sign,.438,.015,.047)
 }
 const lidMesh=add(lid,new T.ExtrudeGeometry(cover,{depth:.04,curveSegments:10,bevelSize:.006,bevelThickness:.006,bevelSegments:2}),graphite,0,.431,0)
 lidMesh.rotation.x=-Math.PI/2
 fork(k,[[-.095,.033],[.284,.033],[.245,-.266,.333,-.523,.451,-.655],
  [.296,-.668],[.049,-.563,-.047,-.297,-.095,.033]],.262,.018,
  [[.201,-.094],[.278,-.443,.418,-.606],[.466,-.593],[.356,-.091]],.051)
 sights(k,oxide,-2.509,post,.426)
 flatten(back);flatten(lid);flatten(catchBar)
 return finish(k)
}
