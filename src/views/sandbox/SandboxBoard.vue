<template>
  <div
    ref="wrapRef"
    :class="['board-wrap', 'tool-' + tool, { panning: isPanning, 'space-pan': spaceHeld, hovering: !!hoverId && tool !== 'eraser' }]"
  >
    <svg
      ref="svgRef"
      class="board-svg"
      xmlns="http://www.w3.org/2000/svg"
      :viewBox="viewBox"
      preserveAspectRatio="xMidYMid meet"
      @pointerdown="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onUp"
      @pointerleave="onLeave"
      @wheel.prevent="onWheel"
      @dblclick="onDblClick"
      @contextmenu.prevent="onContextMenu"
    >
      <image class="map-image" :href="map.src" x="0" y="0" :width="map.width" :height="map.height" preserveAspectRatio="none" />
      <SandboxItem v-for="it in ordered" :key="it.id" :item="it" />
      <g v-if="draft" data-noexport><SandboxItem :item="draft" /></g>

      <!-- 橡皮擦經過時，標出會被擦掉的物件 -->
      <rect
        v-if="hoverBox"
        data-noexport
        :x="hoverBox.x0" :y="hoverBox.y0" :width="hoverBox.x1 - hoverBox.x0" :height="hoverBox.y1 - hoverBox.y0"
        fill="#ef4444" fill-opacity="0.12" stroke="#ef4444" :stroke-width="2 * scale" :stroke-dasharray="`${5 * scale} ${3 * scale}`" :rx="4 * scale"
      />

      <!-- 選取框與控制點（不會出現在導出的圖片） -->
      <g v-if="selBox" data-noexport>
        <rect
          :x="selBox.x0" :y="selBox.y0" :width="selBox.x1 - selBox.x0" :height="selBox.y1 - selBox.y0"
          fill="none" stroke="#0f172a" stroke-opacity="0.55" :stroke-width="4 * scale" :rx="4 * scale"
        />
        <rect
          :x="selBox.x0" :y="selBox.y0" :width="selBox.x1 - selBox.x0" :height="selBox.y1 - selBox.y0"
          fill="none" stroke="#38bdf8" :stroke-width="2 * scale" :stroke-dasharray="`${6 * scale} ${4 * scale}`" :rx="4 * scale"
        />
        <circle
          v-for="h in handles" :key="h.key"
          :cx="h.x" :cy="h.y" :r="6 * scale"
          fill="#ffffff" stroke="#0284c7" :stroke-width="2 * scale"
        />
      </g>

      <circle
        v-if="eraserPos"
        data-noexport
        :cx="eraserPos.x" :cy="eraserPos.y" :r="ERASER_PX * scale"
        fill="#ffffff" fill-opacity="0.18" stroke="#ffffff" :stroke-width="1.5 * scale"
      />
    </svg>

    <!-- 縮放（右下角） -->
    <div class="zoom-ctrl" @pointerdown.stop @dblclick.stop>
      <button title="縮小" @click="zoomBy(1 / 1.25)"><i class="mdi mdi-minus"></i></button>
      <button class="zc-pct" title="回到整張地圖" @click="resetView">{{ zoomPct }}%</button>
      <button title="放大（滾輪也可以縮放）" @click="zoomBy(1.25)"><i class="mdi mdi-plus"></i></button>
    </div>

    <!-- 選取物件時出現的浮動工具列 -->
    <div v-if="showBar" ref="barRef" class="float-bar" :style="barStyle" @pointerdown.stop @dblclick.stop>
      <template v-if="sel.type === 'squad'">
        <div class="fb-seg">
          <button :class="['fb-side', 'blue', { on: sel.side === 'blue' }]" title="改為藍方" @click="setField('side', 'blue')">藍</button>
          <button :class="['fb-side', 'red', { on: sel.side === 'red' }]" title="改為紅方" @click="setField('side', 'red')">紅</button>
        </div>
        <div class="fb-count">
          <button class="fb-btn" title="減 1 人（-）" @click="bumpCount(-1)"><i class="mdi mdi-minus"></i></button>
          <input
            class="fb-num" type="number" min="0" max="999" :value="sel.count" title="人數（選取後可直接打數字）"
            @change="setCount($event.target.value)" @keydown.enter="$event.target.blur()"
          />
          <button class="fb-btn" title="加 1 人（+）" @click="bumpCount(1)"><i class="mdi mdi-plus"></i></button>
        </div>
        <input
          ref="labelInput" class="fb-text" maxlength="20" placeholder="名稱，例如 一隊"
          :value="sel.label" @focus="typing = false" @input="typeField('label', $event.target.value)" @keydown.enter="$event.target.blur()"
        />
      </template>

      <template v-else-if="sel.type === 'icon'">
        <div class="fb-seg">
          <button
            v-for="ic in ICONS" :key="ic.value"
            :class="['fb-btn', { on: sel.icon === ic.value }]" :title="ic.name"
            @click="setField('icon', ic.value)"
          ><i :class="['mdi', ic.icon]"></i></button>
        </div>
        <div class="fb-colors">
          <button v-for="c in PALETTE" :key="c.value" :class="['fb-swatch', { on: sel.color === c.value }]" :style="{ background: c.value }" :title="c.name" @click="setField('color', c.value)"></button>
        </div>
        <input
          ref="labelInput" class="fb-text" maxlength="20" placeholder="說明，例如 集合點"
          :value="sel.label" @focus="typing = false" @input="typeField('label', $event.target.value)" @keydown.enter="$event.target.blur()"
        />
      </template>

      <template v-else-if="sel.type === 'text'">
        <input
          ref="textInput" class="fb-text wide" maxlength="60" placeholder="輸入文字後按 Enter"
          :value="sel.text" @focus="typing = false" @input="typeField('text', $event.target.value)" @keydown.enter="select('')" @keydown.esc="select('')"
        />
        <div class="fb-seg">
          <button v-for="s in TEXT_SIZES" :key="s.value" :class="['fb-btn', 'txt', { on: sel.size === s.value }]" :title="'字體' + s.name" @click="setField('size', s.value)">{{ s.name }}</button>
        </div>
        <div class="fb-colors">
          <button v-for="c in PALETTE" :key="c.value" :class="['fb-swatch', { on: sel.color === c.value }]" :style="{ background: c.value }" :title="c.name" @click="setField('color', c.value)"></button>
        </div>
      </template>

      <template v-else-if="sel.type === 'tower' || sel.type === 'flag'">
        <button :class="['fb-btn', 'txt', { on: sel.destroyed }]" title="切換摧毀（也可以雙擊）" @click="setField('destroyed', !sel.destroyed)">
          <i :class="['mdi', sel.destroyed ? 'mdi-restore' : 'mdi-close-octagon-outline']"></i> {{ sel.destroyed ? '恢復' : '摧毀' }}
        </button>
        <button class="fb-btn txt" title="改成另一方" @click="setField('side', otherSide(sel.side))"><i class="mdi mdi-swap-horizontal"></i> 換邊</button>
      </template>

      <template v-else-if="sel.type === 'base'">
        <button class="fb-btn txt" title="改成另一方" @click="setField('side', otherSide(sel.side))"><i class="mdi mdi-swap-horizontal"></i> 換邊</button>
      </template>

      <template v-else>
        <div v-if="sel.type === 'arrow'" class="fb-seg">
          <button
            v-for="s in ARROW_STYLES" :key="s.value"
            :class="['fb-btn', { on: sel.style === s.value }]" :title="s.name"
            @click="setField('style', s.value)"
          ><i :class="['mdi', s.icon]"></i></button>
        </div>
        <div v-if="sel.type !== 'area'" class="fb-seg">
          <button v-for="w in WIDTHS" :key="w.value" :class="['fb-btn', 'txt', { on: sel.width === w.value }]" :title="'線條' + w.name" @click="setField('width', w.value)">{{ w.name }}</button>
        </div>
        <div class="fb-colors">
          <button v-for="c in PALETTE" :key="c.value" :class="['fb-swatch', { on: sel.color === c.value }]" :style="{ background: c.value }" :title="c.name" @click="setField('color', c.value)"></button>
        </div>
      </template>

      <button v-if="!['tower', 'flag', 'base'].includes(sel.type)" class="fb-btn" title="複製一份（Ctrl+D）" @click="duplicateSelected"><i class="mdi mdi-content-copy"></i></button>
      <button class="fb-btn danger" title="刪除（Delete）" @click="removeSelected"><i class="mdi mdi-delete-outline"></i></button>
    </div>
  </div>
