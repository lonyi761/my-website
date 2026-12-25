// 建議與申請：修改建議、幫會授權申請、贊助／開通登記
// 權限全部由資料庫函式把關（supabase/site-requests.sql），這裡只負責呼叫與顯示文字
import { ref } from 'vue'
import { supabase } from './supabase'
import { getWriteError } from './writeResult'

export const KINDS = [
  { key: 'suggestion', label: '修改建議', icon: 'mdi-lightbulb-on-outline' },
  { key: 'guild_access', label: '申請幫會授權', icon: 'mdi-account-key-outline' },
  { key: 'sponsor', label: '贊助／開通功能', icon: 'mdi-hand-heart-outline' }
]
export const STATUSES = [
  { key: 'pending', label: '待處理' },
  { key: 'processing', label: '處理中' },
  { key: 'done', label: '已完成' },
  { key: 'rejected', label: '不採用' },
  { key: 'cancelled', label: '已取消' }
]
export const kindOf = (key) => KINDS.find(k => k.key === key) || KINDS[0]
export const levelLabel = (level) => (level === 'edit' ? '編輯' : '查看')

// 授權申請的狀態直接寫出結果，比「已完成」清楚
export const statusLabel = (r) => {
  if (r.kind === 'guild_access' && r.status === 'done' && r.granted_level) return `已給${levelLabel(r.granted_level)}`
  if (r.kind === 'guild_access' && r.status === 'rejected') return '已拒絕'
  return STATUSES.find(s => s.key === r.status)?.label || r.status
}
export const guildText = (r) => (r.guild_code ? `${r.guild_name}（${r.guild_code}）` : r.guild_name || '')
export const applicantText = (r) => {
  if (r.is_guest) return `${r.applicant_name}（未登入）`
  return r.applicant_account && r.applicant_account !== r.applicant_name
    ? `${r.applicant_name}（帳號 ${r.applicant_account}）`
    : r.applicant_name
}
export const formatTime = (value) => {
  const d = new Date(value)
  if (!value || isNaN(d)) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

// ---- 我的審核身分與待處理數（頂部列紅點） ----
const EMPTY = { guilds: [], review: 0, admin: 0, managed_guild_ids: [] }
export const inbox = ref(EMPTY)
export const refreshInbox = async () => {
  const { data, error } = await supabase.rpc('my_request_inbox')
  // 讀不到時不顯示紅點，不打擾其他功能
  inbox.value = error || !data ? EMPTY : data
}

// 呼叫資料庫函式：成功回傳 { data }，失敗回傳 { error: 訊息 }
const call = async (name, args) => {
  const { data, error } = await supabase.rpc(name, args)
  return error ? { error: error.message } : { data }
}

const LIST_LIMIT = 500
const list = async (query) => {
  const { data, error } = await query.order('created_at', { ascending: false }).limit(LIST_LIMIT)
  return error ? { error: error.message, data: [] } : { data: data || [] }
}
export const loadMyRequests = (userId) => list(supabase.from('site_requests').select('*').eq('user_id', userId))
export const loadReviewRequests = (guildIds) =>
  list(supabase.from('site_requests').select('*').eq('kind', 'guild_access').in('guild_id', guildIds))
export const loadAdminRequests = () => list(supabase.from('site_requests').select('*'))

export const findGuilds = (name) => call('find_guilds_for_request', { name_query: name })
export const submitRequest = (form) => call('submit_site_request', {
  req_kind: form.kind,
  req_subject: form.subject,
  req_content: form.content,
  req_guild_id: form.guildId || null,
  req_guild_name: form.guildName || null,
  req_level: form.kind === 'guild_access' ? form.level : null
})
export const submitGuestRequest = (form) => call('submit_guest_request', {
  req_kind: form.kind,
  req_subject: form.subject,
  req_content: form.content,
  guest_name: form.name,
  guest_contact: form.contact
})
export const cancelRequest = (id) => call('cancel_site_request', { req_id: id })
export const reviewRequest = (id, decision, note) => call('review_guild_request', { req_id: id, decision, note })
export const handleRequest = (id, status, note) => call('handle_site_request', { req_id: id, new_status: status, note })
export const deleteRequest = async (id) => ({
  error: getWriteError(await supabase.from('site_requests').delete().eq('id', id).select('id'))
})

// ---- 幫會主與審核人 ----
export const loadGuildAccounts = (guildId) => call('list_guild_accounts', { gid: guildId })
export const setGuildOwner = (guildId, userId, on) => call('set_guild_owner', { gid: guildId, target: userId, is_owner: on })
export const setGuildReviewer = (guildId, userId, on, allowEdit) =>
  call('set_guild_reviewer', { gid: guildId, target: userId, is_reviewer: on, allow_edit: allowEdit })
