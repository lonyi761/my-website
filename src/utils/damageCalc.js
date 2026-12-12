// 逆水寒手遊 傷害／坦度／拆塔／奶量 計算（第三賽年，台服 3.1）
// 公式出自折字為安《79PVP计算器 3.1.3》，已和該表逐格對過答案，並用台服實測（旋風腿有／無武器、周天真實傷害）確認係數適用。
// 只算面板屬性：內功特性、周天、特技等戰鬥中才生效的增益不在內。

const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0)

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
    ['def', '防禦'], ['block', '格擋'], ['critRes', '會心抗性'],
    ['critDef', '會心防禦', 'pct'], ['shield', '氣盾'], ['elemRes', '元素抗性'], ['resist', '流派抵禦'], ['resistPct', '流派抵禦百分比', 'pct'],
    ['dmgRed', '傷害減免', 'pct'], ['skillResist', '技能減免'], ['skillResistPct', '技能減免百分比', 'pct'], ['skillDmgRed', '技能傷害減免', 'pct', 'note'],
    ['jiqiao', '技巧克制'], ['hp', '氣血']
  ]
}

// 額外加成：面板上看不到、戰鬥中才生效的增益（金周天的會心率、日月的增傷…），選填，預設 0
export const EXTRA_FIELDS = [['extraCrit', '額外會心率', 'pct'], ['extraDmg', '額外增傷', 'pct'], ['extraElem', '額外元素增傷', 'pct']]
// 拆塔、奶量才用到的自填欄位（詳細面板上沒有）
export const TOWER_ATK_FIELDS = [['towerKezhi', '建築克制'], ['towerKezhiPct', '建築克制百分比', 'pct']]
export const HEAL_FIELDS = [['atk', '攻擊'], ['healPower', '治療強度'], ['crit', '會心'], ['critDmg', '會心傷害', 'pct'], ['skillFlat', '技能增強'], ['skillPct', '技能增強百分比', 'pct'], ['extraCrit', '額外會心率', 'pct']]
export const EXTRA_KEYS = ['extraCrit', 'extraDmg', 'extraElem', 'healPower', 'towerKezhi', 'towerKezhiPct']
export const TOWER_FIELDS = [
  ['def', '防禦'], ['block', '格擋'], ['critRes', '會心抗性'], ['critDef', '會心防禦', 'pct'], ['shield', '氣盾'], ['elemRes', '元素抗性'],
  ['resist', '建築抵禦'], ['resistPct', '建築抵禦百分比', 'pct'], ['dmgRed', '傷害減免', 'pct'], ['schoolShare', '流派克制對塔生效比例', 'pct']
]
// 防禦塔：格擋、會心抗性取台服 3.1.1 初期箭塔的數字（係數用第二賽年年末）；防禦沒有公開數字先放 0。
// 減傷是 2.x 計算器（風搖箏）的參考值，第三賽年尚未實測。流派克制對塔只生效 40% 出自官方 4.1 更新說明（「由 40% 改為 100%」）。
export const TOWER_TW = { block: 6691, critRes: 6494 }
// 舊版預設的陸服 3.2.4 數字：舊存檔若還是這兩個數字，讀取時換成台服的
export const TOWER_LEGACY = { block: 17670, critRes: 17668 }
const TOWER_BASE = { def: 0, ...TOWER_TW, critDef: 0, shield: 0, elemRes: 0, resist: 0, resistPct: 0, schoolShare: 0.4 }
export const TOWER_PRESETS = [
  { name: '一塔', tower: { ...TOWER_BASE, dmgRed: 0.5 } },
  { name: '二塔', tower: { ...TOWER_BASE, dmgRed: 0.7 } },
  { name: '高地塔', tower: { ...TOWER_BASE, dmgRed: 0.75 } }
]
// 聯賽加成（只用在拆塔）：士氣每級 5%，其餘勾選。各項相加後乘在最後的傷害上（乘區未實測）
export const MORALE_STEP = 0.05
export const LEAGUE_BUFFS = [['pocheng', '破城', 0.12, '12%'], ['zhangu', '戰鼓', 0.16, '16%'], ['shakui', '沙傀挑戰', 0.07, '5%＋2%']]
export const leagueBonus = (lg = {}) => n(lg.morale) * MORALE_STEP + LEAGUE_BUFFS.reduce((sum, [key, , v]) => sum + (lg[key] ? v : 0), 0)

