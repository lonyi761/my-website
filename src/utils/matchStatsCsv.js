// 解析遊戲匯出的戰績 CSV（逆水寒 → 幫戰／聯賽結束後下載）
// 檔名：20261030_221115_我方幫會_對方幫會.csv
// 內容：兩個區塊以空行分隔，每塊第一行是「幫會名, 人數」，第二行是欄位名稱，之後每行一位玩家

// 欄位名稱 → 存進資料庫的鍵（同時接受簡體）
// 2026-12 遊戲改版後，部分欄名變成「擊敗/清泉」這種斜線格式、數值也變成「25/1」，
// 並可能在中間插入新欄位；所以比對時只看斜線前的部分，並依欄名（不是位置）讀取。
const COLUMN_ALIASES = {
  name: ['玩家名字', '玩家', '名字'],
  job: ['職業', '职业'],
  kills: ['擊敗', '击败', '擊殺', '击杀'],
  assists: ['助攻'],
  res: ['資源', '资源', '戰備資源', '战备资源'],
  pvp: ['對玩家傷害', '对玩家伤害'],
  bld: ['對建築傷害', '对建筑伤害'],
  heal: ['治療值', '治疗值', '治療', '治疗'],
  tank: ['承受傷害', '承受伤害', '承傷', '承伤'],
  heavy: ['重傷', '重伤'],
  feather: ['化羽', '復活', '复活'], // 舊版「化羽/清泉」、新版「復活/清泉」
  bone: ['焚骨', '青燈焚骨', '青灯焚骨']
}
const normHeader = (h) => String(h || '').split('/')[0].replace(/\s+/g, '')
const HEADER_TO_KEY = {}
Object.entries(COLUMN_ALIASES).forEach(([key, names]) => names.forEach(n => { HEADER_TO_KEY[normHeader(n)] = key }))

// 數值：去掉千分位逗號；「25/1」這種斜線格式拆成主值與後段
const parseNum = (v) => {
  const n = parseFloat(String(v ?? '').replace(/,/g, ''))
  return Number.isFinite(n) ? n : 0
}
const splitSlash = (v) => {
  const s = String(v ?? '').trim()
  if (!s.includes('/')) return null
  const [a, b] = s.split('/')
  return [parseNum(a), parseNum(b)]
}

// 數值欄位，順序即頁面顯示順序
export const STAT_FIELDS = [
  { key: 'kills', label: '擊敗' },
  // 2026-12 改版後的「擊敗/清泉」：把對手打出清泉的次數，原本算在擊敗裡，現在分開記
  { key: 'qq', label: '清泉(殺)' },
  { key: 'assists', label: '助攻' },
  { key: 'pvp', label: '對玩家傷害' },
  { key: 'bld', label: '對建築傷害' },
  { key: 'heal', label: '治療值' },
  { key: 'tank', label: '承受傷害' },
  { key: 'heavy', label: '重傷', lowerIsBetter: true },
  { key: 'feather', label: '復活/清泉' },
  { key: 'bone', label: '焚骨' },
  { key: 'res', label: '資源' }
]

// 一行 CSV → 欄位陣列（處理雙引號與 "" 跳脫）
const splitCsvLine = (line) => {
  const cells = []
  let cur = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++ }
      else if (ch === '"') quoted = false
      else cur += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',') { cells.push(cur); cur = '' }
    else cur += ch
  }
  cells.push(cur)
  return cells.map(c => c.trim())
}

// 檔名開頭的日期時間 → Date（以使用者電腦的時區解讀）
const parsePlayedAt = (fileName) => {
  const m = /^(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})/.exec(fileName || '')
  if (!m) return null
  const [, y, mo, d, h, mi, s] = m.map(Number)
  const date = new Date(y, mo - 1, d, h, mi, s)
  return isNaN(date) ? null : date
}

const parseBlock = (lines) => {
  const [title, header, ...rows] = lines.map(splitCsvLine)
  const keys = []
  header.forEach((h) => {
    const key = HEADER_TO_KEY[normHeader(h)]
    // 同一個鍵只取第一次出現的欄位
    keys.push(key && !keys.includes(key) ? key : null)
  })
  if (!keys.includes('name')) throw new Error('找不到「玩家名字」欄位，請確認是遊戲匯出的戰績 CSV。')
  const unknownHeaders = header.filter((h, i) => h && !keys[i])
  const players = rows.map(cells => {
    const p = { name: '', job: '' }
    STAT_FIELDS.forEach(f => { p[f.key] = 0 })
    const extra = {}
    header.forEach((h, i) => {
      const key = keys[i]
      const cell = cells[i] ?? ''
      if (key === 'name' || key === 'job') { p[key] = cell; return }
      if (key === 'kills') {
        // 新版「擊敗/清泉」：25/1 = 擊敗 25 次、把對手打出清泉 1 次（和遊戲內一樣分開記）
        const parts = splitSlash(cell)
        if (parts) { p.kills = parts[0]; p.qq = parts[1] } else p.kills = parseNum(cell)
        return
      }
      if (key) { p[key] = parseNum(cell); return }
      // 認不得的欄位（之後改版新增的）原樣保留，避免資料遺失
      if (h && cell !== '') extra[h] = cell
    })
    if (Object.keys(extra).length) p.extra = extra
    return p
  }).filter(p => p.name)
  return { name: title[0] || '', declaredCount: Number(title[1]) || players.length, players, unknownHeaders }
}

export const parseMatchCsv = (text, fileName = '') => {
  const lines = String(text).replace(/^﻿/, '').split(/\r?\n/)
  const blocks = []
  let cur = []
  for (const line of lines) {
    if (line.trim()) cur.push(line)
    else if (cur.length) { blocks.push(cur); cur = [] }
  }
  if (cur.length) blocks.push(cur)

  const sides = blocks.filter(b => b.length >= 2).map(parseBlock)
  if (sides.length !== 2) throw new Error(`應該有我方與對方兩個區塊，這個檔案讀到 ${sides.length} 個。`)
  return { fileName, playedAt: parsePlayedAt(fileName), sides, rawText: String(text).replace(/^﻿/, '') }
}

// 這場是否像是在 2026-12 修正前上傳、讀不到擊敗／化羽／資源（兩邊全部是 0）
export const looksMisparsed = (record) => {
  const all = [...(record?.my_players || []), ...(record?.opp_players || [])]
  if (!all.length) return false
  return all.every(p => !Number(p.kills) && !Number(p.res) && !Number(p.feather))
}

// 數字縮寫：12,345 → 1.2萬；72,684,145 → 7,268萬；123,456,789 → 1.23億
export const formatStat = (n) => {
  const v = Number(n) || 0
  if (Math.abs(v) >= 1e8) return (v / 1e8).toFixed(2) + '億'
  if (Math.abs(v) >= 1e6) return Math.round(v / 1e4).toLocaleString() + '萬'
  if (Math.abs(v) >= 1e4) return (v / 1e4).toFixed(1) + '萬'
  return v.toLocaleString()
}
