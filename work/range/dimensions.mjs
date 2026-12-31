import {CylinderGeometry,Vector2} from 'three'
import {KAR,COLT,gripAngle} from './catalog.mjs'
export const coltRoundRadius=.2
const rollerFraction=.075
export const padTravel=.16
// Local travel basis of the three in-plane coordinates, in scene units and radians.
export const planeTravel=Object.freeze({x:-.213,y:-.112,zAngle:.034})

// Share the sloping edge of the rendered grip with the section solver.
export function coltOpening(){
 const {socket}=shapes(COLT),w=socket.w/2,d=socket.d/2
 const home=new Vector2(-1.532,-1.156)
 const front=new Vector2(-1.545,-3.636),rear=new Vector2(-3.248,-3.461)
 const axis=new Vector2(Math.cos(gripAngle),Math.sin(gripAngle)),up=new Vector2(-axis.y,axis.x)
 const cut=(a,b,x)=>a.clone().lerp(b,(home.dot(axis)+x-a.dot(axis))/(b.dot(axis)-a.dot(axis)))
 const lower=cut(front,rear,w),back=cut(front,rear,-w)
 const start=new Vector2(-2.798,-.495),end=new Vector2(2.225,-.497)
 return {home,front,rear,lower,back,start,end,top:x=>cut(start,end,x).toArray(),
  w,d,bottom:lower.clone().sub(home).dot(up)}
}
// Scene units only. The button and its plate collider share one local pose.
export function shapes(id){
 const reach=[1.2,1.03,1.12,1.46][id],radius=[.182,.223,.112,.207][id],tube=id?.303:.237,wall=.019
 // The visible liner and the outer shell are distinct surfaces. The lower
 // roller sits tangent to the liner when its support is unloaded.
 const guide=[.198,.237,.122,.222][id],rollerRadius=rollerFraction*reach
 const width=id===COLT?1.14:id?.52:.506,depth=id===COLT?.45:id?.31:.296
 return {reach,radius,tube,wall,guide,rim:radius+(id===KAR?.006:.01),half:[.695,.77,.492,.5][id],
  roller:{radius:rollerRadius,x:.14*reach,y:-guide-rollerRadius,stem:rollerRadius/2,depth:.168},
  pin:{axisY:id<KAR?.071:0,x:.32,y:.145,r:.024,top:.174,bottom:.055},
  box:{w:width,d:depth,length:id===COLT?2.545:id?2.32:2.58,round:.032},
  button:id===COLT?{home:[-.64,-1.172,-.479],direction:[0,0,1],travel:.035,r:.114,thickness:.076}:id?{home:[1.616,-.52,-.246],direction:[0,0,1],travel:.035,r:.076,thickness:.058}:
   {home:[1.849,0,-.504],direction:[0,-1,0],travel:.03,w:.043,h:.217,d:.348},
  socket:{w:id===COLT?width+.1:id?.6:.64,d:id?depth+.129:.422,length:id===KAR?.4:id?.77:.52,innerW:width+.006,innerD:depth+.004}}
}
// A local pivot supports the moving contact. The arm spans six roller radii.
// Both the mesh and the contact Jacobian read this same circular arc.
export function padArc(id,q,size=1){
 const sense=id?-1:1,r=sense*rollerFraction*6*size,angle=-q/r
 const sin=Math.sin(angle),cos=Math.cos(angle)
 return {angle,r,dx:r*(cos-1),dy:r*sin,sin,cos}
}
// The same indexed surfaces drive the guided contacts and the displayed rings.
const rings=[]
export function roundParts(id){
 if(rings[id])return rings[id]
 const {guide,rim,roller,reach,half,pin}=shapes(id)
 const ring=(r,h,open=false)=>new CylinderGeometry(r,r,h,48,1,open)
 return rings[id]={
  guide:ring(guide,2*half+reach,true),rim:ring(rim,.053),
  pin:ring(pin.r,.046),roller:ring(roller.radius,roller.depth)
 }
}
