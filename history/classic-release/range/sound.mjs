// Brief, entirely synthesized impact, action and casing sounds.
export function audio(){
 let ctx,noise,mix,enabled=true
 function open(){
  if(!enabled||!window.AudioContext)return
  if(!ctx){
   ctx=new AudioContext()
   const cmp=ctx.createDynamicsCompressor()
   cmp.connect(ctx.destination)
   mix=ctx.createGain();mix.gain.value=.45;mix.connect(cmp)
   noise=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate)
   const a=noise.getChannelData(0)
   for(let i=0;i<a.length;i++)a[i]=Math.random()*2-1
  }
  if(ctx.state==='suspended')ctx.resume().catch(()=>{})
 }
 function play(kind,id=0){
  if(!enabled||!ctx)return
  const now=ctx.currentTime
  function pulse(f,dur,vol,delay=0,tone=0){
   const t=now+delay,g=ctx.createGain()
   const src=tone?ctx.createOscillator():ctx.createBufferSource()
   g.gain.setValueAtTime(.0001,t)
   g.gain.exponentialRampToValueAtTime(vol,t+.0015)
   g.gain.exponentialRampToValueAtTime(.0001,t+dur)
   g.connect(mix)
   if(tone){
    src.frequency.value=f;src.frequency.exponentialRampToValueAtTime(tone,t+dur*.43)
    src.connect(g)
   }else{
    src.buffer=noise
    const filter=ctx.createBiquadFilter();filter.type='lowpass';filter.frequency.value=f
    src.connect(filter);filter.connect(g)
   }
   src.start(t,tone?0:Math.random()*.3);src.stop(t+dur+.02)
  }
  if(kind==='shot'){
   pulse(8300,.055,.87);pulse(id?820:1120,.295,2.8)
   pulse(id?142:184,.18,.59,0,id?45:62)
   pulse(610,.48,.58,.055);pulse(2090,.061,.29,.082)
   pulse(1070,.18,.12,.151)
  }else if(kind==='splinter'||kind==='snap'){
   pulse(kind==='splinter'?1700:4900,.09,.6)
   for(let i=1;i<6;i++)pulse(2300+Math.random()*2400,.022+i*.005,.29/i,.012*i*i)
  }else if(kind==='knock'){
   pulse(2480,.044,.13);pulse(760,.055,.13,.005)
  }else if(kind==='shell'){
   pulse(3590,.138,.037,0,3280);pulse(4130,.078,.018,.06,3990)
  }else{
   const level=kind==='mag'?.12:.39
   pulse(4600,.092,level);pulse(1090,.101,level,.022)
   if(kind==='reload'){pulse(1200,.18,.38,.39);pulse(4830,.095,.45,.58);pulse(1210,.105,.5,.68)}
  }
 }
 return {play,open,get enabled(){return enabled},set enabled(b){enabled=b;if(mix)mix.gain.value=b?.45:0}}
}
