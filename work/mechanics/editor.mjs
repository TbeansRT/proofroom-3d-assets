import {$,esc,modal,notify} from './ui.mjs'
import {makeShape} from './geometry.mjs'
import {localToWorld} from './math.mjs'

const numeric=(key,label,val,options='')=>'<label>'+label+'<input type="number" name="'+key+'" step="any" value="'+Number(val)+'" required '+options+'></label>'
const presets={
  light:{name:'轻质板',density:270,friction:.47,restitution:.08,color:'#c88342'},
  dense:{name:'厚重合金',density:875,friction:.26,restitution:.15,color:'#8598ab'},
  grip:{name:'防滑胶',density:455,friction:.88,restitution:.46,color:'#284a50'}
}
function uid(d){
  let i=1
  while(d.parts.some(s=>s.id==='sketch'+i))i++
  return 'sketch'+i
}
function circle(c,r){
  return Array.from({length:48},(_,i)=>[c[0]+r*Math.cos(i*Math.PI/24),c[1]+r*Math.sin(i*Math.PI/24)])
}

export function editor({view,get,install,pause,paint}){
  let mode=null,points=[],focus
  function stop(){
    mode=null;points=[];focus=null
    $('sketch').replaceChildren()
    $('drawBar').hidden=true;$('actionDock').hidden=false
    for(const id of ['grab','draw','drill'])$(id).classList.toggle('active',id==='grab')
    paint()
  }
  function begin(id){
    stop()
    pause()
    const {lab,selected}=get()
    const s=lab.part(selected).spec
    if(id==='drill'){
      if(s.shape.type!=='plate'){notify('请先选择一块拉伸板，或先画板');return}
      focus=selected
    }
    mode=id
    $('grab').classList.remove('active');$(id).classList.add('active')
    $('drawBar').hidden=false;$('actionDock').hidden=true
    preview()
  }
  function point(xy,found){
    if(mode==='draw'&&xy)points.push(xy.slice(0,2))
    else if(mode==='drill'){
      if(!found||found.id!==focus){notify('请在所选板面上取点');return}
      if(points.length===2)points.pop()
      points.push(found.point.slice(0,2))
    }else notify('请切换到正视图再画板')
    preview()
  }
  function preview(){
    if(!mode)return
    const hole=mode==='drill'
    const radius=hole&&points.length===2?Math.hypot(points[0][0]-points[1][0],points[0][1]-points[1][1]):0
    const project=a=>{
      const e=hole?get().lab.part(focus):null
      return view.project(e?localToWorld(e.body,[...a,e.spec.shape.depth/2]):[...a,0])
    }
    const pts=points.map(project)
    const line=radius?circle(points[0],radius).map(project):pts
    $('drawText').textContent=hole?['点选圆心','点选孔边','半径 '+radius.toFixed(3)+' m'][points.length]:'轮廓顶点 '+points.length
    $('commit').disabled=hole?!(radius>0):points.length<3
    $('sketch').innerHTML='<polygon fill="#0b787638" stroke="#057168" stroke-width="2" points="'+line.map(x=>x.join(',')).join(' ')+'"/>'+pts.map(([x,y])=>'<circle cx="'+x+'" cy="'+y+'" r="4.5" fill="#087871" stroke="white" stroke-width="2"/>').join('')
  }
  function revise(newPlate=false){
    pause()
    const {lab,selected}=get()
    const d=structuredClone(lab.design)
    const current=focus??selected
    const draft=newPlate&&mode==='draw'
    let s=d.parts.find(e=>e.id===current)
    if(draft){
      const center=[0,1].map(i=>points.reduce((t,p)=>t+p[i],0)/points.length)
      s={id:uid(d),name:'手绘板 '+uid(d).slice(6),p:[...center,0],shape:{type:'plate',capStart:'minXY',outline:points.map(p=>p.map((x,i)=>x-center[i])),holes:[],depth:.04}}
      d.parts.push(s)
    }else if(newPlate){
      const [a,b]=points
      s.shape.holes??=[]
      s.shape.holes.push(circle(a,Math.hypot(a[0]-b[0],a[1]-b[1])))
    }
    const m=draft?presets.light:lab.part(current).material
    const initial=Object.hasOwn(s,'mass')
    const body=modal(draft?'拉伸草图':newPlate?'确认通孔':'编辑零件',`
      <form>
        <p>${esc(s.name??s.id)}。确认后会从修改后的蓝图新开试验，已保存的版本保留。</p>
        <fieldset>
          <label>材料<select name="preset"><option value="">当前数值</option>${Object.entries(presets).map(([id,p])=>'<option value="'+id+'">'+p.name+'</option>').join('')}</select></label>
          ${numeric('density','密度 (kg/m³)',m.density,'min="0"')}
          ${numeric('friction','摩擦系数',m.friction,'min="0"')}
          ${numeric('restitution','回复系数',m.restitution,'min="0" max="1"')}
          ${s.shape.depth?numeric('depth','厚度 (m)',s.shape.depth,'min="0"'):''}
          ${numeric('mass','指定质量 (kg)',s.mass??0,'min="0"')}
          ${draft?numeric('z','中心深度 (m)',0):''}
          ${draft?'<label>支承<select name="support"><option value="">自由放置</option><option value="clamp">背面加可拆夹具</option></select></label>':''}
        </fieldset>
        <p>指定质量留 0 时按密度与真实体积计算。指定正值会同步改变等效密度和惯量。</p>
        <p class="error"></p>
        <div class="dialogActions"><button type="button">取消</button><button type="submit" class="primary">应用到新试验</button></div>
      </form>`)
    const form=body.querySelector('form')
    form.querySelector('[type=button]').onclick=()=>$('modal').close()
    const fields=form.elements
    fields.preset.onchange=()=>{
      const p=presets[fields.preset.value]??m
      for(const k of ['density','friction','restitution'])fields[k].value=p[k]
      fields.mass.value=0
    }
    fields.density.oninput=()=>fields.mass.value=0
    form.onsubmit=ev=>{
      ev.preventDefault()
      const v=Object.fromEntries(new FormData(form))
      try{
        const color=presets[v.preset]?.color??s.color??m.color
        const material='custom-'+s.id
        const mat={...m,color,density:Number(v.density),friction:Number(v.friction),restitution:Number(v.restitution)}
        if(mat.density<=0)throw Error('密度必须大于零')
        d.materials[material]=mat
        s.material=material;s.color=color
        if(v.depth!==undefined)s.shape.depth=Number(v.depth)
        if(Number(v.mass)>0)s.mass=Number(v.mass)
        else delete s.mass
        const shape=makeShape(s.shape)
        shape.geometry.dispose()
        if(draft){
          s.p[2]=Number(v.z)
          if(v.support){
            const [x,y]=s.shape.outline[0],offset=-s.shape.depth/2
            const id=s.id+'-clamp'
            d.parts.push({id,name:'背夹座',p:[x+s.p[0],y+s.p[1],s.p[2]+offset-.025],fixed:true,source:'用户选择的台面背夹',shape:{type:'box',size:[.08,.08,.05]},material:'default'})
            d.links.push({id:id+'-joint',a:id,b:s.id,pa:[0,0,.025],pb:[x,y,offset],type:'fixed',name:'背面夹具',source:'背夹座与板的背面夹紧'})
          }
        }
        d.revision=(d.revision??0)+1
        $('modal').close()
        install(d,null,s.id)
      }catch(error){body.querySelector('.error').textContent=error.message}
    }
  }
  $('draw').onclick=()=>begin('draw')
  $('drill').onclick=()=>begin('drill')
  $('grab').onclick=$('cancelDraw').onclick=stop
  $('undoDot').onclick=()=>{points.pop();preview()}
  $('commit').onclick=()=>revise(true)
  $('revise').onclick=()=>revise()
  return {get mode(){return mode},stop,point,preview}
}