<template>
  <div class="ar">
    <div class="ar-filters">
      <select v-model="kindFilter" class="ar-select" aria-label="類別">
        <option value="">全部類別</option>
        <option v-for="k in KINDS" :key="k.key" :value="k.key">{{ k.label }}</option>
      </select>
      <select v-model="statusFilter" class="ar-select" aria-label="狀態">
        <option value="">全部狀態</option>
        <option v-for="s in STATUSES" :key="s.key" :value="s.key">{{ s.label }}</option>
      </select>
      <input v-model="keyword" class="ar-search" placeholder="搜尋內容、申請人或幫會" />
      <span class="ar-count">顯示 {{ filtered.length }} / {{ rows.length }} 筆</span>
    </div>

    <p v-if="loading && !rows.length" class="ar-empty">讀取中…</p>
    <p v-else-if="errorText" class="ar-empty">{{ errorText }} <button class="ar-link" @click="load">重試</button></p>
    <p v-else-if="!filtered.length" class="ar-empty">{{ rows.length ? '沒有符合篩選的內容' : '還沒有人送出內容' }}</p>

    <div v-else class="ar-list">
      <RequestCard v-for="r in filtered" :key="r.id" :request="r" show-applicant>
        <!-- 幫會授權申請：幫會主可以審，總管理員也可以直接處理 -->
        <template v-if="r.kind === 'guild_access' && r.guild_id">
          <template v-if="r.status === 'pending'">
            <p class="ar-note">{{ isManaged(r) ? '這個幫會有幫會主或審核人會處理，你也可以直接審核。' : '這個幫會沒有可用的幫會主，需要你審核。' }}</p>
            <ReviewActions :request="r" can-grant-edit @done="reload" />
          </template>
        </template>
        <template v-else-if="r.status !== 'cancelled'">
          <p v-if="r.kind === 'guild_access'" class="ar-note">系統裡沒有這個名稱的幫會。確認後可到「幫會權限指派」處理，再回來標記狀態。</p>
          <div class="ar-handle">
            <select v-model="draftOf(r).status" class="ar-select" aria-label="處理狀態">
              <option v-for="s in HANDLE_STATUSES" :key="s.key" :value="s.key">{{ s.label }}</option>
            </select>
            <input v-model="draftOf(r).note" class="ar-search" maxlength="300" :placeholder="r.is_guest ? '備註（對方沒有登入，看不到）' : '備註（對方看得到）'" />
            <button class="ar-save" :disabled="busyId === r.id || !changed(r)" @click="save(r)">{{ busyId === r.id ? '儲存中…' : '儲存' }}</button>
          </div>
        </template>
        <div class="ar-tools">
          <button v-if="r.user_id && r.kind !== 'suggestion'" class="ar-link" @click="emit('open-account', r)">查看這個帳號</button>
          <button v-if="canDelete" class="ar-link danger" @click="remove(r)">刪除</button>
        </div>
      </RequestCard>
    </div>
  </div>
</template>

<script setup>
// 總管理員統整頁：看全部提交、篩選、標記狀態與備註。看得到哪些由資料庫依管理範圍決定
import { ref, computed, onMounted } from 'vue'
import { notify } from '../../utils/notify'
import {
  KINDS, STATUSES, inbox, refreshInbox, loadAdminRequests, handleRequest, deleteRequest,
  kindOf, guildText, applicantText
} from '../../utils/requestStore'
import RequestCard from '../requests/RequestCard.vue'
import ReviewActions from '../requests/ReviewActions.vue'

const props = defineProps({
  // 刪除只開放給管理全部幫會的總管理員（與資料庫規則一致）
  canDelete: { type: Boolean, default: false },
  confirm: { type: Function, required: true }
})
const emit = defineEmits(['open-account'])

