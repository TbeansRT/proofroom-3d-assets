import * as T from 'three'
import {localToWorld} from './math.mjs'

// The studio uses the same BufferGeometry that defines each mass and contact shell.
// Lighting and the drawing grid are purely visual. Only camera controls modify view.
export function viewport(node,onDown,onMove,onEnd){
  const renderer=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:false})
  const canvas=renderer.domElement
  canvas.id='workplane'
  canvas.setAttribute('aria-label','三维机械试验区')
  node.prepend(canvas)
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFSoftShadowMap
  renderer.setPixelRatio(Math.min(window.devicePixelRatio,2))
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.02,80)
  const ray=new T.Raycaster(),target=new T.Vector3(),clockwise=new T.Vector3(0,1,0)
  const meshes=new Map(),links=new Map(),inScene=new T.Group(),overlay=new T.Group()
  scene.add(inScene,overlay,new T.HemisphereLight(0xf8feff,0xc5d6d5,1.53))
  const main=new T.DirectionalLight(0xfff6e2,2.18)
  main.position.set(-2.8,5,5.6)
  main.castShadow=true
  main.shadow.mapSize.set(2048,2048)
  Object.assign(main.shadow.camera,{left:-1.85,right:1.85,bottom:-1.85,top:1.85,near:1,far:13})
  main.shadow.camera.updateProjectionMatrix()
  main.shadow.normalBias=.0012
  main.shadow.bias=-.00019
  scene.add(main)
  const rim=new T.DirectionalLight(0xc9eaff,1.32)
  rim.position.set(3,1,-2)
  scene.add(rim)
  const wall=new T.Mesh(new T.PlaneGeometry(25,25),new T.ShadowMaterial({opacity:.13,color:0x263f47}))
  wall.position.z=-.51
  wall.receiveShadow=true
  scene.add(wall)
  // Broad studio reflectors for a satin finish. No network images or textures.
  const sky=document.createElement('canvas')
  sky.width=512;sky.height=256
  const ctx=sky.getContext('2d')
  const band=ctx.createLinearGradient(0,0,0,256)
  for(const [x,color] of [[0,'#e2f3ff'],[.33,'#fff'],[.52,'#667681'],[.57,'#394e59'],[.82,'#80969b'],[1,'#cededc']])band.addColorStop(x,color)
  ctx.fillStyle=band;ctx.fillRect(0,0,512,256)
  ctx.fillStyle='white';ctx.fillRect(30,34,117,89);ctx.fillRect(295,25,59,138)
  const env=new T.CanvasTexture(sky)
  env.mapping=T.EquirectangularReflectionMapping
  env.colorSpace=T.SRGBColorSpace
  scene.environment=env
  let yaw=-.22,pitch=.23,scale=1,dirty=true,w=1,h=1,metres=1,nav,hot,hover
  const handles=new Map()
  const lineMat=new T.LineBasicMaterial({color:0xb24b1e,transparent:true,opacity:.88,depthTest:false})
  const grabLine=new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(),new T.Vector3()]),lineMat)
  grabLine.renderOrder=20;grabLine.frustumCulled=false;grabLine.visible=false;scene.add(grabLine)
  const sizebar=node.querySelector('#sizebar')
  const pointer=e=>new T.Vector2((e.clientX-canvas.getBoundingClientRect().left)/w*2-1,1-(e.clientY-canvas.getBoundingClientRect().top)/h*2)
  function view(){
    const eye=new T.Vector3(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch))
    camera.position.copy(target).addScaledVector(eye,12)
    camera.up.set(-Math.sin(yaw)*Math.sin(pitch),Math.cos(pitch),-Math.cos(yaw)*Math.sin(pitch))
    camera.lookAt(target)
    // Fixed reference area, independent of every model's dimensions.
    metres=Math.max(2.94/w,1.93/h)/scale
    Object.assign(camera,{left:-metres*w/2,right:metres*w/2,top:metres*h/2,bottom:-metres*h/2})
    camera.updateProjectionMatrix();camera.updateMatrixWorld()
    const dist=metres*89
    const log=Math.pow(10,Math.floor(Math.log10(dist)))
    const unit=[1,2,5,10].map(x=>x*log).find(x=>x>=dist*.72)
    sizebar.firstElementChild.style.width=unit/metres+'px'
    sizebar.lastElementChild.textContent=Number(unit.toPrecision(3))+' m'
    node.style.setProperty('--pitch',.05/metres+'px')
    node.style.backgroundPosition='calc(50% - '+(target.x/metres)+'px) calc(50% + '+(target.y/metres)+'px),center'
    wall.visible=eye.z>.23
    dirty=true
  }
  function pan(dx,dy){
    const u=new T.Vector3().setFromMatrixColumn(camera.matrixWorld,0)
    const v=new T.Vector3().setFromMatrixColumn(camera.matrixWorld,1)
    target.addScaledVector(u,-dx*metres).addScaledVector(v,dy*metres)
    view()
  }
  const watcher=new ResizeObserver(()=>{
    w=node.clientWidth;h=node.clientHeight
    if(!w||!h)return
    renderer.setSize(w,h,false)
    view()
  })
  watcher.observe(node)
  function orient(mode){
    if(mode==='reset'){target.set(0,0,0);scale=1}
    if(mode==='front'){yaw=0;pitch=0}
    if(mode==='top'){yaw=0;pitch=Math.PI/2}
    if(mode==='angle'||mode==='reset'){yaw=-.27;pitch=.32}
    view()
  }
  function clean(root){
    for(const o of [...root.children]){
      o.traverse(m=>{
        if(m.geometry&&!m.userData.source)m.geometry.dispose()
        if(m.material)m.material.dispose()
      })
      root.remove(o)
    }
  }
  function install(lab){
    clean(inScene);clean(overlay);meshes.clear();links.clear();hot=hover=null
    for(const [id,e] of lab.bodies){
      const material=new T.MeshStandardMaterial({color:e.spec.color??e.material.color??'#307b88',metalness:e.material.metalness??.41,roughness:e.material.roughness??.38,envMapIntensity:e.material.metalness?1.15:.67})
      const mesh=new T.Mesh(e.geometry,material)
      mesh.userData={id,source:true,fixed:e.spec.fixed}
      mesh.name=id
      mesh.castShadow=mesh.receiveShadow=true
      const outline=new T.LineSegments(new T.EdgesGeometry(e.geometry,22),new T.LineBasicMaterial({color:'#092d37',opacity:.35,transparent:true}))
      mesh.add(outline)
      inScene.add(mesh);meshes.set(id,mesh)
    }
    for(const l of lab.design.links)if(l.type==='spring'&&!l.tear){
      const points=[]
      for(let i=0;i<=124;i++){
        const t=i/124,angle=t*18*Math.PI
        const r=i===0||i===124?0:.027
        points.push(new T.Vector3(Math.cos(angle)*r,t,Math.sin(angle)*r))
      }
      // An ideal axial spring has no solid coils. Its helix only shows the live
      // anchors and length. A collidable flexible arm uses real segment bodies.
      const m=new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points),160,.004,6,false),new T.MeshStandardMaterial({color:0xc68328,roughness:.4,metalness:.63}))
      links.set(l.id,m);inScene.add(m)
    }
    dirty=true
  }
  function mark(id){
    hot=id
    for(const [key,obj] of meshes){
      const edge=obj.children[0].material,active=key===hot,over=key===hover
      edge.color.set(active?'#ef7b27':over?'#207d88':'#092d37')
      edge.opacity=active?.99:over?.89:.34
      obj.material.emissive.set(over?'#153434':'#000000')
    }
    dirty=true
  }
  function hit(e){
    ray.setFromCamera(pointer(e),camera)
    const row=ray.intersectObjects([...meshes.values()],false)[0]
    if(!row)return null
    const {object,point}=row
    return {id:object.name,world:point.toArray(),point:object.worldToLocal(point.clone()).toArray(),fixed:object.userData.fixed}
  }
  function coords(e,plane){
    ray.setFromCamera(pointer(e),camera)
    // A view parallel to the drawing plane has no unique planar input.
    if(Math.abs(ray.ray.direction.dot(plane.normal))<=16*Number.EPSILON)return
    return ray.ray.intersectPlane(plane,new T.Vector3())?.toArray()
  }
  const touches=()=>[...handles].filter(([,g])=>g.touch)
  function pinch(){
    const [[,a],[,b]]=touches()
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.hypot(a.x-b.x,a.y-b.y)}
  }
  canvas.oncontextmenu=e=>e.preventDefault()
  canvas.onpointerdown=e=>{
    if(e.button>2)return
    e.preventDefault()
    canvas.setPointerCapture(e.pointerId)
    const item={x:e.clientX,y:e.clientY,touch:e.pointerType==='touch'}
    handles.set(e.pointerId,item)
    if(item.touch&&touches().length>=2){
      for(const [key,h] of touches()){if(h.grab)onEnd(key);h.grab=null;h.nav='pinch'}
      nav=pinch()
      return
    }
    const found=hit(e)
    if(e.button===0){
      const g=onDown(e.pointerId,found,coords(e,new T.Plane(new T.Vector3(0,0,1),0)))
      if(g&&found){
        item.grab=new T.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new T.Vector3()),new T.Vector3(...found.world))
        canvas.style.cursor='grabbing';return
      }
      if(g===false)return
    }
    item.nav=e.button===1||e.shiftKey?'pan':'orbit'
  }
  canvas.onpointermove=e=>{
    const item=handles.get(e.pointerId)
    if(!item){
      const row=hit(e)
      if(row?.id!==hover){hover=row?.id;mark(hot)}
      canvas.style.cursor=row&&!row.fixed?'grab':'default'
      return
    }
    const dx=e.clientX-item.x,dy=e.clientY-item.y
    item.x=e.clientX;item.y=e.clientY
    if(item.grab){
      const pt=coords(e,item.grab)
      if(pt)onMove(e.pointerId,pt)
    }else if(item.nav==='orbit'){yaw-=dx*.008;pitch+=dy*.008;view()}
    else if(item.nav==='pan')pan(dx,dy)
    else if(item.nav==='pinch'&&nav&&touches().length===2){
      const cur=pinch()
      if(nav.d&&cur.d)scale=Math.min(12,Math.max(.2,scale*cur.d/nav.d))
      pan(cur.x-nav.x,cur.y-nav.y);nav=cur
    }
  }
  function release(key){
    const item=handles.get(key)
    if(!item)return
    handles.delete(key)
    if(item.grab)onEnd(key)
    canvas.style.cursor='default'
    if(touches().length<2)nav=null
  }
  for(const k of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(k,e=>release(e.pointerId))
  canvas.addEventListener('wheel',e=>{
    e.preventDefault();scale=Math.min(12,Math.max(.2,scale*Math.exp(-e.deltaY*.001)));view()
  },{passive:false})
  const getPos=(frame,id,point)=>{
    const state=frame.parts.find(p=>p.id===id)
    return new T.Vector3(...point).applyQuaternion(new T.Quaternion(...state.q)).add(new T.Vector3(...state.p))
  }
  const marker=new T.Mesh(new T.SphereGeometry(.014,16,12),new T.MeshBasicMaterial({color:'#ef542b',depthTest:false}))
  marker.renderOrder=30
  function render(lab,frame,debug,refresh=false){
    if(!dirty&&!refresh)return
    dirty=false
    for(const s of frame.parts){
      const mesh=meshes.get(s.id)
      mesh.position.fromArray(s.p)
      mesh.quaternion.fromArray(s.q)
    }
    for(const [id,m] of links){
      m.visible=frame.links.includes(id)
      if(!m.visible)continue
      const l=lab.linkById.get(id)
      const a=getPos(frame,l.a,l.pa),r=getPos(frame,l.b,l.pb).sub(a)
      m.position.copy(a);m.scale.y=r.length()
      m.quaternion.setFromUnitVectors(clockwise,r.normalize())
    }
    const hand=frame.hands?.[0]
    grabLine.visible=!!hand
    if(hand){
      const start=getPos(frame,hand.id,hand.point)
      grabLine.geometry.setFromPoints([start,new T.Vector3(...hand.target)])
    }
    overlay.clear()
    if(debug){
      for(const c of frame.contacts)if(c.point&&c.normalImpulse){
        const m=marker.clone()
        m.position.fromArray(c.point);overlay.add(m)
      }
    }
    renderer.render(scene,camera)
  }
  function releaseAll(){for(const k of [...handles.keys()])release(k)}
  return {canvas,install,mark,orient,render,releaseAll,pan,
    project(point){
      const p=new T.Vector3(...point).project(camera)
      return [(p.x+1)*w/2,(1-p.y)*h/2]
    },
    get scene(){return scene},get camera(){return camera},
    get metrePerPixel(){return metres},get dirty(){return dirty}}
}
