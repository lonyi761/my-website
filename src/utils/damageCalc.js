// 逆水寒手遊 PVP 傷害計算（第三賽年，台服 3.1）
// 公式出自折字為安《79PVP计算器 3.1.3》，已和該表逐格對過答案，並用台服實測（旋風腿有／無武器、周天真實傷害）確認係數適用。
// 只算面板屬性：內功特性、周天、特技等戰鬥中才生效的增益不在內。

export const COEF = { def: 62648, elem: 15650, hit: 35232, crit: 8988, pvp: 0.6, skillBase: 3780, skillRate: 1 }

// 欄位定義：輸入框、存檔、匯入匯出都由這份清單產生。順序照遊戲「詳細面板」由上到下。
// 第三個值 pct = 以小數儲存、畫面顯示成 %；note = 只顯示不計算
export const FIELDS = {
  attacker: [
    ['atk', '攻擊'], ['hit', '命中'], ['crit', '會心'], ['critDmg', '會心傷害', 'pct'], ['podun', '破盾'], ['elem', '元素攻擊'],
    ['kezhi', '流派克制'], ['kezhiPct', '流派克制百分比', 'pct'], ['jiqiao', '技巧克制'], ['ignoreElem', '忽視元素抗性'], ['pofang', '破防'],
    ['skillFlat', '技能增強'], ['skillPct', '技能增強百分比', 'pct']
  ],
  defender: [
    ['defWai', '外功防禦'], ['defNei', '內功防禦'], ['blockWai', '外功格擋'], ['blockNei', '內功格擋'], ['critResWai', '抗外會心'], ['critResNei', '抗內會心'],
    ['critDef', '會心防禦', 'pct'], ['shield', '氣盾'], ['elemRes', '元素抗性'], ['resist', '流派抵禦'], ['resistPct', '流派抵禦百分比', 'pct'],
    ['dmgRed', '傷害減免', 'pct'], ['skillResist', '技能減免'], ['skillResistPct', '技能減免百分比', 'pct'], ['skillDmgRed', '技能傷害減免', 'pct', 'note'],
    ['jiqiao', '技巧克制'], ['hp', '氣血']
  ]
}

// 範例面板（鐵衣 PVP 坦傷），攻擊方與受擊方是同一個角色
export const SAMPLE = {
  attacker: { type: 'wai', atk: 22380, hit: 7744, crit: 11764, critDmg: 1.58, podun: 60, elem: 10280, kezhi: 20764, kezhiPct: 0.129, jiqiao: 2709, ignoreElem: 5472, pofang: 17600, skillFlat: 2150, skillPct: 0 },
  defender: { defWai: 38942, defNei: 39868, blockWai: 7517, blockNei: 7454, critResWai: 10394, critResNei: 9815, critDef: 0.26, shield: 12165, elemRes: 7176, resist: 19662, resistPct: 0.42, dmgRed: 0.11, skillResist: 0, skillResistPct: 0.05, skillDmgRed: 0, jiqiao: 2709, hp: 1253196 }
}

const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0)