// 內功特性（勾選才算），數值是陸服 3.1.1 的收益分析；覆蓋率不到 100% 的取平均，特效傷害（另外一筆傷害）不計
export const NEIGONG = [
  { key: 'poxiao', name: '破霄摧星', desc: '會心 +1800（覆蓋率 66%，平均 +1188）', apply: (a) => ({ crit: n(a.crit) + 1188 }) },
  { key: 'fengxu', name: '逢虛', desc: '增傷 +2%、攻擊 +1000、元素攻擊 +640', apply: (a) => ({ extraDmg: n(a.extraDmg) + 0.02, atk: n(a.atk) + 1000, elem: n(a.elem) + 640 }) },
  { key: 'jichuan', name: '汲川', desc: '會心 +7%（最多 1000）、入戰會心傷害 +12%（覆蓋率 60%）', apply: (a) => ({ crit: n(a.crit) + Math.min(n(a.crit) * 0.07, 1000), critDmg: n(a.critDmg) + 0.072 }) },
  { key: 'fanling', name: '梵鈴訣', desc: '技能增強百分比 +4%', apply: (a) => ({ skillPct: n(a.skillPct) + 0.04 }) }
]
export const applyNeigong = (a, ng = {}) => NEIGONG.reduce((x, g) => (ng[g.key] ? { ...x, ...g.apply(x) } : x), a)

// 元素弱點（只用在傷害）：元素傷害 ×1.5，未驗證
export const ELEM_WEAK = 1.5

// 奶量：算式結構照 2.2.1 計算器（風搖箏），係數依第三賽年的比例換算，尚未用台服實測驗證
export const HEAL = { atkRate: 0.6, base: 3780, crit: 18500 }

// 範例面板（鐵衣 PVP 坦傷），攻擊方與受擊方是同一個角色。數字照遊戲「詳細面板」：攻擊取範圍的平均，防禦、格擋、會心抗性是整體值
export const SAMPLE = {
  attacker: { atk: 22380, hit: 7813, crit: 10764, critDmg: 1.58, podun: 60, elem: 10197, kezhi: 22764, kezhiPct: 0.129, jiqiao: 2709, ignoreElem: 5448, pofang: 17681, skillFlat: 2150, skillPct: 0 },
  defender: { def: 38162, block: 7452, critRes: 9443, critDef: 0.24, shield: 12165, elemRes: 7278, resist: 19662, resistPct: 0.42, dmgRed: 0.11, skillResist: 1080, skillResistPct: 0.05, skillDmgRed: 0, jiqiao: 2709, hp: 1248426 }
}

// 命中比格擋多出這麼多時命中率剛好 100%，再多就是溢出
export const HIT_FULL_AT = (coef = COEF) => 5 * coef.hit / 138

