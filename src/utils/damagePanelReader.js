// 從遊戲「詳細面板」截圖讀出傷害計算要用的數字（全部在瀏覽器內完成，圖片不會上傳）。
// 做法：
//   1. 用顏色找出畫面上每一串字（damagePanelVision.js）；
//   2. 每個字和數字樣板比對（damagePanelGlyphs.js），整串都像數字的才留下；
//   3. 面板的數值靠右對齊，所以右邊界聚在一起、列數最多的兩欄就是攻擊欄與防禦欄；
//   4. 每欄的列順序固定：用「會心傷害」「會心防禦」（各欄第 4 列、單一百分比）定位，依列距推出每一列是什麼。
import { GLYPHS } from './damagePanelGlyphs.js'
import { textMask, components, textRuns, glyphBoxes, glyphFeature } from './damagePanelVision.js'

const ATTACK_ROWS = ['atk', 'hit', 'crit', 'critDmg', 'podun', 'elem', 'ctrl', 'kezhi', 'monster', 'jiqiao', 'ignoreElem', 'pofang', 'skill']
const DEFENSE_ROWS = ['def', 'block', 'critRes', 'critDef', 'shield', 'elemRes', 'ctrlRes', 'resist', 'monsterRes', 'dmgRed', 'skillResist', 'skillDmgRed']
const MAX_DISTANCE = 0.11 // 超過就不當成數字（中文字的碎片通常遠大於這個值）

const TEMPLATES = Object.entries(GLYPHS).map(([ch, t]) => ({ ch, relW: t.relW, relH: t.relH, relY: t.relY, cells: Float32Array.from(t.cells, (c) => parseInt(c, 16) / 15) }))
const median = (list) => { const s = [...list].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0 }
const pctOf = (t) => { const m = /^(\d+(?:\.\d+)?)%$/.exec(t || ''); return m ? Number(m[1]) / 100 : null }

export function classifyGlyph(feature) {
  // 小數點和連字號太小，縮成小圖後沒有形狀可比，直接看大小與位置
  if (feature.relH < 0.3 && feature.relW < 0.3) return { ch: '.', distance: feature.relY > 0.7 ? 0 : 1 }
  if (feature.relH < 0.22 && feature.relW >= 0.3 && feature.relW < 0.9) return { ch: '-', distance: feature.relY > 0.35 && feature.relY < 0.75 ? 0 : 1 }
  let best = null, bestD = Infinity
  for (const t of TEMPLATES) {
    if (t.ch === '.' || t.ch === '-') continue
    let d = 0
    for (let i = 0; i < t.cells.length; i++) { const x = feature.cells[i] - t.cells[i]; d += x * x }
    d = d / t.cells.length + 0.5 * ((feature.relW - t.relW) ** 2 + (feature.relH - t.relH) ** 2 + (feature.relY - t.relY) ** 2)
    if (d < bestD) { bestD = d; best = t.ch }
  }
  return { ch: best, distance: bestD }
}

// 找出畫面上所有「整串都是數字」的字串
export function numericRuns(rgba, width, height) {
  const mask = textMask(rgba, width, height)
  const out = []
  for (const run of textRuns(components(mask, width, height))) {
    if (run.h < 8) continue
    const boxes = glyphBoxes(run)
    if (boxes.length > 18) continue
    let text = '', worst = 0
    for (const box of boxes) {
      const g = classifyGlyph(glyphFeature(mask, width, box, run))
      text += g.ch; worst = Math.max(worst, g.distance)
      if (worst > MAX_DISTANCE) break
    }
    if (worst <= MAX_DISTANCE && /\d/.test(text)) out.push({ text, x0: run.x0, x1: run.x1, cy: (run.y0 + run.y1) / 2, h: run.h, worst })
  }
  return out
}

