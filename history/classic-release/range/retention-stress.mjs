import {mount} from './motion.mjs'
import {properties} from './materials.mjs'
const z={x:0,y:0,z:0}
let count=0,unsupportedForce=0,stuck=0,drift=0,first=[]
for(const id of [0,1])for(const weight of [.3,1,2])for(const dust of [true,false])for(const side of [-.5,0,.5])for(const gravity of [{...z,y:-28},z,{...z,z:-28}])for(const v of [-2,-6,-16]){
 let m=mount(id);m.dust=dust
 const items=Array.from({length:7},()=>({size:1,depth:1,pos:[0,0,0]}));items[6].weight=weight;m.surfaces(items.map(properties),items.map(()=>0),items)
 const run=(n)=>{while(n--)m.advance(z,z,z,gravity);return m.sample()}
 const check=what=>{if(first.length<4)first.push({what,id,weight,dust,side,gravity,v,seat:m.sample().seat,tab:m.sample().tab})}
 run(90);m.hold(1,4,side);run(150);if(!m.separated||m.sample().padForce!==0){unsupportedForce++;check('unexpected hold')}
 m.releasePad=true;run(190);if(m.sample().seat<=m.socket.mouth){stuck++;check('stuck')}
 m.releasePad=false;m.detach();m.release();run(90)
 m.enter(m.socket.mouth,v);m.hold(1,-.12)
 run(220);m.release();const before=m.sample().seat;run(150)
 if(m.sample().padForce!==0||gravity[id?'y':'z']===0&&Math.abs(m.sample().seat-before)>.01){drift++;check('drift')}
 count++
}
console.log(JSON.stringify({count,unsupportedForce,stuck,drift}));first.forEach(a=>console.log(JSON.stringify(a)))
if(unsupportedForce||stuck||drift)throw Error('contact regression')