</template>

<script setup>
// 沙盤畫布：SVG 顯示地圖與物件，處理畫線、拖曳、縮放、橡皮擦與導出圖片
import { ref, reactive, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import SandboxItem from './SandboxItem.vue'
import {
  PALETTE, WIDTHS, TEXT_SIZES, ARROW_STYLES, ICONS,
  orderItems, isLayout, hitItem, itemBox, moveFrom, otherSide, uid
} from './sandboxModel'

const props = defineProps({
  items: { type: Array, required: true },
  map: { type: Object, required: true },
  tool: { type: String, default: 'select' },
  opts: { type: Object, required: true },
  selectedId: { type: String, default: '' }
})
const emit = defineEmits(['update:selectedId', 'checkpoint', 'changed'])

const ERASER_PX = 10
const MAX_ZOOM = 8

const wrapRef = ref(null)
const svgRef = ref(null)
const barRef = ref(null)
const labelInput = ref(null)
const textInput = ref(null)

const size = reactive({ w: 0, h: 0 })
const barSize = reactive({ w: 0, h: 0 })
const view = reactive({ x: 0, y: 0, w: props.map.width })
const aspect = computed(() => props.map.height / props.map.width)
const viewH = computed(() => view.w * aspect.value)
const viewBox = computed(() => `${view.x} ${view.y} ${view.w} ${viewH.value}`)
// 每 1 個螢幕像素等於多少地圖座標（選取框、容許誤差隨縮放維持固定大小）
const scale = computed(() => view.w / (size.w || props.map.width))
const zoomPct = computed(() => Math.round(props.map.width / view.w * 100))

const ordered = computed(() => orderItems(props.items))
const sel = computed(() => props.items.find(i => i.id === props.selectedId) || null)
const draft = ref(null)
const dragging = ref(false)
const isPanning = ref(false)
const spaceHeld = ref(false)
const hoverId = ref('')
const eraserPos = ref(null)
let typing = false

const r1 = (v) => Math.round(v * 10) / 10
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi)
const select = (id) => emit('update:selectedId', id)

