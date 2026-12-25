// 排表即時多人編輯：把排表拆成一個個「單位」，只傳送有變動的單位
//   order            團隊順序（團隊 id 陣列）
//   t|團隊id          團隊設定（名稱、顏色、備註…與小隊順序）
//   q|團隊id|小隊id    小隊設定（名稱、職能、備註與席位數）
//   s|團隊id|小隊id|序 席位（成員 id、職能、技能、模板設定）
//   sub / abs        候補、不出席（成員 id 陣列）
//   note             排表頂部備註
//   notesize         頂部備註字體大小（預設大小時不放進 map）
// 不同人改到不同席位時兩邊都會保留；同一個單位以最後送出的為準。
// 單位內容一律存成「鍵排序過的 JSON 字串」，各裝置物件欄位順序不同也不會被當成變動。

export const DEFAULT_NOTE_SIZE = 15

const SEP = '|'
export const unitKey = (...parts) => parts.map(String).join(SEP)

// 鍵排序的 JSON，undefined 欄位略過（與 JSON.stringify 相同）
export const stableStringify = (value) => {
  if (value === undefined) return undefined
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return '[' + value.map(v => stableStringify(v) ?? 'null').join(',') + ']'
  const keys = Object.keys(value).filter(k => value[k] !== undefined && typeof value[k] !== 'function').sort()
  return '{' + keys.map(k => JSON.stringify(k) + ':' + stableStringify(value[k])).join(',') + '}'
}

const omit = (obj, keys) => {
  const out = {}
  Object.keys(obj || {}).forEach(k => { if (!keys.includes(k)) out[k] = obj[k] })
  return out
}

export const memberIdOf = (m) => (m && m.id != null ? m.id : null)

// 排表 → { 單位鍵: JSON 字串 }
export const flattenBoard = ({ teams, bench, note, noteSize }) => {
  const map = {}
  const put = (key, value) => { map[key] = stableStringify(value) }
  const teamList = Array.isArray(teams) ? teams : []
  put('order', teamList.map(t => t.id))
  teamList.forEach(team => {
    const squads = Array.isArray(team.squads) ? team.squads : []
    put(unitKey('t', team.id), { ...omit(team, ['squads']), squads: squads.map(q => q.id) })
    squads.forEach(squad => {
      const slots = Array.isArray(squad.slots) ? squad.slots : []
      put(unitKey('q', team.id, squad.id), { ...omit(squad, ['slots']), n: slots.length })
      slots.forEach((slot, i) => {
        put(unitKey('s', team.id, squad.id, i), { ...omit(slot, ['assignedMember']), m: memberIdOf(slot?.assignedMember) })
      })
    })
  })
  put('sub', (bench?.substitutes || []).map(memberIdOf))
  put('abs', (bench?.absentees || []).map(memberIdOf))
  put('note', note || '')
  if (noteSize && noteSize !== DEFAULT_NOTE_SIZE) put('notesize', noteSize)
  return map
}

// 兩份 map 的差異 → { set: { 鍵: 值 }, del: [鍵] }；沒有差異回傳 null
export const diffMaps = (prev, next) => {
  const set = {}
  const del = []
  Object.keys(next).forEach(k => { if (prev[k] !== next[k]) set[k] = JSON.parse(next[k]) })
  Object.keys(prev).forEach(k => { if (!(k in next)) del.push(k) })
  return Object.keys(set).length === 0 && del.length === 0 ? null : { set, del }
}

export const applyPatch = (map, patch) => {
  const out = { ...map }
  if (!patch) return out
  Object.entries(patch.set || {}).forEach(([k, v]) => { out[k] = stableStringify(v) })
  ;(patch.del || []).forEach(k => { delete out[k] })
  return out
}

// 整份 map 當作 patch（加入者第一次同步用）
export const fullPatch = (map) => diffMaps({}, map) || { set: {}, del: [] }

// patch 用到的成員 id（傳送時附上成員資料，對方沒有這位成員時才顯示得出來）
export const memberIdsInPatch = (patch) => {
  const ids = new Set()
  Object.entries(patch?.set || {}).forEach(([k, v]) => {
    if (k.startsWith('s' + SEP) && v?.m != null) ids.add(v.m)
    if ((k === 'sub' || k === 'abs') && Array.isArray(v)) v.forEach(id => id != null && ids.add(id))
  })
  return [...ids]
}

const blankSlot = (id) => ({
  id,
  roles: [],
  jueji: '', qunxia: '', zhuangbei: '',
  templateConfig: { schools: [], roles: [], jueji: '', qunxia: '', zhuangbei: '', desc: '' }
})

