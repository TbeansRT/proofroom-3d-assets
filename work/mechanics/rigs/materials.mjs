// SI exhibit data. Only the visible table, mountings and anvil are grounded.
const materials={
  frame:{density:460,friction:.45,restitution:.03,color:'#253e56'},
  steel:{density:395,friction:.28,restitution:.02,color:'#9aafc0'},
  blue:{density:275,friction:.36,restitution:.02,color:'#087687'},
  brass:{density:320,friction:.4,restitution:.025,color:'#dfac4a'},
  red:{density:275,friction:.36,restitution:.02,color:'#bf5443'}
}
const box=(...size)=>({type:'box',size})
const plate=(outline,depth,holes=[])=>({type:'plate',outline,depth,holes})
const part=(id,name,material,p,shape)=>({id,name,material,p,shape})
const fixture=(id,name,material,p,shape,source)=>({...part(id,name,material,p,shape),fixed:true,source})
const mount=(id,name,a,b,pa,pb,source)=>({id,name,type:'fixed',a,b,pa,pb,source})
const table=()=>fixture('floor','收集台','frame',[0,-.734,0],box(2.39,.088,.72),'试验台面接收落件')
function design(id,name,note,selected){
  return {version:1,id,name,note,selected,gravity:[0,-9.81,0],materials:structuredClone(materials),parts:[table()],links:[],controls:[]}
}

// Neutral-line end hinges represent integrated curvature. The root is half a span.
export function flexure(count=5){
  const d=design('M1','分段弹性条','按住端载再松开。选中红色托座，解除托座紧固件，观察条端下沉和回弹。','support')
  const x=-.8,y=.31,length=1.5,h=length/count,a=h/2
  const b=.062,neck=.86*a,tip=.975*a
  const segment=plate([[-neck,-b],[neck,-b],[tip,-.009],[tip,.009],[neck,b],[-neck,b],[-tip,.009],[-tip,-.009]],.148)
  d.parts.push(
    fixture('frame','托架背板','frame',[0,.143,-.214],plate([[-1.126,-.239],[1.068,-.239],[1.126,-.181],[1.126,.185],[1.067,.244],[-1.126,.244]],.129),'背板用作可拆托座的安装面'),
    fixture('clamp','根部夹座','steel',[x-.174,y,0],plate([[-.174,-.156],[.126,-.156],[.174,-.108],[.174,.108],[.126,.156],[-.174,.156]],.219),'试验台左夹座承受弹性条根部弯矩'),
    part('support','可拆托座','red',[.516,.129,0],plate([[-.11,-.105],[.11,-.105],[.11,.069],[.074,.105],[-.074,.105],[-.11,.069]],.224)),
    part('weight','端载','brass',[x+length+.09,y,0],plate([[-.09,-.148],[.051,-.148],[.09,-.109],[.09,.109],[.051,.148],[-.09,.148]],.154,[[[-.055,.066],[.044,.066],[.044,.107],[-.055,.107]]]))
  )
  d.links.push(mount('seat','托座紧固件','frame','support',[.516,-.014,.0645],[0,0,-.1495],'紧固件将托座固定在背板上，托面不与条段固接'))
  for(let i=0;i<count;i++){
    const n=i+1,key='leaf'+n,span=i?h:h/2
    d.parts.push(part(key,'弹性条第'+n+'段','blue',[x+h*(i+.5),y,0],structuredClone(segment)))
    d.links.push({id:'joint'+n,name:i?'第'+i+'段弯曲接头':'根部弯曲接头',type:'hinge',
      a:i?'leaf'+i:'clamp',b:key,pa:[i?a:.174,0,0],pb:[-a,0,0],axis:[0,0,1],
      bend:{stiffness:110/span,damping:.21/span,rest:0},
      source:i?'相邻段的中性线端点传递双向弯矩和剪力':'夹持根部到第一段中点的弹性弯曲'})
  }
  d.links.push(mount('load','端载紧固件','leaf'+count,'weight',[a,0,0],[-.09,0,0],'端载紧固在弹性条自由端'))
  d.controls=[
    {id:'down',name:'下压端载',type:'force',body:'weight',vector:[0,-26,0]},
    {id:'lift',name:'抬起端载',type:'force',body:'weight',vector:[0,36,0]}
  ]
  return d
}