const padBox = (b, pad) => ({ x0: b.x0 - pad, x1: b.x1 + pad, y0: b.y0 - pad, y1: b.y1 + pad })
const selBox = computed(() => (sel.value ? padBox(itemBox(sel.value), 4 * scale.value) : null))
const hoverBox = computed(() => {
  if (props.tool !== 'eraser' || !hoverId.value) return null
  const it = props.items.find(i => i.id === hoverId.value)
  return it ? padBox(itemBox(it), 3 * scale.value) : null
})
const handles = computed(() => {
  const it = sel.value
  if (!it || dragging.value) return []
  if (it.type === 'arrow') return [{ key: 'p1', x: it.x1, y: it.y1 }, { key: 'p2', x: it.x2, y: it.y2 }]
  if (it.type === 'area') return [{ key: 'r', x: it.x + it.r, y: it.y }]
  return []
})

// ---- 視角（縮放、平移） ----
const clampView = () => {
  view.w = clamp(view.w, props.map.width / MAX_ZOOM, props.map.width)
  view.x = clamp(view.x, 0, props.map.width - view.w)
  view.y = clamp(view.y, 0, props.map.height - viewH.value)
}
const zoomAt = (factor, cx, cy) => {
  const newW = clamp(view.w / factor, props.map.width / MAX_ZOOM, props.map.width)
  const k = newW / view.w
  view.x = cx - (cx - view.x) * k
  view.y = cy - (cy - view.y) * k
  view.w = newW
  clampView()
}
const zoomBy = (factor) => zoomAt(factor, view.x + view.w / 2, view.y + viewH.value / 2)
const resetView = () => { view.x = 0; view.y = 0; view.w = props.map.width }
const centerOn = (id) => {
  const it = props.items.find(i => i.id === id)
  if (!it || view.w >= props.map.width) return
  const b = itemBox(it)
  view.x = (b.x0 + b.x1) / 2 - view.w / 2
  view.y = (b.y0 + b.y1) / 2 - viewH.value / 2
  clampView()
}

const clientToMap = (clientX, clientY) => {
  const svg = svgRef.value
  const ctm = svg?.getScreenCTM()
  if (!ctm) return { x: 0, y: 0 }
  const pt = svg.createSVGPoint()
  pt.x = clientX
  pt.y = clientY
  const p = pt.matrixTransform(ctm.inverse())
  return { x: p.x, y: p.y }
}
const toMap = (e) => clientToMap(e.clientX, e.clientY)
const clampPoint = (p) => ({ x: clamp(p.x, 0, props.map.width), y: clamp(p.y, 0, props.map.height) })

