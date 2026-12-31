import {readDesign} from '../blueprint.mjs'
import {anomaly} from '../record.mjs'

const format = 'mechanics.studio'
const localKey = id => format+'.v1.'+id
const labels = {activate:'激活',spent:'释能结束',interrupted:'传能中断',unused:'未激活',attach:'建立连接',
  detach:'解除连接',fracture:'接缝断裂',yield:'永久变形',broken:'接缝已断开',misaligned:'未对准',
  overlap:'检测到较深干涉',balance:'能量残差较大'}
const toolLabels = {separated:'取下',fitted:'装回',stop:'停止牵引',blocked:'牵引受阻'}

// Keep genuine snapshots only. A bookmark consists of a time and a label,
// never a second implementation of the mechanism or its state.
export function createTape(lab) {
  const recent = new Map(), kept = new Map(), events = []
  const margin = Math.round(.25/(lab?.dt ?? 1/240))
  const tolerance = lab?.world.integrationParameters.normalizedAllowedLinearError
  const unitByLink = new Map()
  const pads = lab?.design?.fixture?.pads ?? []
  for (const [id,{spec}] of lab?.stores || []) if (spec.link) unitByLink.set(spec.link,id)
  let max = -1, pinThrough = 0, firstIssue = false
  const at = tick => recent.get(tick) ?? kept.get(tick) ?? null
  function partName(id) {
    const part = lab?.bodies?.get(id)?.spec
    return part?.mount ? id : part?.name || id
  }
  function describe(change) {
    const link = lab?.linkById.get(change.id)
    const id = link ? partName(link.a)+' 与 '+partName(link.b) : lab?.stores?.get(change.id)?.spec.name || change.id
    const label = change.type==='tool' ? toolLabels[change.result] : labels[change.type]
    return (label || '状态变化')+(id ? ' '+id : '')
  }
  function push(frame) {
    if (frame.tick!==max+1) throw new Error('记录需要从第 0 步开始连续采集')
    max = frame.tick
    recent.set(max,frame)
    recent.delete(max-2880)
    let span = 0
    if (frame.changes.length) {
      for (const change of frame.changes) {
        const unitId = lab?.stores?.has(change.id) ? change.id : unitByLink.get(change.id)
        const event = {tick:max,text:describe(change),unitId}
        const pad = pads.indexOf(change.id)
        if (pad!==-1) {
          event.padId = change.id
          event.type = change.type
          event.text = '支承 '+(pad+1)+' '+(labels[change.type] || '状态变化')
        }
        if (change.type==='interrupted') {
          const spec = lab?.stores?.get(unitId)?.spec
          if (spec?.link && !frame.links.includes(spec.link) && frame.stores.find(s=>s.id===unitId)?.spent>0) {
            event.text = (spec.name || unitId)+' 分离后停止传能'
          }
        }
        if (change.type==='activate' && change.hit) {
          const {on,other,impulse,speed,elapsed} = change.hit
          const projected = !!lab.stores.get(change.id)?.spec.sensor?.axis
          event.hit = {pair:partName(on)+' 与 '+partName(other),impulse,speed,projected,elapsed}
        }
        events.push(event)
      }
      span = 1
    }
    const issue = !firstIssue && anomaly(frame,tolerance)
    if (issue) {
      firstIssue = true
      span = margin
      if (!frame.changes.some(c=>c.type===issue.reason)) {
        const text = [labels[issue.reason],partName(issue.id),partName(issue.other)].filter(Boolean).join(' ')
        events.push({tick:max,text})
      }
    }
    if (span) {
      for (let t=Math.max(0,max-span);t<max;t++) {
        const before = recent.get(t)
        if (before) kept.set(t,before)
      }
      pinThrough = Math.max(pinThrough,max+span)
    }
    if (max<=pinThrough) kept.set(max,frame)
    return frame
  }
  function previous(tick) {
    if (tick<=0) return 0
    if (at(tick-1)) return tick-1
    let candidate = 0
    for (const t of kept.keys()) if (t<tick && t>candidate) candidate = t
    return candidate
  }
  function next(tick) {
    if (tick>=max) return max
    if (at(tick+1)) return tick+1
    let candidate = Math.max(0,max-2879)
    for (const t of kept.keys()) if (t>tick && t<candidate) candidate = t
    return candidate
  }
  return {push,at,previous,next,info:()=>({min:0,max,events:events.slice()})}
}

