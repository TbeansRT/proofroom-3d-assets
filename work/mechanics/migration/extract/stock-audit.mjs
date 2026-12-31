// Only this offline check imports the old static scene fixture.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import * as T from 'three'
import {makeKit} from '../../../range/mesh-fixture.mjs'
import {metre} from '../../../range/connections.mjs'
import {compactStock,stockPose,stockOrigin,centeredMeshes} from './stock-compact.mjs'

const file=name=>new URL(name,import.meta.url)
const out=name=>file('../../evidence/migration/geometry/'+name)
const hash=b=>createHash('sha256').update(b).digest('hex')
const original=readFileSync(file('../raw/C049-stock.json'))
const raw=JSON.parse(original)
const model=JSON.parse(readFileSync(file('../raw/C049-adjusted.json')))
const compact=compactStock(raw,model.textures)
const serial=JSON.stringify(compact),copy=JSON.parse(serial)
const {shared,center,parts,textures,...header}=copy
const restored={...header,parts:parts.map(({center,...g})=>g),
  textures:{...Object.fromEntries(shared.map(id=>[id,model.textures[id]])),...textures}}
assert.deepEqual(restored,raw)
assert.deepEqual(compactStock(raw).textures,raw.textures)
assert.deepEqual(compactStock(raw,{tex0:{...raw.textures.tex0,flipY:!raw.textures.tex0.flipY}}).textures,raw.textures)
const source=makeKit(0).inside,visualTest={x:1,z:0,turn:.37}
// Same drawing-only consistency check as range/piece-faces-test.mjs.
const pose=source.counterPose(visualTest)
assert.deepEqual(pose,source.counterPose({...visualTest,used:true}))
const reference={p:pose.p.clone().multiplyScalar(metre).toArray(),q:pose.q.toArray()}
assert.equal(source.rounds.length,raw.count)
for(const r of source.rounds)
  assert(r.children.every((m,i)=>m.geometry===source.rounds[0].children[i].geometry))
const fixture=source.token.children.filter(m=>!m.userData.nonSolid)
assert(fixture.every((m,i)=>m.geometry===source.rounds[0].children[i].geometry))
const v=a=>new T.Vector3().fromArray(a)
const matrix=({p,q})=>new T.Matrix4().compose(v(p),new T.Quaternion().fromArray(q),new T.Vector3(1,1,1))
const result={asset:hash(original),packed:hash(serial),shared,center,count:raw.count,
  poseSource:'range/piece-faces-test.mjs counterPose visual continuity check',
  savedFrame:false,reference,groups:[],vertices:0,faces:0,meshes:0,checked:0,
  maxError:0,maxFloat32Error:0,maxInverseError:0,maxFixtureError:0,
  vertexBytes:0,labelsExcluded:source.token.children.filter(m=>m.userData.nonSolid).map(m=>m.geometry.type)}
for(const g of parts){
  const local=centeredMeshes(g)
  const states=compact.instances.map(i=>stockPose(g,i))
  result.groups.push({id:g.id,center:g.center,first:states[0],last:states.at(-1),visual:stockPose(g,reference)})
  for(const [j,m] of g.meshes.entries()){
    const target=local[j]
    const old=fixture[result.meshes++]
    old.updateMatrix()
    const verts=m.vertices.length/3
    assert.equal(verts,old.geometry.attributes.position.count)
    assert.deepEqual({...target,vertices:m.vertices},m)
    result.vertices+=verts
    result.faces+=m.indices.length/3
    const geometry=new T.BufferGeometry()
    for(const [key,name,width] of [['vertices','position',3],['normals','normal',3],['uv','uv',2],['vertexColors','color',3]]){
      const values=target[key]
      if(!values.length)continue
      const attr=new T.Float32BufferAttribute(values,width)
      assert.equal(attr.count,verts)
      geometry.setAttribute(name,attr)
      result.vertexBytes+=attr.array.byteLength
    }
    geometry.setIndex(target.indices)
    result.vertexBytes+=geometry.index.array.byteLength
    const material=new T.MeshBasicMaterial({vertexColors:true})
    const batch=new T.InstancedMesh(geometry,material,states.length)
    for(let i=0;i<verts;i++){
      const src=new T.Vector3().fromBufferAttribute(old.geometry.attributes.position,i).applyMatrix4(old.matrix).multiplyScalar(metre)
      result.maxFixtureError=Math.max(result.maxFixtureError,src.distanceTo(new T.Vector3().fromArray(m.vertices,i*3)))
    }
    for(const [i,instance] of [...compact.instances,reference].entries()){
      const origin=matrix(instance),state=stockPose(g,instance),pose=matrix(state)
      const inverse=stockOrigin(g,state)
      result.maxInverseError=Math.max(result.maxInverseError,v(inverse.p).distanceTo(v(instance.p)))
      assert.deepEqual(inverse.q,instance.q)
      const gpu=new T.Matrix4()
      if(i<states.length){
        batch.setMatrixAt(i,pose)
        batch.getMatrixAt(i,gpu)
      }
      for(let k=0;k<verts;k++){
        const original=new T.Vector3().fromArray(m.vertices,3*k).applyMatrix4(origin)
        const converted=new T.Vector3().fromArray(target.vertices,3*k).applyMatrix4(pose)
        result.maxError=Math.max(result.maxError,original.distanceTo(converted))
        if(i<states.length){
          const rendered=new T.Vector3().fromBufferAttribute(geometry.attributes.position,k).applyMatrix4(gpu)
          result.maxFloat32Error=Math.max(result.maxFloat32Error,original.distanceTo(rendered))
          result.checked++
        }
      }
    }
    batch.dispose()
    material.dispose()
    geometry.dispose()
  }
}
assert.equal(result.checked,result.vertices*raw.count)
assert(result.maxInverseError<1e-14&&result.maxError<1e-14&&result.maxFixtureError<1e-14)
assert(result.maxFloat32Error<2e-8)
const oldBytes=result.vertexBytes*raw.count
const matrices=result.meshes*raw.count*16*4
result.bytes={raw:original.byteLength,compact:Buffer.byteLength(serial),
  compressed: gzipSync(serial).byteLength,standaloneCompressed:gzipSync(original).byteLength,
  separateFloatBuffers:oldBytes,sharedFloatBuffers:result.vertexBytes,instanceMatrices:matrices}
writeFileSync(out('stock-compact.json'),serial)
writeFileSync(out('stock-audit.json'),JSON.stringify(result,null,2))
console.log(result)