// ---- 命中判定 ----
const filterFor = (tool) => {
  switch (tool) {
    case 'select': return () => true
    case 'squad': return (it) => it.type === 'squad'
    case 'icon': return (it) => it.type === 'icon'
    case 'text': return (it) => it.type === 'text'
    case 'eraser': return (it) => !isLayout(it)
    default: return null
  }
}
const topHit = (p, filter, tolPx = 3) => {
  if (!filter) return null
  const list = ordered.value
  for (let i = list.length - 1; i >= 0; i--) {
    if (filter(list[i]) && hitItem(list[i], p.x, p.y, tolPx * scale.value)) return list[i]
  }
  return null
}
const hitHandle = (p) => {
  if (props.tool === 'eraser') return null
  return handles.value.find(h => Math.hypot(p.x - h.x, p.y - h.y) <= 9 * scale.value) || null
}

// ---- 物件操作（也提供給頁面的快捷鍵使用） ----
const setField = (key, value) => {
  const it = sel.value
  if (!it || it[key] === value) return
  emit('checkpoint')
  it[key] = value
  emit('changed')
}
// 打字時只在第一個字前記一次復原點
const typeField = (key, value) => {
  const it = sel.value
  if (!it) return
  if (!typing) { emit('checkpoint'); typing = true }
  it[key] = value
  emit('changed')
}
const setCount = (v) => setField('count', clamp(Math.round(Number(v) || 0), 0, 999))
const bumpCount = (d) => { if (sel.value?.type === 'squad') setCount(sel.value.count + d) }
const toggleDestroyed = () => { if (['tower', 'flag'].includes(sel.value?.type)) setField('destroyed', !sel.value.destroyed) }

const removeItem = (id) => {
  const idx = props.items.findIndex(i => i.id === id)
  if (idx < 0) return
  emit('checkpoint')
  props.items.splice(idx, 1)
  if (props.selectedId === id) select('')
  emit('changed')
}
const removeSelected = () => { if (sel.value) removeItem(sel.value.id) }

const duplicateSelected = () => {
  const it = sel.value
  if (!it || isLayout(it)) return
  const copy = JSON.parse(JSON.stringify(it))
  copy.id = uid()
  moveFrom(copy, it, 20, 20)
  emit('checkpoint')
  props.items.push(copy)
  emit('changed')
  select(copy.id)
}

const nudge = (dx, dy) => {
  const it = sel.value
  if (!it) return
  emit('checkpoint')
  moveFrom(it, JSON.parse(JSON.stringify(it)), dx, dy)
  emit('changed')
}

const addItem = (item) => {
  emit('checkpoint')
  props.items.push(item)
  emit('changed')
  return props.items[props.items.length - 1]
}

const focusLabel = () => nextTick(() => {
  const el = textInput.value || labelInput.value
  el?.focus()
  el?.select?.()
})

// ---- 指標（滑鼠、觸控、觸控筆）----
const pointers = new Map()
let action = null
let lastPointerType = 'mouse'

const startPan = (e) => {
  action = { kind: 'pan', sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y }
  isPanning.value = true
}
const startMove = (item, p, e, moved = false) => {
  action = { kind: 'move', id: item.id, start: p, orig: JSON.parse(JSON.stringify(item)), moved, sx: e.clientX, sy: e.clientY }
  dragging.value = moved
}
const startPinch = () => {
  const [a, b] = [...pointers.values()]
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  action = { kind: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, w0: view.w, m0: clientToMap(mid.x, mid.y) }
}
const cancelAction = () => {
  draft.value = null
  action = null
  dragging.value = false
  isPanning.value = false
}

// 依目前工具新增小隊／圖示／文字並選取
const placeAt = (p) => {
  const { tool, opts } = props
  const cp = clampPoint(p)
  let item
  if (tool === 'squad') {
    const n = props.items.filter(i => i.type === 'squad' && i.side === opts.squadSide).length + 1
    item = { id: uid(), type: 'squad', side: opts.squadSide, x: r1(cp.x), y: r1(cp.y), count: opts.squadCount, label: `${n}隊` }
  } else if (tool === 'icon') {
    item = { id: uid(), type: 'icon', icon: opts.icon, color: opts.color, x: r1(cp.x), y: r1(cp.y), label: '' }
  } else {
    item = { id: uid(), type: 'text', color: opts.color, x: r1(cp.x), y: r1(cp.y), text: '', size: opts.textSize }
  }
  const added = addItem(item)
  select(added.id)
  return added
}

