import {icon} from './icons.mjs'

const $ = id => document.getElementById(id)
const text = (id, value) => {
  const el = $(id), content = String(value ?? '')
  if (el.textContent !== content) el.textContent = content
}
const escape = s => String(s ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const fmt = (n,unit) => Number.isFinite(n) ? Number(n.toPrecision(5))+' '+unit : '未测得'
const group = p => p.group || p.id.replace(/[0-9]+$/,'')+' 组'

export function mount(actions) {
  document.querySelectorAll('[data-icon]').forEach(el => el.innerHTML = icon(el.dataset.icon))
  const drawer = matchMedia('(max-width: 900px), (max-height: 550px)')
  const state = {tick:0,min:0,max:0,dt:1/240,speed:1,held:true,detached:[],events:[]}
  const buttons = {library:'choose',save:'save',wear:'wear',view:'view',xray:'xray',hold:'hold',fire:'fire',
    focus:'focus',isolate:'isolate',remove:'remove',fit:'fit',pause:'play',step:'step',reset:'reset',speed:'speed',scrub:'seek'}
  for (const [id, action] of Object.entries(buttons)) $(id).hidden = !actions[action]
  $('files').hidden = !(actions.load || actions.importFile || actions.exportFile)
  let catalog = [], design = {parts:[]}, rows = new Map(), detached = new Set()
  let timer, previousList, opened, trialId, busy = false
  const keys = new Set()
  const active = (id,on) => {
    const value = String(!!on)
    if ($(id).getAttribute('aria-pressed') !== value) $(id).setAttribute('aria-pressed',value)
  }
  function notify(message) {
    clearTimeout(timer)
    text('notice',message)
    $('notice').hidden = !message
    if (message) timer = setTimeout(()=> $('notice').hidden = true,3500)
  }
  function shoot(key,on) {
    if (keys.has(key) === on || !actions.fire) return
    if (on && (busy || design.fire===false || state.historical || $('dialog').open)) return
    if (on) keys.add(key)
    else keys.delete(key)
    $('fire').classList.toggle('pressed',keys.size>0)
    actions.fire(on,key)
  }
  function release() {
    for (const key of Array.from(keys)) shoot(key,false)
  }
  $('fire').onpointerdown = event => {
    if (event.button !== 0) return
    event.preventDefault()
    $('fire').setPointerCapture(event.pointerId)
    shoot('pointer'+event.pointerId,true)
  }
  $('fire').onpointerup = $('fire').onpointercancel = $('fire').onlostpointercapture = e => shoot('pointer'+e.pointerId,false)
  $('fire').oncontextmenu = e => e.preventDefault()
  window.addEventListener('blur',release)
  window.addEventListener('pagehide',release)
  document.addEventListener('visibilitychange',()=> { if (document.hidden) release() })
  window.addEventListener('keydown',event => {
    if (event.key==='Escape' && !$('dialog').open) drawerOpen(false)
    if (event.code!=='Space' || event.target.closest('input,select,textarea,dialog,[contenteditable]') || busy) return
    event.preventDefault()
    if (!event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey) shoot('space',true)
  })
  window.addEventListener('keyup',event => { if (event.code==='Space') shoot('space',false) })
  function drawerOpen(open) {
    const show = drawer.matches && open
    $('shade').hidden = !show
    $('inspector').classList.toggle('open',show)
    $('parts').setAttribute('aria-expanded',String(show))
    if (show) reveal()
    else if (drawer.matches && $('inspector').contains(document.activeElement)) $('parts').focus()
  }
  drawer.addEventListener('change',()=>drawerOpen(false))
  $('parts').onclick = ()=>drawerOpen(true)
  $('closeParts').onclick = $('shade').onclick = ()=>drawerOpen(false)

  function reveal() {
    const row = rows.get(state.selected), list = $('list')
    if (!row || row.hidden || !list.clientHeight) return
    const top = row.offsetTop - list.scrollTop
    if (top < 0 || top + row.offsetHeight > list.clientHeight) list.scrollTop = row.offsetTop - list.clientHeight/3
  }
  function selection() {
    const part = design.parts.find(p=>p.id===state.selected)
    const p = part || state.selected && {id:state.selected,name:state.detail?.name || '虚拟弹部件'}
    const visible = p && !rows.get(p.id)?.hidden
    $('selection').hidden = !visible
    $('pickHint').hidden = !!visible
    if (!visible) return
    text('partName',p.id+' '+p.name)
    const blocked = state.blocked===p.id
    const retry = blocked || ['L','B'].includes(p.kind || p.mount?.kind)
    const locked = state.historical || state.pulling
    const pulling = state.pulling===p.id
    text('hint',state.hint || (pulling ? (state.playing ? '正在牵引' : '已暂停，保留牵引') :
      blocked ? '牵引受阻，可再次尝试' : !part ? '' : detached.has(p.id) ? '已离位' : '在位'))
    $('remove').hidden = !part || !actions.remove
    $('fit').hidden = !part || !actions.fit
    $('remove').disabled = !!(locked || !retry && detached.has(p.id))
    $('fit').disabled = !!(locked || !retry && !detached.has(p.id))
    $('stopPart').hidden = !actions.stop || !state.pulling || !!state.historical
  }
  function filter(reselect = false) {
    const q = $('search').value.trim().toLowerCase(), f = $('filter').value
    let matches = 0
    for (const p of design.parts) {
      const el = rows.get(p.id), loose = detached.has(p.id)
      el.hidden = !(p.id+' '+p.name).toLowerCase().includes(q) ||
        !!f && !(f==='loose' ? loose : f==='attached' ? !loose : f===group(p))
      if (!el.hidden) matches++
      el.setAttribute('aria-pressed',String(p.id===state.selected))
      el.classList.toggle('loose',loose)
      el.lastElementChild.textContent = p.id===state.pulling ? '牵引中' : p.id===state.blocked ? '受阻' : loose ? '已离位' : '在位'
    }
    if (reselect && rows.get(state.selected)?.hidden) {
      $('search').value = $('filter').value = ''
      return filter()
    }
    $('empty').hidden = matches>0
    text('empty',q ? '没有匹配的零件' : '此分类暂无零件')
    selection()
  }
  $('filter').onchange = $('search').oninput = ()=>{ filter(); $('list').scrollTop = 0 }
  $('list').onclick = e=>{
    const button = e.target.closest('[data-part]')
    if (button) actions.select(button.dataset.part)
  }
  function setDesign(model) {
    release()
    design = model
    trialId = null
    rows = new Map()
    previousList = null
    $('search').value = ''
    $('list').scrollTop = 0
    text('model',model.name)
    $('hold').hidden = !actions.hold || model.hold===false
    $('filter').replaceChildren(new Option('全部',''),new Option('已离位','loose'),new Option('在位','attached'))
    for (const name of new Set(design.parts.map(group))) $('filter').add(new Option(name,name))
    $('list').innerHTML = design.parts.map(p=>'<button data-part="'+escape(p.id)+'"><b>'+escape(p.id)+'</b><span>'+escape(p.name)+'</span><small></small></button>').join('')+'<p id="empty"></p>'
    for (const el of $('list').querySelectorAll('[data-part]')) rows.set(el.dataset.part,el)
    paint({selected:null,detached:[],pulling:null,blocked:null,detail:null,hint:'',historical:false,fixture:false,relay:null,trial:[],pads:[]})
  }

  function paint(changes) {
    const old = state.selected, oldTool = state.pulling, history = state.historical
    if ('tick' in changes && changes.tick!==state.tick) {
      state.relay = null
      state.trial = []
      state.pads = []
    }
    Object.assign(state,changes)
    if (state.historical && keys.size) release()
    const {selected,pulling,historical,tick,min,max,dt,playing} = state
    if (!!history!==!!historical || pulling && pulling!==oldTool) notify('')
    const stamp = [selected,pulling,state.blocked,...state.detached].join('|')
    if (previousList !== stamp && rows.size) {
      previousList = stamp
      detached = new Set(state.detached)
      const present = design.parts.filter(p=>!detached.has(p.id)).length
      text('assembled','在位 '+present+' / '+design.parts.length)
      filter(selected !== old)
      if (selected !== old) reveal()
    } else if (selected) selection()
    for (const id of ['stock','used','activations']) {
      $(id).parentNode.hidden = state[id] == null
      text(id,state[id])
    }
    text('capacity',state.capacity==null ? '' : ' / '+state.capacity)
    const status = pulling && !playing && !historical ? '已暂停，保留牵引' : state.status
    const disconnected = state.fixture && state.relay?.connected===false
    const mode = state.fixture ? '测力台架' : design.fire ? '普通手力' : ''
    text('status',disconnected ? status+'，外部夹具已断开' : mode && status ? mode+'，'+status : status)
    text('pressLabel',state.fixture ? '按住试射' : '按住施力')
    $('status').classList.toggle('disconnected',!!disconnected)
    for (const id of ['wear','xray','isolate']) active(id,state[id])
    active('hold',state.held)
    $('hold').title = state.held ? '松开柔性支承' : '恢复柔性握持'
    $('stop').parentElement.hidden = !actions.stop || !pulling || !!historical
    text('tractionName',pulling ? (playing ? '正在牵引 ' : '牵引已暂停 ')+pulling : '')
    for (const id of ['fire','wear','hold','pause','speed','step']) $(id).disabled = !!historical
    $('save').title = historical ? '保存至当前回看帧' : '保存进度'
    $('live').hidden = !historical || !actions.live
    $('branch').hidden = !historical || !actions.branch
    $('steps').hidden = !historical || !actions.seek
    $('fire').hidden = !actions.fire || design.fire===false || !$('steps').hidden
    $('previous').disabled = tick<=min
    $('next').disabled = tick>=max
    $('record').classList.toggle('review',!!historical)
    const label = playing ? '暂停' : '运行'
    if ($('pause').dataset.label !== label) {
      $('pause').dataset.label = label
      $('pause').setAttribute('aria-label',label)
      $('pause').innerHTML = icon(playing?'pause':'play')+'<span class="wide">'+label+'</span>'
    }
    const speed = $('speed')
    if (+speed.value !== state.speed) {
      const val = [...speed.options].find(o=>+o.value===state.speed)
      if (!val) speed.add(new Option(state.speed+' 倍',state.speed))
      speed.value = val?.value || state.speed
    }
    text('time',(tick*dt).toFixed(3)+' 秒')
    text('frame',(historical ? '回看 ' : '')+'第 '+tick+' 步')
    const scrub = $('scrub')
    if (+scrub.min !== min) scrub.min = min
    if (+scrub.max !== max) scrub.max = max
    if (+scrub.value !== tick) scrub.value = tick
    scrub.disabled = max<=min
    if ($('dialog').open && opened==='readings') readings()
    if ($('dialog').open && opened==='record') record()
  }
  const dialog = $('dialog')
  function open(id,title,content) {
    release()
    opened = id
    text('dialogTitle',title)
    $('body').innerHTML = content
    if (!dialog.open) dialog.showModal()
    $('body').scrollTop = 0
  }
  $('close').onclick = ()=>dialog.close()
  dialog.onclick = e=>{
    const b = dialog.getBoundingClientRect()
    if (e.target===dialog && (e.clientX<b.left || e.clientX>b.right || e.clientY<b.top || e.clientY>b.bottom)) dialog.close()
  }
  function choice(name,title,items,onchoose) {
    open(name,title,items.map(([value,label,selected])=>'<button class="choice" data-opt="'+escape(value)+'" aria-pressed="'+!!selected+'">'+escape(label)+(selected ? icon('check') : '')+'</button>').join(''))
    for (const el of $('body').querySelectorAll('[data-opt]')) el.onclick = ()=>{dialog.close(); onchoose(el.dataset.opt)}
  }
  $('library').onclick = ()=>{
    choice('library','枪库',catalog.map(m=>[m.id,m.name,m.id===design.id]),actions.choose)
    for (const el of $('body').children) {
      const m = catalog.find(m=>m.id===el.dataset.opt)
      const caption = document.createElement('span')
      const count = document.createElement('small')
      count.textContent = m.count+' 件 '+(m.bench ? '测力台架' : '结构试装')
      caption.append(el.firstChild,count)
      el.prepend(caption)
      if (m.thumb) {
        const img = new Image()
        img.alt = ''
        img.src = m.thumb
        el.prepend(img)
      }
    }
  }
  $('view').onclick = ()=>{
    const modes = [['home','全景'],['front','正视'],['top','俯视'],['angle','斜视']].map(([v,n])=>[v,n,v===state.view])
    if (state.pads.length && actions.supports) modes.push(['supports','普通视图显示支承标记',state.supports])
    choice('view','切换视角',modes,v=>{
      if (v==='supports') actions.supports(!state.supports)
      else actions.view(v)
      drawerOpen(false)
    })
  }
  $('files').onclick = ()=>choice('files','存档',[
    ['load','读取已保存的进度'],['exportFile','导出当前记录'],['importFile','导入记录文件']
  ].filter(([id])=>actions[id]),id=>{
    if (id==='importFile') $('file').click()
    else actions[id]()
  })
  $('file').onchange = e=>{
    const file = e.target.files[0]
    e.target.value = ''
    if (file) actions.importFile(file)
  }
  $('help').onclick = ()=>open('help','操作说明',
    '<h3>观察模型</h3><p>拖动空白处旋转视角，滚动鼠标滚轮或双指缩放。透视可查看内部。点选零件后，在拆装清册里聚焦或仅看此件。</p>'+
    (design.fire===false?'':'<h3>'+(state.fixture?'虚拟试射':'普通手力')+'</h3><p>按住右下按钮或空格施力，松开即停止施力。</p><p>'+(state.fixture?'台架读取接触压力。激活只表示开始传能，是否分离、是否受阻可在回放中查看。':'这款还在试装，尚未接入试射台架。部分原图表面重叠，可能在第一步就相互挤压。')+'</p>')+
    (design.hold===false?'':'<p>握持提供柔性支承，关闭后可观察模型松手时的运动。</p>')+
    '<h3>拆装零件</h3><p>搜索编号或名称，选择取下或装回。牵引受阻时可停止，换个视角检查接触位置。</p>'+
    '<h3>回看记录</h3><p>拖动时间轴回看。回到当前可保留后续进度，从本帧继续会重新演算后续。可在存档中导出当前记录。</p>')
  const metrics = entries => '<dl>'+entries.map(([name,value])=>'<dt>'+escape(name)+'</dt><dd>'+escape(value)+'</dd>').join('')+'</dl>'
  function readings() {
    const d = state.detail || {}, p = design.parts.find(p=>p.id===state.selected)
    const entries = [['质量',fmt(d.mass ?? p?.mass,'kg')],['速度',fmt(d.speed,'m/s')],['角速度',fmt(d.spin,'rad/s')],
      ['动能',fmt(d.kinetic,'J')],['法向冲量',fmt(d.impulse,'N s')],['干涉',fmt(d.penetration,'m')],['位移',fmt(d.displacement,'m')]]
    if (d.dof!=null) entries.push(['自由度',d.dof])
    if (d.axes?.length===6) {
      for (const [i,axis] of d.axes.entries()) entries.push([['平移 X','平移 Y','平移 Z','旋转 X','旋转 Y','旋转 Z'][i],axis])
    }
    const content = metrics(entries)+'<p>'+escape(d.source || p?.source)+'</p>'
    if (content !== lastReadings) {
      $('body').innerHTML = content
      lastReadings = content
    }
  }
  let lastReadings
  $('readings').onclick = ()=>{
    open('readings',$('partName').textContent+' 读数','')
    lastReadings = null
    readings()
  }
  const unitName = unit => unit.label || unit.id.replace(/^unit-(\d+)$/,'虚拟弹 $1')
  function unitInfo() {
    const unit = state.trial.find(u=>u.id===trialId) || state.trial.at(-1)
    const stage = {ready:'未激活',active:'释能中',spent:'释能结束',
      interrupted:unit.separated && unit.spent>0?'分离后停止传能':'释能中断'}
    const connection = unit.separated==null ? '连接未测得' : unit.separated ? '已分离' : '仍连接'
    const hit = state.events.find(e=>e.tick===state.tick && e.unitId===unit.id && e.hit)?.hit
    $('unitInfo').innerHTML = '<div class="unitState"><b>'+escape(stage[unit.status] || '状态未测得')+'</b><span>'+connection+'</span></div>'+
      metrics([['初始储能',fmt(unit.energy,'J')],['累计支出',fmt(unit.spent,'J')],['剩余储能',fmt(unit.remaining,'J')],
        ['壳体速度',fmt(unit.caseSpeed,'m/s')],['弹体速度',fmt(unit.tipSpeed,'m/s')]])+
      (hit ? '<h3>触发接触</h3>'+metrics([['双方',hit.pair],[hit.projected?'局部法向冲量投影':'法向冲量',fmt(hit.impulse,'N s')],
        [hit.projected?'加权闭合速度':'闭合速度',fmt(hit.speed,'m/s')],
        ...(hit.elapsed>0?[['累计时长',fmt(hit.elapsed*1000,'ms')]]:[])]) : '')
    if ($('unitSelect')) $('unitSelect').value = unit.id
  }
  function record() {
    const events = [...(state.events||[])].reverse()
    const {relay,trial,pads} = state
    const title = '<div class="frameHeading"><strong>'+(state.historical?'回看':'当前')+'第 '+state.tick+' 步</strong>'+
      (events.length ? '<button id="showEvents">事件回看 '+events.length+'</button>' : '')+'</div>'
    const counts = [['存量',state.stock],['已用',state.used],['激活',state.activations]].filter(([,n])=>n!=null)
    const totals = counts.length ? '<div class="recordTotals">'+counts.map(([name,n])=>'<span>'+name+' <b>'+escape(n)+'</b></span>').join('')+'</div>' : ''
    const supports = pads.map((p,i)=>{
      const failed = events.some(e=>e.tick===state.tick && e.padId===p.id && e.type==='misaligned')
      const status = p.broken?'接点已破裂':p.connected?'已接通':failed?'两端未对准':'已松开'
      const action = p.broken?'不可接回':p.connected?'松开':'接回'
      return '<button data-pad="'+i+'" '+(state.historical || p.broken || !actions.pad?'disabled':'')+'>'+
        '支承 '+(i+1)+'<span class="'+(!p.connected?'disconnected':'')+'">'+status+'</span><b>'+action+'</b></button>'
    }).join('')
    const marks = pads.length && actions.supports ? '<button id="viewSupports">查看支承</button>' : ''
    const fixture = state.fixture ? '<section class="measure" id="relayInfo"><h3>外部测力夹具'+marks+'<span class="'+(relay?.connected===false?'disconnected':'')+'">'+
      (relay?.connected==null?'待测':relay.connected?'已接通':'已断开')+'</span></h3>'+
      (relay ? metrics([['单步输入冲量',fmt(relay.input,'N s')],['输出力',fmt(relay.magnitude,'N')],['累计做功',fmt(relay.work,'J')]]) :
        '<p>步进后可查看测量值</p>')+supports+'</section>' :
      supports ? '<section class="measure"><h3>普通手力'+marks+'</h3>'+supports+'</section>' : ''
    const units = trial?.length ? '<section class="measure">'+(trial.length===1 ? '<h3>'+escape(unitName(trial[0]))+'</h3>' :
      '<select id="unitSelect" aria-label="选择虚拟弹">'+trial.map(u=>'<option value="'+escape(u.id)+'">'+escape(unitName(u))+'</option>').join('')+'</select>')+
      '<div id="unitInfo"></div></section>' : ''
    const part = design.parts.find(p=>p.id===state.selected)
    const current = state.selected ? '<section class="measure"><h3>'+escape(part ? part.id+' '+part.name : state.detail?.name || state.selected)+'</h3>'+
      metrics([['法向冲量',fmt(state.impulse,'N s')],['速度',fmt(state.speedMS,'m/s')]])+'</section>' : ''
    const compare = (actions.pin ? '<button class="choice" id="pin">保留作对照</button>' : '')+
      (actions.original && state.hasOriginal ? '<button class="choice" id="original">恢复对照</button>' : '')
    $('body').innerHTML = title+totals+fixture+units+current+compare+(events.length ? '<h3 id="eventList">事件回看</h3>'+events.map(e=>
      '<button class="event" data-tick="'+escape(e.tick)+'" '+(actions.seek && e.tick>=state.min && e.tick<=state.max ? '' : 'disabled')+'><b>第 '+escape(e.tick)+' 步</b><span>'+escape(e.text)+'</span></button>').join('') : '<p>尚无事件记录</p>')
    if (trial?.length) unitInfo()
    if ($('unitSelect')) $('unitSelect').onchange = e=>{trialId=e.target.value;unitInfo()}
    if ($('showEvents')) $('showEvents').onclick = ()=>$('eventList').scrollIntoView()
    if ($('viewSupports')) $('viewSupports').onclick = ()=>{
      dialog.close()
      if (!state.xray) actions.supports(true)
    }
    $('body').querySelectorAll('[data-pad]').forEach((el,i)=>el.onclick = ()=>{
      el.disabled = true
      actions.pad({type:pads[i].connected?'detach':'attach',id:pads[i].id})
    })
    $('body').querySelectorAll('[data-tick]').forEach((el,i)=>el.onclick = ()=>{
      trialId = events[i].unitId
      dialog.close()
      actions.seek(+el.dataset.tick)
    })
    for (const id of ['pin','original']) if ($(id)) $(id).onclick = ()=>{dialog.close();actions[id]()}
  }
  $('record').onclick = ()=>{
    if (state.playing && !state.historical) actions.play?.(false)
    open('record','试验记录','')
    record()
  }
  for (const [id,key] of [['wear','wear'],['xray','xray'],['hold','held'],['pause','playing'],['isolate','isolate']]) {
    $(id).onclick = ()=>{
      if (id==='isolate') drawerOpen(false)
      actions[buttons[id]](!state[key])
    }
  }
  for (const id of ['focus','remove','fit']) $(id).onclick = ()=>{
    drawerOpen(false)
    actions[id](state.selected)
  }
  $('save').onclick = ()=>actions.save()
  $('stop').onclick = $('stopPart').onclick = ()=>actions.stop()
  $('step').onclick = ()=>actions.step()
  $('speed').onchange = e=>actions.speed(+e.target.value)
  $('scrub').oninput = e=>{release();actions.seek(+e.target.value)}
  $('live').onclick = ()=>actions.live()
  $('previous').onclick = ()=>actions.previous ? actions.previous() : actions.seek(state.tick-1)
  $('next').onclick = ()=>actions.next ? actions.next() : actions.seek(state.tick+1)
  $('branch').onclick = ()=>actions.branch(state.tick)
  $('reset').onclick = ()=>{release();actions.reset()}
  return {
    setCatalog(items) {catalog = items.map(m=>({...m}))},
    setThumb(id,dataUrl) {const row = catalog.find(m=>m.id===id);if (row) row.thumb = dataUrl},
    setDesign,paint,notify,release,
    busy(message) {
      busy = !!message
      if (busy) {
        release()
        notify('')
      }
      text('boot',message || '')
      $('boot').hidden = !busy
    }
  }
}
