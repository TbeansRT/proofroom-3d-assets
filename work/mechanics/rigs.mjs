// Pure asset data. Dimensions are metres. Densities represent lightweight exhibit parts.
const materials={
  frame:{density:480,friction:.38,restitution:.03,color:'#253e56'},
  steel:{density:410,friction:.32,restitution:.02,color:'#9aaebc'},
  blue:{density:250,friction:.25,restitution:.02,color:'#087687'},
  brass:{density:360,friction:.24,restitution:.02,color:'#e4ad49'},
  red:{density:270,friction:.26,restitution:.03,color:'#bd5342'},
  tread:{density:205,friction:.91,restitution:.01,color:'#304a5a'}
}
const X=[1,0,0],Z=[0,0,1],PI=Math.PI
const box=(...size)=>({type:'box',size})
const drum=(radius,depth)=>({type:'cylinder',radius,depth})
const plate=(outline,depth,holes=[])=>({type:'plate',outline,depth,holes})
const bevel=(x,y,r)=>[[-x+r,-y],[x-r,-y],[x,-y+r],[x,y-r],[x-r,y],[-x+r,y],[-x,y-r],[-x,-y+r]]
const zTurn=a=>[0,0,Math.sin(a/2),Math.cos(a/2)]
const arc=(r,start,end,n,x=0,y=0)=>Array.from({length:n+1},(_,i)=>{
  const a=start+(end-start)*i/n
  return [x+r*Math.cos(a),y+r*Math.sin(a)]
})
const circle=(r,n=36)=>arc(r,0,2*PI,n).slice(0,-1)
const part=(id,name,material,p,shape)=>({id,name,material,p,shape})
const fixed=(id,name,material,p,shape,source)=>({...part(id,name,material,p,shape),fixed:true,source})
const mount=(id,name,a,b,pa,pb,source)=>({id,name,type:'fixed',a,b,pa,pb,source})
const bearing=(id,name,a,b,pa,pb,source)=>({id,name,type:'hinge',a,b,pa,pb,axis:Z,source})
const rail=(id,name,a,b,pa,pb,source)=>({id,name,type:'slider',a,b,pa,pb,axis:X,source})
const spring=(id,name,a,b,pa,pb,rest,stiffness,damping,source)=>({id,name,type:'spring',a,b,pa,pb,rest,stiffness,damping,source})
const push=(id,name,body,x)=>({id,name,type:'force',body,vector:[x,0,0]})
const turn=(body,value)=>[
  {id:'ccw',name:'逆时针施力',type:'torque',body,vector:[0,0,value]},
  {id:'cw',name:'顺时针施力',type:'torque',body,vector:[0,0,-value]}
]
function design(id,name,note,selected){
  return {version:1,id,name,note,selected,gravity:[0,-9.81,0],materials:structuredClone(materials),parts:[],links:[],controls:[]}
}
function web(r,n,phase=0){
  return Array.from({length:n},(_,i)=>{
    const a=2*PI*i/n+phase,h=PI/n
    return [...arc(.82*r,a-.8*h,a+.8*h,5),...arc(.36*r,a+.57*h,a-.57*h,3)]
  })
}
function wheels(){
  const d=design('R1','双轮传动','按住任一方向给左轮施加力矩。向右拖开轴座，观察右轮能否继续加速。','drive')
  const follower=-.51+.48+.34
  d.parts.push(
    fixed('bed','轴承床身','frame',[0,0,-.243],plate(bevel(1.185,.405,.11),.09),'床身锚固于试验台，左侧承载主动轴'),
    fixed('upper','上导轨','steel',[.492,.181,-.133],box(1.036,.052,.102),'上轨紧固于床身，支承轴座'),
    fixed('lower','下导轨','steel',[.492,-.181,-.133],box(1.036,.052,.102),'下轨紧固于床身，支承轴座'),
    fixed('post','预压簧座','red',[1.086,0,-.12],plate(bevel(.076,.274,.025),.13),'右端支座承受压簧反力'),
    part('saddle','滑动轴座','steel',[follower,0,-.13],plate([[-.15,-.147],[.36,-.147],[.41,-.097],[.41,.097],[.36,.147],[-.15,.147]],.096))
  )
  d.links.push(
    rail('guide','轴座导轨','bed','saddle',[follower,0,.113],[0,0,0],'上下平行导轨支承防转轴座'),
    spring('preload','预压簧','post','saddle',[-.076,0,-.01],[.41,0,0],.355,500,38,'右端座与轴座之间的压簧提供轮缘正压力')
  )
  for(const [key,name,x,r,n,color] of [['drive','主动',-.51,.48,6,'brass'],['idler','从动',follower,.34,5,'blue']]){
    d.parts.push(
      part(key,name+'轮','tread',[x,0,0],drum(r,.128)),
      part(key+'Face',name+'轮辐板',color,[x,0,.084],plate(circle(.91*r,48),.032,web(.91*r,n))),
      part(key+'Cap',name+'轴端盖',key==='drive'?'red':'steel',[x,0,.124],drum(r*.177,.04))
    )
    d.links.push(
      mount(key+'Web',name+'轮辐板紧固件',key,key+'Face',[0,0,.064],[0,0,-.02],'轮辐板固接于轮体正面'),
      mount(key+'Bolt',name+'轴盖螺栓',key+'Face',key+'Cap',[0,0,.016],[0,0,-.024],'轮毂端盖紧固于辐板中心')
    )
  }
  d.links.push(
    bearing('driveBearing','主动轴承','bed','drive',[-.51,0,.243],[0,0,0],'左轮由床身固定轴承支承'),
    bearing('idlerBearing','从动轴承','saddle','idler',[0,0,.13],[0,0,0],'右轮轴承随轴座移动')
  )
  d.controls=turn('drive',6)
  return d
}
function crank(){
  const d=design('R2','曲柄滑块','转动左盘，或从右端推滑块。卸开两端的销，比较同一推力下的响应。','crank')
  const x=-.62,r=.275,length=1.21,span=Math.sqrt(length**2-r**2),end=x+span
  const bar=[...arc(.099,-PI/2,PI/2,10,length/2),...arc(.099,PI/2,3*PI/2,10,-length/2)]
  d.parts.push(
    fixed('bed','曲柄机座','frame',[0,0,-.181],plate([[-1.14,-.208],[-.988,-.36],[-.302,-.36],[-.18,-.274],[1.12,-.274],[1.18,-.214],[1.18,.214],[1.12,.274],[-.18,.274],[-.302,.36],[-.988,.36],[-1.14,.208]],.12),'机座安装于试验台，承受曲柄轴与导轨反力'),
    fixed('upper','上滑轨','steel',[.583,.196,-.045],box(1.042,.06,.14),'上滑轨安装于机座'),
    fixed('lower','下滑轨','steel',[.583,-.196,-.045],box(1.042,.06,.14),'下滑轨安装于机座'),
    fixed('stop','端挡','red',[1.134,0,-.036],plate(bevel(.026,.225,.018),.152),'右端挡块仅与滑块端面接触时承载'),
    part('crank','曲柄盘','blue',[x,0,0],plate(circle(.432,56),.114,web(.377,4,PI/4))),
    part('hub','主轴端盖','steel',[x,0,.082],drum(.091,.04)),
    part('slider','直线滑块','brass',[end,0,0],plate(bevel(.177,.158,.03),.128)),
    {...part('bar','连杆','red',[x+span/2,r/2,.158],plate(bar,.07,[bevel(.455,.045,.029)])),q:zTurn(-Math.atan2(r,span))},
    {...part('wrist','曲柄销帽','brass',[x,r,.219],drum(.059,.042)),q:zTurn(-Math.atan2(r,span))},
    {...part('cross','滑块销帽','steel',[end,0,.219],drum(.059,.042)),q:zTurn(-Math.atan2(r,span))}
  )
  d.links.push(
    bearing('shaft','曲柄轴','bed','crank',[x,0,.181],[0,0,0],'机座轴承支承曲柄中心'),
    mount('hubSeat','主轴端盖螺栓','crank','hub',[0,0,.057],[0,0,-.025],'端盖固定于曲柄中心'),
    rail('guide','滑块导轨','bed','slider',[end,0,.181],[0,0,0],'矩形滑块沿水平防转双轨移动'),
    bearing('eccentric','偏心销','crank','bar',[0,r,.158],[-length/2,0,0],'偏心销连接曲柄与连杆左端'),
    bearing('pin','滑块横销','slider','bar',[0,0,.158],[length/2,0,0],'滑块横销连接连杆右端'),
    mount('wristSeat','曲柄销帽螺栓','bar','wrist',[-length/2,0,.035],[0,0,-.026],'偏心销帽紧固在连杆左端'),
    mount('crossSeat','滑块销帽螺栓','bar','cross',[length/2,0,.035],[0,0,-.026],'横销帽紧固在连杆右端')
  )
  d.controls=[...turn('crank',13),push('left','向左推滑块','slider',-65),push('right','向右推滑块','slider',65)]
  return d
}
function latch(){
  const d=design('R3','弹簧卡扣','按住按钮退扣，放开后观察扣舌。拆开复位簧或左支承，比较回程。','button')
  d.parts.push(
    fixed('bed','扣座底板','frame',[0,0,-.161],plate(bevel(1.187,.34,.08),.105),'底板固定于试验台'),
    fixed('upper','上导面','steel',[.24,.208,-.003],box(.898,.067,.171),'上导面压在底板支架上'),
    fixed('lower','下导面','steel',[.24,-.208,-.003],box(.898,.067,.171),'下导面承接水平扣舌'),
    fixed('catch','扣口','brass',[.965,0,0],plate([[-.199,-.247],[.128,-.247],[.176,-.199],[.176,.199],[.128,.247],[-.199,.247],[-.199,.105],[0,.105],[0,-.105],[-.199,-.105]],.187),'闭合时口底与扣舌端面接触，开口两侧保留实际间隙'),
    part('support','可拆簧座','red',[-1.015,0,0],plate(bevel(.092,.245,.038),.173)),
    part('bolt','扣舌','blue',[.335,0,0],plate([[-.592,-.112],[-.54,-.164],[.352,-.164],[.352,-.09],[.585,-.09],[.622,-.053],[.622,.053],[.585,.09],[.352,.09],[.352,.164],[-.54,.164],[-.592,.112]],.162)),
    part('button','按压钮','red',[.335,0,.117],plate(bevel(.182,.126,.036),.06,[bevel(.099,.042,.019)]))
  )
  d.links.push(
    mount('base','簧座紧固件','bed','support',[-1.015,0,.0525],[0,0,-.1085],'左簧座用可拆紧固件装在底板上'),
    rail('guide','扣舌导轨','bed','bolt',[.335,0,.161],[0,0,0],'上下两导面约束扣舌的水平滑动'),
    spring('return','复位簧','support','bolt',[.092,0,0],[-.592,0,0],.724,245,49,'压簧连接左簧座和扣舌背面'),
    mount('buttonSeat','按钮紧固件','bolt','button',[0,0,.081],[0,0,-.036],'按压钮固定在扣舌肩部')
  )
  d.controls=[push('press','按住退扣','button',-97),push('extend','向右推扣舌','button',36)]
  return d
}