const onDown = (e) => {
  lastPointerType = e.pointerType
  if (e.pointerType === 'mouse' && e.button === 2) return
  try { svgRef.value.setPointerCapture(e.pointerId) } catch { /* 指標已放開時無法捕捉，忽略 */ }
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (pointers.size === 2) { cancelAction(); startPinch(); return }
  if (pointers.size > 2 || action) return
  eraserPos.value = null

  const p = toMap(e)
  if (e.button === 1 || spaceHeld.value) return startPan(e)

  const handle = hitHandle(p)
  if (handle) {
    action = { kind: 'handle', key: handle.key, moved: false }
    return
  }

  const { tool, opts } = props
  const cp = clampPoint(p)
  if (tool === 'select') {
    const hit = topHit(p, filterFor('select'))
    if (hit) { select(hit.id); startMove(hit, p, e) } else { select(''); startPan(e) }
  } else if (tool === 'squad' || tool === 'icon' || tool === 'text') {
    const hit = topHit(p, filterFor(tool))
    if (hit) { select(hit.id); startMove(hit, p, e); return }
    // 觸控：放開手指才放置，兩指縮放時才不會多出物件；單指拖曳則是移動地圖
    if (e.pointerType === 'touch') {
      action = { kind: 'place', p, sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y }
      return
    }
    const item = placeAt(p)
    if (tool === 'text') action = { kind: 'focus' }
    else startMove(item, p, e, true)
  } else if (tool === 'pen') {
    select('')
    draft.value = { id: uid(), type: 'stroke', color: opts.color, width: opts.width, points: [r1(cp.x), r1(cp.y)] }
    action = { kind: 'draw' }
  } else if (tool === 'arrow') {
    select('')
    draft.value = { id: uid(), type: 'arrow', color: opts.color, width: opts.width, style: opts.arrowStyle, x1: r1(cp.x), y1: r1(cp.y), x2: r1(cp.x), y2: r1(cp.y) }
    action = { kind: 'arrow' }
  } else if (tool === 'area') {
    select('')
    draft.value = { id: uid(), type: 'area', color: opts.color, x: r1(cp.x), y: r1(cp.y), r: 0 }
    action = { kind: 'area' }
  } else if (tool === 'eraser') {
    action = { kind: 'erase', last: p, erased: false }
    eraseAt(p)
  }
}

const eraseAt = (p) => {
  const tol = ERASER_PX * scale.value
  for (let i = props.items.length - 1; i >= 0; i--) {
    const it = props.items[i]
    if (isLayout(it) || !hitItem(it, p.x, p.y, tol)) continue
    if (!action.erased) { emit('checkpoint'); action.erased = true }
    props.items.splice(i, 1)
    if (props.selectedId === it.id) select('')
  }
}
const eraseAlong = (a, b) => {
  const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (4 * scale.value)))
  for (let s = 1; s <= steps; s++) eraseAt({ x: a.x + (b.x - a.x) * s / steps, y: a.y + (b.y - a.y) * s / steps })
}

