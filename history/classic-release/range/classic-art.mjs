import * as T from 'three'
import {common,group,add,metal,cyl,lathe,plate,tube,box,rivet,muzzle,stamp,flatten,magBody} from './models.mjs'
import {COLT,gripAngle} from './catalog.mjs'
import {coltRoundRadius,coltOpening,shapes} from './dimensions.mjs'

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
   function face(a,b,c){if(side===1)idx.push(a,b,c);else idx.push(c,b,a)}
   for(let i=0;i<outer.length;i++){
    const next=(i+1)%outer.length,b=outer[next]
    face(outer[i],b,offset+nearest[i])
    for(let j=nearest[i];j!==nearest[next];j=(j+1)%count)face(b,offset+(j+1)%count,offset+j)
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
function leatherSling(parent){
 const band=benchGroup(parent,'C4'),leather=metal(0x603a22,.83,.04)
 const buckle=benchGroup(parent,'C8'),keeper=benchGroup(parent,'C9')
 contour(band,leather,[[-3.607,-.458],[-3.24,-.971,-2.61,-1.134,-1.685,-1.145],
  [-.429,-1.163,1.657,-.786,2.706,-.096],[2.757,-.22],
  [1.671,-.935,-.405,-1.306,-1.685,-1.29],[-2.626,-1.283,-3.332,-1.072,-3.651,-.575]],.025,-.24,.005)
 box(band,leather,-3.576,-.556,-.004,.048,.178,.452,.007).rotation.z=-.093
 // The wrapped metal centre and its button stay with the sewn keeper.
 contour(keeper,leather,[[-3.878,-.467],[-3.863,-.426,-3.822,-.409],[-3.513,-.438],
  [-3.455,-.458,-3.481,-.551],[-3.534,-.669],[-3.857,-.637],[-3.897,-.584,-3.878,-.467]],.031,.189,.009)
 box(keeper,leather,-3.746,-.534,.219,.065,.231,.044,.008).rotation.z=-.093
 cyl(keeper,caseBlue,-3.576,-.556,.229,.045,.029,'z',.037,24)
 box(band,leather,2.71,-.177,-.232,.058,.136,.055).rotation.z=-.16
 for(const x of [-2.78,-2.69])box(buckle,caseBlue,x,-1.058+(x+2.78)*-.32,-.24,.025,.192,.055).rotation.z=-.32
 for(const s of [-1,1])box(buckle,caseBlue,-2.735+s*.029,-1.072+s*.085,-.24,.108,.019,.055).rotation.z=-.32
 flatten(band);flatten(buckle);flatten(keeper)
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
  B12:'前防松螺钉',B13:'后防松螺钉',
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
 stock(upper,wood,[[.832,.092,-.036,.13],[.866,.125,-.037,.151],[.941,.145,-.037,.166],
  [1.202,.143,-.031,.168],[2.286,.115,-.029,.155],[2.582,.106,-.029,.152],[2.677,.097,-.025,.14]],.87)
 lathe(barrel,oxide,[[-.32,.173],[.37,.125],[.88,.096],[1.98,.09],[3.87,.079],[4.824,.073]])
 muzzle(barrel,4.77,5.24,.075,oxide)
 for(const [band,x,w,b,r] of [[rearBand,2.72,.158,-.311,.164],[frontBand,3.604,.089,-.286,.149],[frontBand,3.824,.096,-.282,.146]]){
  stock(band,blue,[[x-w/2,.106,b,r],[x-w/2+.012,.114,b-.009,r+.009],[x+w/2-.014,.114,b-.009,r+.009],[x+w/2,.106,b,r]],.77,.019)
 }
 box(frontBand,oxide,3.709,-.253,0,.293,.087,.268,.012)
 box(frontBand,blue,3.711,.066,0,.247,.073,.143,.01)
 box(bandSpring,blue,3.171,-.119,.139,.766,.049,.018,.007)
 rivet(bandSpring,3.455,-.117,.141,1,.019)
 tube(rearBand,oxide,[[2.682,-.082,-.137],[2.689,-.072,-.222],[2.72,-.138,-.231],[2.743,-.251,-.23],[2.746,-.276,-.106]],.018)
 contour(lug,blue,[[3.795,-.106],[4.135,-.102],[4.176,-.126],[4.167,-.183],[3.921,-.217],[3.834,-.211]],.122,0,.007)
 cyl(rod,caseBlue,4.216,-.226,0,.018,.896)
 cyl(rod,machined,4.621,-.226,0,.026,.144)
 box(rod,dark,4.635,-.222,.025,.061,.008,.006)
 leatherSling(g)
 lathe(frontBase,blue,[[4.753,.075],[4.771,.09],[4.795,.096],[5.018,.096],[5.04,.082],[5.041,.075],[4.753,.075]])
 contour(frontBase,blue,[[4.767,.073],[4.812,.086,4.859,.159,4.887,.161],[5.01,.157],[5.041,.074]],.119,0,.006)
 box(foresight,oxide,4.935,.158,0,.149,.038,.146,.005)
 plate(foresight,oxide,[[4.904,.168],[4.954,.168],[4.946,.236],[4.918,.236]],.025,0,.004)
 // The open hood has a dark inner lip visible in end-on views.
 lathe(hood,blue,[[4.845,.111],[5.023,.111],[5.023,.103],[4.845,.103],[4.845,.111]]).position.y=.179
 for(const x of [4.845,5.023])add(hood,new T.TorusGeometry(.107,.005,6,36),machined,x,.179,0).rotation.y=PI/2
 contour(rearBase,blue,[[.002,.057],[.043,.15],[.095,.178,.268,.188,.383,.174],[.805,.146],[.87,.071],[.861,.014]],.241,0,.009)
 box(sight,oxide,.432,.207,0,.943,.041,.191,.008).rotation.z=-.07
 box(slider,caseBlue,.524,.204,0,.148,.081,.244,.009).rotation.z=-.07
 cyl(sightPin,steel,.785,.156,0,.019,.236,'z',.019,20)
 for(let j=0;j<11;j++)for(const s of [-1,1])box(sight,machined,.083+j*.072,.255-j*.005,s*.059,.008,.007,j%2?.037:.064)
 for(const s of [-1,1]){
  box(sight,oxide,.005,.257,s*.064,.058,.06,.073,.005)
  cyl(sightPin,caseBlue,.785,.156,s*.121,.028,.02,'z')
  for(let j=0;j<5;j++)box(slider,oxide,.473+j*.026,.203,s*.122,.01,.055,.009)
 }
 // Distinct stepped rings, exposed darkened steel and a curved game handle.
 for(const [x,l,r] of [[-1.936,.35,.176],[-1.442,.218,.184],[-.347,.471,.184]])cyl(g,blue,x,0,0,r,l)
 lathe(g,blue,[[-.121,.184],[-.092,.171],[-.08,.157],[.061,.155],[.095,.126]])
 for(const z of [-.14,.14])box(g,oxide,-.941,-.032,z,1.363,.085,.063,.009)
 box(g,dark,-.923,-.024,0,.866,.047,.247,.006)
 contour(stop,blue,[[-2.105,-.052],[-2.121,.018],[-2.064,.091],[-1.962,.117],[-1.715,.087],[-1.508,.037],[-1.498,-.042]],.087,-.168,.008)
 rivet(stopPin,-2.009,.037,-.204,-1,.037,true)
 cyl(stopPin,steel,-2.009,.037,-.155,.022,.107,'z',.022,18)
 // Keep the rear silhouette with the moving sleeve in every camera.
 const tail=group(k.window,1.154,0,0)
 const sleeve=benchGroup(tail,'B5'),flag=benchGroup(tail,'B6'),cocking=benchGroup(tail,'B9')
 lathe(cocking,caseBlue,[[-2.305,0],[-2.303,.085],[-2.271,.1],[-2.214,.1],[-2.214,0]])
 lathe(sleeve,caseBlue,[[-2.214,.1],[-2.204,.14],[-2.178,.152],[-2.056,.152],[-2.045,.169],
  [-2.045,.132],[-1.971,.132],[-1.971,.094],[-2.214,.094],[-2.214,.1]])
 box(sleeve,blue,-2.119,.135,0,.147,.086,.152,.023)
 contour(flag,oxide,[[-2.257,.085],[-2.165,.153],[-2.117,.196],[-2.224,.193],[-2.278,.148]],.057,0,.009)
 k.window.position.set(-1.154,0,0)
 cyl(k.window,caseBlue,0,0,0,.134,1.645)
 const extractor=benchGroup(k.window,'B7'),collar=benchGroup(k.window,'B8')
 box(extractor,blue,.189,.028,.128,1.061,.054,.026,.007)
 lathe(collar,machined,[[.529,.139],[.551,.139],[.551,.128],[.529,.128],[.529,.139]])
 for(const x of [-.615,.596])cyl(k.window,machined,x,0,0,.139,.022)
 handle.position.set(-1.723,0,0)
 cyl(handle,caseBlue,0,0,0,.17,.138)
 box(handle,blue,-.02,.033,.179,.145,.115,.138,.024)
 tube(handle,blue,[[-.023,.039,.177],[-.032,.041,.241],[-.046,.031,.287],[-.062,-.018,.32],[-.082,-.141,.352],[-.113,-.281,.385],[-.124,-.319,.394]],.045)
 bead(handle,caseBlue,-.126,-.344,.399,.102)
 k.pullPoint=new V(-.126,-.344,.399)
 // The fixed box and its separate floorplate share the original tray pose.
 mag.position.set(-.913,-.525,0)
 // The loose-body path consumes one closed convex mesh at a time. Four
 // separate walls leave the centre open in both views of the game tray.
 for(const side of [-1,1])box(mag,oxide,0,.19075,side*.1185,.87,.3945,.018,.004)
 for(const side of [-1,1])box(mag,oxide,side*.4225,.19075,0,.025,.3945,.219,.005)
 box(benchGroup(mag,k.basePlate),blue,.018,-.028,0,1.089,.043,.317,.019)
 const triggerGuard=benchGroup(g,'B4')
 box(triggerGuard,oxide,-1.89025,-.503,0,1.0845,.044,.296,.014)
 box(triggerGuard,oxide,-.32475,-.503,0,.3065,.044,.296,.014)
 for(const side of [-1,1])box(triggerGuard,oxide,-.913,-.503,side*.138,.87,.044,.02,.004)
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
 guard(triggerGuard,blue,[[-2.264,-.502],[-2.209,-.559,-2.203,-.666],[-2.185,-.819,-2.106,-.88,-1.926,-.88],
  [-1.755,-.88,-1.678,-.815,-1.666,-.671],[-1.661,-.565,-1.593,-.507]],
  [[-2.195,-.537],[-2.164,-.577,-2.164,-.658],[-2.148,-.797,-2.073,-.834,-1.928,-.834],
  [-1.787,-.834,-1.714,-.785,-1.707,-.661],[-1.705,-.577,-1.678,-.537]],.083)
 trigger.position.set(-1.801,-.512,0)
 contour(trigger,machined,[[-.28,.035],[-.24,-.04,-.242,-.236,-.076,-.258],[-.199,-.165,-.17,-.02,-.129,.035]],.057,0,.006)
 engraving(g,'Mod. 98',-.359,.018,-.186,.259,.051)
 for(const part of [g,barrel,frontBand,rearBand,bandSpring,lug,crossBolt,stop,stopPin,lower,upper,buttPlate,
  disc,foresight,sight,frontBase,hood,rearBase,slider,sightPin,rod,triggerGuard])flatten(part)
 return {...k,port:[-.952,0,.156],tip:5.24,well:-.478,feedX:-.913,spacing:.054}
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
 g.userData.bench='A1'
 slide.userData.bench='A2'
 k.window.userData.bench='A3'
 trigger.userData.bench='B2'
 mag.userData.bench='B5'
 const ring=benchGroup(slide,'A4'),foresight=benchGroup(slide,'D1'),sight=benchGroup(slide,'D2')
 const plug=benchGroup(slide,'A5'),hammerPin=benchGroup(g,'A6'),searPin=benchGroup(g,'A7')
 const housingPin=benchGroup(g,'A8'),tubeCover=benchGroup(g,'A9')
 const rearGrip=benchGroup(g,'C3'),buttonTrim=benchGroup(g,'B3')
 const safety=benchGroup(g,'B7'),gripSafety=benchGroup(g,'B8'),catchLock=benchGroup(g,'B9')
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
 const sockets=[[-1.74,-1.451,.074],[-2.312,-3.033,.074],[-2.527,-.645,.056],[-2.31,-.841,.035],[-3.147,-3.292,.045]]
 for(const [x,y,r] of sockets)sideWall.holes.push(new T.Path(aperture(x,y,r)))
 for(const side of [-1,1]){
  const wall=contour(g,blue,sideWall,skin,side*(opening.d+bevel+skin/2),bevel)
  // Keep the broad frame bevel on its outline, but limit it to a narrow
  // rim around the small openings left by detached pins and grip sleeves.
  const p=wall.geometry.attributes.position
  for(const [x,y,r] of sockets)for(let i=0;i<p.count;i++){
   const dx=p.getX(i)-x,dy=p.getY(i)-y,d=Math.hypot(dx,dy)
   if(d<r-.001){
    const scale=(r-(r-d)*.125)/d
    p.setXY(i,x+dx*scale,y+dy*scale)
   }
  }
  wall.geometry.computeVertexNormals()
 }
 contour(g,blue,[opening.top(opening.w),...front,opening.lower.toArray()],depth,0,0)
 contour(g,blue,[opening.back.toArray(),...rear,opening.top(-opening.w)],depth,0,0)
 box(g,oxide,-.299,-.471,0,5.148,.03,.746,.006)
 cyl(buttonTrim,blue,-.64,-1.172,-.399,.121,.093,'z',.115)
 rivet(catchLock,-.635,-1.135,.371,1,.058,true,caseBlue)
 cyl(catchLock,caseBlue,-.635,-1.135,.339,.034,.073,'z',.034,18)
 cyl(searPin,steel,-2.31,-.841,0,.029,.742,'z',.029,20)
 cyl(housingPin,steel,-3.147,-3.292,0,.039,.742,'z',.039,20)
 for(const s of [-1,1]){
  const z=s*.37
  rivet(searPin,-2.31,-.841,z,s,.032)
  rivet(housingPin,-3.147,-3.292,z,s,.041)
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
  // The stock loft bulges on both sides. Trim only the hidden back
  // against the frame so it cannot protrude into the opening.
  const p=panel.geometry.attributes.position
  for(let i=0;i<p.count;i++)p.setZ(i,s*Math.max(s*p.getZ(i),edge-.386))
  panel.geometry.computeVertexNormals()
  panel.rotation.z=PI/2;panel.position.z=s*.386;panel.name='walnut'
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
 tube(lanyard,blue,[[-3.08,-3.424,0],[-3.114,-3.559,0],[-3.211,-3.581,0],[-3.263,-3.528,0],[-3.236,-3.39,0]],.031)
 contour(gripSafety,caseBlue,[[-3.231,-.663],[-3.383,-.665,-3.477,-.6],[-3.521,-.647,-3.499,-.7],
  [-3.452,-.795,-3.126,-.878,-2.902,-1.006],[-2.702,-1.111,-2.696,-1.321,-2.809,-1.728],
  [-2.566,-1.69],[-2.471,-1.073]],.522,0,.018)
 contour(rearGrip,blue,[[-2.802,-1.729],[-3.422,-3.354],[-3.385,-3.425],[-3.149,-3.453],[-2.577,-1.716]],.488,0,.024)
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
 contour(slide,blue,[...sole,...back],.118,-.316,.012)
 contour(slide,blue,[...sole,[.146,.197],[.139,.053],[.131,-.022,.063,-.027],[-.752,-.027],
  [-.875,-.025,-.934,.01,-.945,.107],[-.947,.197],...back],.118,.316,.012)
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
 box(slide,oxide,-.289,-.408,0,4.985,.108,.684,.024)
 box(slide,blue,-2.702,-.125,0,.191,.654,.572,.058)
 // Keep the lower channel clear when the surrounding shell travels back.
 for(const s of [-1,1])box(slide,blue,2.688,-.286,s*.288,1.439,.234,.077,.026)
 const nose=outline([[-.278,-.231],[-.203,-.231],[-.128,-.323],[.128,-.323],[.203,-.231],
  [.278,-.231],[.278,-.525],[.278,-.679,.154,-.803,0,-.803],[-.154,-.803,-.278,-.679,-.278,-.525]])
 const hole=new T.Path()
 hole.absarc(0,-.528,.179,0,2*PI,true)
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
 // The barrel highlight follows the short visual recoil independently.
 k.window.position.set(0,0,0)
 cyl(k.window,machined,-.423,0,0,.324,1.262)
 cyl(k.window,machined,-.417,0,0,.335,1.051)
 muzzle(k.window,.016,3.54,.231,machined)
 box(k.window,oxide,-1.017,.083,.263,.054,.307,.039)
 engraving(slide,'MODEL OF 1911. U.S. ARMY',1.688,-.048,.39,2.289,.129)
 engraving(slide,'COLT’S PT. F.A. MFG. CO.',1.615,.014,-.39,2.161,.113)
 engraving(slide,'HARTFORD, CT. U.S.A.',1.615,-.112,-.39,1.795,.109)
 engraving(g,'Nº 45178',.701,-.739,.374,.811,.119)
 k.pullPoint=new V(-1.725,-.119,.396)
 k.hammer=group(root,-2.78,-.532,0)
 k.hammer.userData.bench='B1'
 contour(k.hammer,caseBlue,[[-.093,-.119],[.088,-.054],[.071,.523],[.042,.74,-.034,.793],
  [-.099,.843,-.146,.794,-.19,.791],[-.273,.796,-.418,.89],[-.511,.91,-.534,.837,-.459,.789],
  [-.294,.743,-.212,.572,-.163,.351],[-.127,.166,-.093,-.119]],.162,0,.014)
 for(let i=0;i<7;i++)box(k.hammer,oxide,-.476+i*.032,.9-.014*i,0,.012,.033,.186).rotation.z=-.57
 rivet(hammerPin,-2.527,-.645,.37,1,.064)
 cyl(hammerPin,caseBlue,-2.527,-.645,0,.048,.744,'z',.048,24)
 cyl(tubeCover,caseBlue,-1.571,-.657,-.381,.033,1.301)
 for(const x of [-2.171,-.998])cyl(tubeCover,blue,x,-.657,-.386,.048,.202)
 contour(safety,blue,[[-2.699,-.613],[-2.641,-.441,-2.503,-.444],[-2.213,-.486,-2.128,-.577],
  [-2.117,-.625,-2.293,-.694],[-2.584,-.792,-2.68,-.714,-2.699,-.613]],.067,-.391,.018)
 cyl(safety,caseBlue,-2.553,-.625,-.439,.079,.039,'z')
 for(let i=0;i<5;i++)box(safety,caseBlue,-2.349,-.529-i*.029,-.468,.34,.014,.087,.004)
 k.stop=group(root,.10,-.66,-.414)
 k.stop.userData.bench='B4'
 cyl(k.stop,caseBlue,.002,-.002,.414,.077,.762,'z')
 cyl(k.stop,machined,.002,-.002,.797,.066,.022,'z')
 contour(k.stop,caseBlue,[[.07,-.062],[-.604,-.068],[-.838,-.097,-.977,-.04],[-1.028,.06,-.89,.126,-.821,.128],
  [-.539,.083],[.011,.081],[.078,.079,.104,-.016,.07,-.062]],.059,0,.014)
 for(let i=0;i<5;i++)box(k.stop,oxide,-.776,-.037+i*.031,-.067,.357,.016,.062)
 for(const part of [g,slide,ring,plug,hammerPin,searPin,housingPin,tubeCover,foresight,sight,rearGrip,
  buttonTrim,safety,gripSafety,catchLock,lanyard,k.hammer,k.stop])flatten(part)
 magBody(k,COLT)
 k.releaseButton.userData.bench='B3'
 const foot=mag.children.find(m=>m.position.y<-shapes(COLT).box.length)
 foot.userData.bench=k.basePlate
 // Keep the rows level while their centres follow the sloping tray.
 const spacing=2*coltRoundRadius/Math.cos(gripAngle)
 pistolMagazine(mag,spacing)
 return {...k,port:[-1.18,0,.407],tip:3.54,well:-.496,feedX:mag.position.x+mag.position.y*Math.tan(gripAngle),spacing}
}
