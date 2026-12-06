// 幫戰沙盤：地圖、物件外觀、命中判定等共用資料
// 座標一律使用地圖原圖像素（新賽年地圖 1220 × 721），縮放時不用換算
import mapS2 from '../../assets/sandbox/guild-war-map-s2.webp'

// 地圖：塔、旗、主城的預設位置取自遊戲內新賽年小地圖
export const MAPS = {
  s2: {
    id: 's2',
    name: '新賽年幫戰地圖',
    src: mapS2,
    width: 1220,
    height: 721,
    towers: {
      blue: [[504, 154], [308, 201], [200, 325], [250, 371], [373, 378], [514, 388], [195, 417], [310, 536], [493, 583]],
      red: [[694, 157], [884, 217], [986, 351], [683, 388], [823, 389], [943, 394], [980, 437], [870, 555], [690, 585]]
    },
    flags: { blue: [199, 369], red: [980, 393] },
    bases: { blue: [108, 356], red: [1080, 392] }
  }
}
export const DEFAULT_MAP = 's2'

export const SIDES = {
  blue: { name: '藍方', tower: '#2bb4d0', squad: '#2f6fe4' },
  red: { name: '紅方', tower: '#e8613f', squad: '#e03a3a' }
}
export const otherSide = (side) => (side === 'blue' ? 'red' : 'blue')

export const PALETTE = [
  { name: '紅', value: '#ef4444' },
  { name: '橙', value: '#f97316' },
  { name: '黃', value: '#facc15' },
  { name: '綠', value: '#22c55e' },
  { name: '藍', value: '#3b82f6' },
  { name: '紫', value: '#a855f7' },
  { name: '白', value: '#ffffff' },
  { name: '黑', value: '#111827' }
]

export const WIDTHS = [{ name: '細', value: 3 }, { name: '中', value: 5 }, { name: '粗', value: 8 }]
export const TEXT_SIZES = [{ name: '小', value: 14 }, { name: '中', value: 20 }, { name: '大', value: 28 }]
export const ARROW_STYLES = [
  { value: 'arrow', name: '箭頭', icon: 'mdi-arrow-right' },
  { value: 'dashed', name: '虛線箭頭', icon: 'mdi-dots-horizontal' },
  { value: 'double', name: '雙向', icon: 'mdi-arrow-left-right' },
  { value: 'line', name: '直線', icon: 'mdi-minus' }
]
export const ICONS = [
  { value: 'king', name: '王', icon: 'mdi-crown' },
  { value: 'gather', name: '集合', icon: 'mdi-flag-variant' },
  { value: 'attack', name: '進攻', icon: 'mdi-sword-cross' },
  { value: 'defend', name: '防守', icon: 'mdi-shield-outline' },
  { value: 'target', name: '目標', icon: 'mdi-crosshairs-gps' },
  { value: 'warn', name: '注意', icon: 'mdi-alert-circle-outline' }
]

// 匯出圖片時 SVG 讀不到網頁字體，所以列出各系統內建的中文字體
export const SVG_FONT = "'Noto Sans TC', 'Microsoft JhengHei', 'PingFang TC', 'Heiti TC', sans-serif"

// 物件尺寸（地圖座標）
export const TOWER = { hw: 13, hh: 29 }
export const FLAG = { hw: 14, hh: 16 }
export const BASE_R = 32
export const SQUAD_R = 15
export const ICON_R = 13
export const LABEL_SIZE = 11

// 塔：屋頂、白色環帶、塔身三段，樣式比照遊戲小地圖
export const TOWER_ROOF = 'M0,-29 L4,-23 L12,-19 L12,-16 L7,-15 L7,-12 L-7,-12 L-7,-15 L-12,-16 L-12,-19 L-4,-23 Z'
export const TOWER_BAND = 'M-8,-12 H8 V-8 H-8 Z'
export const TOWER_BODY = 'M-7,-8 H7 L10,22 L13,25 L13,29 L-13,29 L-13,25 L-10,22 Z'
export const FLAG_SHIELD = 'M-14,-16 H14 V1 Q14,10 0,16 Q-14,10 -14,1 Z'
export const FLAG_EMBLEM = 'M-7,-8 L0,-3 L7,-8 V-1 L0,5 L-7,-1 Z'

// 圖層順序：範圍在最底，文字在最上
const RANK = { area: 0, stroke: 1, arrow: 1, base: 2, tower: 3, flag: 3, icon: 4, squad: 5, text: 6 }
export const LAYOUT_TYPES = ['tower', 'flag', 'base']
export const isLayout = (item) => LAYOUT_TYPES.includes(item.type)
export const orderItems = (items) => items
  .map((item, i) => ({ item, i }))
  .sort((a, b) => (RANK[a.item.type] ?? 9) - (RANK[b.item.type] ?? 9) || a.i - b.i)
  .map(o => o.item)

let seq = 0
export const uid = () => Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 6)