const onMove = (e) => {
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (action?.kind === 'pinch') {
    if (pointers.size < 2) return
    const [a, b] = [...pointers.values()]
    const rect = svgRef.value.getBoundingClientRect()
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    view.w = clamp(action.w0 * action.d0 / (Math.hypot(a.x - b.x, a.y - b.y) || 1), props.map.width / MAX_ZOOM, props.map.width)
    view.x = action.m0.x - (mid.x - rect.left) / rect.width * view.w
    view.y = action.m0.y - (mid.y - rect.top) / rect.height * viewH.value
    clampView()
    return
  }
  const p = toMap(e)

  if (!action) {
    // 沒有在操作時：更新游標（可拖曳的物件）與橡皮擦範圍
    if (e.pointerType === 'mouse' && !spaceHeld.value) {
      hoverId.value = topHit(p, filterFor(props.tool), props.tool === 'eraser' ? ERASER_PX : 3)?.id || ''
      eraserPos.value = props.tool === 'eraser' ? p : null
    }
    return
  }

  switch (action.kind) {
    case 'place': {
      if (Math.hypot(e.clientX - action.sx, e.clientY - action.sy) > 8) {
        action = { kind: 'pan', sx: action.sx, sy: action.sy, vx: action.vx, vy: action.vy }
        isPanning.value = true
      }
      break
    }
    case 'pan': {
      view.x = action.vx - (e.clientX - action.sx) * scale.value
      view.y = action.vy - (e.clientY - action.sy) * scale.value
      clampView()
      break
    }
    case 'move': {
      const item = props.items.find(i => i.id === action.id)
      if (!item) return
      if (!action.moved) {
        if (Math.hypot(e.clientX - action.sx, e.clientY - action.sy) < 4) return
        emit('checkpoint')
        action.moved = true
        dragging.value = true
      }
      moveFrom(item, action.orig, r1(p.x - action.start.x), r1(p.y - action.start.y))
      if ('x' in item) { item.x = clamp(item.x, 0, props.map.width); item.y = clamp(item.y, 0, props.map.height) }
      break
    }
    case 'handle': {
      const it = sel.value
      if (!it) return
      if (!action.moved) { emit('checkpoint'); action.moved = true; dragging.value = true }
      const cp = clampPoint(p)
      if (action.key === 'p1') Object.assign(it, { x1: r1(cp.x), y1: r1(cp.y) })
      else if (action.key === 'p2') Object.assign(it, { x2: r1(cp.x), y2: r1(cp.y) })
      else it.r = r1(Math.max(4, Math.hypot(p.x - it.x, p.y - it.y)))
      break
    }
    case 'draw': {
      const pts = draft.value.points
      const events = e.getCoalescedEvents?.() || []
      for (const ev of events.length ? events : [e]) {
        const q = clampPoint(toMap(ev))
        if (Math.hypot(q.x - pts[pts.length - 2], q.y - pts[pts.length - 1]) >= 1.5 * scale.value) pts.push(r1(q.x), r1(q.y))
      }
      break
    }
    case 'arrow': {
      const d = draft.value
      let { x, y } = clampPoint(p)
      if (e.shiftKey) {
        // Shift：角度固定為 15 度的倍數
        const len = Math.hypot(x - d.x1, y - d.y1)
        const ang = Math.round(Math.atan2(y - d.y1, x - d.x1) / (Math.PI / 12)) * (Math.PI / 12)
        x = d.x1 + Math.cos(ang) * len
        y = d.y1 + Math.sin(ang) * len
      }
      d.x2 = r1(x)
      d.y2 = r1(y)
      break
    }
    case 'area': {
      draft.value.r = r1(Math.hypot(p.x - draft.value.x, p.y - draft.value.y))
      break
    }
    case 'erase': {
      eraserPos.value = p
      eraseAlong(action.last, p)
      action.last = p
      break
    }
  }
}

const commitDraft = (valid) => {
  const d = draft.value
  draft.value = null
  if (d && valid(d)) addItem(d)
}

const onUp = (e) => {
  pointers.delete(e.pointerId)
  if (!action) return
  if (action.kind === 'pinch') {
    if (pointers.size < 2) action = null
    return
  }
  const done = action
  action = null
  dragging.value = false
  isPanning.value = false
  switch (done.kind) {
    case 'move':
    case 'handle': if (done.moved) emit('changed'); break
    case 'draw': commitDraft(d => d.points.length >= 2); break
    case 'arrow': commitDraft(d => Math.hypot(d.x2 - d.x1, d.y2 - d.y1) > 8 * scale.value); break
    case 'area': commitDraft(d => d.r > 6 * scale.value); break
    case 'erase': if (done.erased) emit('changed'); break
    case 'focus': focusLabel(); break
    case 'place': placeAt(done.p); if (props.tool === 'text') focusLabel(); break
  }
}

const onLeave = () => {
  if (action) return
  hoverId.value = ''
  eraserPos.value = null
}

const onWheel = (e) => {
  const p = toMap(e)
  const delta = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY
  zoomAt(Math.exp(-delta * (e.ctrlKey ? 0.01 : 0.0015)), p.x, p.y)
}

// 雙擊：塔／旗切換摧毀；小隊、圖示、文字直接編輯名稱
const onDblClick = (e) => {
  if (!['select', 'squad', 'icon', 'text'].includes(props.tool)) return
  const hit = topHit(toMap(e), filterFor('select'))
  if (!hit) return
  select(hit.id)
  if (hit.type === 'tower' || hit.type === 'flag') {
    emit('checkpoint')
    hit.destroyed = !hit.destroyed
    emit('changed')
  } else if (['squad', 'icon', 'text'].includes(hit.type)) {
    focusLabel()
  }
}

