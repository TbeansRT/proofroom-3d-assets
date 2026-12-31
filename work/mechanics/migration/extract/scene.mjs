import * as T from 'three'
import {stage} from '../../../range/stage.mjs'
import {collection} from '../../../range/catalog.mjs'
import {metre} from '../../../range/connections.mjs'

export async function scene(code){
  const i=collection.findIndex(x=>x.code===code)
  if(i<0)throw Error('Unknown collection entry '+code)
  const entry=collection[i]
  const old=await stage(document.querySelector('#viewer'),document.querySelector('#detail'))
  if(i)old.reset(entry.base,true,false,undefined,null,i)
  old.render()
  if(old.bench.reg.code!==code)throw Error('Scene mismatch '+code)
  return {old,entry}
}

export function drawingSpace(material,local){
  const shader=material.onBeforeCompile.toString().includes('patchUv')?'patina':
    material.customProgramCacheKey()==='machined'||material.onBeforeCompile.toString().includes('vRoughnessMapUv')?'position':null
  const originalLocalFromMetres=local.clone().invert().multiply(new T.Matrix4().makeScale(1/metre,1/metre,1/metre)).toArray()
  return {shader,originalLocalFromMetres}
}