// 回傳技能倍率 100% 時的傷害與各項中間值
export function calcDamage(attacker, defender, coef = COEF) {
  const a = attacker, d = defender
  const remainDef = Math.max(n(d.def) - n(a.pofang), 0)
  const defReduce = 0.1 + remainDef / (remainDef + coef.def)
  // 氣盾：破盾不到氣盾 1/3 時 1 破盾抵 2 氣盾，之後 1 抵 0.5
  const shield = n(d.shield), podun = n(a.podun)
  const remainShield = Math.max(shield / 3 > podun ? shield - 2 * podun : 0.5 * (shield - podun), 0)
  const remainElemRes = n(d.elemRes) - n(a.ignoreElem)
  const elemReduce = Math.max(remainElemRes / (remainElemRes + coef.elem), 0)
  // 技巧克制：攻方高於守方才算差值
  const jiqiao = n(a.jiqiao) > n(d.jiqiao) ? n(a.jiqiao) - n(d.jiqiao) : 0
  const atkPool = n(a.atk) - n(d.resist) + n(a.kezhi) + n(a.skillFlat) - remainShield - n(d.skillResist) + jiqiao

  // 額外增傷和對方的傷害減免在同一個乘區，直接相抵
  const physical = (coef.skillBase + coef.skillRate * atkPool) * (1 - defReduce) * (1 + n(a.extraDmg) - n(d.dmgRed))
  // 元素弱點的倍數（沒給就是 1）
  const elemMul = n(a.elemMul) > 0 ? n(a.elemMul) : 1
  const elemental = (1 + n(a.extraDmg) - n(d.dmgRed)) * (1 + n(a.extraElem)) * n(a.elem) * coef.skillRate * (1 - elemReduce) * elemMul
  // 聯賽加成（拆塔）乘在最後
  const base = coef.pvp * (physical + elemental) * (1 + n(a.kezhiPct) - n(d.resistPct)) * (1 + n(a.skillPct) - n(d.skillResistPct)) * (1 + n(a.leagueDmg))

  const remainHit = n(a.hit) - n(d.block)
  // 命中遠低於格擋時保底 20%（舊版計算器的下限，第三賽年未另外實測）
  const hitRate = remainHit <= -coef.hit ? 0.2 : Math.min(Math.max((143 * remainHit / (remainHit + coef.hit) + 95) / 100, 0.2), 1)
  const remainCrit = n(a.crit) - n(d.critRes)
  const critRate = Math.min(Math.max(1.15 * remainCrit / (remainCrit + coef.crit) + n(a.extraCrit), 0.05), 1)
  // 會心傷害照面板填（例如 158%）：扣掉 100% 再減對方會心防禦，保底 150%
  const rawCritBonus = n(a.critDmg) - 1 - n(d.critDef)
  const critBonus = Math.max(rawCritBonus, 0.5)
  // 被格擋的那幾下傷害減半且不會心
  const expected = base * hitRate * (1 + critBonus * critRate) + 0.5 * base * (1 - hitRate)

  return {
    expected, base, critHit: base * (1 + critBonus), blocked: base * 0.5,
    shareBlocked: expected > 0 ? 0.5 * base * (1 - hitRate) / expected : 0,
    shareCrit: expected > 0 ? base * hitRate * critRate * (1 + critBonus) / expected : 0,
    hitRate, critRate, critBonus, critFloored: rawCritBonus < 0.5, hitOverflow: Math.max(remainHit - HIT_FULL_AT(coef), 0),
    remainDef, defReduce, remainShield, elemReduce, atkPool,
    elemShare: physical + elemental > 0 ? elemental / (physical + elemental) : 0,
    hitsToKill: n(d.hp) > 0 && expected > 0 ? n(d.hp) / expected : null
  }
}

// 期望治療量（技能倍率 100%）
export function calcHeal(a, coef = HEAL) {
  const base = ((n(a.atk) + n(a.skillFlat)) * coef.atkRate + n(a.healPower) + coef.base) * (1 + n(a.skillPct))
  const critRate = Math.min(Math.max(n(a.crit) / (n(a.crit) + coef.crit) + n(a.extraCrit), 0), 1)
  const critBonus = Math.max(n(a.critDmg) - 1, 0) / 2
  return { expected: base * (1 + critBonus * critRate), base, critHit: base * (1 + critBonus), critRate, critBonus }
}

// ---- 四個主軸共用：傷害 damage／坦度 tank／拆塔 tower／奶量 heal ----
// build：{ attacker, defender, extra, neigong, foeSame, foe: { attacker, defender, extra }, tower, league, elemWeak }
// 回傳這個主軸「誰打誰」：A 是出手的一方，D 是挨打的一方
export function parts(mode, b) {
  const raw = { ...b.attacker, ...b.extra }
  if (mode === 'heal') return { A: raw, D: b.defender }
  const mine = applyNeigong(raw, b.neigong)
  const foeAtk = b.foeSame ? mine : { ...b.foe.attacker, ...b.foe.extra }
  const foeDef = b.foeSame ? b.defender : b.foe.defender
  if (mode === 'tank') return { A: foeAtk, D: b.defender }
  if (mode === 'tower') return { A: { ...mine, leagueDmg: leagueBonus(b.league) }, D: b.tower }
  return { A: b.elemWeak ? { ...mine, elemMul: ELEM_WEAK } : mine, D: foeDef }
}
export function evaluate(mode, { A, D }) {
  if (mode === 'heal') return calcHeal(A)
  if (mode !== 'tower') return calcDamage(A, D)
  const share = n(D.schoolShare)
  return calcDamage({ ...A, kezhi: n(A.towerKezhi) + n(A.kezhi) * share, kezhiPct: n(A.towerKezhiPct) + n(A.kezhiPct) * share }, D)
}
// 拿來比大小的分數：坦度看「撐得住幾下」，其餘看期望值
export function score(mode, p) {
  const r = evaluate(mode, p)
  if (mode !== 'tank') return r.expected
  return r.expected > 0 ? (n(p.D.hp) || 1) / r.expected : 0
}