// 右鍵刪除（觸控長按不刪，避免誤觸）
const onContextMenu = (e) => {
  if (lastPointerType === 'touch') return
  const hit = topHit(toMap(e), filterFor('select'))
  if (hit) removeItem(hit.id)
}

// ---- 浮動工具列位置 ----
const showBar = computed(() => !!sel.value && !dragging.value)
const barStyle = computed(() => {
  const b = selBox.value
  if (!b || !size.w) return {}
  const sx = ((b.x0 + b.x1) / 2 - view.x) / view.w * size.w
  const topY = (b.y0 - view.y) / viewH.value * size.h
  const botY = (b.y1 - view.y) / viewH.value * size.h
  const bw = barSize.w || 220
  const bh = barSize.h || 40
  const left = clamp(sx - bw / 2, 4, Math.max(4, size.w - bw - 4))
  let top = topY - bh - 8
  if (top < 4) top = botY + 8
  return { left: left + 'px', top: clamp(top, 4, Math.max(4, size.h - bh - 4)) + 'px' }
})

// 換選取時：空白的文字自動移除
watch(() => props.selectedId, (id, old) => {
  typing = false
  if (!old) return
  const prev = props.items.find(i => i.id === old)
  if (prev?.type === 'text' && !prev.text.trim()) {
    props.items.splice(props.items.indexOf(prev), 1)
    emit('changed')
  }
})
watch(() => props.tool, () => { hoverId.value = ''; eraserPos.value = null })

// ---- 導出圖片 ----
let mapDataUrl = ''
const getMapDataUrl = async () => {
  if (mapDataUrl) return mapDataUrl
  const blob = await fetch(props.map.src).then(r => r.blob())
  mapDataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
  return mapDataUrl
}

