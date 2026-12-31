import * as T from 'three'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'

const v = () => new T.Vector3()
const clamp = (x,min,max)=>Math.max(min,Math.min(max,x))
const poses = {home:[.39,.319],front:[0,0],top:[0,Math.PI/2],angle:[-.63,.58]}

// The old material projects grain on each source mesh before its geometry
// is rebased. Only the sampling coordinates cross that change of frame.
function finishMetal(mat,m,spec) {
  if (!mat.roughnessMap || !mat.bumpMap || !m.originalLocalFromMetres ||
      !['position','patina','machined'].includes(m.shader)) return
  const local = new T.Matrix4().fromArray(m.originalLocalFromMetres)
  local.multiply(new T.Matrix4().compose(v().fromArray(spec.p),new T.Quaternion(...(spec.q||[0,0,0,1])),v().setScalar(1)))
  const oxidized = m.shader==='patina'
  mat.customProgramCacheKey = ()=> oxidized ? 'patina' : 'grain'
  mat.onBeforeCompile = s=>{
    s.uniforms.originalFrame = {value:local}
    s.vertexShader = 'uniform mat4 originalFrame;\n'+s.vertexShader.replace('#include <uv_vertex>',`
      #include <uv_vertex>
      vec3 grainPoint = (originalFrame * vec4(position,1.)).xyz;
      vRoughnessMapUv = vBumpMapUv = (grainPoint.xy + grainPoint.z * vec2(.46,.69)) * .84;`)
    const aged = oxidized ? `
      vec2 patchUv=vRoughnessMapUv*.017;
      float oxide=texture2D(roughnessMap,patchUv).r-.71;
      float marks=texture2D(roughnessMap,patchUv*vec2(1.9,4.6)).r-.71;
      diffuseColor.rgb*=1.+oxide*vec3(.69,.55,.44)+.38*marks;` : ''
    s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\n'+aged+`
      diffuseColor.rgb *= .60 + .58 * texture2D(roughnessMap, vRoughnessMapUv).r;`)
  }
}

export function createView(canvas,actions) {
  const renderer = new T.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'high-performance'})
  renderer.setPixelRatio(Math.min(2,devicePixelRatio))
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.04
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  const scene = new T.Scene(), camera = new T.OrthographicCamera(-1,1,1,-1,.005,40)
  const studio = new RoomEnvironment(), pmrem = new T.PMREMGenerator(renderer)
  const room = pmrem.fromScene(studio,.04)
  studio.dispose()
  pmrem.dispose()
  scene.environment = room.texture
  scene.environmentIntensity = .75
  function light(x,y,z,power,color) {
    const source = new T.DirectionalLight(color,power)
    source.position.set(x,y,z)
    scene.add(source)
    return source
  }
  const key = light(-.3,.8,.5,2.55,0xfff3da)
  key.castShadow = true
  Object.assign(key.shadow.camera,{left:-.6,right:.6,top:.5,bottom:-.5,near:.01,far:2.2})
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.mapSize.set(1536,1536)
  key.shadow.bias = -.00027
  key.shadow.normalBias = .0009
  light(.4,.4,-.6,1.85,0xdbe8ff)
  light(.4,-.3,.2,.58,0xffdec0)

  const line = new T.LineBasicMaterial({color:'#e7a342',transparent:true,opacity:.85,toneMapped:false,depthWrite:false})
  let outline, clicked = false
  const objects = new Map(), pointers = new Map(), center = v()
  const ray = new T.Raycaster(), loader = new T.TextureLoader()
  const leash = new T.Line(new T.BufferGeometry().setFromPoints([v(),v()]),
    new T.LineBasicMaterial({color:'#cd651c',depthTest:false,transparent:true,opacity:.94}))
  leash.frustumCulled = false
  leash.renderOrder = 8
  leash.visible = false
  scene.add(leash)
  let textures = {}, width = 1, height = 1, zoom = 1, spanX = 1, spanY = 1, scale = 1
  let [yaw,pitch] = poses.home
  let design, ready = false, pending, pinch, shadeKey, initial
  let marks, pads = []
  const flags = {selected:null,xray:false,isolate:false,detached:[]}
  const candidates = []
  function draw() {
    if (pending) cancelAnimationFrame(pending)
    pending = null
    if (ready) {
      renderer.render(scene,camera)
      if (marks && !marks.hidden) drawPads()
    }
  }
  // Project both real local anchors after every camera change as well as every step.
  function drawPads() {
    const ctx=marks.getContext('2d'), ratio=renderer.getPixelRatio()
    if (marks.width!==canvas.width || marks.height!==canvas.height) {
      marks.width=canvas.width
      marks.height=canvas.height
    }
    ctx.setTransform(ratio,0,0,ratio,0,0)
    ctx.clearRect(0,0,width,height)
    ctx.font='bold 12px "Segoe UI",sans-serif'
    ctx.textAlign='center'
    ctx.textBaseline='middle'
    const labels=[]
    for (const {link,number,connected,broken} of pads) {
      const points=[]
      for (const end of ['a','b']) {
        const mesh=objects.get(link[end])
        if (!mesh?.visible) continue
        const p=v().fromArray(link['p'+end]).applyMatrix4(mesh.matrixWorld).project(camera)
        if (Math.max(Math.abs(p.x),Math.abs(p.y),Math.abs(p.z))<=1) points.push([(p.x+1)*width/2,(1-p.y)*height/2])
      }
      const color=broken?'#97352c':connected?'#08675f':'#ad5317'
      ctx.strokeStyle=color
      ctx.lineWidth=1.5
      if (points.length===2) {
        ctx.setLineDash(connected?[]:[4,3])
        ctx.beginPath();ctx.moveTo(...points[0]);ctx.lineTo(...points[1]);ctx.stroke()
        ctx.setLineDash([])
      }
      for (const [x,y] of points) {
        ctx.fillStyle='white'
        ctx.beginPath();ctx.arc(x,y,3.5,0,Math.PI*2);ctx.fill();ctx.stroke()
        // Two seated ends share a number. Separate the labels once they diverge.
        if (labels.some(l=>l.number===number && Math.hypot(l.x-x,l.y-y)<11)) continue
        const offsets=[[14,-20],[-14,20],[-14,-20],[14,20],[27,0],[-27,0]]
        const [dx,dy]=offsets.find(([a,b])=>x+a>=10 && x+a<=width-10 && y+b>=10 && y+b<=height-10 &&
          labels.every(l=>Math.hypot(l.u-x-a,l.v-y-b)>20)) || offsets[0]
        const u=clamp(x+dx,10,width-10), w=clamp(y+dy,10,height-10)
        labels.push({number,x,y,u,v:w})
        ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,w);ctx.stroke()
        ctx.fillStyle=color
        ctx.strokeStyle='white'
        ctx.beginPath();ctx.arc(u,w,9,0,Math.PI*2);ctx.fill();ctx.stroke()
        ctx.strokeStyle=color
        ctx.fillStyle='white'
        ctx.fillText(number,u,w)
      }
    }
  }
  function invalidate() {
    if (ready && !pending) pending = requestAnimationFrame(draw)
  }

  function orient() {
    const c = Math.cos(pitch), s = Math.sin(pitch)
    const eye = v().set(Math.sin(yaw)*c,s,Math.cos(yaw)*c)
    camera.up.set(-Math.sin(yaw)*s,c,-Math.cos(yaw)*s)
    camera.position.copy(center).addScaledVector(eye,5)
    camera.lookAt(center)
    camera.updateMatrixWorld()
    scale = Math.max(spanX/width,spanY/height)/zoom
    camera.top = height*scale/2
    camera.bottom = -camera.top
    camera.right = width*scale/2
    camera.left = -camera.right
    camera.updateProjectionMatrix()
    invalidate()
  }
  function resize() {
    const w=canvas.clientWidth, h=canvas.clientHeight
    if (!w || !h || (w===width && h===height)) return
    width=w
    height=h
    renderer.setSize(width,height,false)
    orient()
  }
  const watcher = new ResizeObserver(resize)
  watcher.observe(canvas)
  resize()

  // Only explicit camera controls and initial installation may reframe a part.
  // Use projected mesh vertices so that long diagonal objects fill the stage.
  function frameObject(id) {
    const range = new T.Box3(), point = v(), m = new T.Matrix4()
    for (const [key,mesh] of objects) {
      if (mesh.userData.fixed || id && id!==key) continue
      mesh.updateMatrixWorld()
      m.multiplyMatrices(camera.matrixWorldInverse,mesh.matrixWorld)
      const a = mesh.geometry.attributes.position
      for (let j=0;j<a.count;j++) range.expandByPoint(point.fromBufferAttribute(a,j).applyMatrix4(m))
    }
    if (range.isEmpty()) return
    range.getCenter(center)
    const size = range.getSize(v())
    spanX = Math.max(.012,size.x/(id ? .64 : .91))
    spanY = Math.max(.012,size.y/(id ? .53 : .68))
    // On a shallow screen keep the landing area in view without framing
    // the full width of the table. This never runs on a simulation update.
    const table = objects.get('table')
    if (!id && table?.userData.fixed) {
      const box = new T.Box3().setFromObject(table)
      box.getCenter(point).setY(box.max.y).applyMatrix4(camera.matrixWorldInverse)
      // Account for the top toolbar again when Home also frames loose parts.
      const fill = clamp(1-120/height,.44,.68)
      spanY = Math.max(spanY,(center.y-point.y)/.46,size.y/fill)
    }
    center.applyMatrix4(camera.matrixWorld)
    zoom = 1
    orient()
  }
  function view(mode) {
    center.set(0,0,0)
    ;[yaw,pitch] = poses[mode] || poses.home
    orient()
    frameObject()
  }
  function pan(dx,dy) {
    center.addScaledVector(v().setFromMatrixColumn(camera.matrixWorld,0),-dx*scale)
    center.addScaledVector(v().setFromMatrixColumn(camera.matrixWorld,1),dy*scale)
    orient()
  }

  function material(m,spec) {
    const options = {color:m.color,map:textures[m.map]||null,side:m.side,opacity:m.opacity,
      transparent:m.transparent,depthWrite:m.depthWrite}
    if (m.material==='MeshBasicMaterial') return new T.MeshBasicMaterial(options)
    const mat = new T.MeshStandardMaterial({...options,emissive:m.emissive||0,metalness:m.metalness,roughness:m.roughness,
      bumpScale:m.bumpScale??1,bumpMap:textures[m.bumpMap]||null,roughnessMap:textures[m.roughnessMap]||null})
    finishMetal(mat,m,spec)
    return mat
  }
  function clear() {
    release()
    marks?.remove()
    marks = null
    pads = []
    ready = false
    clicked = false
    outline?.geometry.dispose()
    outline = null
    for (const mesh of objects.values()) {
      scene.remove(mesh)
      for (const m of mesh.userData.materials) m.dispose()
    }
    for (const map of Object.values(textures)) map.dispose()
    textures = {}
    objects.clear()
    candidates.length = 0
    shadeKey = null
    leash.visible = false
  }
  function cameraState() {
    return {center:center.toArray(),zoom,spanX,spanY,yaw,pitch,clicked}
  }
  function setLab(lab,savedView) {
    const reset = !ready || design!==lab.design.id
    clear()
    design = lab.design.id
    for (const [i,id] of (lab.design.fixture?.pads??[]).entries()) {
      const link = lab.design.links.find(l=>l.id===id)
      if (link) pads.push({link,number:i+1})
    }
    if (pads.length) {
      marks=document.createElement('canvas')
      marks.className='supports'
      marks.hidden=true
      marks.setAttribute('aria-hidden','true')
      canvas.after(marks)
    }
    for (const [id,t] of Object.entries(lab.design.textures||{})) {
      const map = loader.load(t.image,invalidate)
      Object.assign(map,{wrapS:t.wrapS,wrapT:t.wrapT,flipY:t.flipY,colorSpace:t.colorSpace})
      map.repeat.fromArray(t.repeat)
      map.offset.fromArray(t.offset)
      textures[id] = map
    }
    for (const [id,e] of lab.bodies) {
      const {spec,geometry} = e
      const groups = spec.shape.type==='sheet' && spec.shape.meshes
      const surface = groups ? groups.map(m=>material(m,spec)) : new T.MeshStandardMaterial({
        color:spec.color??e.material.color??'#78858a',metalness:e.material.metalness??.41,roughness:e.material.roughness??.38})
      const mesh = new T.Mesh(geometry,surface)
      const materials = groups ? surface : [surface]
      mesh.userData = {fixed:spec.fixed,groups,materials,outer:!!groups && !!spec.mount && spec.mount.kind!=='S'}
      for (const mat of materials) mat.userData = {opacity:mat.opacity,depthWrite:mat.depthWrite,transparent:mat.transparent}
      mesh.name = id
      mesh.position.fromArray(spec.p)
      if (spec.q) mesh.quaternion.fromArray(spec.q)
      mesh.castShadow = !spec.fixed
      mesh.receiveShadow = true
      objects.set(id,mesh)
      scene.add(mesh)
    }
    initial = reset && !savedView
    if (savedView) {
      center.fromArray(savedView.center)
      ;({zoom,spanX,spanY,yaw,pitch,clicked}=savedView)
      orient()
    }
    ready = true
  }

  function style() {
    const {selected,xray,isolate,detached} = flags
    const marked = !isolate && (flags.highlight ?? clicked) && objects.get(selected)
    const stamp = [selected,xray,isolate,!!marked,...detached].join('|')
    if (stamp===shadeKey) return
    shadeKey = stamp
    if (outline?.parent!==marked) {
      if (outline) {
        outline.removeFromParent()
        outline.geometry.dispose()
        outline = null
      }
      if (marked) {
        outline = new T.LineSegments(new T.EdgesGeometry(marked.geometry,42),line)
        outline.renderOrder = 5
        marked.add(outline)
      }
    }
    candidates.length = 0
    for (const [id,mesh] of objects) {
      const {materials,groups,fixed,outer} = mesh.userData
      const chosen = id===selected, loose = detached.includes(id)
      mesh.visible = !(isolate && selected) || chosen
      if (!mesh.visible) continue
      if (!fixed) candidates.push(mesh)
      for (let i=0;i<materials.length;i++) {
        const mat=materials[i], src=groups?.[i], data=mat.userData
        const faint = !!(xray && !isolate && outer && !fixed && !loose && !src?.inside)
        mat.visible = !src?.guide || !!xray
        data.ghost = faint
        if (mat.transparent !== (data.transparent || faint)) mat.needsUpdate = true
        mat.transparent = data.transparent || faint
        mat.opacity = faint ? data.opacity*(chosen ? .25 : .14) : data.opacity
        mat.depthWrite = data.depthWrite && !faint
      }
      mesh.castShadow = !fixed && !xray
    }
  }
  function paint(frame,options={}) {
    if ('selected' in options && flags.selected && flags.selected!==options.selected) clicked=true
    Object.assign(flags,options)
    if (marks) marks.hidden=!(flags.supports || flags.xray)
    for (const pad of pads) {
      pad.connected=frame.links.includes(pad.link.id)
      pad.broken=!!frame.seams.find(([id])=>id===pad.link.id)?.[1]?.broken
    }
    for (const p of frame.parts) {
      const mesh = objects.get(p.id)
      if (!mesh) continue
      mesh.position.fromArray(p.p)
      mesh.quaternion.fromArray(p.q)
    }
    if (initial) {
      initial = false
      view('home')
    }
    style()
    const hand = frame.hands?.[0], held = objects.get(hand?.id)
    leash.visible = !!held?.visible
    if (leash.visible) {
      const a = leash.geometry.attributes.position
      const p = held.localToWorld(v().fromArray(hand.point))
      a.setXYZ(0,p.x,p.y,p.z)
      a.setXYZ(1,...hand.target)
      a.needsUpdate = true
    }
    draw()
  }
  function aim(event) {
    const bounds = canvas.getBoundingClientRect()
    ray.setFromCamera({x:2*(event.clientX-bounds.left)/bounds.width-1,y:1-2*(event.clientY-bounds.top)/bounds.height},camera)
    return ray.ray
  }
  function pick(event) {
    aim(event)
    let ghost
    for (const hit of ray.intersectObjects(candidates,false)) {
      const {materials,groups} = hit.object.userData
      const index = hit.face.materialIndex
      const m = materials[index]
      if (!m.visible || groups?.[index]?.guide || groups?.[index]?.nonSolid) continue
      if (!m.userData.ghost) return hit
      ghost ??= hit
    }
    return ghost
  }
  const touches = ()=>[...pointers.values()].filter(t=>t.touch)
  function twist() {
    const [a,b] = touches()
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))}
  }
  function letGo(p) {
    if (!p.plane) return
    p.plane = null
    actions.command({type:'letGo',key:p.key})
  }
  function end(event) {
    const p = pointers.get(event.pointerId)
    if (!p) return
    pointers.delete(p.key)
    if (canvas.hasPointerCapture(p.key)) canvas.releasePointerCapture(p.key)
    letGo(p)
    pinch = touches().length===2 ? twist() : null
    canvas.style.cursor = ''
  }
  function release() {
    for (const pointerId of Array.from(pointers.keys())) end({pointerId})
  }
  function start(event) {
    if (!ready || event.button>2) return
    event.preventDefault()
    const p = {x:event.clientX,y:event.clientY,key:event.pointerId,touch:event.pointerType==='touch'}
    canvas.setPointerCapture(p.key)
    pointers.set(p.key,p)
    if (p.touch && touches().length>=2) {
      for (const t of touches()) {
        letGo(t)
        t.mode = 'pinch'
      }
      pinch=twist()
      return
    }
    const hit = event.button===0 && !event.shiftKey && pick(event)
    if (!hit) {
      p.mode = event.button===1 || event.shiftKey ? 'pan' : 'orbit'
      canvas.style.cursor = 'move'
      return
    }
    const id = hit.object.name
    clicked=true
    actions.select(id)
    if (!actions.interactive() || !pointers.has(p.key)) return
    const point = hit.object.worldToLocal(hit.point.clone()).toArray()
    p.plane = new T.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(v()),hit.point)
    canvas.style.cursor='grabbing'
    actions.command({type:'grab',key:p.key,id,point,target:hit.point.toArray()})
  }
  function move(event) {
    const p=pointers.get(event.pointerId)
    if (!p) {
      if (ready && event.pointerType==='mouse') canvas.style.cursor=pick(event) ? 'grab' : ''
      return
    }
    const dx=event.clientX-p.x, dy=event.clientY-p.y
    p.x=event.clientX
    p.y=event.clientY
    if (p.plane) {
      if (!actions.interactive()) return letGo(p)
      const target=aim(event).intersectPlane(p.plane,v())
      if (target) actions.command({type:'move',key:p.key,target:target.toArray()})
    } else if (p.mode==='orbit') {
      yaw-=dx*.009
      pitch+=dy*.009
      orient()
    } else if (p.mode==='pan') {
      pan(dx,dy)
    } else if (p.mode==='pinch' && pinch && touches().length===2) {
      const now = twist()
      zoom=clamp(zoom*now.d/pinch.d,.14,36)
      pan(now.x-pinch.x,now.y-pinch.y)
      pinch=now
    }
  }
  function wheel(event) {
    event.preventDefault()
    const oldScale=scale, r=canvas.getBoundingClientRect()
    zoom=clamp(zoom*Math.exp(-event.deltaY*(event.deltaMode===1?.03:.001)),.14,36)
    orient()
    const ratio=1-oldScale/scale
    pan((event.clientX-r.left-width/2)*ratio,(event.clientY-r.top-height/2)*ratio)
  }
  const signal = new AbortController()
  // A fast canvas drag can start native momentum scrolling even with
  // touch-action:none. Cancel it here so the next toolbar tap is delivered.
  for (const [key,fn] of Object.entries({touchmove:e=>e.preventDefault(),pointerdown:start,pointermove:move,pointerup:end,pointercancel:end,
    lostpointercapture:end,wheel,contextmenu:e=>e.preventDefault()})) {
    canvas.addEventListener(key,fn,{signal:signal.signal,passive:false})
  }
  window.addEventListener('blur',release,{signal:signal.signal})
  document.addEventListener('visibilitychange',()=>{if(document.hidden) release()},{signal:signal.signal})

  function thumb() {
    const small=document.createElement('canvas')
    small.width=320
    small.height=152
    const ratio=small.width/width
    draw()
    small.getContext('2d').drawImage(canvas,(small.width-width*ratio)/2,(small.height-height*ratio)/2,width*ratio,height*ratio)
    return small.toDataURL()
  }
  function dispose() {
    clear()
    watcher.disconnect()
    signal.abort()
    if (pending) cancelAnimationFrame(pending)
    line.dispose()
    leash.material.dispose()
    leash.geometry.dispose()
    key.shadow.dispose()
    room.dispose()
    renderer.dispose()
  }
  return {setLab,cameraState,paint,focus:frameObject,view,release,resize,thumb,dispose}
}
