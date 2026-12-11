// 傷害計算的本機儲存：面板只存在這台電腦的瀏覽器（不需登入）
import { FIELDS, SAMPLE } from './damageCalc'

const STORAGE_KEY = 'damage_calc_v1'
export const DAMAGE_CALC_STORAGE_KEY = STORAGE_KEY
const MAX_BUILDS = 50

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
const num = (v) => {
  const x = Number(v)
  return Number.isFinite(x) ? Math.min(Math.max(x, 0), 1e9) : 0
}
// 舊版把防禦、格擋、會心抗性分成外功／內功兩格；現在只用整體值（兩者平均，也就是詳細面板上的數字）
const LEGACY_SPLIT = { def: ['defWai', 'defNei'], block: ['blockWai', 'blockNei'], critRes: ['critResWai', 'critResNei'] }
const valueOf = (raw, key) => {
  if (raw?.[key] !== undefined || !LEGACY_SPLIT[key]) return raw?.[key]
  const [x, y] = LEGACY_SPLIT[key].map((k) => num(raw?.[k]))
  return x && y ? Math.round((x + y) / 2) : x || y
}
const cleanSide = (side, raw) => Object.fromEntries(FIELDS[side].map(([key]) => [key, num(valueOf(raw, key))]))

export const newBuild = (name = '未命名面板', source = SAMPLE) => {
  const now = new Date().toISOString()
  return {
    id: uid(), name, created_at: now, updated_at: now,
    attacker: cleanSide('attacker', source.attacker),
    defender: cleanSide('defender', source.defender)
  }
}

// 讀取或匯入時檢查格式，認不得的欄位丟掉、缺的補 0
export const sanitizeBuild = (raw) => {
  if (!raw || typeof raw !== 'object' || typeof raw.attacker !== 'object' || typeof raw.defender !== 'object' || !raw.attacker || !raw.defender) return null
  const now = new Date().toISOString()
  return {
    id: String(raw.id || uid()).slice(0, 30),
    name: String(raw.name || '未命名面板').slice(0, 30),
    created_at: raw.created_at || now,
    updated_at: raw.updated_at || now,
    attacker: cleanSide('attacker', raw.attacker),
    defender: cleanSide('defender', raw.defender)
  }
}

export const loadDamageCalc = () => {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')
    if (data && Array.isArray(data.builds)) {
      const builds = data.builds.slice(0, MAX_BUILDS).map(sanitizeBuild).filter(Boolean)
      if (builds.length) return { builds, activeId: String(data.activeId || '') }
    }
  } catch { /* 資料壞掉時從範例開始 */ }
  const first = newBuild('範例面板（鐵衣）')
  return { builds: [first], activeId: first.id }
}

export const saveDamageCalc = (data) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
    return ''
  } catch {
    return '儲存失敗：瀏覽器空間不足或不允許儲存，這次的修改關掉頁面後會消失。'
  }
}

export const MAX_DAMAGE_BUILDS = MAX_BUILDS
export const newBuildId = uid