// Sample both involute flanks into the actual plate outline. No angular coupling.
function gear(teeth,module,phase){
  const pitch=teeth*module/2,alpha=22*PI/180,base=pitch*Math.cos(alpha)
  const root=pitch-1.25*module,tip=pitch+module
  const half=PI/(2*teeth)-.00075/pitch+Math.tan(alpha)-alpha
  const flank=[[root,half]]
  for(let i=0;i<=4;i++){
    const r=base+(tip-base)*i/4,a=Math.acos(base/r)
    flank.push([r,half-(Math.tan(a)-a)])
  }
  const outline=[]
  for(let i=0;i<teeth;i++){
    const mid=2*PI*i/teeth+phase
    const vertex=(r,a)=>outline.push([r*Math.cos(mid+a),r*Math.sin(mid+a)])
    for(const [r,a] of flank)vertex(r,-a)
    vertex(tip,0)
    for(const [r,a] of flank.toReversed())vertex(r,a)
  }
  return plate(outline,.096,web(root*.91,teeth/4))
}
function gears(){
  const d=design('R4','多级齿轮箱','按住方向给左轴施加力矩。松开中间轴承并取出中轮，观察右轮的惯性。','input')
  d.parts.push(fixed('bed','箱座','frame',[0,0,-.16],plate(bevel(1.165,.33,.088),.145),'三处轴承座固定于同一台架'))
  const module=.034,mid=-.15
  for(const [id,name,x,n,phase,color] of [
    ['input','输入',mid-18*module,16,0,'red'],
    ['middle','中间',mid,20,PI/20,'brass'],
    ['output','输出',mid+22*module,24,0,'blue']
  ]){
    d.parts.push(
      part(id,name+'齿轮',color,[x,0,0],gear(n,module,phase)),
      part(id+'Cap',name+'轴端盖','steel',[x,0,.076],plate(circle(.064,6),.047))
    )
    d.links.push(
      bearing(id+'Bearing',name+'轴承','bed',id,[x,0,.16],[0,0,0],name+'轮围绕箱座轴承转动'),
      mount(id+'Bolt',name+'轴盖螺栓',id,id+'Cap',[0,0,.048],[0,0,-.028],'端盖固接于齿轮中心')
    )
  }
  d.controls=turn('input',2.8)
  return d
}
function clock(){
  const d=design('R5','可拆时钟','弹簧释放后观察摆角。用手扶住摆锤再松开，或卸开机芯座观察整组运动。','bob')
  const dial=[[-.97,-.195],[-.89,-.274],[.53,-.274],[.7,-.104],[.7,.157],...arc(.65,.33,PI-.33,32,0,-.047),[-.89,.17],[-.97,.09]]
  const scale=Array.from({length:11},(_,i)=>{
    const a=PI/2+(i-5)*PI/16,w=.026
    const line=(r,t)=>[r*Math.cos(a+t),r*Math.sin(a+t)]
    return [line(.54,-w),line(.54,w),line(i%5?.473:.425,w),line(i%5?.473:.425,-w)]
  })
  d.parts.push(
    fixed('frame','外框','frame',[-.112,.24,-.24],plate(bevel(1.021,.304,.08),.109),'外框安装于工作台背板'),
    part('case','可拆机芯座','blue',[0,.19,-.107],plate(dial,.103,scale)),
    part('hand','指针摆臂','steel',[0,.19,.032],plate([[-.064,-.708],[.064,-.708],[.064,-.059],[.084,0],[.044,.105],[.023,.35],[.056,.35],[0,.502],[-.056,.35],[-.023,.35],[-.044,.105],[-.084,0],[-.064,-.059]],.091)),
    part('bob','摆锤','brass',[0,-.458,.134],drum(.148,.101)),
    part('cap','摆轴盖','red',[0,.19,.11],drum(.072,.055))
  )
  d.links.push(
    mount('caseSeat','机芯座紧固件','frame','case',[.112,-.05,.0545],[0,0,-.0785],'可拆紧固件连接外框与机芯座'),
    bearing('pivot','摆轴','case','hand',[0,0,.139],[0,0,0],'机芯座支承指针和摆锤共用的摆轴'),
    mount('weight','摆锤紧固件','hand','bob',[0,-.648,.0455],[0,0,-.0565],'摆锤紧固在长摆臂下端'),
    mount('capSeat','摆轴盖螺栓','hand','cap',[0,0,.0455],[0,0,-.0325],'端盖随摆臂转动'),
    spring('winder','储能簧','case','hand',[-.836,-.17,.055],[0,-.296,-.043],.515,91,4,'预拉弹簧跨接机芯座和摆臂偏心点，恢复力为摆轴提供力矩')
  )
  return d
}
function sorter(){
  const d=design('R6','自动分拣机','小球穿过筛孔，大球沿板滚入右槽。拖动球或拆开筛板，观察落点变化。','small')
  const angle=-.215,c=Math.cos(angle),s=Math.sin(angle)
  const u=Math.SQRT1_2*Math.cos(angle/2),v=Math.SQRT1_2*Math.sin(angle/2)
  const center=[-.166,.124,0],length=.92
  const at=(x,h,z=0)=>[center[0]+x*c-h*s,center[1]+x*s+h*c,z]
  const hole=bevel(.251,.088,.022).map(([x,y])=>[x+.045,y])
  d.parts.push(
    fixed('frame','筛架','frame',[-.137,.115,-.349],plate([[-1,-.048],[.9,-.472],[1,-.453],[1,-.1],[-.932,.369],[-1,.322]],.065),'斜筛架固定于背板'),
    {...part('sieve','带孔斜筛','brass',center,plate(bevel(length,.297,.026),.057,[hole])),q:[-u,-v,v,u]},
    fixed('floor','收集底座','frame',[0,-.749,0],box(2.414,.102,.687),'底板固定在试验台上承接落球'),
    fixed('back','后挡板','frame',[0,-.597,-.337],box(2.22,.202,.022),'料槽后沿挡板承接沿深度方向滚动的球'),
    fixed('front','前挡条','steel',[0,-.636,.337],box(2.22,.025,.022),'料槽前沿窄挡条固定在两侧槽壁上'),
    fixed('left','左侧壁','blue',[-1.155,-.452,0],box(.091,.49,.652),'左收集槽的固定外壁'),
    fixed('divider','隔板','steel',[.478,-.481,0],box(.073,.432,.633),'两条收集槽共用的固定隔板'),
    fixed('right','右侧壁','red',[1.155,-.24,0],box(.091,.914,.652),'右槽外壁固定在收集底座上')
  )
  d.links.push(mount('hanger','筛架紧固件','frame','sieve',[center[0]+.137,center[1]-.115,.052],[0,.297,0],'筛板后长边紧固于斜筛架'))
  for(const [id,name,r,x,color] of [['small','小球甲',.049,-.39,'blue'],['second','小球乙',.049,-.56,'blue'],['large','大球',.121,-.78,'red']]){
    d.parts.push(part(id,name,color,at(x,.036+r),{type:'ball',radius:r}))
  }
  return d
}

export const rigs=[wheels(),crank(),latch(),gears(),clock(),sorter()]
