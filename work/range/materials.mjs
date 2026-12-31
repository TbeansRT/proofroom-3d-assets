// Fictional, dimensionless game profiles. An item only stores overrides.
export const finishes={
 steel:{name:'钢材',color:0x83939e,shine:.59,rough:.56,weight:1,friction:1,bounce:1,toughness:1,tip:'惯性适中，反复碰撞会逐渐磨损。'},
 alloy:{name:'轻合金',color:0xb9c3cb,shine:.74,rough:.39,weight:.65,friction:.65,bounce:1.25,toughness:.74,tip:'较轻，滑动顺畅，碰撞后回弹明显。'},
 wood:{name:'硬木',color:0xc27d42,shine:.02,rough:.9,weight:.54,friction:1.45,bounce:.55,toughness:.32,tip:'纹理粗糙，受冲击会开裂，破断时飞出长木刺。'},
 ceramic:{name:'陶瓷',color:0xdce5dc,shine:.08,rough:.27,weight:.84,friction:.55,bounce:1.65,toughness:.42,tip:'表面光滑，回弹强，重击后崩成锐角碎片。'},
 rubber:{name:'橡胶',color:0x38433e,shine:0,rough:1,weight:.73,friction:2,bounce:2.2,toughness:1.6,tip:'抓地、耐冲击，落地后容易弹跳。'}
}
export const ranges={weight:[.3,2],friction:[0,2.5],bounce:[0,2.5],toughness:[.2,2]}
export const profileOf=a=>finishes[a?.material||'steel']
export function properties(a){
 const p=profileOf(a)
 return {weight:a?.weight??p.weight,friction:a?.friction??p.friction,bounce:a?.bounce??p.bounce,toughness:a?.toughness??p.toughness}
}
// Arcade wear. Repeated light knocks accumulate slowly, overloads chip away
// whole sections. The same rule is used for every finish and every shape.
export function wearCost(strike,p){
 const load=strike*Math.sqrt(p.weight)/p.toughness
 if(load<.35)return 0
 return .003*load*load+Math.max(0,load-1.2)**2
}
export const validSurface=a=>(a.material===undefined||Object.hasOwn(finishes,a.material))&&Object.entries(ranges).every(([k,[lo,hi]])=>a[k]===undefined||Number.isFinite(a[k])&&a[k]>=lo&&a[k]<=hi)
export function resetSurface(a,id='steel'){
 for(const k in ranges)delete a[k]
 if(id==='steel')delete a.material
 else a.material=id
}
