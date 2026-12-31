import * as T from 'three'
import {common,add,box,cyl,tube,lathe,rivet,muzzle,stamp,flatten} from './models.mjs'
import {stock,contour,bead,benchGroup,blued,walnut} from './classic-art.mjs'

// Museum silhouette C2085014. All interaction points are the game's shared
// long-prop coordinates, independent of the dimensions of the reference.
const iron=blued(0x323739,.57),edge=blued(0x686966,.47),oxide=blued(0x212528,.59)
const brass=blued(0x947141,.56),slate=blued(0x484f52,.49)
const PI=Math.PI
function band(g,m,x,y,w,r,h){
 const a=x-w/2,b=x+w/2,i=r-.023
 const part=lathe(g,m,[[a,i],[a,r-.006],[a+.008,r],[b-.008,r],[b,r-.006],[b,i],[a,i]])
 part.geometry.scale(h/r,1,1)
 part.position.y=y
}
// Give the three wooden shells their own curved outside and open channel.
// Rows describe the drawn silhouette. Local Z runs along its length.
function forewood(g,m,side,rows){
 const profile=new T.Shape()
 profile.moveTo(.12,0)
 profile.lineTo(.19,0)
 profile.bezierCurveTo(.189,.151,.121,.194,0,.194)
 profile.bezierCurveTo(-.121,.194,-.189,.151,-.19,0)
 profile.lineTo(-.12,0)
 profile.absarc(0,0,.12,PI,0,true)
 const geo=new T.ExtrudeGeometry(profile,{depth:rows.length-1,steps:rows.length-1,curveSegments:16,bevelEnabled:false})
 const p=geo.attributes.position
 for(let i=0;i<p.count;i++){
  const [x,h,r]=rows[Math.round(p.getZ(i))],u=p.getX(i),v=p.getY(i)
  const outside=Math.hypot(u,v)>.15
  p.setXYZ(i,x,side*v*(outside?h/.194:1),-side*u*(outside?r/.19:1))
 }
 geo.computeVertexNormals()
 add(g,geo,m)
}
function boxMagazine(mag){
 // Keep the indexed skin first for the cutaway. Raised seams remain separate
 // convex surfaces on the detachable object.
 mag.position.set(-.913,-.525,0)
 const rise=.25,heel=-.432
 const skin=box(mag,slate,0,-.015,0,.795,.834,.251,.032)
 const p=skin.geometry.attributes.position
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i)
  // Shear just the bottom bevel. Warping all the rows leaves slightly
  // concave triangles at the corners of the otherwise convex skin.
  if(y<0)p.setY(i,y+(x+.3975)*rise)
 }
 skin.geometry.computeVertexNormals()
 for(const s of [-1,1]){
  for(const x of [-.259,.119]){
   const y=heel+.016+rise*(x+.3975)
   box(mag,iron,x,y*.5+.15,s*.127,.047,-y+.375,.017,.008)
  }
 }
 box(mag,iron,0,heel+rise*.3975-.004,0,.797,.034,.263,.013).rotation.z=Math.atan(rise)
}
function crossPin(parent,id,x,y,z,r){
 const pin=benchGroup(parent,id)
 cyl(pin,slate,x,y,0,r*.68,z*2,'z',r*.68,20)
 for(const side of [-1,1])rivet(pin,x,y,z*side,side,r,side>0,edge)
 flatten(pin)
}
function screw(parent,id,x,y,angle,m=iron){
 const part=benchGroup(parent,id)
 part.position.set(x,y,0)
 part.rotation.z=angle
 cyl(part,m,0,.032,0,.021,.077,'y',.018,16)
 cyl(part,m,0,0,0,.041,.016,'y',.035,24)
 box(part,oxide,0,-.009,0,.063,.004,.009).rotation.y=.49
 flatten(part)
}
function swivel(part,x,y,angle){
 const ring=contour(part,iron,[[-.114,.058],[-.103,.1,.103,.1,.114,.058],[.131,-.041],[.13,-.103,-.13,-.103,-.131,-.041]],
  .027,0,.004,[[-.092,.045],[-.105,-.035],[-.104,-.07,.104,-.07,.105,-.035],[.092,.045],[.085,.076,-.085,.076,-.092,.045]])
 ring.position.set(x,y,0)
 ring.rotation.y=angle
}
function pierced(g,m,shape,holes,depth,z){
 for(const [x,y,r] of holes){
  const path=new T.Path()
  path.absarc(x,y,r,0,PI*2)
  shape.holes.push(path)
 }
 const geo=new T.ExtrudeGeometry(shape,{depth,bevelSize:.001,bevelThickness:.001,bevelSegments:1,curveSegments:10})
 return add(g,geo,m,0,0,z-depth/2)
}