const HANDLE_STATUSES = STATUSES.filter(s => s.key !== 'cancelled')
const rows = ref([])
const loading = ref(false)
const errorText = ref('')
const busyId = ref('')
const kindFilter = ref('')
const statusFilter = ref('pending')
const keyword = ref('')
const drafts = ref({})

const isManaged = (r) => inbox.value.managed_guild_ids.includes(r.guild_id)

const filtered = computed(() => {
  const k = keyword.value.trim().toLowerCase()
  return rows.value.filter(r =>
    (!kindFilter.value || r.kind === kindFilter.value) &&
    (!statusFilter.value || r.status === statusFilter.value) &&
    (!k || [r.subject, r.content, r.contact, applicantText(r), guildText(r)].join(' ').toLowerCase().includes(k)))
})

const draftOf = (r) => drafts.value[r.id] || { status: r.status, note: r.reply }
const changed = (r) => draftOf(r).status !== r.status || draftOf(r).note.trim() !== r.reply

const load = async () => {
  loading.value = true
  errorText.value = ''
  const { data, error } = await loadAdminRequests()
  loading.value = false
  if (error) { errorText.value = '讀取失敗：' + error; return }
  // 重新讀取時保留還沒儲存的備註
  const next = {}
  data.forEach(r => {
    const old = rows.value.find(x => x.id === r.id)
    next[r.id] = old && changed(old) ? drafts.value[r.id] : { status: r.status, note: r.reply }
  })
  drafts.value = next
  rows.value = data
}
const reload = async () => { await Promise.all([refreshInbox(), load()]) }
defineExpose({ reload })

const save = async (r) => {
  const draft = draftOf(r)
  busyId.value = r.id
  const { error } = await handleRequest(r.id, draft.status, draft.note)
  busyId.value = ''
  if (error) return notify('儲存失敗：' + error)
  notify('已更新處理狀態', 'success')
  r.status = draft.status
  r.reply = draft.note.trim()
  reload()
}

const remove = async (r) => {
  const ok = await props.confirm({
    title: '刪除這筆內容',
    message: `確定要刪除【${applicantText(r)}】送出的「${kindOf(r.kind).label}」嗎？刪除後無法恢復。`,
    confirmText: '確定刪除',
    danger: true
  })
  if (!ok) return
  const { error } = await deleteRequest(r.id)
  if (error) return notify('刪除失敗：' + error)
  notify('已刪除', 'success')
  reload()
}

onMounted(reload)
</script>

<style scoped>
.ar { margin-top: 12px; }
.ar-filters { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 12px; }
.ar-select, .ar-search { padding: 7px 10px; border: 1px solid var(--c-border-strong); border-radius: 6px; font-size: 13px; outline: none; }
.ar-search { flex: 0 1 260px; min-width: 0; }
.ar-count { font-size: 12px; color: var(--c-muted); }
.ar-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 420px), 1fr)); gap: 12px; align-items: start; }
.ar-empty { padding: 28px 12px; text-align: center; color: var(--c-muted); }
.ar-note { font-size: 12px; color: var(--c-muted); line-height: 1.6; }
.ar-handle { display: flex; flex-wrap: wrap; gap: 8px; border-top: 1px solid var(--c-border-soft); padding-top: 10px; }
.ar-handle .ar-search { flex: 1 1 180px; }
.ar-save { min-height: 36px; padding: 6px 16px; border: none; border-radius: 6px; background: #2563eb; color: #fff; font-size: 13px; font-weight: bold; cursor: pointer; }
.ar-save:disabled { opacity: 0.5; cursor: default; }
.ar-tools { display: flex; gap: 16px; }
.ar-tools:empty { display: none; }
.ar-link { background: none; border: none; color: var(--c-primary-text); font-size: 12px; cursor: pointer; padding: 4px 0; }
.ar-link.danger { color: var(--c-danger-text); }
@media (max-width: 760px) { .ar-select, .ar-search { font-size: 16px; min-height: 42px; } .ar-save { min-height: 42px; } }
</style>
