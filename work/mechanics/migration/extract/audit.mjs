import * as T from 'three'
import {scene,drawingSpace} from './scene.mjs'
import {metre} from '../../../range/connections.mjs'

const V=(...x)=>new T.Vector3(...x),Q=()=>new T.Quaternion()
const from=a=>V().fromArray(a)
const arrayMatches=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i])
const visible=o=>o.visible&&(!o.parent||visible(o.parent))
const colour=m=>'#'+m.color.getHexString()

// Render the original triangles and the saved SI coordinates in separate
// scenes. The channel stores the nearest part, with unused space set to zero.
function masks(){
  const w=1280,h=720
  const renderer=new T.WebGLRenderer({antialias:false})
  const target=new T.WebGLRenderTarget(w,h)
  renderer.setRenderTarget(target)
  const original=new T.Scene(),copy=new T.Scene(),baseline=new T.Scene()
  function add(source,matrix,saved,id,before,label){
    const material=new T.MeshBasicMaterial({color:new T.Color(id/255,0,0),side:source.material.side})
    if(source.userData.nonSolid&&source.material.map){
      material.alphaMap=source.material.map
      material.alphaTest=.5
    }
    const mesh=new T.Mesh(source.geometry,material)
    mesh.matrixAutoUpdate=false
    mesh.matrix.copy(matrix)
    mesh.name=label
    original.add(mesh)
    for(const [scene,drawing] of [[copy,saved],[baseline,before]]){
      const g=new T.BufferGeometry()
      g.setAttribute('position',new T.Float32BufferAttribute(drawing.vertices,3))
      if(drawing.uv.length)g.setAttribute('uv',new T.Float32BufferAttribute(drawing.uv,2))
      g.setIndex(drawing.indices)
      const item=new T.Mesh(g,material)
      item.name=label
      scene.add(item)
    }
  }
  function read(scene,camera){
    const pixels=new Uint8Array(w*h*4)
    renderer.render(scene,camera)
    renderer.readRenderTargetPixels(target,0,0,w,h,pixels)
    return pixels
  }
  function compare(view,camera,parts){
    const a=read(original,camera),si=camera.clone()
    for(const k of ['near','far','left','right','top','bottom'])si[k]*=metre
    si.position.multiplyScalar(metre)
    si.updateProjectionMatrix()
    const b=read(copy,si),counts=parts.map(p=>({id:p.id,before:0,after:0}))
    const source=read(baseline,si)
    const probes=[]
    let silhouette=0,owners=0,siSilhouette=0,siOwners=0
    for(let i=0;i<a.length;i+=4){
      if(a[i])counts[a[i]-1].before++
      if(b[i])counts[b[i]-1].after++
      if(!!a[i]!==!!b[i])silhouette++
      if(a[i]!==b[i])owners++
      if(!!source[i]!==!!b[i])siSilhouette++
      if(source[i]!==b[i])siOwners++
      if((a[i]!==b[i]||source[i]!==b[i])&&probes.length<3){
        const x=(i/4)%w,y=Math.floor(i/4/w)
        const ray=new T.Raycaster()
        function test(scene,cam,toMetres){
          ray.setFromCamera(new T.Vector2(2*(x+.5)/w-1,2*(y+.5)/h-1),cam)
          return ray.intersectObjects(scene.children,false).slice(0,3).map(hit=>
            ({id:hit.object.name,face:hit.faceIndex,distance:hit.distance*toMetres}))
        }
        probes.push({x,y,original:test(original,camera,metre),raw:test(baseline,si,1),candidate:test(copy,si,1)})
      }
    }
    return {view,silhouette,owners,siSilhouette,siOwners,probes,counts}
  }
  return {add,compare}
}