export function smle(){
 const k=common(),{body:g,mag,trigger,handle,window}=k
 k.code='B047'
 k.root.name='SMLE Mk III'
 // 1913 Lithgow, not the simplified III*. The sloped box bottom stays
 // with its shell. The extra controls are display pieces, not mechanisms.
 k.moreParts={
  A1:'机身与桥座',A2:'枪管',A3:'前鼻帽与护翼',A4:'护木中箍',A5:'鼻帽横螺钉',
  A6:'鼻帽底螺钉',A7:'中箍横螺钉',A8:'下护木横栓',
  B1:'枪栓体与球柄',B2:'斜底盒匣',B3:'扳机',B4:'扳机护圈与底框',B5:'侧面隔片',
  B6:'保险拨片',B7:'机尾钮',B8:'底框前螺钉',B9:'底框后螺钉',B10:'侧拨片压片',B11:'压片槽头螺钉',
  C6:'前端挂环',C7:'木托背带环',C8:'中箍背带环',C9:'托侧黄铜铭牌',C10:'铭牌螺钉',
  C11:'托底小盖',C12:'托底板上螺钉',C13:'托底板下螺钉',C14:'前挂环横螺钉',C15:'前挂环座',C16:'后背带环座',
  D1:'准星片',D2:'表尺板',D3:'侧面表盘',D4:'侧表指针',D5:'侧表后照门',
  D6:'表尺护耳',D7:'表尺游标',D8:'表尺横调钮',D9:'表尺轴销',D10:'表尺座',D11:'侧表双孔轴帽',D12:'表尺座螺钉'
 }
 g.userData.bench='A1'
 handle.userData.bench=window.userData.bench='B1'
 mag.userData.bench='B2'
 trigger.userData.bench='B3'
 const barrel=benchGroup(g,'A2'),cap=benchGroup(g,'A3'),banding=benchGroup(g,'A4')
 const guard=benchGroup(g,'B4'),lower=benchGroup(g,'C1'),front=benchGroup(g,'C2'),rear=benchGroup(g,'C3')
 const cutoff=benchGroup(g,'B5'),lever=benchGroup(g,'B6'),tail=benchGroup(window,'B7')
 const springPlate=benchGroup(g,'B10'),plateScrew=benchGroup(g,'B11')
 const butt=benchGroup(g,'C4'),heel=benchGroup(g,'C5'),sling=benchGroup(g,'C6')
 const backLoop=benchGroup(g,'C7'),midLoop=benchGroup(g,'C8'),disc=benchGroup(g,'C9')
 const discScrew=benchGroup(g,'C10'),lid=benchGroup(g,'C11')
 const frontMount=benchGroup(g,'C15'),backMount=benchGroup(g,'C16')
 const post=benchGroup(g,'D1'),sight=benchGroup(g,'D2'),dial=benchGroup(g,'D3')
 const pointer=benchGroup(g,'D4'),eye=benchGroup(g,'D5'),ears=benchGroup(g,'D6')
 const slide=benchGroup(g,'D7'),windage=benchGroup(g,'D8'),seat=benchGroup(g,'D10')
 const dialCap=benchGroup(g,'D11'),sightScrew=benchGroup(g,'D12')
 const wood=walnut(),top=walnut()
 wood.color.setHex(0x714027)
 top.color.setHex(0x805033)
 // Broad comb, a short curved wrist and a brass inset confined to one side.
 const back=stock(butt,wood,[
  [-5.191,-.493,-1.572,.159],[-5.153,-.48,-1.594,.178],[-5.02,-.468,-1.554,.19],
  [-4.67,-.447,-1.428,.2],[-4.173,-.401,-1.233,.193],[-3.721,-.366,-1.067,.177],
  [-3.484,-.353,-1.003,.158],[-3.184,-.342,-.944,.149],[-3.067,-.333,-.925,.146],
  [-3.04,-.33,-.921,.145],[-3.01,-.326,-.906,.144],[-2.996,-.323,-.889,.143],
  [-2.983,-.319,-.841,.142],[-2.962,-.314,-.789,.14],[-2.923,-.307,-.749,.14],[-2.855,-.293,-.706,.142],
  [-2.662,-.237,-.638,.153],[-2.451,-.167,-.571,.163],[-2.302,-.102,-.521,.183]
 ],.72)
 const plate=stock(heel,brass,[[-5.281,-.556,-1.56,.143],[-5.268,-.514,-1.586,.156],[-5.236,-.496,-1.602,.161],[-5.19,-.491,-1.58,.164]],.72)
 for(const piece of [back,plate]){
  const p=piece.geometry.attributes.position
  for(let j=0;j<p.count;j++){
   const x=p.getX(j),fade=T.MathUtils.smoothstep(-x,4.19,5.19)
   p.setX(j,x-.145*(p.getY(j)+.5)*fade)
  }
  piece.geometry.computeVertexNormals()
 }
 for(const [key,y] of [['C12',-.705],['C13',-1.375]])screw(g,key,-5.287-.145*(y+.5),y,-PI/2+.144,brass)
 lid.position.set(-5.218,-.99,0)
 lid.rotation.z=.144
 cyl(lid,oxide,.006,0,0,.105,.012).scale.x=1.98
 cyl(lid,brass,-.004,0,0,.099,.015).scale.x=2
 box(lid,edge,-.017,-.154,0,.017,.024,.084,.006)
 cyl(lid,brass,-.002,.188,0,.022,.158,'z')
 const inset=lathe(disc,brass,[[.179,.02],[.179,.115],[.198,.117],[.206,.11],[.206,.02],[.179,.02]])
 inset.rotation.set(PI/2,0,0)
 inset.position.set(-4.618,-1.04,0)
 cyl(discScrew,iron,-4.618,-1.04,.191,.016,.057,'z')
 rivet(discScrew,-4.618,-1.04,.206,1,.023,true,brass)
 stamp(butt,'12 / 13',-4.912,-.943,.194,.162,.061).material.opacity=.56
 box(backMount,iron,-4.489,-1.364,0,.246,.042,.115,.015).rotation.z=.376
 box(backMount,slate,-4.481,-1.419,0,.079,.091,.132,.013)
 rivet(backMount,-4.481,-1.436,.066,1,.023)
 swivel(backLoop,-4.477,-1.539,1.38)
 // The side walls leave an opening between them for the visible box.
 for(const s of [-1,1]){
  contour(lower,wood,[[-2.094,-.041],[-1.893,-.034],[-1.865,-.086,-1.768,-.088],[-1.61,-.087],[-1.527,-.083,-1.514,-.043],
   [-.43,-.016],[-.43,-.402],[-2.09,-.477]],.047,s*.173,.012)
 }
 crossPin(g,'A8',-.359,-.226,.198,.044)
 box(lower,wood,-1.732,-.291,0,.729,.348,.311,.033)
 forewood(lower,wood,-1,[[-.447,.41,.211],[-.209,.393,.207],[.16,.362,.201],[.745,.34,.193],[1.86,.315,.187],
  [2.12,.285,.184],[2.264,.278,.183],[2.747,.25,.18],[3.572,.233,.171],[4.76,.212,.165],[4.895,.192,.159]])
 forewood(rear,top,1,[[-.473,.138,.171],[-.432,.163,.187],[-.318,.193,.2],[-.19,.195,.201],[.31,.195,.194],[.413,.183,.187]])
 forewood(front,top,1,[[.639,.132,.179],[1.446,.135,.186],[1.684,.17,.187],[1.831,.196,.185],[2.065,.205,.185],
  [2.308,.181,.182],[2.516,.187,.181],[4.438,.181,.168],[4.756,.166,.163],[4.915,.127,.153]])
 muzzle(barrel,-.463,5.24,.106,iron)
 cyl(barrel,oxide,-.463,0,0,.106,.018)
 band(banding,iron,2.38,-.043,.132,.228,.262)
 box(banding,iron,2.38,-.303,0,.115,.102,.08,.021)
 crossPin(g,'A7',2.38,-.332,.046,.038)
 swivel(midLoop,2.38,-.425,1.235)
 band(cap,iron,5.004,-.034,.261,.181,.208)
 box(cap,iron,4.746,-.211,0,.79,.092,.212,.026).rotation.z=.031
 box(cap,slate,4.395,-.279,0,.148,.124,.143,.019)
 cyl(cap,iron,5.138,-.173,0,.068,.22)
 cyl(cap,edge,5.239,-.173,0,.072,.037)
 crossPin(g,'A5',4.994,-.153,.141,.036)
 screw(g,'A6',4.641,-.268,.031)
 const lug=new T.Shape()
 lug.moveTo(4.064,-.205).lineTo(4.193,-.205).lineTo(4.193,-.269)
 lug.quadraticCurveTo(4.192,-.319,4.128,-.319).quadraticCurveTo(4.064,-.319,4.064,-.269)
 pierced(frontMount,slate,lug,[[4.128,-.276,.028]],.162,0)
 crossPin(g,'C14',4.128,-.276,.082,.037)
 swivel(sling,4.115,-.381,1.21)

 // Metal wrist and raised shallow bridge.
 stock(g,iron,[[-2.327,-.112,-.529,.182],[-2.292,-.068,-.517,.21],[-2.154,-.024,-.501,.216],[-2.08,-.031,-.482,.201]],.58)
 for(const s of [-1,1]){
  box(g,iron,-1.32,-.026,s*.149,1.643,.079,.066,.018)
  box(g,slate,-1.486,.064,s*.156,.173,.198,.071,.019)
 }
 stamp(g,'LITHGOW',-2.197,-.227,.218,.154,.035)
 stamp(g,'1913',-2.197,-.281,.219,.093,.039)
 contour(cutoff,slate,[[-1.52,-.016],[-.746,-.011],[-.699,-.036],[-.736,-.065],[-1.366,-.067],[-1.446,-.095],[-1.519,-.087]],.032,.201,.006)
 rivet(cutoff,-.744,-.042,.218,1,.022)
 box(cutoff,iron,-1.433,-.071,.244,.146,.029,.077,.009)
 contour(lever,iron,[[-2.236,-.221],[-2.265,-.195,-2.189,-.028],[-2.117,.097],[-2.065,.09],[-2.058,.047],[-2.154,-.184]],.035,-.215,.009)
 // Period Mk III photos show the folded side eye and lever at one boss,
 // with a narrow outer strap and a single slotted head below it.
 cyl(lever,iron,-2.206,-.185,-.258,.02,.07,'z')
 cyl(lever,edge,-2.206,-.185,-.292,.024,.019,'z',.021)
 const strap=new T.Shape()
 strap.moveTo(-2.261,-.178).bezierCurveTo(-2.263,-.104,-2.15,-.112,-2.151,-.183)
 strap.bezierCurveTo(-2.157,-.23,-2.144,-.287,-2.127,-.317).bezierCurveTo(-2.112,-.385,-2.231,-.405,-2.235,-.335)
 strap.bezierCurveTo(-2.227,-.267,-2.263,-.23,-2.261,-.178)
 pierced(springPlate,slate,strap,[[-2.206,-.185,.023],[-2.181,-.334,.022]],.014,-.274)
 cyl(plateScrew,iron,-2.181,-.334,-.237,.019,.086,'z')
 rivet(plateScrew,-2.181,-.334,-.279,-1,.041,true,slate)
 for(let i=0;i<5;i++)box(lever,edge,-2.138+i*.013,.021+i*.015,-.243,.039,.005,.006).rotation.z=-.57
 band(g,iron,-1.486,.016,.172,.203,.204)
 cyl(g,iron,-.612,0,0,.172,.251)
 cyl(g,slate,-.487,0,0,.173,.04)
 // One continuous frame around the box opening.
 box(guard,iron,-1.748,-.47,0,.841,.067,.303,.014)
 box(guard,iron,-.419,-.413,0,.14,.04,.302,.012)
 for(const s of [-1,1])box(guard,iron,-.916,-.444,s*.147,.901,.042,.023,.007).rotation.z=.065
 screw(g,'B8',-.425,-.439,.035)
 screw(g,'B9',-2.187,-.508,.093)
 contour(guard,iron,[[-2.18,-.49],[-2.122,-.552,-2.191,-.86,-1.918,-.871],
  [-1.654,-.899,-1.611,-.86,-1.552,-.77],[-1.46,-.629,-1.502,-.545,-1.353,-.514],[-1.353,-.491]],.088,0,.008,
  [[-2.103,-.531],[-2.051,-.65,-2.11,-.818,-1.898,-.827],[-1.694,-.851,-1.644,-.821,-1.59,-.747],[-1.535,-.648,-1.544,-.576,-1.481,-.526]])
 trigger.position.set(-1.801,-.512,0)
 contour(trigger,slate,[[-.158,.038],[-.083,.012],[-.158,-.087,-.188,-.174,-.108,-.226],
  [-.194,-.21,-.228,-.139,-.193,-.064]],.057,0,.006)
 boxMagazine(mag)
 window.position.set(-1.154,0,0)
 cyl(window,edge,0,0,0,.125,1.65)
 box(window,slate,.026,.047,.122,1.01,.047,.028,.008)
 lathe(tail,iron,[[-1.219,0],[-1.216,.08],[-1.196,.098],[-1.132,.098],[-1.099,.087],[-1.056,.121],[-.82,.121],[-.82,0]])
 box(tail,slate,-1.161,.075,0,.131,.084,.111,.019)
 handle.position.set(-1.723,0,0)
 cyl(handle,slate,0,0,0,.156,.13)
 box(handle,iron,0,.014,.177,.13,.116,.148,.018)
 tube(handle,slate,[[0,.02,.2],[-.002,.028,.266],[-.023,.019,.314],[-.043,-.031,.345],[-.107,-.294,.398]],.045)
 bead(handle,iron,-.126,-.344,.399,.109)
 k.pullPoint=new T.Vector3(-.126,-.344,.399)
 // The muzzle wings belong to the nose cap. The front blade, rear
 // protector and folded side sight are separate visible pieces.
 box(cap,iron,4.997,.173,0,.246,.086,.286,.019)
 box(post,slate,5.013,.212,0,.118,.027,.101,.006)
 box(post,edge,5.013,.232,0,.075,.081,.032,.008)
 box(ears,iron,.536,.12,0,.249,.047,.31,.012)
 box(seat,iron,.955,.141,0,.884,.047,.137,.007).rotation.z=-.021
 box(seat,iron,1.342,.147,0,.118,.068,.149,.013)
 const leaf=contour(sight,slate,[[.501,-.082],[1.393,-.082],[1.393,.082],[.501,.082]],.052,0,.003,
  [[.644,-.04],[.644,.04],[1.26,.04],[1.26,-.04]])
 leaf.rotation.set(PI/2,0,-.015,'ZXY')
 leaf.position.set(0,.231,0)
 cyl(sightScrew,iron,1.175,.157,0,.014,.037,'y')
 cyl(sightScrew,edge,1.175,.18,0,.027,.013,'y')
 box(sightScrew,oxide,1.175,.187,0,.048,.003,.006).rotation.y=.45
 box(slide,oxide,.753,.237,0,.114,.034,.226,.008)
 cyl(windage,slate,.538,.227,0,.034,.37,'z')
 const notch=contour(windage,iron,[[-.095,-.024],[-.095,.052],[-.02,.052],[0,.031],[.02,.052],[.095,.052],[.095,-.024]],.047,0,.003)
 notch.rotation.y=PI/2
 notch.position.set(.538,.225,0)
 for(const s of [-1,1]){
  contour(cap,iron,[[4.875,.17],[4.892,.304,4.959,.322],[5.102,.334,5.125,.282],[5.117,.18]],.038,s*.13,.009)
  contour(ears,iron,[[.428,.054],[.443,.291,.495,.319],[.576,.327,.639,.289,.641,.04]],.036,s*.157,.009)
  rivet(windage,.538,.227,s*.175,s,.06,true,slate)
  box(slide,oxide,.753,.198,s*.097,.114,.094,.03,.008)
 }
 crossPin(g,'D9',1.343,.192,.085,.045)
 for(let i=0;i<10;i++)for(const s of [-1,1])box(sight,oxide,.83+i*.047,.222-i*.0007,s*.061,.009,.006,i%2?.016:.031)
 cyl(dial,iron,1.68,-.145,-.192,.152,.04,'z')
 cyl(dial,slate,1.68,-.145,-.213,.134,.012,'z')
 for(let j=0;j<=12;j++){
  const a=PI*(j/12-.34)
  box(dial,edge,1.68+.112*Math.cos(a),-.145+.112*Math.sin(a),-.221,.015,.005,.005).rotation.z=a
 }
 const needle=new T.Shape()
 needle.moveTo(.281,.019).lineTo(.09,.032).quadraticCurveTo(.034,.04,.015,.065)
 needle.lineTo(-.019,.063).lineTo(-.108,0).lineTo(-.019,-.063).lineTo(.015,-.065)
 needle.quadraticCurveTo(.034,-.04,.09,-.032).lineTo(.281,-.019)
 const arm=pierced(pointer,iron,needle,[[0,0,.045]],.024,-.235)
 arm.position.set(1.68,-.145,arm.position.z)
 arm.rotation.z=.236
 cyl(dialCap,oxide,1.68,-.145,-.233,.042,.029,'z')
 const face=new T.Shape()
 face.absarc(0,0,.056,0,2*PI)
 const capFace=pierced(dialCap,slate,face,[[-.017,-.02,.008],[.017,.02,.008]],.012,-.254)
 capFace.position.set(1.68,-.145,capFace.position.z)
 bead(pointer,edge,1.94,-.081,-.233,.025)
 const hub=new T.Shape()
 hub.absarc(-2.206,-.185,.053,0,2*PI)
 pierced(eye,slate,hub,[[-2.206,-.185,.023]],.018,-.252)
 box(eye,iron,-2.06,-.209,-.252,.271,.039,.015,.004).rotation.z=-.163
 const aperture=lathe(eye,slate,[[-.018,.027],[-.018,.053],[.018,.053],[.018,.027],[-.018,.027]])
 aperture.rotation.set(PI/2,0,0)
 aperture.position.set(-1.908,-.234,-.252)
 for(const part of [g,barrel,cap,banding,guard,cutoff,lever,tail,lower,front,rear,butt,heel,sling,backLoop,midLoop,disc,discScrew,lid,
  springPlate,plateScrew,frontMount,backMount,post,sight,sightScrew,dial,dialCap,pointer,eye,ears,slide,windage,seat,window,handle])flatten(part)
 return {...k,port:[-.952,0,.156],tip:5.24,well:-.478,feedX:-.913,spacing:.05859}
}