// map → 全新的排表物件（保存到資料庫、或對照目前畫面用）
export const materializeBoard = (map, resolveMember) => {
  const get = (key) => (map[key] != null ? JSON.parse(map[key]) : null)
  const teams = (get('order') || []).map(tid => {
    const { squads: squadIds = [], ...teamRest } = get(unitKey('t', tid)) || { id: tid, name: '' }
    return {
      ...teamRest,
      id: tid,
      squads: squadIds.map(qid => {
        const { n = 0, ...squadRest } = get(unitKey('q', tid, qid)) || { id: qid, name: '' }
        return {
          ...squadRest,
          id: qid,
          slots: Array.from({ length: n }, (_, i) => {
            const unit = get(unitKey('s', tid, qid, i))
            if (!unit) return { ...blankSlot(`${tid}-${qid}-${i}`), assignedMember: null }
            const { m = null, ...slotRest } = unit
            return { ...slotRest, assignedMember: m != null ? resolveMember(m) : null }
          })
        }
      })
    }
  })
  const members = (ids) => (Array.isArray(ids) ? ids : []).filter(id => id != null).map(resolveMember).filter(Boolean)
  return {
    teams,
    bench: { substitutes: members(get('sub')), absentees: members(get('abs')) },
    note: get('note') || '',
    noteSize: get('notesize') || DEFAULT_NOTE_SIZE
  }
}

const sameList = (a, b) => Array.isArray(a) && a.length === b.length && a.every((x, i) => x === b[i])

// 讓物件欄位與 source 相同（只改有差異的欄位，畫面上開著的視窗、拖拽中的物件都還能用）
const syncFields = (target, source, keep) => {
  Object.keys(target).forEach(k => { if (!keep.includes(k) && !(k in source)) delete target[k] })
  Object.entries(source).forEach(([k, v]) => {
    if (keep.includes(k)) return
    if (stableStringify(target[k]) !== stableStringify(v)) target[k] = v
  })
}

// 把目前畫面上的排表調整成 map 的內容；盡量沿用原本的團隊／小隊／席位物件。
// 回傳新的團隊陣列與席位區（與原本相同時回傳原本的陣列）
export const reconcileBoard = ({ teams, bench }, map, resolveMember) => {
  const fresh = materializeBoard(map, resolveMember)
  const teamById = new Map((teams || []).map(t => [t.id, t]))

  const nextTeams = fresh.teams.map(ft => {
    const team = teamById.get(ft.id)
    if (!team) return ft
    syncFields(team, ft, ['squads'])
    const squadById = new Map((team.squads || []).map(q => [q.id, q]))
    const nextSquads = ft.squads.map(fq => {
      const squad = squadById.get(fq.id)
      if (!squad) return fq
      syncFields(squad, fq, ['slots'])
      const nextSlots = fq.slots.map((fs, i) => {
        const slot = squad.slots?.[i]
        if (!slot) return fs
        syncFields(slot, fs, ['assignedMember'])
        if (memberIdOf(slot.assignedMember) !== memberIdOf(fs.assignedMember)) slot.assignedMember = fs.assignedMember
        return slot
      })
      if (!sameList(squad.slots, nextSlots)) squad.slots = nextSlots
      return squad
    })
    if (!sameList(team.squads, nextSquads)) team.squads = nextSquads
    return team
  })

  const zone = (current, next) => {
    const cur = Array.isArray(current) ? current : []
    return sameList(cur.map(memberIdOf), next.map(memberIdOf)) ? cur : next
  }
  return {
    teams: sameList(teams, nextTeams) ? teams : nextTeams,
    substitutes: zone(bench?.substitutes, fresh.bench.substitutes),
    absentees: zone(bench?.absentees, fresh.bench.absentees),
    note: fresh.note,
    noteSize: fresh.noteSize
  }
}

// 舊資料若有重複的團隊／小隊 id，同步時會對不上；以固定規則改名（每台裝置結果相同）
export const dedupeBoardIds = (teams) => {
  let changed = false
  const seenTeams = new Set()
  ;(teams || []).forEach((team, tIdx) => {
    if (seenTeams.has(team.id)) { team.id = `${team.id}-${tIdx}`; changed = true }
    seenTeams.add(team.id)
    const seenSquads = new Set()
    ;(team.squads || []).forEach((squad, sIdx) => {
      if (seenSquads.has(squad.id)) { squad.id = `${squad.id}-${sIdx}`; changed = true }
      seenSquads.add(squad.id)
    })
  })
  return changed
}