globalThis.audit=async(asset,stock,candidate,prior)=>{
  const {old,entry}=await scene(asset.code)
  const {inside}=old,{reg}=old.bench,root=inside.root.parent
  const inv=root.matrixWorld.clone().invert(),local=o=>inv.clone().multiply(o.matrixWorld)
  const totals={parts:0,meshes:0,visible:0,instances:0,faces:0,solidFaces:0,nonSolid:0,mass:0,maxPosition:0,maxNormal:0,bad:0}
  const view=masks(),failures=[],parts=[],joints=[],views=[],missing=[]
  function check(ok,what){
    if(!ok){totals.bad++;if(failures.length<30)failures.push(what)}
  }
  function compare(node,m,pose,label,textures){
    const geo=node.geometry,{position,normal,uv,color}=geo.attributes,mat=reg.solid.get(node)??node.material
    const nmat=new T.Matrix3().getNormalMatrix(local(node))
    const rot=pose?Q().fromArray(pose.q):Q(),pos=pose?from(pose.p):V()
    let gap=0,dn=0
    check(position.count*3===m.vertices.length,label+' length')
    for(let i=0;i<position.count;i++){
      const before=V().fromBufferAttribute(position,i).applyMatrix4(node.matrixWorld).applyMatrix4(inv).multiplyScalar(metre)
      const after=V().fromArray(m.vertices,i*3).applyQuaternion(rot).add(pos)
      gap=Math.max(gap,before.distanceTo(after))
      if(normal){
        const n=V().fromBufferAttribute(normal,i).applyNormalMatrix(nmat)
        dn=Math.max(dn,n.distanceTo(V().fromArray(m.normals,i*3).applyQuaternion(rot)))
      }
    }
    totals.maxPosition=Math.max(totals.maxPosition,gap)
    totals.maxNormal=Math.max(totals.maxNormal,dn)
    check(gap<1e-12&&dn<1e-10,label+' transforms')
    const ids=geo.index?.array,mirror=local(node).determinant()<0
    check(m.indices.length===(ids?.length??position.count)&&m.indices.every((j,i)=>{
      const k=mirror?[i+1,i-1,i][i%3]:i
      return j===(ids?ids[k]:k)
    }),label+' index')
    check(arrayMatches(uv?.array??[],m.uv),label+' UV')
    check(arrayMatches(mat.vertexColors&&color?color.array:[],m.vertexColors),label+' vertex colour')
    check(m.color===colour(mat)&&m.metalness===(mat.metalness??0)&&m.roughness===(mat.roughness??1),label+' material')
    check(m.material===mat.type&&m.side===mat.side&&m.transparent===mat.transparent&&m.opacity===mat.opacity&&
      m.depthWrite===mat.depthWrite&&m.bumpScale===mat.bumpScale&&m.emissive===(mat.emissive?'#'+mat.emissive.getHexString():null),label+' appearance')
    for(const channel of ['map','bumpMap','roughnessMap']){
      const t=mat[channel]
      const saved=textures[m[channel]]
      if(t)check(saved?.image===t.image.toDataURL('image/png')&&saved.flipY===t.flipY&&saved.colorSpace===t.colorSpace&&
        saved.wrapS===t.wrapS&&saved.wrapT===t.wrapT&&arrayMatches(saved.repeat,t.repeat.toArray())&&
        arrayMatches(saved.offset,t.offset.toArray()),label+' '+channel)
      else check(m[channel]===null,label+' extra '+channel)
    }
  }
  check(asset.unit==='m'&&asset.frame==='kit'&&asset.metresPerSourceUnit===metre&&asset.parts.length===reg.list.size,'source frame')
  for(const [i,p] of asset.parts.entries()){
    const slot=reg.list.get(p.id),row=reg.joints[p.id]
    check(slot.name===p.name&&slot.loose.length===p.meshes.length&&p.mass===reg.mass[p.id],p.id+' ownership')
    const contact=asset.code==='C049'&&p.id==='A3'
    check(p.kind===(contact?'L':row.kind)&&arrayMatches(p.ends,contact?['A1','A2']:row.ends),p.id+' registry')
    const defaultPlane=row.kind==='P'&&!row.direction&&!row.axis
    const vector=row.direction?.clone()??({x:V(1,0,0),y:V(0,1,0),z:V(0,0,1)})[row.axis]??(defaultPlane?V(0,0,1):null)
    if(vector&&p.id===reg.follow)vector.transformDirection(local(inside.follower.parent))
    const axis=vector?.toArray()??null,pivot=row.anchor?.clone().multiplyScalar(metre).toArray()??null
    check(JSON.stringify(p.axis)===JSON.stringify(axis)&&JSON.stringify(p.pivot)===JSON.stringify(pivot),p.id+' joint frame')
    check(p.legacyJoint.kind===row.kind&&arrayMatches(p.legacyJoint.ends,row.ends)&&p.legacyJoint.axis===(row.axis??null),p.id+' source joint')
    if(defaultPlane)check(p.legacyJoint.axisSource==='range/bench-coupling.mjs:198,226 linkPieces P +Z',p.id+' plane source')
    if(['R','C','T','P'].includes(p.kind)&&!axis)missing.push([p.id,'axis'])
    if(['R','C'].includes(p.kind)&&!pivot)missing.push([p.id,'pivot'])
    if(!Number.isFinite(p.mass)||p.mass<=0)missing.push([p.id,'mass'])
    const rotated=vector&&row.orientation&&['R','C'].includes(row.kind)?vector.clone().applyQuaternion(row.orientation):null
    joints.push({id:p.id,kind:p.kind,ends:p.ends,axis,pivot,originalKind:row.kind,
      source:defaultPlane?p.legacyJoint.axisSource:row.direction?'direction':row.axis??null,
      sourceOrientation:row.orientation?.toArray()??null,axisDelta:rotated?.distanceTo(vector)??0,
      missingPivot:['R','C'].includes(p.kind)&&!pivot})
    const info={id:p.id,meshes:[]}
    for(const [j,node] of slot.loose.entries()){
      const m=p.meshes[j],label=p.id+'#'+j
      compare(node,m,null,label,asset.textures)
      check(reg.owners.get(node)===p.id&&m.visible===visible(node),label+' ownership')
      totals.meshes++
      totals.faces+=m.indices.length/3
      if(!m.nonSolid)totals.solidFaces+=m.indices.length/3
      else totals.nonSolid++
      if(m.visible){totals.visible++;view.add(node,local(node),candidate?.parts[i].meshes[j]??m,i+1,prior?.parts[i].meshes[j]??m,label)}
      const material=reg.solid.get(node)??node.material
      const detail=drawingSpace(material,local(node))
      const copy=candidate?.parts[i].meshes[j]??m
      if('shader' in copy)check(detail.shader===copy.shader&&arrayMatches(copy.originalLocalFromMetres,detail.originalLocalFromMetres),label+' shader frame')
      info.meshes.push({index:j,faces:m.indices.length/3,type:m.sourceType,visible:m.visible,inside:m.inside,
        guide:m.guide,nonSolid:m.nonSolid,map:m.map,grain:m.roughnessMap,...detail})
    }
    totals.parts++;totals.mass+=p.mass;parts.push(info)
  }
  const shown=inside.rounds.filter(o=>o.visible)
  check(stock.code===asset.code&&stock.unit==='m'&&stock.frame==='kit'&&stock.count===shown.length&&
    stock.count===stock.instances.length&&stock.count===entry.caps[0],'counter inventory')
  const retained=new Set(inside.spent.children.map(m=>m.geometry))
  check(stock.parts[0].id==='shell'&&stock.parts[1].id==='tip'&&stock.parts[0].meshes.length===inside.spent.children.length,'counter groups')
  check(shown[0].children.every((m,j)=>retained.has(m.geometry)===(j<stock.parts[0].meshes.length)),'counter group order')
  for(const [i,pose] of stock.instances.entries()){
    const group=shown[i]
    const meshes=stock.parts.flatMap(x=>x.meshes)
    check(group.visible&&group.children.length===meshes.length,'counter '+i)
    group.children.forEach((m,k)=>compare(m,meshes[k],pose,'counter '+i+'#'+k,stock.textures))
    totals.instances++
  }
  const unowned=[]
  root.traverseVisible(o=>{if(o.isMesh&&!reg.owners.has(o))unowned.push({name:o.name,type:o.geometry.type})})
  for(const name of ['persp','side','left','top']){
    old.view(name);old.render()
    views.push(view.compare(name,old.camera,asset.parts))
  }
  if(candidate){
    const bounds=new T.Box3()
    for(const part of asset.parts)for(const v of part.bounds)bounds.expandByPoint(from(v).divideScalar(metre))
    const {center,radius:r}=bounds.getBoundingSphere(new T.Sphere())
    const camera=new T.OrthographicCamera(-r*16/9,r*16/9,r,-r,.01,10*r)
    for(const a of [-.5,0,.5])for(let j=0;j<12;j++){
      const angle=j*Math.PI/6
      camera.position.copy(center).addScaledVector(V(Math.sin(angle),a,Math.cos(angle)),3*r)
      camera.lookAt(center)
      views.push(view.compare('angle-'+a+'-'+j,camera,asset.parts))
    }
  }
  // The legacy drawing's reference point, with the zero rotation of C049.
  const pose=inside.counterPose?.({x:1,z:0,turn:0})
  const testPose=pose?{p:pose.p.clone().multiplyScalar(metre).toArray(),q:pose.q.toArray()}:null
  return {totals,failures,missing,views,joints,parts,unowned,testPose}
}
