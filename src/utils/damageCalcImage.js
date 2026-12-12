// 傷害計算的圖片匯入／匯出（全部在瀏覽器內完成，圖片不會上傳）
//   匯出：把面板畫成一張 PNG 卡片，面板資料另外藏在 PNG 的文字區塊裡；
//   匯入：圖片裡有藏資料就還原成面板，沒有就當成遊戲「詳細面板」截圖去讀數字。
import { FIELDS } from './damageCalc'
import { readPanel } from './damagePanelReader'

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10]
const KEYWORD = 'nsh-damage-calc'
export const MAX_IMAGE_BYTES = 20 * 1024 * 1024

// ---- PNG 文字區塊（tEXt）----
let crcTable = null
const crc32 = (bytes) => {
  if (!crcTable) {
    crcTable = new Uint32Array(256)
    for (let n = 0; n < 256; n++) {
      let c = n
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      crcTable[n] = c >>> 0
    }
  }
  let crc = 0xffffffff
  for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}
const isPng = (bytes) => bytes.length > 8 && PNG_SIGNATURE.every((v, i) => bytes[i] === v)
const ascii = (text) => Uint8Array.from(text, (ch) => ch.charCodeAt(0))

// 逐一走過 PNG 的區塊；visit 回傳 true 就停
const eachChunk = (bytes, visit) => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let pos = 8
  while (pos + 12 <= bytes.length) {
    const length = view.getUint32(pos)
    const type = String.fromCharCode(bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7])
    if (pos + 12 + length > bytes.length) return
    if (visit(type, pos, length)) return
    pos += 12 + length
  }
}

// 在 PNG 結尾前插入一段文字（文字先轉成純英數，避免中文在區塊裡變亂碼）
export function embedBuild(pngBytes, payload) {
  if (!isPng(pngBytes)) throw new Error('not png')
  let end = -1
  eachChunk(pngBytes, (type, pos) => { if (type === 'IEND') { end = pos; return true } return false })
  if (end < 0) throw new Error('no IEND')
  const body = ascii('tEXt' + KEYWORD + '\0' + encodeURIComponent(JSON.stringify(payload)))
  const chunk = new Uint8Array(body.length + 8)
  const view = new DataView(chunk.buffer)
  view.setUint32(0, body.length - 4)
  chunk.set(body, 4)
  view.setUint32(body.length + 4, crc32(body))
  const out = new Uint8Array(pngBytes.length + chunk.length)
  out.set(pngBytes.subarray(0, end), 0)
  out.set(chunk, end)
  out.set(pngBytes.subarray(end), end + chunk.length)
  return out
}

// 讀出藏在 PNG 裡的面板資料；不是本站匯出的圖（或資料被聊天軟體壓掉了）就回傳 null
export function extractBuild(bytes) {
  if (!isPng(bytes)) return null
  let found = null
  eachChunk(bytes, (type, pos, length) => {
    if (type !== 'tEXt') return type === 'IEND'
    const data = bytes.subarray(pos + 8, pos + 8 + length)
    const zero = data.indexOf(0)
    if (zero < 0 || String.fromCharCode(...data.subarray(0, zero)) !== KEYWORD) return false
    try {
      let text = ''
      for (let i = zero + 1; i < data.length; i++) text += String.fromCharCode(data[i])
      found = JSON.parse(decodeURIComponent(text))
    } catch { found = null }
    return true
  })
  return found && typeof found === 'object' ? found : null
}

// ---- 讀截圖 ----
const TARGET_WIDTH = 2600 // 字太小會讀不到，小圖先放大（最多 3 倍）再讀

const decode = async (blob) => {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(blob) } catch { /* 換下面的方式再試 */ }
  }
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return img
  } finally { URL.revokeObjectURL(url) }
}

// 回傳 { attacker, defender, missingAttacker, missingDefender, lowRes }
export async function readPanelImage(blob) {
  const img = await decode(blob)
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height
  if (!w || !h) throw new Error('empty image')
  const scale = Math.min(Math.max(TARGET_WIDTH / w, 1), 3, 4000 / Math.max(w, h))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  img.close?.()
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
  return { ...readPanel(data, canvas.width, canvas.height), lowRes: w < 1100 }
}

// ---- 匯出成圖片 ----
const FONT = 'system-ui, -apple-system, "Segoe UI", "Microsoft JhengHei", "PingFang TC", "Noto Sans TC", sans-serif'
const COLOR = { page: '#0f172a', panel: '#1e293b', line: '#334155', text: '#e2e8f0', muted: '#94a3b8', accent: '#60a5fa', badge: '#2563eb' }
const valueText = (v, type) => (type === 'pct' ? +((Number(v) || 0) * 100).toFixed(2) + '%' : (Number(v) || 0).toLocaleString('en-US', { maximumFractionDigits: 2 }))

const roundRect = (ctx, x, y, w, h, r) => {
  ctx.beginPath()
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath()
}
// 太長的字縮到放得下
const fitText = (ctx, text, maxWidth) => {
  if (ctx.measureText(text).width <= maxWidth) return text
  let t = text
  while (t.length > 1 && ctx.measureText(t + '…').width > maxWidth) t = t.slice(0, -1)
  return t + '…'
}

