// 戰備的職能與技能清單：每個幫會各有一份，互不影響；連動的幫會（guilds.role_group 相同）一起更新。
// 職能管理、技能管理、排表、成員、排表模板都用這裡的規則讀寫，選單才會和管理頁一致。
// guild_id 為空的舊共用資料不再使用：它屬於所有幫會，任何人改了都會影響別的幫會。
import { supabase } from './supabase'
import { getWriteError } from './writeResult'
import { uniqueList } from './uniqueList'

export const ROLES = {
  table: 'preparation_roles',
  category: 'type',
  name: 'name',
  label: '職能',
  copyFields: ['description', 'is_enabled', 'sort_order'],
  defaults: {
    personal: ['保鑣', '埋頭猛拆', '塔仇御鐵', '潮砲', '奶絕奶', '增益奶', '輔潮', '燒屍體', '騰龍合軸', '拆塔指揮', '保鑣指揮', '防守指揮', '點殺'],
    squad: ['保鑣隊', '拆塔隊', '塔前隊', '塔後隊', '防守隊']
  }
}

export const SKILLS = {
  table: 'preparation_skills',
  category: 'category',
  name: 'content',
  label: '技能',
  copyFields: ['is_enabled', 'sort_order'],
  defaults: {
    jueji: ['太極圖', '奶絕', '鈞天浩意', '蝶舞清夢', '花縈凌波', '九天雷引', '冰火絕滅', '昀光神劍', '大鬧天宮', '劍魂沖霄', '天遁白虹', '殘心三絕劍', '九靈本家絕', '騰龍躍淵'],
    qunxia: ['咚咚跳台', '冰牆', '風雪載圖。同歸', '不攻', '雲影濯香', '潮傾浪野', '清弦鳴絕', '不動禪心', '四大皆空', '心眼無量', '猿戲功', '流月無痕'],
    liupai: ['約定', '山盟', '清泉', '鐵壁', '碧海靈佑']
  }
}

const queryRows = (store, guildIds) => supabase.from(store.table).select('*').in('guild_id', guildIds).order('sort_order', { ascending: true })

// 管理頁用：讀取本幫會清單。第一次使用（完全沒有資料）時寫入預設；
// 只看「完全沒有」，否則刪光某一類後，預設會在下次載入時又被加回來。失敗時丟出錯誤
export const loadOrSeedRows = async (store, guildId, canEdit) => {
  const first = await queryRows(store, [guildId])
  if (first.error) throw first.error
  if (first.data.length > 0 || !canEdit) return first.data
  const { error } = await supabase.from(store.table).insert(
    Object.entries(store.defaults).flatMap(([category, names]) => names.map((name, i) => ({
      guild_id: guildId, [store.category]: category, [store.name]: name, is_enabled: true, sort_order: i + 1
    })))
  )
  if (error) throw error
  const again = await queryRows(store, [guildId])
  if (again.error) throw again.error
  return again.data
}

// 選單用：{ 類別: [啟用中的名稱] }。本幫會還沒有設定時用預設（與第一次開啟管理頁寫入的相同）
export const loadOptions = async (store, guildId) => {
  const { data, error } = guildId ? await queryRows(store, [guildId]) : { data: [], error: null }
  if (error) return { error, options: null }
  const options = {}
  Object.entries(store.defaults).forEach(([category, names]) => {
    options[category] = data.length === 0
      ? [...names]
      : uniqueList(data.filter(r => r[store.category] === category && r.is_enabled !== false).map(r => r[store.name]))
  })
  return { error: null, options }
}

// ---- 連動幫會 ----
// guilds：[{ id, name, role_group, canEdit }]（目前帳號看得到的幫會）
export const linkedGuildsOf = (guilds, guildId) => {
  const group = (guilds || []).find(g => g.id === guildId)?.role_group
  return group ? guilds.filter(g => g.id !== guildId && g.role_group === group) : []
}

// 以下把同類別、同名稱的項目套用到 ids 這些幫會；回傳錯誤或 null
const sameName = (store, query, ids, category, name) => query.in('guild_id', ids).eq(store.category, category).eq(store.name, name)

export const updateInGuilds = async (store, ids, category, name, fields) =>
  ids.length ? (await sameName(store, supabase.from(store.table).update(fields), ids, category, name)).error : null

export const deleteInGuilds = async (store, ids, category, name) =>
  ids.length ? (await sameName(store, supabase.from(store.table).delete(), ids, category, name)).error : null

export const reorderInGuilds = async (store, ids, category, names) =>
  ids.length ? (await Promise.all(names.map((name, i) => updateInGuilds(store, ids, category, name, { sort_order: i + 1 })))).find(Boolean) || null : null

// 新增或改名（oldName 有值＝改名）。對方已經有新名稱時不再改名／新增，避免重複；沒有舊名稱時直接補上
export const saveInGuilds = async (store, ids, category, { name, oldName = null, fields = {}, insertFields = {} }) => {
  if (!ids.length) return null
  const { data, error } = await supabase.from(store.table).select(`guild_id, ${store.name}`)
    .in('guild_id', ids).eq(store.category, category).in(store.name, [name, oldName || name])
  if (error) return error
  const has = (gid, n) => data.some(r => r.guild_id === gid && r[store.name] === n)
  const toRename = oldName ? ids.filter(gid => has(gid, oldName) && (name === oldName || !has(gid, name))) : []
  const toInsert = ids.filter(gid => !has(gid, name) && !toRename.includes(gid))
  const renameError = await updateInGuilds(store, toRename, category, oldName, { [store.name]: name, ...fields })
  if (renameError || !toInsert.length) return renameError
  return (await supabase.from(store.table).insert(toInsert.map(gid => ({
    guild_id: gid, [store.category]: category, [store.name]: name, is_enabled: true, ...fields, ...insertFields
  })))).error
}

// 把 fromId 有、toId 沒有的項目補到 toId；回傳補上的筆數。失敗時丟出錯誤
const copyMissing = async (store, fromId, toId) => {
  await loadOrSeedRows(store, fromId, true)
  const { data, error } = await queryRows(store, [fromId, toId])
  if (error) throw error
  const keyOf = (r) => r[store.category] + '|' + r[store.name]
  const have = new Set(data.filter(r => r.guild_id === toId).map(keyOf))
  const missing = data.filter(r => r.guild_id === fromId && !have.has(keyOf(r)) && have.add(keyOf(r)))
  if (missing.length) {
    const writeError = getWriteError(await supabase.from(store.table).insert(missing.map(r => ({
      guild_id: toId,
      [store.category]: r[store.category],
      [store.name]: r[store.name],
      ...Object.fromEntries(store.copyFields.map(k => [k, r[k]]))
    }))).select('id'))
    if (writeError) throw new Error(writeError)
  }
  return missing.length
}

const setGroup = async (ids, group) => {
  const result = await supabase.from('guilds').update({ role_group: group }).in('id', ids).select('id')
  const error = getWriteError(result) || (result.data.length < ids.length ? '部分幫會沒有編輯權' : null)
  if (error) throw new Error(error)
}

// 連動兩個幫會：to 補上 from 有的職能與技能，再加入 from 的群組。回傳 { roles, skills } 補上的筆數
export const linkGuilds = async (from, to) => {
  const added = {
    roles: await copyMissing(ROLES, from.id, to.id),
    skills: await copyMissing(SKILLS, from.id, to.id)
  }
  await setGroup([from.id, to.id], from.role_group || from.id)
  return added
}

export const unlinkGuild = (target) => setGroup([target.id], null)
