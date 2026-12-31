import * as T from 'three'
import {common,group,add,metal,cyl,lathe,plate,tube,box,rivet,muzzle,stamp,flatten,magBody} from './models.mjs'
import {portView} from './port-view.mjs'
import {shellSeat} from './shell-seat.mjs'
import {applySeat} from './contact-surfaces.mjs'
import {bearingFaces} from './bearing-faces.mjs'
import {relief as stripFaces,planes} from './side-relief.mjs'
import {KAR,COLT,gripAngle} from './catalog.mjs'
import {coltRoundRadius,coltOpening,shapes,roundParts} from './dimensions.mjs'
import {seatLower,seatLiner} from './c1-seat.mjs'
import {seatUpper} from './c2-seat.mjs'
import {padProfile,chamberProfile} from './classic-section.mjs'

export {stock,contour,bead,benchGroup,blued,walnut}
const PI=Math.PI,V=T.Vector3
// Object-space variation keeps wear and grain attached to the moving artwork.
const noiseGLSL=`
 float patinaHash(vec2 a){
  vec3 p=fract(a.xyx*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
 }
 float patina(vec2 p){
  vec2 a=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(patinaHash(a),patinaHash(a+vec2(1.,0.)),f.x),
    mix(patinaHash(a+vec2(0.,1.)),patinaHash(a+1.),f.x),f.y)-.5;
 }
`
function blued(color,roughness){
 const mat=metal(color,roughness,.72),base=mat.onBeforeCompile
 mat.onBeforeCompile=s=>{
  base(s)
  s.fragmentShader=noiseGLSL+s.fragmentShader.replace('#include <color_fragment>',`
   #include <color_fragment>
   vec2 p=vRoughnessMapUv;
   float mottling=patina(4.*p)+.6*patina(14.*p)+.36*patina(45.*p);
   float brushing=texture2D(roughnessMap,p*vec2(.055,.722)).g-.71;
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.22,.202,.174),.043+.036*mottling);
   diffuseColor.rgb*=1.+.124*mottling+.61*brushing;
  `).replace('#include <roughnessmap_fragment>',`
   #include <roughnessmap_fragment>
   roughnessFactor=.48*roughness+.54*roughnessFactor+.045*mottling+.08*brushing;
  `)
 }
 return mat
}
const oxide=blued(0x2e3438,.58),blue=blued(0x414b54,.52),machined=blued(0x656c70,.45),steel=blued(0x888986,.43)
const dark=blued(0x1c1d1c,.63),caseBlue=blued(0x51585d,.51)
const black=new T.MeshBasicMaterial({color:0x0c0b0a})
function walnut(grip=false){
 const mat=metal(grip?0x57321f:0x4b2a18,.73,.04),base=mat.onBeforeCompile
 mat.customProgramCacheKey=()=>grip?'diamond-check':'walnut'
 mat.onBeforeCompile=s=>{
  base(s)
  s.vertexShader='varying vec3 timber;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n timber=position;')
  s.fragmentShader=noiseGLSL+'varying vec3 timber;\n'+s.fragmentShader.replace('#include <color_fragment>',`
   #include <color_fragment>
   vec2 grain=${grip?'mat2(.34,-.94,.94,.34)*(timber.xy-vec2(-2.026,-2.242))':'vec2(timber.x,timber.y+timber.z*.49)'};
   float swirl=patina(grain*vec2(1.2,3.2))+.38*patina(grain*vec2(2.8,6.2));
   float curl=sin(grain.x*2.3+grain.y*4.)*.031+.044*swirl;
   vec2 cut=grain+vec2(0.,curl);
   float ribbon=patina(cut*vec2(.92,19.))+.7*patina(cut*vec2(2.1,56.))+.5*patina(cut*vec2(4.,148.));
   float pores=texture2D(roughnessMap,cut*vec2(.073,.98)).g-.71;
   float ring=pow(.5+.5*sin(cut.y*161.+patina(cut*vec2(2.,36.))*1.62),4.);
   diffuseColor.rgb*=.97+.38*ribbon+.21*swirl-.156*ring+.8*pores;
   diffuseColor.r*=1.+.123*swirl;
   ${grip?`
    vec2 q=vec2(-grain.y,grain.x);
    float edge=abs(q.x)/.24+abs(abs(q.y)-.842)/.445;
    float mask=smoothstep(.99,1.04,edge)*smoothstep(.406,.48,abs(timber.z));
    vec2 cell=vec2(q.x+q.y*.79,q.x-q.y*.79)*13.;
    float fade=1.-smoothstep(.27,.9,max(fwidth(cell.x),fwidth(cell.y)));
    vec2 d=abs(fract(cell)-.5);
    float check=(1.-2.*max(d.x,d.y));
    float relief=mask*fade*check;
    diffuseColor.rgb*=mix(1.32,.58+1.15*(relief-.333*fade),mask);
    diffuseColor.rgb*=.68+.32*smoothstep(.0,.053,abs(edge-1.));
   `:''}
  `)
  if(grip)s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_maps>',`
   #include <normal_fragment_maps>
   vec2 slope=vec2(dFdx(relief),dFdy(relief))/max(vec2(.002),vec2(length(dFdx(vViewPosition)),length(dFdy(vViewPosition))));
   normal=perturbNormalArb(-vViewPosition,normal,.005*slope,faceDirection);
  `)
 }
 return mat
}
// A round or oblong opening in a curved piece of wood. Its two rims
// follow the loft, so the pick ray and the displayed hole stay together.
function aperture(x,y,r,span=0,tilt=0){
 const center=new T.Vector2(x,y),ring=[]
 for(const sign of [1,-1])for(let j=0;j<(span?13:12);j++){
  const a=j*PI/12
  const p=new T.Vector2(sign*r*Math.cos(a),sign*(span+r*Math.sin(a)))
  ring.push(p.rotateAround(new T.Vector2(),tilt).add(center))
 }
 return ring
}
// Hand-drawn cross sections run along the silhouette. No real-world scale.
function stock(g,m,profiles,power=.72,wall=0,holes=[]){
 const pts=[],uv=[],idx=[],n=24
 const soft=x=>Math.sign(x)*Math.pow(Math.abs(x),power)
 if(wall){
  // A cuff has a return surface and two open ends, even off the stock.
  const inner=([x,top,bottom,r])=>[x,top-wall,bottom+wall,r-wall]
  profiles=[...profiles,inner(profiles.at(-1)),inner(profiles[0]),profiles[0]]
 }
 const patches=holes.map(ring=>{
  const {min,max}=new T.Box2().setFromPoints(ring)
  return {ring,lo:profiles.findIndex(p=>p[0]>=min.x)-1,hi:profiles.findIndex(p=>p[0]>max.x)}
 })
 for(const [i,[x,top,bottom,r]] of profiles.entries()){
  for(let j=0;j<n;j++){
   const a=j/n*PI*2,y=(top+bottom)/2+(top-bottom)/2*soft(Math.cos(a)),z=r*soft(Math.sin(a))
   pts.push(x,y,z);uv.push(x,y+z*.5)
   const k=i*n+j,b=i*n+(j+1)%n
   const cut=j%12>=4&&j%12<8&&patches.some(p=>i>p.lo&&i<=p.hi)
   if(i&&!cut)idx.push(k-n,b-n,k,k,b-n,b)
  }
 }
 // Replace only the central patch under each opening. Keep the original
 // perimeter vertices, end caps and all the edge highlights of the stock.
 for(const {ring,lo,hi} of patches){
  const at=(i,j)=>i*n+j
  const rim=pts.length/3,count=ring.length
  for(const side of [1,-1]){
   const j=side===1?4:16,outer=[]
   for(let i=lo;i<hi;i++)outer.push(at(i,j))
   for(let a=j;a<j+4;a++)outer.push(at(hi,a))
   for(let i=hi;i>lo;i--)outer.push(at(i,j+4))
   for(let a=j+4;a>j;a--)outer.push(at(lo,a))
   if(side===1)outer.reverse()
   const offset=pts.length/3
   for(const {x,y} of ring){
    const i=profiles.findIndex(p=>p[0]>=x),a=profiles[i-1],b=profiles[i]
    const lerp=k=>T.MathUtils.lerp(a[k],b[k],(x-a[0])/(b[0]-a[0]))
    const v=(2*y-lerp(1)-lerp(2))/(lerp(1)-lerp(2))
    const z=side*lerp(3)*Math.pow(1-Math.pow(Math.abs(v),2/power),power/2)
    pts.push(x,y,z);uv.push(x,y+z*.5)
   }
   // Fan each short boundary edge towards the near side of the rim. A
   // diagonal spanning the curved face would leave a visible flat crease.
   const nearest=outer.map((a,i)=>{
    const b=outer[(i+1)%outer.length]
    const mid=new T.Vector2((pts[a*3]+pts[b*3])*.5,(pts[a*3+1]+pts[b*3+1])*.5)
    return ring.reduce((best,v,j)=>v.distanceToSquared(mid)<ring[best].distanceToSquared(mid)?j:best,0)
   })
   const begin=idx.length
   let folded=false
   function face(a,b,c){
    const x=pts[3*a],y=pts[3*a+1]
    if((pts[3*b]-x)*(pts[3*c+1]-y)<(pts[3*c]-x)*(pts[3*b+1]-y))folded=true
    if(side===1)idx.push(a,b,c)
    else idx.push(c,b,a)
   }
   for(let i=0;i<outer.length;i++){
    const next=(i+1)%outer.length,b=outer[next]
    face(outer[i],b,offset+nearest[i])
    for(let j=nearest[i];j!==nearest[next];j=(j+1)%count)face(b,offset+(j+1)%count,offset+j)
   }
   // A nearest-rim fan can fold across a narrow boundary. Triangulate
   // that patch in the drawing plane, retaining every original vertex.
   if(folded){
    idx.length=begin
    const corners=outer.map(i=>new T.Vector2(pts[3*i],pts[3*i+1]))
    const parts=T.ShapeUtils.triangulateShape(corners,[ring.slice()])
    const vertex=i=>i<outer.length?outer[i]:offset+i-outer.length
    for(const [a,b,c] of parts){
     if(side===1)idx.push(vertex(a),vertex(b),vertex(c))
     else idx.push(vertex(c),vertex(b),vertex(a))
    }
   }
  }
  // Keep the dark rim normals separate from the polished wood surface.
  const start=pts.length/3
  pts.push(...pts.slice(rim*3));uv.push(...uv.slice(rim*2))
  for(let j=0;j<count;j++){
   const a=start+j,b=start+(j+1)%count
   idx.push(a,b,b+count,a,b+count,a+count)
  }
 }
 const end=(profiles.length-1)*n
 if(!wall)for(let j=1;j<n-1;j++)idx.push(0,j+1,j,end,end+j,end+j+1)
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(pts,3))
 geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
 geo.setIndex(idx);geo.computeVertexNormals()
 return add(g,geo,m)
}
function bead(g,m,x,y,z,r){
 return add(g,new T.SphereGeometry(r,24,16),m,x,y,z)
}
// Curved outlines for the guard, frame and other stamped silhouettes.
function outline(points){
 const shape=new T.Shape()
 shape.moveTo(...points[0])
 for(const p of points.slice(1)){
  if(p.length===2)shape.lineTo(...p)
  else if(p.length===4)shape.quadraticCurveTo(...p)
  else shape.bezierCurveTo(...p)
 }
 return shape
}
function contour(g,m,outer,d,z=0,r=.014,inner=null){
 const shape=outer instanceof T.Shape?outer:outline(outer)
 if(inner)shape.holes.push(outline(inner))
 const geo=new T.ExtrudeGeometry(shape,{depth:d,curveSegments:8,bevelEnabled:r>0,bevelSegments:2,bevelSize:r,bevelThickness:r})
 return add(g,geo,m,0,0,z-d/2)
}
function guard(g,m,outer,inner,d){
 return contour(g,m,outer,d,0,.009,inner)
}
function engraving(g,label,x,y,z,w,h){
 const decal=stamp(g,label,x,y,z,w,h,Math.sign(z))
 const canvas=decal.material.map.image
 canvas.height=72
 canvas.width=Math.round(canvas.height*w/h)
 const pen=canvas.getContext('2d')
 pen.font='bold 64px Georgia, serif'
 pen.textAlign='center';pen.textBaseline='middle'
 pen.letterSpacing='6px'
 pen.fillStyle='#a5a299';pen.fillText(label,canvas.width/2,42,canvas.width-12)
 pen.fillStyle='#0f1214';pen.fillText(label,canvas.width/2,37,canvas.width-12)
 decal.material.map.needsUpdate=true
}
// Keep the original object-space grain and actor pivots. Only merge meshes
// within a single removable part so an adjacent part can leave independently.
function benchGroup(parent,id){
 const part=group(parent)
 part.userData.bench=id
 return part
}
function leatherSling(parent,loop){
 const band=benchGroup(parent,'C4'),leather=metal(0x603a22,.83,.04)
 const buckle=benchGroup(parent,'C8'),keeper=benchGroup(parent,'C9')
 // The end of the strap meets the drawn wire. Take its tangent from the
 // two bends and its support plane from the actual faces at strap depth.
 const {index,attributes:{position},parameters:{path}}=loop.geometry
 const [,a,,b]=path.points,slope=(b.x-a.x)/(a.y-b.y)
 const half=.055/2,tabZ=-.232,bevel=.005,angle=-.16
 const w=.058/2,h=.136/2,center=new T.Vector2(2.71,-.177),zero=new T.Vector2()
 const project=p=>p.x+p.y*slope
 function clip(vertices,distance){
  const out=[]
  for(const [i,u] of vertices.entries()){
   const v=vertices[(i+1)%vertices.length],a=distance(u),b=distance(v)
   if(a<=0)out.push(u)
   if(a*b<0)out.push(u.clone().lerp(v,a/(a-b)))
  }
  return out
 }
 let plane=Infinity,tip=Infinity
 const local=p=>new T.Vector2(p.x,p.y).sub(center).rotateAround(zero,-angle)
 for(let i=0;i<index.count;i+=3){
  const tri=[i,i+1,i+2].map(j=>new V().fromBufferAttribute(position,index.getX(j)))
  let face=clip(tri,p=>p.z-tabZ-half)
  for(const p of face)plane=Math.min(plane,project(p))
  for(const s of [-1,1]){
   face=clip(face,p=>s*local(p).x-w)
   face=clip(face,p=>s*local(p).y-h)
  }
  for(const p of face)tip=Math.min(tip,project(p))
 }
 const edge=outline([[-3.607,-.458],[-3.24,-.971,-2.61,-1.134,-1.685,-1.145],
  [-.429,-1.163,1.657,-.786,2.706,-.096],[2.757,-.22],
  [1.671,-.935,-.405,-1.306,-1.685,-1.29],[-2.626,-1.283,-3.332,-1.072,-3.651,-.575]])
 const rim=clip(edge.getPoints(8),p=>project(p)-plane+bevel*Math.hypot(1,slope))
 contour(band,leather,new T.Shape(rim),.025,-.24,bevel)
 box(band,leather,-3.576,-.556,-.004,.048,.178,.452,.007).rotation.z=-.093
 // The wrapped metal centre and its button stay with the sewn keeper.
 const stockSide=.192,keeperFace=.189+.031/2+.009
 contour(keeper,leather,[[-3.878,-.467],[-3.863,-.426,-3.822,-.409],[-3.513,-.438],
  [-3.455,-.458,-3.481,-.551],[-3.534,-.669],[-3.857,-.637],[-3.897,-.584,-3.878,-.467]],
  keeperFace-stockSide-2*.009,(stockSide+keeperFace)/2,.009)
 box(keeper,leather,-3.746,-.534,.219,.065,.231,.044,.008).rotation.z=-.093
 cyl(keeper,caseBlue,-3.576,-.556,.229,.045,.029,'z',.037,24)
 const corners=[[-w,-h],[w,-h],[w,h],[-w,h]].map(([x,y])=>new T.Vector2(x,y).rotateAround(zero,angle).add(center))
 contour(band,leather,new T.Shape(clip(corners,p=>project(p)-tip)),2*half,tabZ,0)
 for(const x of [-2.78,-2.69])box(buckle,caseBlue,x,-1.058+(x+2.78)*-.32,-.24,.025,.192,.055).rotation.z=-.32
 for(const s of [-1,1])box(buckle,caseBlue,-2.735+s*.029,-1.072+s*.085,-.24,.108,.019,.055).rotation.z=-.32
 flatten(band);flatten(buckle);flatten(keeper)
}
// The prop keeps its old outline and tray. The shoulders and catch use
// only the overlap, wall thickness and clearance already present here.
// A6 is a separate six-axis object, supported by contact on B4.
function floorPlate(k,guard,oxide,blue,steel){
 const a=k.mag.position,frame=k.body,plate=benchGroup(frame,'A6')
 const w=1.089,h=.043,d=.317,cx=a.x+.018,cy=a.y-.028
 const spans=.87,side=.02,rail=.138+side/2,top=cy+h/2,low=cy-h/2
 const gap=a.y-top,end=cx-w/2,far=cx+w/2,half=.1185+.018/2
 const back=a.x-spans/2,front=a.x+spans/2
 const x=(end+back)/2,r=side,air=r+gap
 // A drilled face is still one rendered and collision surface.
 function bored(group,mat,left,right,bottom,height,depth){
  const s=new T.Shape()
  s.moveTo(left,-depth);s.lineTo(right,-depth);s.lineTo(right,depth);s.lineTo(left,depth);s.closePath()
  const rim=new T.Path()
  rim.absarc(x,0,air,0,Math.PI*2,true);s.holes.push(rim)
  const obj=add(group,new T.ExtrudeGeometry(s,{depth:height,bevelEnabled:false,curveSegments:12}),mat,0,bottom,0)
  obj.rotation.x=-Math.PI/2
 }
 const bottom=benchGroup(frame,'B4')
 const baseHeight=.044,outer=d/2,margin=half-gap
 const upper=box(guard,oxide,(-2.4325+end)/2,a.y+baseHeight/2,0,end+2.4325,baseHeight,2*rail,.014)
 openSeat(upper,k.padOpening)
 bored(bottom,oxide,end,back,a.y,baseHeight,rail)
 box(guard,oxide,-.32475,a.y+baseHeight/2,0,.3065,baseHeight,2*rail,.014)
 bored(plate,blue,end,back,low,h,margin)
 box(plate,blue,(back+front)/2,cy,0,spans,h,d,.019)
 // Preserve the existing front screw's recess and the end radius.
 box(plate,blue,(front+far-gap)/2,cy,0,far-front-gap,h,2*margin,.019)
 for(const sign of [-1,1]){
  box(guard,oxide,a.x,a.y+baseHeight/2,sign*(rail-side/2),spans,baseHeight,side,.004)
  for(const at of [x,(front+far)/2]){
   const tip=rail-2*gap
   box(plate,blue,at,top-side/2,sign*(margin+tip)/2,side,side,tip-margin)
   box(bottom,oxide,at,low+(h-side)/2,sign*(outer+half)/2,side,h-side,outer-half)
   box(bottom,oxide,at,(top-side+a.y)/2,sign*(outer+tip+gap)/2,side,side+gap,outer-tip-gap)
  }
 }
 const pin=benchGroup(frame,'B14'),height=gap+side/2
 cyl(pin,steel,x,a.y-height/2,0,r,height,'y',r,24)
 k.plateCatch={anchor:new V(x,a.y,0),axis:new V(0,1,0),gap,radius:r,travel:side,span:baseHeight-side,lift:0}
}

export function kar98k(){
 const k=common(),{body:g,mag,root,handle,trigger}=k
 const wood=walnut()
 root.name='Kar98k'
 // The stock disc, hood and sling follow the wartime museum examples.
 // Individual unit inventory plates and replacement markings are omitted.
 k.moreParts={
  A2:'枪管',A5:'固定弹仓体',A6:'弹仓底板',A7:'枪箍簧片',A8:'刺刀座',A9:'枪托横栓',
  A10:'枪栓止动片',A11:'止动片轴螺钉',A12:'横栓圆螺母',
  B1:'枪栓体与球柄',B4:'扳机护圈与底框',B5:'枪栓尾套',B6:'翼形保险片',B7:'抽壳钩外片',
  B8:'抽壳钩套环',B9:'枪栓尾部待击件',B10:'底框前螺钉',B11:'底框后螺钉',
  B12:'前防松螺钉',B13:'后防松螺钉',B14:'底板卡扣',
  C5:'枪托钢制圆盘',C6:'托底板上螺钉',C7:'托底板下螺钉',C8:'背带调节扣',C9:'背带尾挡片',
  D1:'准星片',D2:'表尺板',D3:'准星座',D4:'准星护罩',D5:'表尺座',D6:'表尺游标',D7:'表尺轴销',D8:'通条'
 }
 k.basePlate='A6'
 g.userData.bench='A1'
 mag.userData.bench='A5'
 handle.userData.bench=k.window.userData.bench='B1'
 trigger.userData.bench='B3'
 const barrel=benchGroup(g,'A2'),frontBand=benchGroup(g,'A3'),rearBand=benchGroup(g,'A4')
 const bandSpring=benchGroup(g,'A7'),lug=benchGroup(g,'A8'),crossBolt=benchGroup(g,'A9')
 const stop=benchGroup(g,'A10'),stopPin=benchGroup(g,'A11')
 const lower=benchGroup(g,'C1'),upper=benchGroup(g,'C2'),buttPlate=benchGroup(g,'C3')
 const disc=benchGroup(g,'C5')
 const foresight=benchGroup(g,'D1'),sight=benchGroup(g,'D2')
 const frontBase=benchGroup(g,'D3'),hood=benchGroup(g,'D4'),rearBase=benchGroup(g,'D5')
 const slider=benchGroup(g,'D6'),sightPin=benchGroup(g,'D7'),rod=benchGroup(g,'D8')
 const butt=stock(lower,wood,[
  [-5.217,-.211,-1.378,.183],[-5.14,-.2,-1.366,.201],[-4.935,-.191,-1.318,.208],[-4.49,-.17,-1.219,.202],
  [-4.16,-.151,-1.142,.192],[-3.83,-.132,-1.065,.184],[-3.57,-.119,-1.009,.168],[-3.43,-.116,-.988,.155],
  [-3.386,-.124,-.982,.152],[-3.352,-.144,-.978,.15],[-3.321,-.198,-.975,.148],[-3.282,-.246,-.973,.145],
  [-3.236,-.274,-.972,.142],[-3.157,-.298,-.976,.139],[-3.057,-.308,-.98,.137],[-2.98,-.305,-.977,.138],
  [-2.915,-.293,-.961,.139],[-2.868,-.277,-.93,.14],[-2.814,-.257,-.863,.142],[-2.739,-.231,-.762,.148],
  [-2.681,-.212,-.703,.154],[-2.588,-.179,-.639,.171],[-2.488,-.146,-.558,.189],[-2.427,-.13,-.516,.192],
  [-2.32,-.102,-.511,.198],[-2.164,-.066,-.511,.205],[-2.032,-.048,-.514,.211],[-1.882,-.037,-.515,.212],[-1.69,-.031,-.508,.206],
  [-1.3,-.024,-.497,.208],[-.67,-.018,-.485,.211],[-.38,-.008,-.475,.207],[-.16,-.004,-.456,.206],
  [.19,-.003,-.412,.196],[.65,-.003,-.386,.181],[1.41,-.005,-.35,.172],[2.67,-.003,-.299,.147],
  [2.8,-.008,-.291,.145],[3.6,-.013,-.271,.137],[3.94,-.018,-.262,.131],[3.976,-.031,-.248,.12]
 ],.76,0,[aperture(-4.038,-.623,.06),aperture(-3.576,-.556,.039,.119,-.093),aperture(-.302,-.218,.038)])
 const heel=stock(buttPlate,machined,[[-5.30,-.244,-1.344,.158],[-5.29,-.216,-1.368,.181],[-5.256,-.199,-1.392,.192],[-5.195,-.202,-1.386,.195]],.73)
 for(const part of [butt,heel]){
  const p=part.geometry.attributes.position
  for(let j=0;j<p.count;j++){
   const x=p.getX(j),tilt=Math.min(1,Math.max(0,(-x-4.15)/1.03))
   p.setX(j,x-.121*(p.getY(j)+.2)*tilt)
  }
  part.geometry.computeVertexNormals()
 }
 for(const [key,x,y] of [['C6',-5.28,-.437],['C7',-5.194,-1.155]]){
  const screw=benchGroup(g,key)
  cyl(screw,oxide,x,y,0,.041,.025)
  cyl(screw,machined,x-.013,y,0,.033,.008)
  cyl(screw,oxide,x+.046,y,0,.021,.087,'x',.017,16)
  box(screw,dark,x-.018,y,0,.004,.01,.063).rotation.x=.42
  flatten(screw)
 }
 const eyelet=lathe(disc,machined,[[-.217,.045],[-.217,.061],[-.208,.061],[-.208,.127],[-.202,.136],
  [-.174,.136],[-.174,.057],[.174,.057],[.174,.136],[.202,.136],[.208,.127],[.208,.061],[.217,.061],
  [.217,.045],[-.217,.045]])
 eyelet.rotation.set(PI/2,0,0);eyelet.position.set(-4.038,-.623,0)
 cyl(crossBolt,caseBlue,-.302,-.218,0,.035,.404,'z',.035,20)
 cyl(crossBolt,steel,-.302,-.218,-.209,.065,.024,'z',.062,32)
 const nut=new T.Shape()
 nut.absarc(0,0,.069,0,2*PI)
 for(const [x,r] of [[0,.036],[-.052,.008],[.052,.008]]){
  const hole=new T.Path()
  hole.absarc(x,0,r,0,2*PI,true);nut.holes.push(hole)
 }
 add(benchGroup(g,'A12'),new T.ExtrudeGeometry(nut,{depth:.021,curveSegments:12,bevelEnabled:false}),machined,-.302,-.218,.203)
 for(const s of [-1,1]){
  const x=-4.038,y=-.623
  add(disc,new T.TorusGeometry(.115,.004,5,36),steel,x,y,s*.209)
  rivet(lower,-2.158,-.281,s*.193,s,.026)
 }
 // The shallow shoulders on the fore-end break up the continuous wood line.
 const cover=stock(upper,wood,[[.832,.092,-.036,.13],[.866,.125,-.037,.151],[.941,.145,-.037,.166],
  [1.202,.143,-.031,.168],[2.286,.115,-.029,.155],[2.582,.106,-.029,.152],[2.677,.097,-.025,.14]],.87)
 seatUpper(cover.geometry)
 // Split the two overlapping skins at the intersection of the existing
 // tapers. Their hidden returns use the section collar and the old end rim.
 const well=-.478,neck=chamberProfile.longRadius+chamberProfile.lip,ringEnd=.126
 const barrelSlope=(.125-.173)/(.37+.32),shellSlope=(ringEnd-.155)/(.095-.061)
 const joint=(.155-.061*shellSlope-.173-.32*barrelSlope)/(barrelSlope-shellSlope)
 const shoulder=.173+(joint+.32)*barrelSlope
 lathe(barrel,oxide,[[-.32,neck],[joint,neck],[joint,shoulder],[.37,.125],[.88,.096],[1.98,.09],[3.87,.079],[4.824,.073]])
 muzzle(barrel,4.77,5.24,.075,oxide)
 for(const [band,x,w,b,r] of [[rearBand,2.72,.158,-.311,.164],[frontBand,3.604,.089,-.286,.149],[frontBand,3.824,.096,-.282,.146]]){
  stock(band,blue,[[x-w/2,.106,b,r],[x-w/2+.012,.114,b-.009,r+.009],[x+w/2-.014,.114,b-.009,r+.009],[x+w/2,.106,b,r]],.77,.019)
 }
 box(frontBand,oxide,3.709,-.253,0,.293,.087,.268,.012)
 box(frontBand,blue,3.711,.066,0,.247,.073,.143,.01)
 box(bandSpring,blue,3.171,-.119,.139,.766,.049,.018,.007)
 rivet(bandSpring,3.455,-.117,.141,1,.019)
 const loop=tube(rearBand,oxide,[[2.682,-.082,-.137],[2.689,-.072,-.222],[2.72,-.138,-.231],[2.743,-.251,-.23],[2.746,-.276,-.106]],.018)
 contour(lug,blue,[[3.795,-.106],[4.135,-.102],[4.176,-.126],[4.167,-.183],[3.921,-.217],[3.834,-.211]],.122,0,.007)
 cyl(rod,caseBlue,4.216,-.226,0,.018,.896)
 cyl(rod,machined,4.621,-.226,0,.026,.144)
 box(rod,dark,4.635,-.222,.025,.061,.008,.006)
 leatherSling(g,loop)
 lathe(frontBase,blue,[[4.753,.075],[4.771,.09],[4.795,.096],[5.018,.096],[5.04,.082],[5.041,.075],[4.753,.075]])
 contour(frontBase,blue,[[4.767,.073],[4.812,.086,4.859,.159,4.887,.161],[5.01,.157],[5.041,.074]],.119,0,.006)
 box(foresight,oxide,4.935,.158,0,.149,.038,.146,.005)
 plate(foresight,oxide,[[4.904,.168],[4.954,.168],[4.946,.236],[4.918,.236]],.025,0,.004)
 // The open hood has a dark inner lip visible in end-on views.
 lathe(hood,blue,[[4.845,.111],[5.023,.111],[5.023,.103],[4.845,.103],[4.845,.111]]).position.y=.179
 for(const x of [4.845,5.023])add(hood,new T.TorusGeometry(.107,.005,6,36),machined,x,.179,0).rotation.y=PI/2
 contour(rearBase,blue,[[.002,.057],[.043,.15],[.095,.178,.268,.188,.383,.174],[.805,.146],[.87,.071],[.861,.014]],.241,0,.009)
 const tilt=-.07,pinX=.785,pinY=.156,pinR=.019
 const halfLeaf=.943/2*Math.cos(tilt),low=.432-halfLeaf,high=.432+halfLeaf
 const at=(x,side)=>.207+(x-.432)*Math.tan(tilt)+side*.041/2/Math.cos(tilt)
 const pinSeat=pinR/Math.cos(PI/24)
 const a=Math.asin((at(pinX,-1)-pinY)*Math.cos(tilt)/pinSeat)
 const leaf=new T.Shape().moveTo(low,at(low,-1))
 leaf.absarc(pinX,pinY,pinSeat,PI-a+tilt,a+tilt,true)
 leaf.lineTo(high,at(high,-1)).lineTo(high,at(high,1)).lineTo(low,at(low,1))
 contour(sight,oxide,leaf,.191,0,0)
 cyl(sightPin,steel,pinX,pinY,0,pinR,.236,'z',pinR,20)
 const sx=.524,sy=.204,width=.148,depth=.244,top=.081/2
 const foot=(at(sx,-1)-sy)*Math.cos(tilt),opening=.064+.073/2
 let roof=(at(sx,1)-sy)*Math.cos(tilt)
 for(let j=0;j<11;j++){
  const x=.083+j*.072,y=.255-j*.005
  for(const s of [-1,1])box(sight,machined,x,y,s*.059,.008,.007,j%2?.037:.064)
  roof=Math.max(roof,(y+.007/2-sy)*Math.cos(tilt)-(x+.008/2-sx)*Math.sin(tilt))
 }
 const bridge=group(slider,sx,sy,0)
 bridge.rotation.z=tilt
 box(bridge,caseBlue,0,(roof+top)/2,0,width,top-roof,depth,.009)
 for(const s of [-1,1])box(bridge,caseBlue,0,(foot+roof)/2,s*(depth/2+opening)/2,width,roof-foot,depth/2-opening,.009)
 flatten(bridge)
 for(const s of [-1,1]){
  box(sight,oxide,.005,.257,s*.064,.058,.06,.073,.005)
  cyl(sightPin,caseBlue,.785,.156,s*.121,.028,.02,'z')
  for(let j=0;j<5;j++){
   const x=.473+j*.026,upper=.203+.055/2,lower=Math.max(.203-.055/2,at(x-.01/2,-1))
   box(slider,oxide,x,(upper+lower)/2,s*.122,.01,upper-lower,.009)
  }
 }
 // Distinct stepped rings, exposed darkened steel and a curved game handle.
 mag.position.set(-.913,-.525,0)
 const trayWidth=.87,trayMid=.19075,trayHeight=.3945
 const trayTop=mag.position.y+trayMid+trayHeight/2
 function notch(mesh,sign){
  mesh.geometry.rotateZ(mesh.rotation.z);mesh.rotation.z=0
  openSeat(mesh,[['x',sign,mag.position.x-sign*trayWidth/2],['y',-1,trayTop]])
  mesh.geometry.setIndex(Array.from({length:mesh.geometry.attributes.position.count},(_,i)=>i))
 }
 cyl(g,blue,-1.936,0,0,.176,.35)
 notch(cyl(g,blue,-1.442,0,0,.184,.218),1)
 const rear=-.347-.471/2,step=-.347+.471/2
 const band=[[rear,.184],[step,.184],[step,ringEnd],[rear,ringEnd],[rear,.184]]
 const shoulderRing=add(g,new T.LatheGeometry(band.map(([x,r])=>new T.Vector2(r,x)),48),blue)
 shoulderRing.rotation.z=-PI/2
 notch(shoulderRing,-1)
 lathe(g,blue,[[-.121,.184],[-.092,.171],[-.08,.157],[.061,.155],
  [joint,shoulder],[.061,ringEnd],[-.121,ringEnd],[-.121,.184]])
 for(const z of [-.14,.14])box(g,oxide,-.941,-.032,z,1.363,.085,.063,.009)
 const web=-.923-.866/2,face=well+chamberProfile.longStart
 box(g,dark,(web+face)/2,-.024,0,face-web,.047,.247,.006)
 // The plate is between the existing collar and the underside of its
 // washer. Leave the pin in the same place and expose its through-hole.
 const plateInside=.184,plateOutside=.204-.018/2
 const stopProfile=outline([[-2.105,-.052],[-2.121,.018],[-2.064,.091],[-1.962,.117],[-1.715,.087],[-1.508,.037],[-1.498,-.042]])
 stopProfile.holes.push(new T.Path(aperture(-2.009,.037,.022/Math.cos(PI/24))))
 contour(stop,blue,stopProfile,plateOutside-plateInside,-(plateInside+plateOutside)/2,0)
 rivet(stopPin,-2.009,.037,-.204,-1,.037,true)
 cyl(stopPin,steel,-2.009,.037,-.155,.022,.107,'z',.022,18)
 // Keep the rear silhouette with the moving sleeve in every camera.
 const tail=group(k.window,1.154,0,0)
 const sleeve=benchGroup(tail,'B5'),flag=benchGroup(tail,'B6'),cocking=benchGroup(root,'B9')
 k.cocking=cocking
 lathe(cocking,caseBlue,[[-2.305,0],[-2.303,.085],[-2.271,.1],[-2.214,.1],[-2.214,0]])
 const crown=lathe(sleeve,caseBlue,[[-2.214,.1],[-2.204,.14],[-2.178,.152],[-2.056,.152],[-2.045,.169],
  [-2.045,.132],[-1.971,.132],[-1.971,.094],[-2.214,.094],[-2.214,.1]])
 const lip=.009,half=.057/2+lip,outer=.152/2,{guide,rim}=shapes(KAR)
 // The two original closed intersections were measured in the carrier
 // frame before trimming. The physical axle stays on their common centre.
 k.wingPivot={anchor:new V(-1.0225047184739615,.1472836079270527,-.000002018101661471287),
  axis:new V(0,0,1),half:.03749999962747098,carrier:'window'}
 // B6's local origin is the measured axis, shared by the drawing and rotor.
 k.wing=group(root)
 k.wing.add(flag)
 flag.position.copy(tail.position).sub(k.wingPivot.anchor)
 const shell=crown.geometry.attributes.position
 for(let i=0;i<shell.count;i++){
  if(shell.getY(i)>-2.056||-shell.getX(i)<guide)continue
  const r=Math.hypot(shell.getX(i),shell.getZ(i))
  if(Math.abs(shell.getZ(i))<=half+r*Math.sin(2*PI/crown.geometry.parameters.segments))
   shell.setX(i,-guide)
 }
 crown.geometry.computeVertexNormals()
 for(const s of [-1,1])box(sleeve,blue,-2.119,.135,s*(outer+half)/2,.147,.086,outer-half,.023)
 // Include the original guide-to-rim clearance in the swept boundary.
 const base=new T.Vector2(-2.257,.085),seat=guide+(guide-rim)+lip
 const meet=(x,y)=>base.clone().lerp(new T.Vector2(x,y),(seat-base.y)/(y-base.y)).toArray()
 contour(flag,oxide,[meet(-2.165,.153),[-2.165,.153],[-2.117,.196],[-2.224,.193],[-2.278,.148],meet(-2.278,.148)],.057,0,lip)
 k.window.position.set(-1.154,0,0)
 k.wing.position.copy(k.window.position).add(k.wingPivot.anchor)
 const inner=shapes(KAR).rim,end=1.645/2
 lathe(k.window,caseBlue,[[-end,inner],[-end,.134],[end,.134],[end,inner],[-end,inner]])
 const extractor=benchGroup(root,'B7'),collar=benchGroup(k.window,'B8')
 k.puller=extractor
 extractor.position.copy(k.window.position)
 const axis=(.529+.551)/2
 extractor.position.x+=axis
 box(extractor,blue,.189-axis,.028,.128,1.061,.054,.026,.007)
 lathe(collar,machined,[[.529,.139],[.551,.139],[.551,.128],[.529,.128],[.529,.139]])
 for(const x of [-.615,.596])lathe(k.window,machined,[[x-.011,.134],[x-.011,.139],[x+.011,.139],[x+.011,.134],[x-.011,.134]])
 handle.position.set(-1.723,0,0)
 cyl(handle,caseBlue,0,0,0,.17,.138)
 box(handle,blue,-.02,.033,.179,.145,.115,.138,.024)
 tube(handle,blue,[[-.023,.039,.177],[-.032,.041,.241],[-.046,.031,.287],[-.062,-.018,.32],[-.082,-.141,.352],[-.113,-.281,.385],[-.124,-.319,.394]],.045)
 bead(handle,caseBlue,-.126,-.344,.399,.102)
 k.pullPoint=new V(-.126,-.344,.399)
 // The fixed box and its separate floorplate share the original tray pose.
 // The loose-body path consumes one closed convex mesh at a time. Four
 // separate walls leave the centre open in both views of the game tray.
 for(const side of [-1,1])box(mag,oxide,0,trayMid,side*.1185,trayWidth,trayHeight,.018,.004)
 const endPlane=.4225,wall=.025
 k.trayFace=endPlane-wall/2
 for(const side of [-1,1])box(mag,oxide,side*endPlane,trayMid,0,wall,trayHeight,.219,.005)
 const triggerGuard=benchGroup(g,'B4')
 const innerGuard=[[-2.195,-.537],[-2.164,-.577,-2.164,-.658],[-2.148,-.797,-2.073,-.834,-1.928,-.834],
  [-1.787,-.834,-1.714,-.785,-1.707,-.661],[-1.705,-.577,-1.678,-.537]]
 const padHalf=padProfile.depth/2+padProfile.edge
 k.padOpening=[['x',1,innerGuard[1].at(-2)+.009],['x',-1,innerGuard[3].at(-2)-.009],
  ['z',1,-padHalf],['z',-1,padHalf]]
 floorPlate(k,triggerGuard,oxide,blue,steel)
 for(const [key,x] of [['B10',-.302],['B11',-2.302]]){
  const screw=benchGroup(g,key)
  cyl(screw,caseBlue,x,-.536,0,.054,.034,'y',.054,24)
  cyl(screw,steel,x,-.491,0,.03,.068,'y',.03,16)
  box(screw,dark,x,-.554,0,.094,.005,.015).rotation.y=.36
 }
 for(const [key,x] of [['B12',-.214],['B13',-2.39]]){
  const screw=benchGroup(g,key)
  cyl(screw,caseBlue,x,-.529,0,.03,.019,'y',.03,20)
  cyl(screw,oxide,x,-.505,0,.018,.037,'y',.018,16)
  box(screw,dark,x,-.54,0,.047,.004,.01).rotation.y=-.59
 }
 const frame=guard(triggerGuard,blue,[[-2.264,-.502],[-2.209,-.559,-2.203,-.666],[-2.185,-.819,-2.106,-.88,-1.926,-.88],
  [-1.755,-.88,-1.678,-.815,-1.666,-.671],[-1.661,-.565,-1.593,-.507]],
  innerGuard,.083)
 openSeat(frame,[...k.padOpening,['y',1,innerGuard[1][1]]])
 trigger.position.set(-1.801,-.512,0)
 const blade=contour(trigger,machined,[[-.28,.035],[-.24,-.04,-.242,-.236,-.076,-.258],[-.199,-.165,-.17,-.02,-.129,.035]],.057,0,.006)
 stockSeat(butt.geometry,blade.geometry,trigger.position,mag.position.y,k.padOpening)
 seatLower(butt.geometry)
 k.liner=seatLiner(roundParts(KAR).guide)
 engraving(g,'Mod. 98',-.359,.018,-.186,.259,.051)
 for(const part of [g,barrel,frontBand,rearBand,bandSpring,lug,crossBolt,stop,stopPin,lower,upper,buttPlate,
  disc,foresight,sight,frontBase,hood,rearBase,slider,sightPin,rod,triggerGuard])flatten(part)
 return {...k,port:[-.952,0,.156],tip:5.24,well,feedX:-.913,spacing:.054}
}
function pistolMagazine(mag,spacing){
 const mat=blued(0x48515a,.49),base=mat.onBeforeCompile
 const skin=mag.children[0],origin=-mag.position.y/Math.cos(gripAngle)-skin.position.y
 // Map the same finish across the raised seams and the main panel.
 for(const m of mag.children){
  if(m!==skin&&!m.userData.sideSheet)continue
  const local=m.geometry.attributes.position.clone()
  local.applyMatrix4(new T.Matrix4().makeTranslation(m.position.clone().sub(skin.position)))
  m.geometry.setAttribute('sheetPosition',local)
  m.material=mat
 }
 mat.onBeforeCompile=s=>{
  base(s)
  s.vertexShader='attribute vec3 sheetPosition; varying vec3 sheet;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n sheet=sheetPosition;')
  s.fragmentShader='varying vec3 sheet;\n'+s.fragmentShader.replace('#include <roughnessmap_fragment>',`
   #include <roughnessmap_fragment>
   float edge=abs(sheet.x);
   float grain=texture2D(roughnessMap,sheet.xy*vec2(1.9,.072)).r-.7;
   float high=smoothstep(.71,.78,sheet.y-.15*sheet.x+.047*mottling);
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.26,.275,.268),.68*high);
   diffuseColor.rgb+=.083*smoothstep(.51,.57,edge)+grain*.061;
   // The stamped dots follow rows two through seven in the cutaway.
   float pitch=${spacing.toFixed(7)};
   vec2 uv=vec2(sheet.x+.09,sheet.y+sheet.x*${Math.tan(gripAngle).toFixed(7)}-${origin.toFixed(7)});
   uv.y+=pitch*clamp(floor(-uv.y/pitch+.5),2.,7.);
   float radius=length(uv),aa=max(.003,fwidth(radius)*.66);
   if(abs(sheet.z)>.22){
    diffuseColor.rgb+=smoothstep(.049-aa,.049+aa,radius)*(1.-smoothstep(.065-aa,.065+aa,radius))*(.081-uv.y*2.);
    diffuseColor.rgb*=.05+.95*smoothstep(.044-aa,.044+aa,radius);
    roughnessFactor+=.35*(1.-smoothstep(.041,.06,radius));
   }
  `)
 }
}
// Cut only the stock patch behind the upper blade. The original loft,
// grain and all through-holes outside this patch keep their vertices.
function stockSeat(geo,blade,origin,base,opening){
 const head=new T.Box3(),p=new V(),v=blade.attributes.position
 for(let i=0;i<v.count;i++){
  p.fromBufferAttribute(v,i).add(origin)
  if(p.y>=base)head.expandByPoint(p)
 }
 const left=opening[0][2],right=head.max.x,top=head.max.y,half=opening[3][2]
 const patch=new T.Box3(new V(left,-Infinity,-half),new V(right,top,half))
 const pos=geo.attributes.position,verts=Array.from({length:pos.count},(_,i)=>new V().fromBufferAttribute(pos,i))
 const kept=[],removed=[],border=new Map()
 for(let i=0;i<geo.index.count;i+=3){
  const ids=[i,i+1,i+2].map(j=>geo.index.getX(j)),tri=ids.map(j=>verts[j])
  if(!patch.intersectsBox(new T.Box3().setFromPoints(tri))){kept.push(...ids);continue}
  removed.push(tri)
  for(const [j,a] of ids.entries()){
   const b=ids[(j+1)%3]
   if(!border.delete(b+','+a))border.set(a+','+b,[a,b])
  }
 }
 const next=new Map(border.values()),outer=[next.keys().next().value]
 while(outer.length<next.size)outer.push(next.get(outer.at(-1)))
 const points=outer.map(i=>new T.Vector2(verts[i].x,verts[i].z))
 const ring=[[left,-half],[right,-half],[right,half],[left,half]].map(xz=>new T.Vector2(...xz))
 const ray=new T.Ray(new V(),new V(0,-1,0)),uv=Array.from(geo.attributes.uv.array)
 const ids=outer.slice(),rim=[]
 for(const {x,y:z} of ring){
  ray.origin.set(x,top,z)
  const at=new V()
  removed.find(tri=>ray.intersectTriangle(...tri,false,at))
  ids.push(verts.length);rim.push(verts.length)
  verts.push(at,new V(x,top,z));uv.push(x,at.y+z*.5,x,top+z*.5)
 }
 for(const tri of T.ShapeUtils.triangulateShape(points,[ring]))kept.push(...tri.map(j=>ids[j]))
 for(const [j,a] of rim.entries()){
  const b=rim[(j+1)%rim.length]
  kept.push(a,b,b+1,a,b+1,a+1)
 }
 kept.push(rim[0]+1,rim[1]+1,rim[2]+1,rim[0]+1,rim[2]+1,rim[3]+1)
 geo.setAttribute('position',new T.Float32BufferAttribute(verts.flatMap(p=>p.toArray()),3))
 geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
 geo.setIndex(kept);geo.computeVertexNormals()
}
function closedFaces(mesh){
 const positions=[],coords=[]
 function face(a,b,c){
  for(const p of [a,b,c]){positions.push(...p.toArray());coords.push(p.x,p.y)}
 }
 function finish(){
  mesh.geometry.dispose()
  mesh.geometry=new T.BufferGeometry()
  mesh.geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  mesh.geometry.setAttribute('uv',new T.Float32BufferAttribute(coords,2))
  mesh.geometry.computeVertexNormals()
 }
 return {face,finish}
}
// The cuts cross convex strips of the original axis-aligned meshes.
// Split matching triangle edges on both sides, then wind closing faces
// towards the removed volume. Drawing and contacts share the result.
function openSeat(mesh,limits,faces){
 const {index,attributes:{position}}=mesh.geometry,{face,finish}=closedFaces(mesh)
 const planes=limits.map(([axis,sign,at])=>({axis,sign,at:Math.fround(at-mesh.position[axis]),rim:new Map()}))
 for(let i=0;i<(index?.count??position.count);i+=3){
  let pieces=[[i,i+1,i+2].map(j=>new V().fromBufferAttribute(position,index?index.getX(j):j))]
  for(const {axis,at} of planes)pieces=pieces.flatMap(poly=>{
   const lo=[],hi=[]
   for(const [k,a] of poly.entries()){
    const b=poly[(k+1)%poly.length],u=a[axis]-at,v=b[axis]-at
    if(u<=0)lo.push(a)
    if(u>=0)hi.push(a)
    if(u*v<0){
     const point=a.clone().lerp(b,u/(u-v))
     point[axis]=at;lo.push(point);hi.push(point)
    }
   }
   return poly.every(p=>p[axis]===at)?[poly]:[lo,hi].filter(values=>values.length>2)
  })
  for(const poly of pieces){
   if(planes.every(({axis,sign,at})=>poly.every(p=>sign*(p[axis]-at)>=0))){
    for(const p of poly)for(const {axis,at,rim} of planes)if(p[axis]===at)rim.set(p.toArray().map(Math.fround).join(','),p)
   }else for(let j=2;j<poly.length;j++)face(poly[0],poly[j-1],poly[j])
  }
 }
 for(const {axis,sign,rim} of planes){
  const points=[...rim.values()]
  if(!points.length)continue
  const center=points.reduce((c,p)=>c.add(p),new V()).divideScalar(points.length)
  const [x,y]={x:'yz',y:'zx',z:'xy'}[axis]
  const angle=p=>Math.atan2(sign*(p[y]-center[y]),p[x]-center[x])
  points.sort((a,b)=>angle(a)-angle(b))
  for(const [i,p] of points.entries())face(p,points[(i+1)%points.length],center)
  if(faces)faces.push({axis,sign,points:points.map(p=>p.clone().add(mesh.position))})
 }
 finish()
}
// Both original loop tips extend into the opaque carriers. Cut the
// triangles at the two existing seat planes and close each section.
function seatLoop(loop,opening,back,bevel){
 const {attributes:{position,uv},index}=loop.geometry
 const end=(a,b,edge)=>{
  const n=new V(a.y-b.y,b.x-a.x,0).normalize()
  return {distance:p=>n.dot(p)-n.x*a.x-n.y*a.y+edge,edges:[]}
 }
 const ends=[end(opening.rear,opening.front,0),end(back[2],back[3],bevel)]
 const {face,finish}=closedFaces(loop)
 for(let i=0;i<index.count;i+=3){
  const seat=ends[uv.getX(index.getX(i))<.5?0:1]
  const tri=[0,1,2].map(j=>new V().fromBufferAttribute(position,index.getX(i+j)))
  const rim=[]
  for(let j=0;j<3;j++){
   const a=tri[j],b=tri[(j+1)%3],da=seat.distance(a),db=seat.distance(b)
   if(da<=0)rim.push(a)
   if(da*db<0)rim.push(a.clone().lerp(b,da/(da-db)))
  }
  for(let j=2;j<rim.length;j++)face(rim[0],rim[j-1],rim[j])
  for(const [j,p] of rim.entries()){
   const q=rim[(j+1)%rim.length]
   if(!tri.includes(p)&&!tri.includes(q))seat.edges.push([q,p])
  }
 }
 for(const {edges} of ends){
  const center=edges.reduce((m,[p])=>m.add(p),new V()).divideScalar(edges.length)
  for(const [p,q] of edges)face(p,q,center)
 }
 finish()
}
function gripSeat(k,frame,grip,rear,housing,relief,opening,sockets){
 const profile=[[-3.231,-.663],[-3.383,-.665,-3.477,-.6],[-3.521,-.647,-3.499,-.7],
  [-3.452,-.795,-3.126,-.878,-2.902,-1.006],[-2.702,-1.111,-2.696,-1.321,-2.809,-1.728],
  [-2.566,-1.69],[-2.471,-1.073]]
 const a=housing[0],b=housing.at(-1),slope=(a.y-b.y)/(a.x-b.x)
 const support=x=>a.y+slope*(x-a.x)+relief*Math.hypot(1,slope)
 const line=p=>p.y-support(p.x)
 const cut=(a,b,test)=>a.clone().lerp(b,test(a)/(test(a)-test(b)))
 const edge=.018,half=.522/2
 k.backWire={radius:.066,wire:.066*.19,base:new V(-2.678+1.313*Math.cos(-1.909),-1.845+1.313*Math.sin(-1.909),0)}
 // Retain the original bevels where the middle band meets the existing
 // wire envelope. The two sides share a single closed upper return.
 const gap=k.backWire.radius+k.backWire.wire,depth=half-gap-edge
 const side=contour(grip,caseBlue,profile,depth,0,edge)
 const p=side.geometry.attributes.position,rim=new Map(),{face,finish}=closedFaces(side)
 for(let i=0;i<p.count;i+=3){
  const tri=[i,i+1,i+2].map(j=>new V().fromBufferAttribute(p,j))
  if(tri.every(v=>v.z===Math.fround(-edge)))continue
  for(const v of tri){
   v.y=Math.max(v.y,support(v.x))
   if(!v.z)rim.set(v.x+','+v.y,new T.Vector2(v.x,v.y))
   v.z=v.z===Math.fround(-edge)?gap:v.z+gap+edge
  }
  face(...tri)
  for(const v of tri)v.z=-v.z
  face(...tri.reverse())
 }
 const ring=outline(profile).getPoints(8),neck=outline(profile.slice(0,3)).getPoints(8).length-1
 const rearEdge=outline(profile.slice(0,5)).getPoints(8).slice(neck).reverse()
 k.backWire.edge=rearEdge.map(p=>new T.Vector2(p.x,Math.max(p.y,support(p.x))))
 function at(p,z){return new V(p.x,Math.max(p.y,support(Math.fround(p.x))),z)}
 const panel=[...ring.slice(neck),ring[0]]
 for(const [a,b,c] of T.ShapeUtils.triangulateShape(panel,[])){
  face(at(panel[a],-gap),at(panel[b],-gap),at(panel[c],-gap))
  face(at(panel[c],gap),at(panel[b],gap),at(panel[a],gap))
 }
 for(let i=0;i<=neck;i++){
  const a=ring[i],b=ring[(i+1)%(neck+1)]
  face(at(a,-gap),at(b,-gap),at(b,gap))
  face(at(a,-gap),at(b,gap),at(a,gap))
 }
 side.position.z=0
 finish()
 k.backWire.cheeks=[1,-1].map(sign=>({axis:'z',sign,points:panel.map(p=>at(p,-gap*sign))}))
 k.backWire.sideBox=new T.Box3().setFromBufferAttribute(side.geometry.attributes.position)
 // Follow the actual bevelled inner return. The original side skins
 // continue uninterrupted on both sides of this central opening.
 const tangent=housing[4].clone().sub(housing[3]).normalize()
 const normal=new T.Vector2(tangent.y,-tangent.x)
 const border=p=>normal.x*(p.x-housing[3].x)+normal.y*(p.y-housing[3].y)-relief
 const low=cut(opening.rear,opening.back,border)
 const high=cut(low,low.clone().add(tangent),line)
 const outlinePts=[...rim.values()]
 const seat=[low,high,outlinePts.at(-2),outlinePts.at(-1),outlinePts[0]]
 const curve=outline(rear.slice(5)).getPoints(8)
 const top=curve.findIndex(p=>p.y>seat.at(-1).y)
 const outline2=[opening.back.toArray(),...seat.map(p=>p.toArray()),...curve.slice(top).map(p=>p.toArray()),opening.top(-opening.w)]
 const centre=outline(outline2)
 k.backWire.front=seat.map(p=>new T.Vector2(Math.fround(p.x),Math.fround(p.y)))
 k.backWire.depth=opening.d
 for(const socket of sockets)centre.holes.push(new T.Path(aperture(...socket)))
 contour(frame,blue,centre,2*opening.d,0,0)
}
export function m1911(){
 const k=common(),{root,body:g,mag,trigger,handle:slide}=k
 const wood=walnut(true)
 const opening=coltOpening()
 // Early flat backstrap, double-diamond walnut and frame-side controls.
 // Preserve the original moving groups even when their trim is removed.
 k.moreParts={
  A1:'套筒座与护圈',A2:'套筒',A3:'枪管',A4:'枪管衬套',A5:'复进簧前塞',A6:'击锤轴销',
  A7:'阻铁轴销',A8:'握背座横销',A9:'柱塞管',
  B1:'击锤',B2:'扳机',B4:'套筒止动杆',B5:'弹匣壳体',B6:'弹匣底板',B7:'拇指保险片',
  B8:'握把保险片',B9:'弹匣扣锁钉',
  C3:'平直握背座',C4:'左握片上螺钉',C5:'左握片下螺钉',C6:'右握片上螺钉',
  C7:'右握片下螺钉',C8:'挂绳环',C9:'左握片上衬套',C10:'左握片下衬套',
  C11:'右握片上衬套',C12:'右握片下衬套'
 }
 k.basePlate='B6'
 const decks=[],sides=[],liners=[]
 g.userData.bench='A1'
 slide.userData.bench='A2'
 k.window.userData.bench='A3'
 trigger.userData.bench='B2'
 mag.userData.bench='B5'
 const ring=benchGroup(slide,'A4'),foresight=benchGroup(slide,'D1'),sight=benchGroup(slide,'D2')
 const plug=benchGroup(slide,'A5'),hammerPin=benchGroup(g,'A6'),searPin=benchGroup(g,'A7')
 const housingPin=benchGroup(g,'A8'),tubeCover=benchGroup(g,'A9')
 const rearGrip=benchGroup(g,'C3'),buttonTrim=benchGroup(g,'B3')
 const safety=benchGroup(g,'B7'),gripSafety=benchGroup(g,'B8'),catchLock=benchGroup(root,'B9')
 k.catchLock=catchLock
 const lanyard=benchGroup(g,'C8')
 mag.position.set(opening.home.x,opening.home.y,0);mag.rotation.z=gripAngle
 // Keep the silhouette on both sides. The two middle pieces leave
 // the path through the grip open in both the mesh and its collider.
 const front=[opening.end.toArray(),[2.259,-.539],[2.255,-.85],
  [2.199,-.86],[1.216,-.86],[.984,-.86,.94,-.929,.825,-.934],[-.26,-.934],
  [-.43,-1.032,-.624,-1.3,-.754,-1.566],[-.894,-1.814,-1.033,-2.087,-1.111,-2.357],
  [-1.462,-3.546],[-1.487,-3.637,...opening.front.toArray()]]
 const rear=[opening.rear.toArray(),[-3.357,-3.443,-3.321,-3.34],
  [-2.652,-1.56],[-2.536,-1.225,-2.612,-1.015,-2.952,-.924],[-3.217,-.855,-3.29,-.726],
  [-3.323,-.673],[-3.194,-.629,-3.08,-.499],opening.start.toArray()]
 const depth=2*opening.d,edge=.689/2,bevel=.027,skin=edge-opening.d-bevel
 const sideWall=outline([...front,...rear])
 const wallSeat=new Map()
 const bushingR=.074
 const hammerSeat=[-2.527,-.645,.056],searSeat=[-2.31,-.841,.035]
 const sockets=[[-1.74,-1.451,bushingR],[-2.312,-3.033,bushingR],hammerSeat,searSeat,[-3.147,-3.292,.045]]
 for(const [x,y,r] of sockets)sideWall.holes.push(new T.Path(aperture(x,y,r)))
 for(const side of [-1,1]){
  const wall=contour(g,blue,sideWall,skin,side*(opening.d+bevel+skin/2),bevel)
  const face=new T.Box3().setFromObject(wall,true)
  wallSeat.set(side,Math.fround(side>0?face.max.z:-face.min.z))
  // Keep the broad frame bevel on its outline, but limit it to a narrow
  // rim around the small openings left by detached pins and grip sleeves.
  const p=wall.geometry.attributes.position
  for(const [x,y,r] of sockets)for(let i=0;i<p.count;i++){
   const dx=p.getX(i)-x,dy=p.getY(i)-y,d=Math.hypot(dx,dy)
   if(d<r-.001){
    // Keep the drawn through-width along the full bushing. A bevel
    // carried inward here used to overlap the sleeve's cylindrical wall.
    const scale=(r===bushingR?r:r-(r-d)*.125)/d
    p.setXY(i,x+dx*scale,y+dy*scale)
   }
  }
  wall.geometry.computeVertexNormals()
 }
 shellSeat(contour(g,blue,[opening.top(opening.w),...front,opening.lower.toArray()],depth,0,0),0)
 for(const s of [-1,1]){
  const wall=.746/2-opening.d
  decks.push(box(g,oxide,-.299,-.471,s*(opening.d+wall/2),5.148,.03,wall,.006))
 }
 cyl(buttonTrim,blue,-.64,-1.172,-.399,.121,.093,'z',.115)
 rivet(catchLock,-.635,-1.135,.371,1,.058,true,caseBlue)
 cyl(catchLock,caseBlue,-.635,-1.135,.339,.034,.073,'z',.034,18)
 cyl(searPin,steel,-2.31,-.841,0,.029,.742,'z',.029,20)
 cyl(housingPin,steel,-3.147,-3.292,0,.039,.742,'z',.039,20)
 for(const s of [-1,1]){
  const z=s*.37
  for(const [part,[x,y],r] of [[searPin,searSeat,.032],[housingPin,sockets.at(-1),.041]]){
   const first=part.children.length
   rivet(part,x,y,z,s,r)
   const collar=part.children[first].geometry.attributes.position
   for(let i=0;i<collar.count;i++)collar.setY(i,s*Math.max(s*collar.getY(i),wallSeat.get(s)-s*z))
  }
  // Slightly convex walnut panels. Both screw diamonds are part of the same
  // grain field, so their borders stay flush at glancing angles.
  const grip=benchGroup(g,s<0?'C1':'C2')
  const fasteners=[[s<0?'C4':'C6',s<0?'C9':'C11',-1.74,-1.451],
   [s<0?'C5':'C7',s<0?'C10':'C12',-2.312,-3.033]]
  const panel=stock(grip,wood,[
   [-3.422,2.082,1.873,.033],[-3.397,2.425,1.809,.081],[-3.333,3.002,1.755,.106],
   [-3.274,3.084,1.708,.129],[-3.201,3.096,1.679,.138],[-3.11,3.062,1.642,.144],
   [-2.838,2.957,1.557,.146],[-2.187,2.708,1.341,.147],[-1.583,2.476,1.139,.145],
   [-1.304,2.37,1.045,.142],[-1.2,2.324,1.054,.134],[-1.098,2.282,1.151,.132],
   [-1.015,2.217,1.312,.117],[-.966,2.121,1.475,.095],[-.956,2.055,1.618,.05]
  ],.74,0,fasteners.map(([,,x,y])=>aperture(y,-x,.073)))
  // The frame's outer face includes the extrusion bevel on each side.
  // Trim only the hidden back of the loft against that finished surface.
  const p=panel.geometry.attributes.position,panelZ=.386,seat=edge+bevel
  for(let i=0;i<p.count;i++)p.setZ(i,s*Math.max(s*p.getZ(i),seat-panelZ))
  panel.geometry.computeVertexNormals()
  panel.rotation.z=PI/2;panel.position.z=s*panelZ;panel.name='walnut'
  for(const [key,sleeve,x,y] of fasteners){
   const bush=lathe(benchGroup(g,sleeve),caseBlue,[[-.063,.071],[-.042,.071],[-.039,.064],
    [.058,.064],[.063,.061],[.063,.052],[-.063,.052],[-.063,.071]])
   bush.rotation.set(s*PI/2,0,0);bush.position.set(x,y,s*.405)
   const screw=benchGroup(g,key)
   cyl(screw,oxide,x,y,s*.538,.104,.014,'z',.104,36)
   cyl(screw,caseBlue,x,y,s*.547,.086,.018,'z')
   cyl(screw,machined,x,y,s*.557,.076,.006,'z')
   cyl(screw,caseBlue,x,y,s*.469,.047,.132,'z',.047,24)
   box(screw,dark,x,y,s*.562,.153,.023,.006).rotation.z=-.61
   flatten(screw)
  }
  flatten(grip)
 }
 // Grip tang and narrow lanyard loop.
 const eye=tube(lanyard,blue,[[-3.08,-3.424,0],[-3.114,-3.559,0],[-3.211,-3.581,0],[-3.263,-3.528,0],[-3.236,-3.39,0]],.031)
 const housing=[[-2.802,-1.729],[-3.422,-3.354],[-3.385,-3.425],[-3.149,-3.453],[-2.577,-1.716]].map(a=>new V(...a))
 const relief=.024
 const socket=outline(housing.map(p=>[p.x,p.y]))
 const [cx,cy,radius]=sockets.at(-1)
 socket.holes.push(new T.Path(aperture(cx,cy,radius)))
 const backPanel=contour(rearGrip,blue,socket,.488,0,relief),backFace=backPanel.geometry
 const walls=backFace.attributes.position
 for(let i=0;i<walls.count;i++){
  const x=walls.getX(i)-cx,y=walls.getY(i)-cy,d=Math.hypot(x,y)
  if(d<radius)walls.setXY(i,cx+x*radius/d,cy+y*radius/d)
 }
 backFace.computeVertexNormals()
 seatLoop(eye,opening,housing,relief)
 gripSeat(k,g,gripSafety,rear,housing,relief,opening,[hammerSeat,searSeat])
 const span=k.backWire.radius+k.backWire.wire
 k.backWire.seat=[]
 openSeat(backPanel,[['z',1,-span],['z',-1,span],['y',1,k.backWire.base.y-span]],k.backWire.seat)
 k.backWire.box=new T.Box3().setFromBufferAttribute(backPanel.geometry.attributes.position).translate(backPanel.position)
 // The central return belongs to C3. Trace the existing rear bevel and
 // upper side edge. Its inner face is the same polyline used by the wire.
 const {base,wire}=k.backWire
 const bottom=housing[1].clone().lerp(housing[0],(base.y-span-housing[1].y)/(housing[0].y-housing[1].y))
 const edgePts=[bottom,housing[0],...k.backWire.edge]
 k.backWire.rim=edgePts.map(p=>new T.Vector2(Math.fround(p.x+wire),Math.fround(p.y)))
 const strip=[...k.backWire.rim,...edgePts.reverse()].map(p=>[p.x,p.y])
 contour(rearGrip,blue,strip,k.backWire.radius*2,0,0)
 // The curved guard and broad trigger remain separate pieces.
 guard(g,blue,[[-.567,-.864],[1.194,-.864],[.953,-.876,.838,-.975,.812,-1.193],
  [.782,-1.54,.692,-1.794,.394,-1.824],[.231,-1.842,-.103,-1.836,-.469,-1.831],
  [-.838,-1.83,-.948,-1.916,-1.054,-2.193]],
  [[-.296,-.961],[.348,-.961],[.63,-.967,.742,-1.107,.722,-1.312],
  [.706,-1.602,.59,-1.744,.323,-1.758],[.116,-1.77,-.216,-1.76],
  [-.434,-1.748,-.523,-1.609,-.486,-1.328],[-.445,-1.074,-.385,-.966,-.296,-.961]],.295)
 trigger.position.set(-.224,-.936,0)
 contour(trigger,caseBlue,[[-.361,.055],[.278,.034],[.024,-.193,-.014,-.556,.206,-.786],
  [-.039,-.786],[-.296,-.616,-.376,-.428,-.361,.055]],.225,0,.024)
 // Rounded slide crown and stepped shoulder. A separate cutaway on the
 // right keeps the moving game window visible from above and from the side.
 slide.position.set(0,0,0)
 const sole=[[-2.814,-.449],[1.865,-.449],[2.119,-.447,2.173,-.235,2.413,-.222],[3.394,-.222],
  [3.414,-.16],[3.414,.197]]
 const back=[[-2.659,.197],[-2.746,.164,-2.801,.024,-2.817,-.117],[-2.831,-.385],[-2.814,-.449]]
 sides.push(shellSeat(contour(slide,blue,[...sole,...back],.118,-.316,.012),1))
 const rimPath=[[.146,.197],[.139,.053],[.131,-.022,.063,-.027],[-.752,-.027],
  [-.875,-.025,-.934,.01,-.945,.107],[-.947,.197]]
 const windowWall=shellSeat(contour(slide,blue,[...sole,...rimPath,...back],.118,.316,.012),2)
 sides.push(windowWall)
 function crown(start,end){
  const roof=new T.Shape()
  roof.absellipse(0,.195,.387,.237,0,PI,false)
  roof.absellipse(0,.195,.286,.156,PI,0,true)
  const cover=add(slide,new T.ExtrudeGeometry(roof,{depth:end-start,curveSegments:19,bevelEnabled:false}),blue)
  const {position:p,normal:n}=cover.geometry.attributes
  for(let i=0;i<p.count;i++)if(n.getY(i)>0){
   const slope=new V(p.getX(i)/.387**2,(p.getY(i)-.195)/.237**2,0).normalize()
   n.setXYZ(i,slope.x,slope.y,0)
  }
  cover.rotation.y=PI/2;cover.position.set(start,0,0)
 }
 crown(-2.667,-.948);crown(.142,3.426)
 const rim=contour(slide,blue,[[.383,.193],[.383,.279,.302,.364,.182,.401],
  [.173,.373],[.286,.33,.346,.263,.342,.185]],1.09,0,.004)
 rim.rotation.y=PI/2;rim.position.set(-.948,0,0)
 for(const s of [-1,1]){
  const wall=.684/2-opening.d
  liners.push(box(slide,oxide,-.289,-.408,s*(opening.d+wall/2),4.985,.108,wall,.024))
 }
 // The sides of this housing have their own rolled liners. The fixture
 // and the contact solver share the same opposed surfaces of both strips.
 const patches=stripFaces.map((edits,i)=>{
  for(const [j,part] of [decks[i],sides[i],liners[i]].entries())applySeat(part.geometry,edits[j])
  const face=([a,b,z,w])=>i?[a,b,z,w]:[a,b,-w,-z]
  return {deck:planes.deck.map(r=>[g.userData.bench,face(r)]),foot:planes.foot.map(face),
   cap:face(planes.head),lip:face(planes.lip)}
 })
 const {gap,rock,entry,lift}=planes
 k.bearing=bearingFaces(g.userData.bench,slide.userData.bench,g.userData.bench,patches,
  {bottom:0,rock:[0,rock],entry,lift,clearance:{x:gap,y:rock,z:gap},reach:shapes(COLT).reach})
 const windowSurface=portView(slide,windowWall,rimPath)
 box(slide,blue,-2.702,-.125,0,.191,.654,.572,.058)
 // Keep the lower channel clear when the surrounding shell travels back.
 for(const s of [-1,1])box(slide,blue,2.688,-.286,s*.288,1.439,.234,.077,.026)
 const nose=outline([[-.278,-.231],[-.203,-.231],[-.128,-.323],[.128,-.323],[.203,-.231],
  [.278,-.231],[.278,-.525],[.278,-.679,.154,-.803,0,-.803],[-.154,-.803,-.278,-.679,-.278,-.525]])
 const hole=new T.Path()
 // The profile runs clockwise already. The closed inner rim must wind
 // the other way so both bevels and their facing triangles agree.
 hole.absarc(0,-.528,.179,0,2*PI,false)
 nose.holes.push(hole)
 add(slide,new T.ExtrudeGeometry(nose,{depth:1.215,curveSegments:12,bevelSegments:2,bevelSize:.007,bevelThickness:.007}),
  blue,2.194,0,0).rotation.y=PI/2
 cyl(plug,caseBlue,3.432,-.528,0,.226,.032)
 cyl(plug,oxide,3.454,-.528,0,.192,.021)
 cyl(plug,blue,3.467,-.528,0,.172,.012)
 add(plug,new T.TorusGeometry(.177,.007,6,44),machined,3.473,-.528,0).rotation.y=PI/2
 for(const s of [-1,1]){
  for(let i=0;i<19;i++){
   const x=-2.2+i*.053
   box(slide,oxide,x,-.116,s*.39,.031,.623,.008)
   box(slide,machined,x+.012,-.115,s*.394,.006,.616,.004)
  }
  box(slide,oxide,-.209,-.444,s*.383,3.975,.009,.008)
  contour(sight,caseBlue,[[-2.468,.434],[-2.449,.542],[-2.38,.542],[-2.327,.461],[-2.327,.434]],.116,s*.125,.008)
 }
 contour(foresight,oxide,[[3.029,.417],[3.062,.508,3.144,.539,3.193,.519],[3.234,.419]],.073,0,.007)
 box(sight,oxide,-2.399,.428,0,.188,.082,.472,.017)
 // The lower edge clears the separate plug, including in a head-on view.
 for(const [mat,a,b,r] of [[oxide,3.426,3.448,.38],[caseBlue,3.448,3.464,.294],[black,3.464,3.472,.276]]){
  const face=new T.Shape(),hole=new T.Path(),edge=-Math.asin(Math.min(.295/r,1))
  face.absarc(0,0,r,edge,PI-edge,false)
  hole.absarc(0,-.019,.256,0,2*PI,true)
  face.holes.push(hole)
  add(ring,new T.ExtrudeGeometry(face,{depth:b-a,curveSegments:22,bevelEnabled:false}),mat,a,0,0).rotation.y=PI/2
 }
 add(ring,new T.TorusGeometry(.282,.01,8,48),machined,3.465,0,0).rotation.y=PI/2
 // The window exposes the same hollow mesh in both views.
 k.window.position.set(0,0,0)
 const bore=coltRoundRadius+.038
 lathe(k.window,machined,[[-1.054,bore],[-1.054,.324],[-.9425,.324],[-.9425,.335],
  [.1085,.335],[.1085,.324],[.208,.324],[.208,bore],[-1.054,bore]])
 muzzle(k.window,.016,3.54,.231,machined)
 box(k.window,oxide,-1.017,.083,.263,.054,.307,.039)
 engraving(slide,'MODEL OF 1911. U.S. ARMY',1.688,-.048,.39,2.289,.129)
 engraving(slide,'COLT’S PT. F.A. MFG. CO.',1.615,.014,-.39,2.161,.113)
 engraving(slide,'HARTFORD, CT. U.S.A.',1.615,-.112,-.39,1.795,.109)
 engraving(g,'Nº 45178',.701,-.739,.374,.811,.119)
 k.pullPoint=new V(-1.725,-.119,.396)
 k.hammer=group(root,-2.78,-.532,0)
 k.hammerPivot=new V(-2.527,-.645,0)
 k.searPivot=new V(-2.31,-.841,0)
 k.hammer.userData.bench='B1'
 contour(k.hammer,caseBlue,[[-.093,-.119],[.088,-.054],[.071,.523],[.042,.74,-.034,.793],
  [-.099,.843,-.146,.794,-.19,.791],[-.273,.796,-.418,.89],[-.511,.91,-.534,.837,-.459,.789],
  [-.294,.743,-.212,.572,-.163,.351],[-.127,.166,-.093,-.119]],.162,0,.014)
 for(let i=0;i<7;i++)box(k.hammer,oxide,-.476+i*.032,.9-.014*i,0,.012,.033,.186).rotation.z=-.57
 rivet(hammerPin,hammerSeat[0],hammerSeat[1],.37,1,.064)
 // The two hidden cap faces end at the original frame bevel.
 for(const cap of hammerPin.children){
  const p=cap.geometry.attributes.position
  for(let i=0;i<p.count;i++)p.setY(i,Math.max(p.getY(i),edge+bevel-cap.position.z))
 }
 cyl(hammerPin,caseBlue,hammerSeat[0],hammerSeat[1],0,.048,.744,'z',.048,24)
 cyl(tubeCover,caseBlue,-1.571,-.657,-.381,.033,1.301)
 const ferrule={x:-2.171,z:-.386,r:.048,w:.202}
 for(const x of [ferrule.x,-.998])cyl(tubeCover,blue,x,-.657,ferrule.z,ferrule.r,ferrule.w)
 const pivotX=-2.553,thickness=.067,lip=.018
 const paddle=contour(safety,blue,[[-2.699,-.613],[-2.641,-.441,-2.503,-.444],[-2.213,-.486,-2.128,-.577],
  [-2.117,-.625,-2.293,-.694],[-2.584,-.792,-2.68,-.714,-2.699,-.613]],thickness,-.391,lip)
 // Preserve the visible face and relieve its hidden back against the
 // adjacent skin and ferrule. No gap or translation of the whole part.
 const verts=paddle.geometry.attributes.position,outside=paddle.position.z-lip
 const rimFace=ferrule.z-ferrule.r
 for(let i=0;i<verts.count;i++){
  const t=(verts.getX(i)-ferrule.x)/ferrule.w+.5
  const back=rimFace+(outside-rimFace)*t
  const fraction=(verts.getZ(i)+lip)/(thickness+2*lip)
  verts.setZ(i,(back-outside)*fraction-lip)
 }
 paddle.geometry.computeVertexNormals()
 cyl(safety,caseBlue,pivotX,-.625,-.439,.079,.039,'z')
 const ribFace=-.468-.087/2
 for(let i=0;i<5;i++)box(safety,caseBlue,-2.349,-.529-i*.029,(outside+ribFace)/2,.34,.014,outside-ribFace,.004)
 k.stop=group(root,.10,-.66,-.414)
 k.stop.userData.bench='B4'
 cyl(k.stop,caseBlue,.002,-.002,.414,.077,.762,'z')
 cyl(k.stop,machined,.002,-.002,.797,.066,.022,'z')
 contour(k.stop,caseBlue,[[.07,-.062],[-.604,-.068],[-.838,-.097,-.977,-.04],[-1.028,.06,-.89,.126,-.821,.128],
  [-.539,.083],[.011,.081],[.078,.079,.104,-.016,.07,-.062]],.059,0,.014)
 for(let i=0;i<5;i++)box(k.stop,oxide,-.776,-.037+i*.031,-.067,.357,.016,.062)
 for(const part of [g,slide,ring,plug,hammerPin,searPin,housingPin,tubeCover,foresight,sight,rearGrip,
  safety,gripSafety,lanyard,k.hammer,k.stop])flatten(part)
 k.portView=windowSurface()
 magBody(k,COLT)
 k.releaseButton.userData.bench='B3'
 k.releaseButton.attach(buttonTrim)
 const foot=mag.children.find(m=>m.position.y<-shapes(COLT).box.length)
 foot.userData.bench=k.basePlate
 // Keep the rows level while their centres follow the sloping tray.
 const spacing=2*coltRoundRadius/Math.cos(gripAngle)
 pistolMagazine(mag,spacing)
 return {...k,port:[-1.18,0,.407],tip:3.54,well:-.496,feedX:mag.position.x+mag.position.y*Math.tan(gripAngle),spacing}
}