export function readPanel(rgba, width, height) {
  const empty = { attacker: {}, defender: {}, missingAttacker: ['all'], missingDefender: ['all'] }
  const runs = numericRuns(rgba, width, height)
  if (runs.length < 8) return empty
  const h = median(runs.map((r) => r.h))
  const clusters = []
  for (const r of [...runs].filter((x) => x.h > h * 0.6 && x.h < h * 1.6).sort((a, b) => a.x1 - b.x1)) {
    const c = clusters[clusters.length - 1]
    if (c && r.x1 - c.last <= h * 0.45) { c.rows.push(r); c.last = r.x1 } else clusters.push({ last: r.x1, rows: [r] })
  }
  for (const c of clusters) { c.right = median(c.rows.map((r) => r.x1)); c.rows.sort((a, b) => a.cy - b.cy) }
  const top = clusters.filter((c) => c.rows.length >= 5).sort((a, b) => b.rows.length - a.rows.length).slice(0, 2).sort((a, b) => a.right - b.right)
  if (top.length < 2) return empty
  const [attack, defense] = top
  const pitch = median(top.flatMap((c) => c.rows.slice(1).map((r, i) => r.cy - c.rows[i].cy)).filter((g) => g > h))
  if (!pitch) return empty
  const colWidth = defense.right - attack.right
  // 基礎欄（氣血）在攻擊欄左邊同樣的距離
  const basic = runs.filter((r) => Math.abs(r.x1 - (attack.right - colWidth)) <= h * 0.6)

  const align = (rows, names, isAnchor) => {
    const anchor = rows.find((r) => isAnchor(r.text)), out = {}
    if (!anchor) return out
    for (const r of rows) {
      const key = names[Math.round((r.cy - anchor.cy) / pitch) + 3]
      if (key && out[key] === undefined) out[key] = r.text
    }
    return out
  }
  const a = align(attack.rows, ATTACK_ROWS, (t) => (pctOf(t) ?? 0) >= 1)
  const d = align(defense.rows, DEFENSE_ROWS, (t) => pctOf(t) !== null)

  const attacker = {}, defender = {}
  const plain = (target, key, text) => { if (/^\d+$/.test(text || '')) target[key] = Number(text) }
  const percent = (target, key, text) => { const p = pctOf(text); if (p !== null && p <= 5) target[key] = p }
  const pair = (target, key, pctKey, text) => {
    const m = /^(\d+)\/(\d+(?:\.\d+)?)%$/.exec(text || '')
    if (m) { target[key] = Number(m[1]); target[pctKey] = Number(m[2]) / 100 }
  }
  const range = /^(\d+)-(\d+)$/.exec(a.atk || '')
  if (range && Number(range[2]) >= Number(range[1])) attacker.atk = Math.round((Number(range[1]) + Number(range[2])) / 2)
  for (const key of ['hit', 'crit', 'podun', 'elem', 'jiqiao', 'ignoreElem', 'pofang']) plain(attacker, key, a[key])
  percent(attacker, 'critDmg', a.critDmg)
  pair(attacker, 'kezhi', 'kezhiPct', a.kezhi)
  pair(attacker, 'skillFlat', 'skillPct', a.skill)
  for (const key of ['def', 'block', 'critRes', 'shield', 'elemRes']) plain(defender, key, d[key])
  for (const key of ['critDef', 'dmgRed', 'skillDmgRed']) percent(defender, key, d[key])
  pair(defender, 'resist', 'resistPct', d.resist)
  pair(defender, 'skillResist', 'skillResistPct', d.skillResist)
  if (attacker.jiqiao !== undefined) defender.jiqiao = attacker.jiqiao
  // 氣血的格式是「目前／上限」，取上限
  const hp = basic.map((r) => /^(\d+)\/(\d+)$/.exec(r.text)).find((m) => m && Number(m[2]) > 10000)
  if (hp) defender.hp = Number(hp[2])

  const wantA = ['atk', 'hit', 'crit', 'critDmg', 'podun', 'elem', 'kezhi', 'jiqiao', 'ignoreElem', 'pofang', 'skillFlat']
  const wantD = ['def', 'block', 'critRes', 'critDef', 'shield', 'elemRes', 'resist', 'dmgRed', 'skillResist', 'hp']
  return { attacker, defender, missingAttacker: wantA.filter((k) => attacker[k] === undefined), missingDefender: wantD.filter((k) => defender[k] === undefined) }
}