function fracture(){
  const d=design('M2','冲击接缝','让试块自由落向砧面。比较接缝两侧的运动，检查左侧吊耳与牵簧是否仍相连。','right')
  d.parts.push(
    fixture('anchor','上簧座','frame',[-.248,.735,0],box(.322,.1,.2),'悬挂试验架的上横梁'),
    fixture('anvil','偏置砧台','steel',[.166,-.37,0],plate([[-.124,-.32],[.124,-.32],[.124,.19],[-.048,.32],[-.081,.32],[-.124,.257]],.328),'偏置砧台固定在收集台上，顶面承接右侧撞击'),
    ...[-1,1].map((s,i)=>fixture('edge'+i,(i?'右':'左')+'侧沿','frame',[s*1.158,-.522,0],box(.074,.336,.689),'收集台侧壁承接散件')),
    part('left','左试块','blue',[-.2,.37,0],plate([[-.197,-.047],[-.164,-.08],[.168,-.08],[.197,-.051],[.197,.051],[.168,.08],[-.164,.08],[-.197,.047]],.146)),
    part('right','右试块','red',[.2,.37,0],plate([[-.197,-.051],[-.168,-.08],[.164,-.08],[.197,-.047],[.197,.047],[.164,.08],[-.168,.08],[-.197,.051]],.146)),
    part('eye','吊耳','brass',[-.248,.505,0],plate([[-.063,-.045],[.063,-.045],[.063,.01],[.028,.045],[-.028,.045],[-.063,.01]],.082,[[[-.031,-.018],[.031,-.018],[.031,.007],[-.031,.007]]]))
  )
  d.links.push(
    {...mount('seam','试块接缝','left','right',[.2,0,0],[-.2,0,0],'两块由正中薄接缝传力，只消耗受撞侧的不可逆碰撞损失'),fracture:{energy:1.4}},
    mount('eyeSeat','吊耳紧固件','left','eye',[-.048,.08,0],[0,-.055,0],'吊耳固接在左试块上，不跨越中缝'),
    {id:'tether',name:'牵簧',type:'spring',a:'anchor',b:'eye',pa:[0,-.05,0],pb:[0,.045,0],rest:.135,stiffness:18,damping:.55,
      source:'上簧座和左侧吊耳间的牵簧在下落时伸长'}
  )
  return d
}

function wearStand(){
  const d=design('M3','压臂磨损台','左右推动滑板，观察靴面的摩擦和温升。抬起压臂再松手，比较接头的自然角。','shoe')
  d.materials.lining={...materials.brass,friction:.64,slidingFriction:.34,wearRate:.022,specificHeat:210}
  d.materials.finish={...materials.steel,density:275,friction:.53,slidingFriction:.28,wearRate:.018,specificHeat:320}
  d.parts.push(
    fixture('frame','背架','frame',[0,0,-.285],plate([[-1.15,-.468],[1.15,-.468],[1.15,-.038],[1.077,.035],[.116,.035],[.116,.634],[-.237,.634],[-.975,.249],[-1.15,.074]],.11),'背架承托试验台的轴座、直轨和挡块'),
    fixture('pivot','轴座','steel',[-.77,.04,-.153],{type:'cylinder',radius:.15,depth:.154},'轴座在背架上承接压臂根部的弯矩'),
    fixture('track','直轨','blue',[.07,-.393,-.032],box(2.08,.07,.302),'直轨固定于背架，承托滑板'),
    ...[-1,1].map((s,i)=>fixture('end'+i,(i?'右':'左')+'端挡','red',[s*1.077,-.221,-.048],box(.112,.256,.326),'端挡承受滑板端面碰撞')),
    fixture('top','上挡块','red',[-.073,.565,-.048],box(.11,.126,.326),'上挡块承接抬起压臂时的碰撞'),
    part('arm','压臂','blue',[-.31,.04,0],plate([[-.52,-.03],[-.482,-.068],[.52,-.068],[.52,.039],[.491,.068],[-.482,.068],[-.52,.03]],.123,[[[-.32,-.029],[.335,-.029],[.335,.029],[-.32,.029]]])),
    part('shoe','摩擦靴','lining',[.098,-.096,0],box(.256,.122,.176)),
    part('strip','滑板','finish',[.07,-.252,0],box(1.52,.172,.152))
  )
  d.links.push(
    {id:'root',name:'压臂弯曲接头',type:'hinge',a:'pivot',b:'arm',pa:[0,0,.153],pb:[-.46,0,0],axis:[0,0,1],
      bend:{stiffness:112,damping:3.5,rest:0,yieldTorque:36.5},source:'压臂根部的弹性接头承载弯矩，屈服后保留弯曲变形'},
    mount('shoeSeat','摩擦靴紧固件','arm','shoe',[.408,-.068,0],[0,.068,0],'摩擦靴紧固在压臂前端，靴底与滑板接触传力'),
    {id:'guide',name:'滑板导轨',type:'slider',a:'track',b:'strip',pa:[0,.141,.032],pb:[0,0,0],axis:[1,0,0],source:'直轨支承滑板并允许其沿水平方向滑动'}
  )
  d.controls=[
    {id:'left',name:'向左推滑板',type:'force',body:'strip',vector:[-36,0,0]},
    {id:'right',name:'向右推滑板',type:'force',body:'strip',vector:[36,0,0]},
    {id:'lift',name:'抬起压臂',type:'force',body:'shoe',vector:[0,110,0]}
  ]
  return d
}

export const materialRigs=[flexure(),fracture(),wearStand()]
