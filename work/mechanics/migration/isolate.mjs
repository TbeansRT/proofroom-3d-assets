import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads'
import {readFileSync,writeFileSync} from 'node:fs'
import {createLab} from '../engine.mjs'
const [code='C049',tag='pairs']=process.argv.slice(2)
const input=()=>JSON.parse(readFileSync(new URL('./blueprints/'+code+'.json',import.meta.url)))
if(isMainThread){
  const d=input()
  const report=[]
  const queue=[]
  const bounds=[]
  for(const p of d.parts){
    const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity]
    for(const m of p.shape.meshes??[])if(!m.nonSolid)m.vertices.forEach((x,i)=>{
      const j=i%3
      min[j]=Math.min(min[j],x+p.p[j]);max[j]=Math.max(max[j],x+p.p[j])
    })
    for(const b of bounds)if(min.every((x,i)=>max[i]+.000025>=b.min[i]&&x<=b.max[i]+.000025))
      queue.push([b.id,p.id])
    bounds.push({id:p.id,max,min})
  }
  console.log('pairs',queue.length)
  function run(){
    return new Promise(resolve=>{
      let timer,worker,task
      function next(){
        clearTimeout(timer)
        if(!queue.length){worker.terminate();resolve();return}
        task=queue.shift()
        worker.postMessage(task)
        timer=setTimeout(()=>{
          worker.terminate()
          console.log('timeout',task)
          report.push({ids:task,timeout:true})
          start()
        },1200)
      }
      function start(){
        worker=new Worker(new URL(import.meta.url),{workerData:code})
        worker.on('message',res=>{
          if(res!=='ready'){
            report.push(res)
            if(res.elapsed>60)console.log(res)
          }
          next()
        })
      }
      start()
    })
  }
  await Promise.all([run(),run()])
  writeFileSync(new URL('../evidence/migration/'+code+'-'+tag+'.json',import.meta.url),JSON.stringify(report))
}else{
  const d=JSON.parse(readFileSync(new URL('./blueprints/'+workerData+'.json',import.meta.url)))
  const init=await createLab({...d,textures:undefined,parts:d.parts.slice(0,1),controls:[],stores:[],links:[]})
  init.dispose()
  parentPort.on('message',async ids=>{
    const lab=await createLab({...d,textures:undefined,parts:d.parts.filter(p=>ids.includes(p.id)),controls:[],stores:[],links:[]})
    const time=performance.now()
    lab.step()
    let n=0,active=0
    const [a,b]=ids.map(id=>lab.part(id).colliders[0])
    lab.world.contactPair(a,b,m=>{n++;active+=m.numSolverContacts()})
    const {penetration,normalImpulse}=lab.inspect(ids[0])
    parentPort.postMessage({ids,elapsed:performance.now()-time,n,active,penetration,normalImpulse})
    lab.dispose()
  })
  parentPort.postMessage('ready')
}