// 回傳技能倍率 100% 時的傷害與各項中間值
export function calcDamage(attacker, defender, coef = COEF) {
  const a = attacker, d = defender
  // 防禦、格擋、會心抗性分外功／內功，依攻擊方是外功還是內功職業取用
  const suffix = a.type === 'nei' ? 'Nei' : 'Wai'
  const pick = (key) => n(d[key + suffix])
  const remainDef = Math.max(pick('def') - n(a.pofang), 0)
  const defReduce = 0.1 + remainDef / (remainDef + coef.def)
  // 氣盾：破盾不到氣盾 1/3 時 1 破盾抵 2 氣盾，之後 1 抵 0.5
  const shield = n(d.shield), podun = n(a.podun)
  const remainShield = Math.max(shield / 3 > podun ? shield - 2 * podun : 0.5 * (shield - podun), 0)
  const remainElemRes = n(d.elemRes) - n(a.ignoreElem)
  const elemReduce = Math.max(remainElemRes / (remainElemRes + coef.elem), 0)
  // 技巧克制：攻方高於守方才算差值
  const jiqiao = n(a.jiqiao) > n(d.jiqiao) ? n(a.jiqiao) - n(d.jiqiao) : 0
  const atkPool = n(a.atk) - n(d.resist) + n(a.kezhi) + n(a.skillFlat) - remainShield - n(d.skillResist) + jiqiao

  const physical = (coef.skillBase + coef.skillRate * atkPool) * (1 - defReduce) * (1 - n(d.dmgRed))
  const elemental = (1 - n(d.dmgRed)) * n(a.elem) * coef.skillRate * (1 - elemReduce)
  const base = coef.pvp * (physical + elemental) * (1 + n(a.kezhiPct) - n(d.resistPct)) * (1 + n(a.skillPct) - n(d.skillResistPct))

  const remainHit = n(a.hit) - pick('block')
  const hitRate = Math.min((143 * remainHit / (remainHit + coef.hit) + 95) / 100, 1)
  const remainCrit = n(a.crit) - pick('critRes')
  const critRate = Math.min(Math.max(1.15 * remainCrit / (remainCrit + coef.crit), 0.05), 1)
  // 會心傷害照面板填（例如 158%）：扣掉 100% 再減對方會心防禦，保底 150%
  const rawCritBonus = n(a.critDmg) - 1 - n(d.critDef)
  const critBonus = Math.max(rawCritBonus, 0.5)
  // 被格擋的那幾下傷害減半且不會心
  const expected = base * hitRate * (1 + critBonus * critRate) + 0.5 * base * (1 - hitRate)

  return {
    expected, base, critHit: base * (1 + critBonus),
    hitRate, critRate, critBonus, critFloored: rawCritBonus < 0.5,
    remainDef, defReduce, remainShield, elemReduce, atkPool,
    elemShare: physical + elemental > 0 ? elemental / (physical + elemental) : 0,
    hitsToKill: n(d.hp) > 0 && expected > 0 ? n(d.hp) / expected : null
  }
}

// 某個攻擊方屬性增加 delta 後，期望傷害提升的比例
export function gain(attacker, defender, key, delta) {
  const before = calcDamage(attacker, defender).expected
  const after = calcDamage({ ...attacker, [key]: n(attacker[key]) + delta }, defender).expected
  return before > 0 ? after / before - 1 : 0
}

// 一條內功詞條大約給多少屬性：比較「哪個屬性比較值得堆」時，各屬性都加一條的量才公平。
// 破防、元素攻擊取自台服 +25 內功；其餘暫用陸服計算器的數字，之後有台服樣本再校正。
export const GAIN_UNITS = { atk: 564, pofang: 991, elem: 302, ignoreElem: 503, kezhi: 403, podun: 438, crit: 287, hit: 242 }
export const GAIN_LABELS = { atk: '攻擊', pofang: '破防', elem: '元素攻擊', ignoreElem: '忽視元素抗性', kezhi: '流派克制', podun: '破盾', crit: '會心', hit: '命中' }

const FLOWS = [
  { name: '元素流', stats: ['elem', 'ignoreElem'] },
  { name: '攻破流', stats: ['atk', 'pofang'] },
  { name: '攻克流', stats: ['atk', 'kezhi'] }
]

// 各屬性加一條詞條後誰提升最多，並判斷建議流派
export function recommend(attacker, defender) {
  const g = Object.fromEntries(Object.keys(GAIN_UNITS).map((k) => [k, gain(attacker, defender, k, GAIN_UNITS[k])]))
  const ranking = Object.keys(g).map((key) => ({ key, label: GAIN_LABELS[key], unit: GAIN_UNITS[key], gain: g[key] })).sort((x, y) => y.gain - x.gain)
  const flows = FLOWS.map((f) => ({ ...f, score: f.stats.reduce((sum, k) => sum + g[k], 0) })).sort((x, y) => y.score - x.score)
  return { ranking, flows }
}