const toCanvas = async (caption = '', pixelRatio = 2) => {
  const { width: W, height: H } = props.map
  const svg = svgRef.value.cloneNode(true)
  svg.querySelectorAll('[data-noexport]').forEach(n => n.remove())
  svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`)
  svg.setAttribute('width', W * pixelRatio)
  svg.setAttribute('height', H * pixelRatio)
  svg.querySelector('.map-image').setAttribute('href', await getMapDataUrl())
  const xml = new XMLSerializer().serializeToString(svg)
  const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('圖片產生失敗'))
      el.src = url
    })
    const canvas = document.createElement('canvas')
    canvas.width = W * pixelRatio
    canvas.height = H * pixelRatio
    const ctx = canvas.getContext('2d')
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    if (caption) {
      const fs = 14 * pixelRatio
      const pad = 8 * pixelRatio
      ctx.font = `700 ${fs}px "Noto Sans TC", "Microsoft JhengHei", sans-serif`
      const w = ctx.measureText(caption).width + pad * 2
      const h = fs + pad * 1.4
      const x = 10 * pixelRatio
      const y = 10 * pixelRatio
      ctx.fillStyle = 'rgba(15, 23, 42, 0.75)'
      ctx.beginPath()
      if (ctx.roundRect) ctx.roundRect(x, y, w, h, 6 * pixelRatio)
      else ctx.rect(x, y, w, h)
      ctx.fill()
      ctx.fillStyle = '#ffffff'
      ctx.textBaseline = 'middle'
      ctx.fillText(caption, x + pad, y + h / 2)
    }
    return canvas
  } finally {
    URL.revokeObjectURL(url)
  }
}

// ---- 尺寸與空白鍵平移 ----
let ro = null
let barRo = null
const isTyping = (el) => el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)
const onKeyDown = (e) => {
  if (e.code !== 'Space' || isTyping(e.target)) return
  e.preventDefault()
  if (!spaceHeld.value) { spaceHeld.value = true; hoverId.value = ''; eraserPos.value = null }
}
const onKeyUp = (e) => { if (e.code === 'Space') spaceHeld.value = false }
const onBlur = () => { spaceHeld.value = false }

watch(barRef, (el) => {
  barRo?.disconnect()
  if (!el) return
  barRo = new ResizeObserver(() => { barSize.w = el.offsetWidth; barSize.h = el.offsetHeight })
  barRo.observe(el)
})

onMounted(() => {
  ro = new ResizeObserver(([entry]) => {
    size.w = entry.contentRect.width
    size.h = entry.contentRect.height
  })
  ro.observe(wrapRef.value)
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('blur', onBlur)
})
onBeforeUnmount(() => {
  ro?.disconnect()
  barRo?.disconnect()
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keyup', onKeyUp)
  window.removeEventListener('blur', onBlur)
})

defineExpose({
  zoomBy, resetView, centerOn, toCanvas, zoomPct,
  removeSelected, duplicateSelected, bumpCount, setCount, toggleDestroyed, nudge, focusLabel, cancelAction
})
</script>

<style scoped>
.board-wrap { position: relative; width: 100%; aspect-ratio: 1220 / 721; background: #2a2418; border-radius: 10px; overflow: hidden; user-select: none; -webkit-user-select: none; }
.board-svg { display: block; width: 100%; height: 100%; touch-action: none; cursor: default; }
.board-svg :deep(*) { pointer-events: none; }
.tool-pen .board-svg, .tool-arrow .board-svg, .tool-area .board-svg { cursor: crosshair; }
.tool-squad .board-svg, .tool-icon .board-svg { cursor: copy; }
.tool-text .board-svg { cursor: text; }
.tool-eraser .board-svg { cursor: none; }
.hovering .board-svg { cursor: move; }
.space-pan .board-svg { cursor: grab; }
.panning .board-svg { cursor: grabbing; }

.zoom-ctrl { position: absolute; right: 10px; bottom: 10px; z-index: 4; display: flex; align-items: center; background: rgba(15, 23, 42, 0.72); border-radius: 8px; padding: 2px; backdrop-filter: blur(4px); }
.zoom-ctrl button { height: 28px; min-width: 28px; border: none; background: transparent; color: #ffffff; cursor: pointer; font-size: 16px; border-radius: 6px; display: inline-flex; align-items: center; justify-content: center; }
.zoom-ctrl button:hover { background: rgba(255, 255, 255, 0.15); }
.zoom-ctrl .zc-pct { min-width: 48px; font-size: 12px; font-weight: 600; }
@media (max-width: 600px) {
  .zoom-ctrl { right: 6px; bottom: 6px; }
  .zoom-ctrl button { height: 24px; min-width: 24px; font-size: 14px; }
  .zoom-ctrl .zc-pct { min-width: 40px; font-size: 11px; }
}
.float-bar { position: absolute; z-index: 5; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; max-width: calc(100% - 8px); padding: 5px 6px; background: var(--c-surface); border: 1px solid var(--c-border-strong); border-radius: 10px; box-shadow: 0 6px 20px rgba(15, 23, 42, 0.25); color: var(--c-text-2); font-size: 12px; }
.fb-seg, .fb-count, .fb-colors { display: flex; align-items: center; gap: 2px; }
.fb-seg { background: var(--c-surface-3); border-radius: 7px; padding: 2px; }
.fb-btn { min-width: 28px; height: 28px; padding: 0 6px; border: none; border-radius: 6px; background: transparent; color: var(--c-text-2); cursor: pointer; font-size: 15px; display: inline-flex; align-items: center; justify-content: center; gap: 3px; }
.fb-btn.txt { font-size: 12px; font-weight: 600; }
.fb-btn:hover { background: var(--c-surface-4); }
.fb-btn.on { background: #2563eb; color: #ffffff; }
.fb-btn.danger { color: var(--c-danger-text); }
.fb-btn.danger:hover { background: var(--c-danger-soft); }
.fb-count .fb-btn { background: var(--c-surface-3); font-size: 16px; }
.fb-num { width: 46px; height: 28px; border: 1px solid var(--c-border-strong); border-radius: 6px; text-align: center; font-size: 15px; font-weight: 700; -moz-appearance: textfield; }
.fb-num::-webkit-outer-spin-button, .fb-num::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
.fb-text { width: 120px; height: 28px; border: 1px solid var(--c-border-strong); border-radius: 6px; padding: 0 8px; font-size: 12px; }
.fb-text.wide { width: 170px; }
.fb-side { width: 30px; height: 26px; border: none; border-radius: 6px; cursor: pointer; font-weight: 700; font-size: 12px; background: transparent; color: var(--c-muted); }
.fb-side.blue.on { background: #2f6fe4; color: #ffffff; }
.fb-side.red.on { background: #e03a3a; color: #ffffff; }
.fb-swatch { width: 18px; height: 18px; border-radius: 50%; border: 2px solid var(--c-surface); box-shadow: 0 0 0 1px var(--c-border-strong); cursor: pointer; padding: 0; }
.fb-swatch.on { box-shadow: 0 0 0 2px #2563eb; }
</style>
