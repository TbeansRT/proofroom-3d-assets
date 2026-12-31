// Game-only SI exhibits. A finite abstract source transfers work over a
// declared time window. Both directly generated outside shapes are solid.
const box=(...size)=>({type:'box',size})
const plate=(outline,depth)=>({type:'plate',outline,depth})
const materials={
  case:{density:176,friction:.25,restitution:.05,color:'#d3a452',metalness:.78,roughness:.29,specificHeat:400},
  tip:{density:173,friction:.2,restitution:.05,color:'#c97249',metalness:.79,roughness:.34,specificHeat:430},
  blue:{density:190,friction:.31,restitution:.11,color:'#197b84',specificHeat:450},
  rail:{density:655,friction:.31,restitution:.05,color:'#2c4459',specificHeat:530},
  steel:{density:625,friction:.35,restitution:.12,color:'#8ea5b3',specificHeat:510}
}
const part=(id,name,material,p,shape,mass)=>({id,name,material,p,shape,mass})
const wall=(id,name,p,size,material='rail')=>({...part(id,name,material,p,box(...size)),fixed:true,source:'固定在工作台的可见承接面'})
function carrier(){
  // Two solid game test masses with a short, cohesive face connector.
  // The profiles specify the exact outside surfaces of the collision meshes.
  const casing={type:'turned',profile:[[-.421,.175],[-.405,.193],[-.353,.193],[-.344,.171],[-.317,.171],[-.29,.195],[.34,.195],[.357,.185]]}
  const payload={type:'turned',profile:[[-.21,.165],[-.18,.173],[-.139,.173],[-.135,.168],[-.124,.168],[-.118,.173],[.058,.173],[.113,.168],[.163,.155],[.207,.133],[.241,.106],[.267,.07],[.282,.027],[.283,.024]]}
  return {
    version:1,id:'capsule',name:'虚拟弹接触试验',selected:'shell',
    note:'按住空格推动蓝色撞块，也可以直接拖动它。观察壳底受到撞击后，弹体、壳体和连接各自的反应。用慢放和时间轴看清分离过程。',
    gravity:[0,0,0],materials:structuredClone(materials),
    parts:[
      wall('lower','下挡板',[0,-.448,0],[2.49,.096,.47]),
      wall('upper','上挡板',[0,.456,0],[2.49,.084,.47]),
      wall('stop','承接面',[1.19,.007,0],[.11,.814,.488],'steel'),
      wall('end','左端板',[-1.19,.007,0],[.11,.814,.488],'steel'),
      part('driver','蓝色撞块','blue',[-.864,0,0],plate([[-.135,-.128],[-.09,-.168],[.061,-.168],[.118,-.105],[.118,.105],[.061,.168],[-.09,.168],[-.135,.128]],.235),.78),
      part('shell','虚拟弹壳','case',[-.113,0,0],casing,1.42),
      part('payload','虚拟弹体','tip',[.457,0,0],payload,.71)
    ],
    links:[{id:'bond',name:'可分离接面',type:'spring',a:'shell',b:'payload',pa:[.357,0,0],pb:[-.21,0,0],
      rest:.003,stiffness:80,damping:.32,tear:{energy:.045},
      source:'两个相向端面以弹性接面传力，受拉时储能，到达断裂功后失去传力能力'}],
    stores:[{id:'charge',name:'单次游戏储能',a:'shell',b:'payload',pa:[.357,0,0],pb:[-.21,0,0],energy:1.5,duration:.008,
      link:'bond',source:'游戏试验单元在一对相向端面之间传递有限功',
      sensor:{on:'shell',center:[-.421,0,0],radius:.185,speed:.36}}],
    controls:[{id:'push',name:'推动撞块',type:'force',body:'driver',vector:[5.6,0,0]},
      {id:'pull',name:'拉回撞块',type:'force',body:'driver',vector:[-5.6,0,0]}]
  }
}
function pair(){
  return {version:1,id:'pair',name:'双端储能试验',selected:'A',materials:structuredClone(materials),
    note:'两个试块在无重力环境里互相作用。点释放储能，观察质量不同的试块如何分配动能。执行器的额定力为 35 N。可以先抓住一个试块，再启动。',
    gravity:[0,0,0],parts:[
      part('A','左试块','blue',[-.34,0,0],box(.26,.34,.32),1),
      part('B','右试块','case',[.34,0,0],box(.26,.34,.32),3),
      wall('endA','左侧承接面',[-1.17,0,0],[.135,1.08,.47]),
      wall('endB','右侧承接面',[1.17,0,0],[.135,1.08,.47])],
    stores:[{id:'pair',a:'A',b:'B',name:'释放储能',energy:1.5,duration:.32,ratedForce:35,
      pa:[.13,0,0],pb:[-.13,0,0],source:'两个试块的相向表面之间由额定力为 35 N 的双端执行器做有限功'}]}
}
export const energyRigs=[carrier(),pair()]
