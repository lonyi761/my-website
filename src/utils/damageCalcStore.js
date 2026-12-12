// 傷害計算（傷害／坦度／拆塔／奶量）的本機儲存：面板只存在這台電腦的瀏覽器（不需登入）
import { FIELDS, SAMPLE, EXTRA_KEYS, TOWER_FIELDS, TOWER_PRESETS, TOWER_TW, TOWER_LEGACY, LEAGUE_BUFFS, NEIGONG } from './damageCalc'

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
const cleanKeys = (keys, raw, fallback = {}) => Object.fromEntries(keys.map((key) => [key, num(raw?.[key] ?? fallback[key])]))
const TOWER_KEYS = TOWER_FIELDS.map((f) => f[0])
const FOE_EXTRA = ['extraCrit', 'extraDmg', 'extraElem']
const flags = (keys, raw) => Object.fromEntries(keys.map((key) => [key, raw?.[key] === true]))
// 防禦塔：格擋、會心抗性還是舊版預設的數字（17670／17668）就換成台服的，自己改過的不動
const cleanTower = (raw) => {
  const tower = cleanKeys(TOWER_KEYS, raw, TOWER_PRESETS[0].tower)
  for (const key of Object.keys(TOWER_LEGACY)) if (tower[key] === TOWER_LEGACY[key]) tower[key] = TOWER_TW[key]
  return tower
}

// 一個面板 = 一個角色：attacker／defender 是自己的攻擊欄與防禦欄，extra 是自填的額外加成，
// foe 是對手（foeSame 為 true 時當成和自己一樣），tower 是防禦塔；
// neigong 是勾選的內功特性，league 是拆塔的聯賽加成，elemWeak 是傷害分頁的元素弱點
const shape = (raw, base) => {
  const attacker = cleanSide('attacker', raw.attacker), defender = cleanSide('defender', raw.defender)
  const foe = raw.foe && typeof raw.foe === 'object' ? raw.foe : {}
  return {
    ...base, attacker, defender,
    extra: cleanKeys(EXTRA_KEYS, raw.extra),
    foeSame: raw.foe ? raw.foeSame !== false : true,
    foe: {
      attacker: cleanSide('attacker', foe.attacker || attacker),
      defender: cleanSide('defender', foe.defender || defender),
      extra: cleanKeys(FOE_EXTRA, foe.extra)
    },
    tower: cleanTower(raw.tower),
    neigong: flags(NEIGONG.map((g) => g.key), raw.neigong),
    league: { morale: Math.min(Math.round(num(raw.league?.morale)), 100), ...flags(LEAGUE_BUFFS.map((x) => x[0]), raw.league) },
    elemWeak: raw.elemWeak === true
  }
}

export const newBuild = (name = '未命名面板', source = SAMPLE) => {
  const now = new Date().toISOString()
  return shape(source, { id: uid(), name, created_at: now, updated_at: now })
}

// 讀取或匯入時檢查格式，認不得的欄位丟掉、缺的補預設值（舊版只有攻擊方／受擊方的資料也能讀）
export const sanitizeBuild = (raw) => {
  if (!raw || typeof raw !== 'object' || typeof raw.attacker !== 'object' || typeof raw.defender !== 'object' || !raw.attacker || !raw.defender) return null
  const now = new Date().toISOString()
  return shape(raw, {
    id: String(raw.id || uid()).slice(0, 30),
    name: String(raw.name || '未命名面板').slice(0, 30),
    created_at: raw.created_at || now,
    updated_at: raw.updated_at || now
  })
}

export const MODES = ['damage', 'tank', 'tower', 'heal']
export const loadDamageCalc = () => {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')
    if (data && Array.isArray(data.builds)) {
      const builds = data.builds.slice(0, MAX_BUILDS).map(sanitizeBuild).filter(Boolean)
      if (builds.length) return { builds, activeId: String(data.activeId || ''), mode: MODES.includes(data.mode) ? data.mode : 'damage' }
    }
  } catch { /* 資料壞掉時從範例開始 */ }
  const first = newBuild('範例面板（鐵衣）')
  return { builds: [first], activeId: first.id, mode: 'damage' }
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
