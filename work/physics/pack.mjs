// Keep Dimforge's original ESM wrapper. Only replace its embedded WebAssembly.
import fs from 'node:fs'
import {createHash} from 'node:crypto'
const original=new URL('../node_modules/@dimforge/rapier3d-compat/',import.meta.url)
const read=path=>fs.readFileSync(new URL(path,original))
const old=read('rapier_wasm3d_bg.wasm'),next=fs.readFileSync(process.argv[2])
const code=read('rapier.es.js').toString()
if(!code.includes(old.toString('base64')))throw Error('Unrecognized wrapper')
for(const k of ['imports','exports']){
 const signature=x=>WebAssembly.Module[k](new WebAssembly.Module(x)).map(i=>[i.module,i.name,i.kind].join('/')).sort().join('|')
 if(signature(old)!==signature(next))throw Error('Incompatible '+k)
}
const sha=b=>createHash('sha256').update(b).digest('hex')
const header='/*! Rapier 3D by Dimforge (Apache 2.0). Modified collision solver, see solver.patch. */\n'
const out=header+code.split('//# sourceMappingURL=')[0].replace(old.toString('base64'),next.toString('base64')).trimEnd()+'\n'
fs.writeFileSync(new URL('rapier.mjs',import.meta.url),out)
console.log({original:sha(old),patched:sha(next),module:sha(out)})
