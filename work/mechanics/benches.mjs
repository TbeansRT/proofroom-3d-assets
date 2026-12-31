// All lengths in metres. These are authored game fixtures, not scaled render meshes.
export function aperture(){
  const outline=[[-.85,-.06],[-.63,-.19],[.63,-.19],[.85,-.06],[.85,.06],[.63,.19],[-.63,.19],[-.85,.06]]
  const opening=[[-.48,-.112],[-.24,-.112],[-.24,.112],[-.48,.112]]
  const q=[Math.SQRT1_2,0,0,Math.SQRT1_2]
  return {
    version:1,id:'aperture',name:'穿孔与支承',note:'左块穿过通孔，右块落在板面上。松开两侧夹具，观察支承变化。',
    selected:'plate',gravity:[0,-4,0],
    materials:{
      block:{density:460,friction:.4,restitution:.12,color:'#df7443'},
      blue:{density:460,friction:.4,restitution:.12,color:'#288688'},
      plate:{density:340,friction:.51,restitution:.04,color:'#347578'},
      base:{density:800,friction:.63,restitution:.05,color:'#576670'}
    },
    parts:[
      {id:'L',name:'左试块',p:[-.36,.48,0],shape:{type:'box',size:[.157,.157,.157]},material:'block'},
      {id:'R',name:'右试块',p:[.36,.48,0],shape:{type:'box',size:[.157,.157,.157]},material:'blue'},
      {id:'plate',name:'带孔支承板',p:[0,.01,0],q,shape:{type:'plate',outline,holes:[opening],depth:.092},material:'plate'},
      ...[-1,1].map((sign,i)=>({id:'stand'+i,name:(i?'右':'左')+'夹座',fixed:true,source:'工作台上的固定夹具体',p:[sign*.92,.01,0],shape:{type:'box',size:[.14,.22,.36]},material:'base'})),
      {id:'bed',name:'下层台面',fixed:true,source:'工作台面承担重力载荷',p:[0,-.62,0],shape:{type:'box',size:[2.24,.116,1.15]},material:'base'}
    ],
    links:[-1,1].map((sign,i)=>({id:'fastener'+i,name:(i?'右':'左')+'夹具',type:'fixed',a:'stand'+i,b:'plate',pa:[-sign*.07,0,0],pb:[sign*.85,0,0],source:'两侧夹紧器端面固接板端'})),
    controls:[{id:'press',body:'R',type:'force',vector:[0,-14,0],name:'下压右块'}]
  }
}
