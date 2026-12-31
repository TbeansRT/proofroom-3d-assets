const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process')
process.chdir(__dirname)
const debug=process.argv.includes('--dev')
const read=f=>fs.readFileSync(f,'utf8')
const target=debug?'evidence/dev.html':'../../outputs/机械试验台.html'
const js=execFileSync(path.resolve('../build/esbuild.exe'),['app.mjs','--bundle','--format=iife','--target=chrome116','--charset=utf8','--define:__DEV__='+debug,'--legal-comments=none',...(debug?[]:['--minify'])],{encoding:'utf8',windowsHide:true,maxBuffer:10e6})
const html=read('index.html').replace('/*STYLES*/',()=>read('style.css')).replace('/*ENTRY*/',()=>js.replace(/<\/script/gi,'<\\/script'))+'\n<!-- Three.js\n'+read('../node_modules/three/LICENSE')+'\nRapier 3D by Dimforge\n'+read('../build/Apache.txt')+'-->\n'
fs.mkdirSync(path.dirname(target),{recursive:true})
fs.writeFileSync(target,html)
console.log(path.resolve(target),Buffer.byteLength(html))