// 新的佈盤：兩邊各 9 座塔、1 面旗、主城；swapped 時藍紅互換（我方在右邊）
export const createLayout = (mapId = DEFAULT_MAP, swapped = false) => {
  const map = MAPS[mapId] || MAPS[DEFAULT_MAP]
  const items = []
  for (const pos of ['blue', 'red']) {
    const side = swapped ? otherSide(pos) : pos
    items.push({ id: uid(), type: 'base', side, x: map.bases[pos][0], y: map.bases[pos][1] })
    map.towers[pos].forEach(([x, y]) => items.push({ id: uid(), type: 'tower', side, x, y, destroyed: false }))
    items.push({ id: uid(), type: 'flag', side, x: map.flags[pos][0], y: map.flags[pos][1], destroyed: false })
  }
  return items
}

// 中文字約 1 個字寬、英數約 0.6 個字寬（SVG 文字無法在畫之前量寬度，用估算）
export const textWidth = (str, size) => [...String(str || '')].reduce((s, ch) => s + (ch.charCodeAt(0) > 255 ? 1 : 0.6), 0) * size

const labelBox = (item, r) => {
  if (!item.label) return null
  const w = textWidth(item.label, LABEL_SIZE) + 10
  return { x0: item.x - w / 2, x1: item.x + w / 2, y0: item.y + r + 2, y1: item.y + r + 20 }
}

// 物件外框（選取框、浮動工具列位置用）
export const itemBox = (item) => {
  switch (item.type) {
    case 'tower': return { x0: item.x - TOWER.hw, x1: item.x + TOWER.hw, y0: item.y - TOWER.hh, y1: item.y + TOWER.hh }
    case 'flag': return { x0: item.x - FLAG.hw, x1: item.x + FLAG.hw, y0: item.y - FLAG.hh, y1: item.y + FLAG.hh }
    case 'base': return { x0: item.x - BASE_R, x1: item.x + BASE_R, y0: item.y - BASE_R, y1: item.y + BASE_R }
    case 'squad':
    case 'icon': {
      const r = item.type === 'squad' ? SQUAD_R : ICON_R
      const box = { x0: item.x - r, x1: item.x + r, y0: item.y - r, y1: item.y + r }
      const lb = labelBox(item, r)
      return lb ? { x0: Math.min(box.x0, lb.x0), x1: Math.max(box.x1, lb.x1), y0: box.y0, y1: lb.y1 } : box
    }
    case 'text': {
      const w = Math.max(textWidth(item.text || '文字', item.size), item.size)
      return { x0: item.x - w / 2, x1: item.x + w / 2, y0: item.y - item.size * 0.65, y1: item.y + item.size * 0.65 }
    }
    case 'area': return { x0: item.x - item.r, x1: item.x + item.r, y0: item.y - item.r, y1: item.y + item.r }
    case 'arrow': {
      const p = item.width * 2
      return { x0: Math.min(item.x1, item.x2) - p, x1: Math.max(item.x1, item.x2) + p, y0: Math.min(item.y1, item.y2) - p, y1: Math.max(item.y1, item.y2) + p }
    }
    case 'stroke': {
      const pts = item.points
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
      for (let i = 0; i < pts.length; i += 2) {
        x0 = Math.min(x0, pts[i]); x1 = Math.max(x1, pts[i])
        y0 = Math.min(y0, pts[i + 1]); y1 = Math.max(y1, pts[i + 1])
      }
      const p = item.width / 2
      return { x0: x0 - p, x1: x1 + p, y0: y0 - p, y1: y1 + p }
    }
    default: return { x0: item.x, x1: item.x, y0: item.y, y1: item.y }
  }
}

const segDist = (px, py, ax, ay, bx, by) => {
  const dx = bx - ax, dy = by - ay
  const len = dx * dx + dy * dy
  const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}
const inBox = (b, x, y, tol) => x >= b.x0 - tol && x <= b.x1 + tol && y >= b.y0 - tol && y <= b.y1 + tol

// 點 (x, y) 是否碰到物件；tol 為容許誤差（地圖座標）
export const hitItem = (item, x, y, tol = 0) => {
  switch (item.type) {
    case 'squad':
    case 'icon': {
      const r = item.type === 'squad' ? SQUAD_R : ICON_R
      if (Math.hypot(x - item.x, y - item.y) <= r + 2 + tol) return true
      const lb = labelBox(item, r)
      return !!lb && inBox(lb, x, y, tol)
    }
    case 'base': return Math.hypot(x - item.x, y - item.y) <= BASE_R + tol
    case 'area': return Math.hypot(x - item.x, y - item.y) <= item.r + tol
    case 'arrow': return segDist(x, y, item.x1, item.y1, item.x2, item.y2) <= item.width / 2 + 4 + tol
    case 'stroke': {
      const pts = item.points
      const lim = item.width / 2 + 3 + tol
      if (pts.length === 2) return Math.hypot(x - pts[0], y - pts[1]) <= lim
      for (let i = 0; i + 3 < pts.length; i += 2) {
        if (segDist(x, y, pts[i], pts[i + 1], pts[i + 2], pts[i + 3]) <= lim) return true
      }
      return false
    }
    default: return inBox(itemBox(item), x, y, tol)
  }
}

