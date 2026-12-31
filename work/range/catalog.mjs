// These indexes are persistent save slots. Keep the first two in place.
export const KAR=2,COLT=3
export const models=[
 {key:'sten',name:'STEN Mk II',caliber:'9×19 mm',country:'英国　开膛待击　自由枪机',action:'拉机柄',section:'单簧　随动拉机柄',caps:[32,12,18,24]},
 {key:'m3',name:'M3',caliber:'.45 ACP',country:'美国　早期型　开膛待击',action:'曲柄',section:'双簧　独立曲柄',caps:[30,12,18,24]},
 {key:'kar98k',name:'Kar98k',caliber:'7.92×57 mm',country:'德国　旋转后拉式步枪',action:'拉柄',section:'旋转枪栓　固定弹仓',caps:[5,1,2,3,4],
  parts:['枪栓','托弹部','弹膛','枪管','抛壳口','扳机组','固定弹仓']},
 {key:'m1911',name:'M1911',caliber:'.45 ACP',country:'美国　早期半自动手枪',action:'套筒',section:'套筒　外露击锤',caps:[7,1,3,5,6],
  parts:['套筒','供弹区','弹膛','枪管','抛壳窗','扳机组','弹匣']}
]
export const gripAngle=-.29

// A collection slot is a player's independent workpiece and save. The base
// selects the editing grid and input layout. Each code owns its movement.
const extra=[
 {base:KAR,code:'B047',key:'smle',name:'SMLE Mk III',caliber:'.303 British',country:'英国　早期手动步枪',section:'手动拉柄　盒形弹匣',caps:[10,3,5,7],parts:['枪栓','托弹部','弹膛','枪管','抛壳口','扳机组','盒形弹匣']},
 {base:COLT,code:'D074',key:'glock17',name:'GLOCK 17',country:'奥地利　初代外形　半自动手枪',section:'方形套筒　内置击针',caps:[17,5,10,15]},
 {base:COLT,code:'D164',key:'p320',name:'P320',country:'美国　全尺寸半自动手枪',section:'弧顶套筒　独立控制件',caps:[17,5,10,15]},
 {base:COLT,code:'D181',key:'pdp',name:'PDP',country:'德国　全尺寸半自动手枪',section:'凸棱套筒　独立握背',caps:[18,5,10,15]}
]
export const collection=[
 ...models.map((m,i)=>({...m,base:i,code:['C049','C065','C027','B055'][i]})),
 ...extra.map(m=>({...models[m.base],caliber:'9×19 mm',...m}))
]