// 「加一點」的量。攻擊類用一條內功詞條的量（破防、元素攻擊取自台服 +25 內功，其餘暫用陸服計算器的數字）；
// 五維換算是第三賽年的：力量或氣海 1 點 = 4.65 攻擊 + 2 破防，身法 1 點 = 0.83 命中 + 1.6 會心。
// 防禦類沒有台服詞條的數字，先一律用 500 點。
const A = (label, add, text) => ({ on: 'A', label, add, text })
const D = (label, add, text) => ({ on: 'D', label, add, text })
const ATK_GAINS = [
  A('攻擊', { atk: 564 }), A('破防', { pofang: 991 }), A('元素攻擊', { elem: 302 }), A('忽視元素抗性', { ignoreElem: 503 }), A('流派克制', { kezhi: 403 }),
  A('破盾', { podun: 438 }), A('會心', { crit: 287 }), A('命中', { hit: 242 }), A('技巧克制', { jiqiao: 100 }), A('技能增強', { skillFlat: 100 }),
  A('會心傷害', { critDmg: 0.01 }, '+1%'), A('流派克制百分比', { kezhiPct: 0.01 }, '+1%'), A('技能增強百分比', { skillPct: 0.01 }, '+1%'),
  A('力量／氣海', { atk: 465, pofang: 200 }, '+100 點'), A('身法', { hit: 83, crit: 160 }, '+100 點')
]
export const GAINS = {
  damage: ATK_GAINS,
  tower: [...ATK_GAINS, A('建築克制', { towerKezhi: 403 }), A('建築克制百分比', { towerKezhiPct: 0.01 }, '+1%')],
  tank: [
    D('防禦', { def: 500 }), D('格擋', { block: 500 }), D('會心抗性', { critRes: 500 }), D('氣盾', { shield: 500 }), D('元素抗性', { elemRes: 500 }),
    D('流派抵禦', { resist: 500 }), D('技能減免', { skillResist: 500 }), D('技巧克制', { jiqiao: 500 }), D('氣血', { hp: 10000 }),
    D('會心防禦', { critDef: 0.01 }, '+1%'), D('流派抵禦百分比', { resistPct: 0.01 }, '+1%'), D('傷害減免', { dmgRed: 0.01 }, '+1%'), D('技能減免百分比', { skillResistPct: 0.01 }, '+1%')
  ],
  heal: [
    A('攻擊', { atk: 564 }), A('治療強度', { healPower: 300 }), A('會心', { crit: 287 }), A('技能增強', { skillFlat: 100 }),
    A('會心傷害', { critDmg: 0.01 }, '+1%'), A('技能增強百分比', { skillPct: 0.01 }, '+1%')
  ]
}

// 每一項各加一點之後，分數提升多少（由高到低）
export function ranking(mode, p) {
  const before = score(mode, p)
  return GAINS[mode].map((item) => {
    const q = { A: { ...p.A }, D: { ...p.D } }
    for (const [key, delta] of Object.entries(item.add)) q[item.on][key] = n(q[item.on][key]) + delta
    const text = item.text || '+' + Object.values(item.add)[0].toLocaleString('en-US')
    return { label: item.label, text, gain: before > 0 ? score(mode, q) / before - 1 : 0 }
  }).sort((x, y) => y.gain - x.gain)
}

const FLOWS = [
  { name: '元素流', stats: ['元素攻擊', '忽視元素抗性'] },
  { name: '攻破流', stats: ['攻擊', '破防'] },
  { name: '攻克流', stats: ['攻擊', '流派克制'] }
]
// 依排行判斷建議流派（只用在傷害）
export function flows(rows) {
  const g = Object.fromEntries(rows.map((x) => [x.label, x.gain]))
  return FLOWS.map((f) => ({ ...f, score: f.stats.reduce((sum, k) => sum + (g[k] || 0), 0) })).sort((x, y) => y.score - x.score)
}
