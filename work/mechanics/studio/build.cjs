const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process')
const {gzipSync}=require('node:zlib'),{createHash}=require('node:crypto')
process.chdir(__dirname)
const read=f=>fs.readFileSync(f,'utf8')
const source=process.argv.slice(2).filter(s=>!s.startsWith('--'))
const debug=process.argv.includes('--dev')
const target=process.argv.includes('--publish')?'../../../outputs/样枪试制室-通用引擎版.html':'../evidence/migration/studio.html'
function build(file){
  return execFileSync(path.resolve('../../build/esbuild.exe'),[file,'--bundle','--format=iife','--target=chrome116','--charset=utf8','--define:__DEV__='+debug,'--legal-comments=none',...(debug?[]:['--minify'])],{encoding:'utf8',windowsHide:true,maxBuffer:32e6})
}
const catalog=(source.length?source:['C049']).map(id=>{
  const bytes=fs.readFileSync('../migration/blueprints/'+id+'.json')
  const d=JSON.parse(bytes)
  if(id!==d.id)throw Error('资产编号冲突')
  return {id,name:d.name,bench:!!d.fixture?.relay,count:d.parts.filter(p=>p.mount).length,hash:createHash('sha256').update(bytes).digest('hex'),data:gzipSync(bytes,{level:7}).toString('base64')}
})
const page=read('index.html').replace('/*STYLES*/',()=>read('style.css'))
const raw=s=>s.replace(/<\/script/gi,'<\\/script')
const worker=build('worker.mjs')
const physics='self.studioBuild="'+createHash('sha256').update(worker).digest('hex')+'";\n'+worker
const html=page.replace('<script>/*ENTRY*/</script>',()=>'<script id="catalog" type="application/json">'+raw(JSON.stringify(catalog))+'</script>\n<script id="physics" type="text/plain">'+raw(physics)+'</script>\n<script>'+raw(build('runtime.mjs'))+'</script>')+
'\n<!-- Three.js\n'+read('../../node_modules/three/LICENSE')+'\nRapier 3D by Dimforge\n'+read('../../build/Apache.txt')+'-->\n'
fs.mkdirSync(path.dirname(target),{recursive:true})
fs.writeFileSync(target,html)
console.log(path.resolve(target),Buffer.byteLength(html),catalog.map(c=>[c.id,c.count,c.hash.slice(0,10)]))
