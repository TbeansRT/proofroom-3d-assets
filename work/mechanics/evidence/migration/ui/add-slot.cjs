// Browser storage isolation fixture. No game code, current slot data, or
// physical parameters change. The second slot has its own id and display name.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {gzipSync,gunzipSync}=require('node:zlib')
const sha=raw=>require('node:crypto').createHash('sha256').update(raw).digest('hex')
const src=path.resolve(process.argv[2]),html=fs.readFileSync(src,'utf8')
const block='<script id="catalog" type="application/json">'
const before=html.indexOf(block)+block.length,after=html.indexOf('</script>',before)
assert.ok(before>=block.length && after>before)
const catalog=JSON.parse(html.slice(before,after))
assert.equal(catalog.length,1)
const original=catalog[0],raw=gunzipSync(Buffer.from(original.data,'base64'))
assert.equal(sha(raw),original.hash)
const id='slotB',name='第二存档测试副本'
const copy=Buffer.from(JSON.stringify({...JSON.parse(raw),id,name}))
catalog.push({...original,id,name,hash:sha(copy),data:gzipSync(copy,{level:7}).toString('base64')})
const body=JSON.stringify(catalog)
const updated=html.slice(0,before)+body+html.slice(after)
assert.equal(sha(updated.slice(before+body.length)),sha(html.slice(after)))
const file=path.join(__dirname,'dual-'+sha(updated).slice(0,12)+'.html')
fs.writeFileSync(file,updated)
fs.writeFileSync(file+'.json',JSON.stringify({file,hash:sha(updated),src,sourceHash:sha(html),runtimeAndWorker:sha(html.slice(after)),catalog:catalog.map(({data,...o})=>o)},null,2))
console.log(file)