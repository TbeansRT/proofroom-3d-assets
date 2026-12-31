import {restoreLab} from '../../../engine.mjs'
import {resolveShapes} from '../../../blueprint.mjs'
import {readFileSync,writeFileSync,mkdtempSync} from 'node:fs'
import {dirname,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {gunzipSync} from 'node:zlib'
const here=dirname(fileURLToPath(import.meta.url)),dir=mkdtempSync(join(here,'precision-'+new Date().toISOString().replace(/[.:]/g,'-')+'-'))
console.log(dir)
const [page,steps]=process.argv.slice(2),html=readFileSync(page,'utf8')
const catalog=JSON.parse(html.split('id="catalog" type="application/json">')[1].split('</script>')[0])
const raw=gunzipSync(Buffer.from(catalog[0].data,'base64'))
const hash=x=>createHash('sha256').update(x).digest('hex'),dig=x=>hash(JSON.stringify(x))
const report={node:process.versions.node,v8:process.versions.v8,catalog:hash(raw),page:hash(html),runs:[]}
const write=()=>writeFileSync(join(dir,'result.json'),JSON.stringify(report,null,2))
function compare(a,b){
 const s={same:dig(a)===dig(b),count:0,maxAbs:0,fields:{},body:{},physicsMax:{}}
 if(s.same)return s
 function walk(u,v,path){
   if(u===v)return
   if(u&&v&&typeof u==='object'&&typeof v==='object'){
     for(const k of new Set([...Object.keys(u),...Object.keys(v)]))walk(u[k],v[k],path.concat(k))
     return
   }
   const abs=Math.abs(u-v),r={path:path.join('.'),browser:u,node:v,abs}
   if(!s.first)s.first=r
   s.count++
   if(abs>s.maxAbs){s.maxAbs=abs;s.max=r}
   s.fields[path[0]]=(s.fields[path[0]]??0)+1
   if(path[0]==='parts'){
     const id=a.parts[path[1]].id
     s.body[id]=(s.body[id]??0)+1
     s.physicsMax[path[2]]=Math.max(s.physicsMax[path[2]]??0,abs)
   }
 }
 walk(a,b,[])
 return s
}
for(const name of ['space','small']){
 const entry=JSON.parse(readFileSync(join(steps,'trace-'+name+'.json')))
 const frames=Array.from({length:11},(_,i)=>JSON.parse(readFileSync(join(steps,name+'-step-'+i+'.json'))))
 for(const mode of ['catalog','embedded']){
   const design=mode==='catalog'?resolveShapes(JSON.parse(raw)):entry.save.design
   const row={name,mode,archive:entry.hash,log:entry.save.log,rows:[]}
   report.runs.push(row)
   try{
     const l=await restoreLab({...entry.save,design},{observe(lab){
       const n=lab.tick,f=lab.snapshot()
       const expected=frames[n]??(n===entry.save.tick?entry.save.checkpoint:null)
       if(!expected)return
       const c=compare(expected,f)
       row.rows.push({n,...c,pulses:[...lab.pulses],contacts:f.contacts.length,key:dig(f)})
       if(!c.same)writeFileSync(join(dir,name+'-'+mode+'-'+n+'.json'),JSON.stringify(f))
     }})
     l.dispose();row.accepted=true
   }catch(err){row.error=err.message}
   write()
   console.log(name,mode,row.accepted,row.error,row.rows.find(r=>!r.same)?.first,row.rows.map(r=>[r.n,r.count,r.maxAbs]))
 }
}