// Active sources plus queued changes determine which inputs still need a
// release. Do not change a snapshot, the fixture, or a physical tool.
export function releaseInputs(lab) {
  const hands = new Set(lab.hands.keys()), pressed = structuredClone(lab.pressing)
  for (const cmd of lab.pending) {
    if (cmd.type==='grab') hands.add(cmd.key)
    if (cmd.type==='letGo') hands.delete(cmd.key)
    if (cmd.type==='control') {
      if (!pressed.has(cmd.id)) pressed.set(cmd.id,new Set())
      const keys = pressed.get(cmd.id)
      if (cmd.on) keys.add(cmd.key ?? 'default')
      else keys.delete(cmd.key ?? 'default')
    }
  }
  for (const key of hands) lab.command({type:'letGo',key})
  for (const [id,keys] of pressed) for (const key of keys) lab.command({type:'control',id,key,on:false})
}

export function capture(lab,tape,{hash,selected,tick=lab.tick,full=false}) {
  const {id,revision} = lab.design
  const frame = tape.at(tick)
  if (!frame || tick>lab.tick) throw new Error('该步没有可供保存的真实快照')
  const save = lab.save({design:full})
  if (!full) delete save.design
  if (tick!==lab.tick) {
    save.tick = tick
    save.log = save.log.filter(row=>row.tick<tick)
    save.pending = []
    save.checkpoint = structuredClone(frame)
  }
  return {format,version:1,id,revision,hash,selected,save}
}

function validate(entry) {
  const save=entry?.save
  if (entry?.format!==format || entry.version!==1 || typeof entry.hash!=='string' ||
      save?.version!==1 || !Number.isSafeInteger(save.tick) || save.tick<0 ||
      save.checkpoint?.tick!==save.tick || !Array.isArray(save.log) || !Array.isArray(save.pending)) {
    throw new Error('试验记录格式不完整或版本不兼容')
  }
  return entry
}

export async function restoreSession(entry,{design,hash,restoreLab,restoreCache,progress}) {
  const {save,selected} = validate(entry)
  if (entry.id!==design.id || entry.revision!==design.revision || entry.hash.toLowerCase()!==hash.toLowerCase()) {
    throw new Error('记录所用的模型或蓝图版本与当前工作台不一致')
  }
  if (save.design && JSON.stringify(save.design)!==JSON.stringify(readDesign(design))) {
    throw new Error('记录内的蓝图与当前工作台不一致')
  }
  let tape
  let reported = 0, nextUpdate = performance.now()+200
  function report(tick) {
    if (!progress || tick<=reported || tick>=save.tick) return
    reported = tick
    nextUpdate = performance.now()+200
    progress(tick,save.tick)
  }
  const cached = await restoreCache?.(entry,design)
  if (cached) tape = cached.tape
  else progress?.(0,save.tick)
  const lab = cached?.lab ?? await restoreLab({...save,design},{
    observe(current) {
      tape ??= createTape(current)
      tape.push(current.snapshot())
      // The worker can notify the page between its regular replay yields.
      // Only report completed steps. The final one awaits verification below.
      if (progress && performance.now()>=nextUpdate) report(current.tick)
    },
    yieldToUI(tick) {
      report(tick)
      return new Promise(resolve=>setTimeout(resolve,0))
    }
  })
  releaseInputs(lab)
  if (!cached && save.tick) progress?.(lab.tick,save.tick)
  return {lab,tape,selected:lab.bodies.has(selected) ? selected : lab.design.selected}
}

export function saveLocal(entry) {
  validate(entry)
  const {design,...save}=entry.save
  localStorage.setItem(localKey(entry.id),JSON.stringify({...entry,save}))
}
export function loadLocal(id) {
  const raw = localStorage.getItem(localKey(id))
  if (raw===null) throw new Error('还没有保存这款模型的进度')
  return parse(raw)
}
function parse(raw) {
  let entry
  try { entry = JSON.parse(raw) } catch { throw new Error('无法识别记录文件内容') }
  return validate(entry)
}
export function exportRecord(entry) {
  validate(entry)
  if (!entry.save.design) throw new Error('导出记录需要完整蓝图')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(entry)],{type:'application/json'}))
  a.download = (entry.save.design.name || entry.id)+' 第'+entry.save.tick+'步.json'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
export async function importRecord(file) {
  const entry = parse(await file.text())
  if (!entry.save.design) throw new Error('导入记录缺少完整蓝图')
  return entry
}
