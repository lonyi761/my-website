// 個人化：在選職能時隱藏用不到的選項，減少滑動與挑選時間
// 只影響「選項清單」，已經填過的職能照樣顯示在排表／成員資料上。
// 和亮暗主題一樣記在這台裝置的瀏覽器（每人各自設定，不影響其他人）。
import { ref, computed } from 'vue'

const STORAGE_KEY = 'hidden-role-options'

const readSaved = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')
    return {
      personal: Array.isArray(raw.personal) ? raw.personal : [],
      squad: Array.isArray(raw.squad) ? raw.squad : []
    }
  } catch {
    return { personal: [], squad: [] }
  }
}

export const hiddenRoles = ref(readSaved())

// 選單中暫時顯示全部（含已隱藏），不會改動隱藏設定
export const showHiddenRoles = ref(false)

const persist = () => {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(hiddenRoles.value)) } catch { /* 無法儲存時只套用本次 */ }
}

export const isRoleHidden = (type, name) => (hiddenRoles.value[type] || []).includes(name)

export const toggleRoleHidden = (type, name) => {
  const list = hiddenRoles.value[type] || (hiddenRoles.value[type] = [])
  const idx = list.indexOf(name)
  if (idx > -1) list.splice(idx, 1)
  else list.push(name)
  persist()
}

/**
 * 選單要列出的選項：去掉已隱藏的，但目前已選中的一定保留（才能取消）。
 * 已選中的職能若後來被改名、停用或刪除，也會補在最後，否則下拉選單會變成空白。
 * @param {string[]} options 全部選項
 * @param {string[]|string} selected 目前已選的值
 * @param {'personal'|'squad'} type
 */
export const pickRoles = (options, selected = [], type = 'personal') => {
  const keep = (Array.isArray(selected) ? selected : [selected]).filter(Boolean)
  const missing = keep.filter(n => !options.includes(n))
  const all = missing.length ? [...options, ...new Set(missing)] : options
  const hidden = hiddenRoles.value[type] || []
  if (showHiddenRoles.value || !hidden.length) return all
  return all.filter(n => !hidden.includes(n) || keep.includes(n))
}

export const hiddenCountIn = (options, type = 'personal') => {
  const hidden = hiddenRoles.value[type] || []
  return options.filter(n => hidden.includes(n)).length
}

export const hasAnyHiddenRoles = computed(() =>
  hiddenRoles.value.personal.length + hiddenRoles.value.squad.length > 0
)