// 從移動前的物件 orig 平移 (dx, dy)，寫回 item
export const moveFrom = (item, orig, dx, dy) => {
  if (item.type === 'stroke') item.points = orig.points.map((v, i) => Math.round((v + (i % 2 ? dy : dx)) * 10) / 10)
  else if (item.type === 'arrow') Object.assign(item, { x1: orig.x1 + dx, y1: orig.y1 + dy, x2: orig.x2 + dx, y2: orig.y2 + dy })
  else Object.assign(item, { x: orig.x + dx, y: orig.y + dy })
}

const r1 = (v) => Math.round(v * 10) / 10

// 自由畫線：用中點二次曲線讓線條平滑
export const strokePath = (pts) => {
  if (pts.length <= 2) return `M${pts[0]},${pts[1]} l0.01,0`
  let d = `M${pts[0]},${pts[1]}`
  for (let i = 2; i + 3 < pts.length; i += 2) {
    d += ` Q${pts[i]},${pts[i + 1]} ${r1((pts[i] + pts[i + 2]) / 2)},${r1((pts[i + 1] + pts[i + 3]) / 2)}`
  }
  return d + ` L${pts[pts.length - 2]},${pts[pts.length - 1]}`
}

// 箭頭：線段（兩端扣掉箭頭長度）與箭頭三角形
export const arrowGeometry = (a) => {
  const dx = a.x2 - a.x1, dy = a.y2 - a.y1
  const len = Math.hypot(dx, dy) || 1
  const ux = dx / len, uy = dy / len
  const headLen = Math.min(Math.max(12, a.width * 3.2), len * 0.6)
  const headW = Math.max(10, a.width * 3)
  const endHead = a.style !== 'line'
  const startHead = a.style === 'double'
  const head = (tx, ty, dirx, diry) => {
    const bx = tx - dirx * headLen, by = ty - diry * headLen
    return `M${r1(tx)},${r1(ty)} L${r1(bx - diry * headW / 2)},${r1(by + dirx * headW / 2)} L${r1(bx + diry * headW / 2)},${r1(by - dirx * headW / 2)} Z`
  }
  const sx = startHead ? a.x1 + ux * headLen * 0.8 : a.x1
  const sy = startHead ? a.y1 + uy * headLen * 0.8 : a.y1
  const ex = endHead ? a.x2 - ux * headLen * 0.8 : a.x2
  const ey = endHead ? a.y2 - uy * headLen * 0.8 : a.y2
  return {
    line: `M${r1(sx)},${r1(sy)} L${r1(ex)},${r1(ey)}`,
    heads: [endHead && head(a.x2, a.y2, ux, uy), startHead && head(a.x1, a.y1, -ux, -uy)].filter(Boolean).join(' ')
  }
}

// 匯入的方案檔：只保留認得的物件與欄位，避免壞資料讓畫面壞掉
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d)
const str = (v, max = 40) => String(v ?? '').slice(0, max)
const color = (v, d) => (/^#[0-9a-f]{6}$/i.test(v) ? v : d)
const side = (v) => (v === 'red' ? 'red' : 'blue')

export const sanitizeItem = (raw) => {
  if (!raw || typeof raw !== 'object') return null
  const base = { id: str(raw.id || uid(), 30) }
  switch (raw.type) {
    case 'tower':
    case 'flag': return { ...base, type: raw.type, side: side(raw.side), x: num(raw.x), y: num(raw.y), destroyed: !!raw.destroyed }
    case 'base': return { ...base, type: 'base', side: side(raw.side), x: num(raw.x), y: num(raw.y) }
    case 'squad': return { ...base, type: 'squad', side: side(raw.side), x: num(raw.x), y: num(raw.y), count: Math.max(0, Math.min(999, Math.round(num(raw.count, 1)))), label: str(raw.label, 20) }
    case 'icon': return { ...base, type: 'icon', icon: ICONS.some(i => i.value === raw.icon) ? raw.icon : 'gather', color: color(raw.color, '#ef4444'), x: num(raw.x), y: num(raw.y), label: str(raw.label, 20) }
    case 'text': return { ...base, type: 'text', color: color(raw.color, '#ffffff'), x: num(raw.x), y: num(raw.y), text: str(raw.text, 60), size: Math.max(8, Math.min(60, num(raw.size, 20))) }
    case 'area': return { ...base, type: 'area', color: color(raw.color, '#ef4444'), x: num(raw.x), y: num(raw.y), r: Math.max(1, num(raw.r, 30)) }
    case 'arrow': return { ...base, type: 'arrow', color: color(raw.color, '#facc15'), width: Math.max(1, Math.min(20, num(raw.width, 5))), style: ARROW_STYLES.some(s => s.value === raw.style) ? raw.style : 'arrow', x1: num(raw.x1), y1: num(raw.y1), x2: num(raw.x2), y2: num(raw.y2) }
    case 'stroke': {
      const points = Array.isArray(raw.points) ? raw.points.slice(0, 20000).map(v => num(v)) : []
      if (points.length < 2) return null
      return { ...base, type: 'stroke', color: color(raw.color, '#facc15'), width: Math.max(1, Math.min(20, num(raw.width, 5))), points: points.length % 2 ? points.slice(0, -1) : points }
    }
    default: return null
  }
}
