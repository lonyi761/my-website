// 戰備的職能／技能選項：同一個名稱可能同時有「本幫會」與「跨幫會共用」(guild_id 為空) 兩份。
// 以本幫會那份為準（停用、刪除才會生效），本幫會沒有時才用共用那份。
import { uniqueList } from './uniqueList'

/**
 * @param {object[]} rows 已依 sort_order 排序的資料列
 * @param {(row: object) => string} keyOf 同一選項的判斷鍵（例如 type + name）
 * @param {(row: object) => string} nameOf 選項顯示名稱
 * @returns {string[]} 啟用中的選項名稱（不重複，維持排序）
 */
export const enabledPrepNames = (rows, keyOf, nameOf) => {
  const chosen = new Map()
  for (const r of rows || []) {
    const key = keyOf(r)
    const prev = chosen.get(key)
    // 先到先得；但本幫會的資料列覆蓋共用的
    if (!prev || (prev.guild_id == null && r.guild_id != null)) chosen.set(key, r)
  }
  const keep = new Set(chosen.values())
  return uniqueList((rows || []).filter(r => keep.has(r) && r.is_enabled !== false).map(nameOf))
}

// 小隊職能：本幫會已有自己的職能設定時，就只看本幫會的清單，與「職能管理」頁完全一致；
// 否則改名或刪除後，共用那份的舊名稱仍會留在選單裡。rows 需同時含個人與小隊兩類。
export const enabledRoleNames = (rows, type) => {
  const list = rows || []
  const ownOnly = type === 'squad' && list.some(r => r.guild_id != null)
  return enabledPrepNames(list.filter(r => r.type === type && (!ownOnly || r.guild_id != null)), r => r.name, r => r.name)
}

export const enabledSkillNames = (rows, category) =>
  enabledPrepNames((rows || []).filter(r => r.category === category), r => r.content, r => r.content)