// summary：{ label: '期望傷害（技能倍率 100%）', headline: '7,756', stats: [['命中率', '95.0%'], ...], flow: '攻克流' }
export function drawBuildCard(build, summary) {
  const W = 900, PAD = 28, ROW = 27, GAP = 16, SCALE = 2
  const colW = (W - PAD * 2 - GAP) / 2
  const rows = Math.max(FIELDS.attacker.length, FIELDS.defender.length)
  const top = 212, panelH = 50 + rows * ROW + 12
  const H = top + panelH + 58
  const canvas = document.createElement('canvas')
  canvas.width = W * SCALE; canvas.height = H * SCALE
  const ctx = canvas.getContext('2d')
  ctx.scale(SCALE, SCALE)
  ctx.fillStyle = COLOR.page; ctx.fillRect(0, 0, W, H)
  ctx.textBaseline = 'alphabetic'

  // 標題
  ctx.fillStyle = COLOR.muted; ctx.font = `13px ${FONT}`; ctx.textAlign = 'left'
  ctx.fillText('逆水寒手遊 · 傷害計算', PAD, PAD + 12)
  ctx.textAlign = 'right'; ctx.fillText('第三賽年（台服 3.1）· 只算面板屬性', W - PAD, PAD + 12)
  ctx.textAlign = 'left'; ctx.fillStyle = COLOR.text; ctx.font = `700 26px ${FONT}`
  ctx.fillText(fitText(ctx, build.name || '未命名面板', W - PAD * 2), PAD, PAD + 48)

  // 結果列
  const ry = 94, rh = 98
  ctx.fillStyle = COLOR.panel; roundRect(ctx, PAD, ry, W - PAD * 2, rh, 12); ctx.fill()
  ctx.fillStyle = COLOR.muted; ctx.font = `13px ${FONT}`; ctx.fillText(summary.label || '期望傷害（技能倍率 100%）', PAD + 20, ry + 30)
  ctx.fillStyle = COLOR.text; ctx.font = `700 40px ${FONT}`; ctx.fillText(summary.headline, PAD + 20, ry + 76)
  const headlineW = ctx.measureText(summary.headline).width
  if (summary.flow) {
    ctx.font = `700 14px ${FONT}`
    const label = '建議 ' + summary.flow, bw = ctx.measureText(label).width + 24, bx = PAD + 20 + headlineW + 16
    ctx.fillStyle = COLOR.badge; roundRect(ctx, bx, ry + 52, bw, 28, 14); ctx.fill()
    ctx.fillStyle = '#fff'; ctx.fillText(label, bx + 12, ry + 71)
  }
  const stats = summary.stats.slice(0, 4), sw = 104, sx = W - PAD - 16 - stats.length * sw
  stats.forEach(([label, value], i) => {
    const x = sx + i * sw + sw
    ctx.textAlign = 'right'
    ctx.fillStyle = COLOR.muted; ctx.font = `13px ${FONT}`; ctx.fillText(label, x, ry + 38)
    ctx.fillStyle = COLOR.text; ctx.font = `600 18px ${FONT}`; ctx.fillText(value, x, ry + 66)
  })

  // 兩個面板
  const drawPanel = (x, title, side) => {
    ctx.fillStyle = COLOR.panel; roundRect(ctx, x, top, colW, panelH, 12); ctx.fill()
    ctx.textAlign = 'left'; ctx.fillStyle = COLOR.accent; ctx.font = `700 15px ${FONT}`; ctx.fillText(title, x + 18, top + 30)
    ctx.strokeStyle = COLOR.line; ctx.lineWidth = 1
    FIELDS[side].forEach(([key, label, type], i) => {
      const y = top + 50 + i * ROW
      if (i) { ctx.beginPath(); ctx.moveTo(x + 18, y - 0.5); ctx.lineTo(x + colW - 18, y - 0.5); ctx.stroke() }
      ctx.textAlign = 'left'; ctx.fillStyle = COLOR.muted; ctx.font = `14px ${FONT}`; ctx.fillText(label, x + 18, y + 19)
      ctx.textAlign = 'right'; ctx.fillStyle = COLOR.text; ctx.font = `600 14px ${FONT}`; ctx.fillText(valueText(build[side][key], type), x + colW - 18, y + 19)
    })
  }
  drawPanel(PAD, '攻擊面板', 'attacker')
  drawPanel(PAD + colW + GAP, '防禦面板', 'defender')

  // 頁尾
  ctx.textAlign = 'left'; ctx.fillStyle = COLOR.muted; ctx.font = `12.5px ${FONT}`
  ctx.fillText('到傷害計算頁按「匯入圖片」選這張圖，就能還原成面板。', PAD, H - 32)
  ctx.fillText('請用「檔案」方式傳送：聊天軟體把圖片壓縮後，裡面的面板資料會不見。', PAD, H - 14)
  return canvas
}

export async function buildCardPng(build, summary) {
  const canvas = drawBuildCard(build, summary)
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('toBlob failed')
  const bytes = embedBuild(new Uint8Array(await blob.arrayBuffer()), { kind: 'damage_calc_build', version: 3, name: build.name, attacker: build.attacker, defender: build.defender, extra: build.extra, foeSame: build.foeSame, foe: build.foe, tower: build.tower, neigong: build.neigong, league: build.league, elemWeak: build.elemWeak })
  return new Blob([bytes], { type: 'image/png' })
}
