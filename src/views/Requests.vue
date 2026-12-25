<template>
  <div class="rq-layout">
    <Navbar v-if="isLoggedIn" activeNav="requests" :username="username" />
    <GuestBar v-else title="建議與申請" />

    <main v-if="ready" class="rq-main">
      <h1>建議與申請</h1>
      <p class="rq-lead">想改網站、想加入別人的幫會，或想贊助開通功能，都在這裡填。</p>

      <!-- 總管理員：全部提交在控制台統整處理 -->
      <button v-if="isAdmin" class="rq-admin" @click="account.openAdminView('requests')">
        <i class="mdi mdi-clipboard-list-outline"></i>
        <span>到控制台看全部提交{{ inbox.admin ? `（${inbox.admin} 件待處理）` : '' }}</span>
        <i class="mdi mdi-chevron-right"></i>
      </button>

      <div v-if="isLoggedIn" class="rq-tabs">
        <button v-for="t in tabs" :key="t.key" :class="['rq-tab', { active: tab === t.key }]" @click="openTab(t.key)">
          {{ t.label }}<span v-if="t.count" class="rq-badge">{{ t.count }}</span>
        </button>
      </div>

      <RequestForm v-if="tab === 'fill'" :key="formKind" :is-logged-in="isLoggedIn" :initial-kind="formKind" @submitted="onSubmitted" />

      <ReviewerManager v-else-if="tab === 'reviewers'" :guilds="ownedGuilds" />

      <section v-else class="rq-list">
        <p v-if="loading" class="rq-empty">讀取中…</p>
        <p v-else-if="errorText" class="rq-empty">{{ errorText }} <button class="rq-link" @click="load">重試</button></p>
        <template v-else-if="tab === 'mine'">
          <RequestCard v-for="r in rows" :key="r.id" :request="r">
            <button v-if="r.status === 'pending'" class="rq-link rq-cancel" @click="cancel(r)">取消這筆</button>
          </RequestCard>
          <p v-if="!rows.length" class="rq-empty">還沒有送出過任何內容。</p>
        </template>
        <template v-else>
          <RequestCard v-for="r in pendingRows" :key="r.id" :request="r" show-applicant>
            <p v-if="r.user_id === userId" class="rq-note">這是你自己的申請，要由其他審核者處理。</p>
            <ReviewActions v-else :request="r" :can-grant-edit="canGrantEdit(r.guild_id)" @done="reload" />
          </RequestCard>
          <p v-if="!pendingRows.length" class="rq-empty">目前沒有待審核的申請。</p>
          <template v-if="handledRows.length">
            <h2>已處理</h2>
            <RequestCard v-for="r in handledRows" :key="r.id" :request="r" show-applicant />
          </template>
        </template>
      </section>
    </main>
  </div>
</template>

<script setup>
// 建議與申請：不用登入也能填建議與贊助；登入後可申請幫會授權、看自己的紀錄，幫會主與審核人在這裡審核
import { ref, computed, onMounted, inject } from 'vue'
import { useRoute } from 'vue-router'
import { supabase } from '../utils/supabase'
import { notify } from '../utils/notify'
import { isSuperAdmin } from '../utils/permissions'
import { inbox, refreshInbox, loadMyRequests, loadReviewRequests, cancelRequest } from '../utils/requestStore'
import Navbar from '../components/layout/Navbar.vue'
import GuestBar from '../components/layout/GuestBar.vue'
import RequestForm from './requests/RequestForm.vue'
import RequestCard from './requests/RequestCard.vue'
import ReviewActions from './requests/ReviewActions.vue'
import ReviewerManager from './requests/ReviewerManager.vue'

const route = useRoute()
const account = inject('account', null)
const isAdmin = computed(() => isSuperAdmin(account?.profile.value))

const ready = ref(false)
const isLoggedIn = ref(false)
const username = ref('')
const userId = ref('')

const formKind = computed(() => String(route.query.kind || ''))
const tab = ref('fill')
const rows = ref([])
const loading = ref(false)
const errorText = ref('')

const ownedGuilds = computed(() => inbox.value.guilds.filter(g => g.is_owner))
const canGrantEdit = (guildId) => !!inbox.value.guilds.find(g => g.id === guildId)?.can_grant_edit
const tabs = computed(() => [
  { key: 'fill', label: '填寫' },
  { key: 'mine', label: '我的紀錄' },
  ...(inbox.value.guilds.length ? [{ key: 'review', label: '待我審核', count: inbox.value.review }] : []),
  ...(ownedGuilds.value.length ? [{ key: 'reviewers', label: '指定審核人' }] : [])
])
const pendingRows = computed(() => rows.value.filter(r => r.status === 'pending'))
const handledRows = computed(() => rows.value.filter(r => r.status !== 'pending' && r.status !== 'cancelled'))

let seq = 0
const load = async () => {
  const mine = ++seq
  loading.value = true
  errorText.value = ''
  rows.value = []
  const { data, error } = tab.value === 'review'
    ? await loadReviewRequests(inbox.value.guilds.map(g => g.id))
    : await loadMyRequests(userId.value)
  // 讀取途中切換了分頁：不採用舊的結果
  if (mine !== seq) return
  loading.value = false
  rows.value = data
  if (error) errorText.value = '讀取失敗：' + error
}
const openTab = (key) => {
  tab.value = key
  if (key === 'mine' || key === 'review') load()
}
const reload = async () => {
  await refreshInbox()
  // 審核資格剛被取消時，待我審核分頁會消失
  if (!tabs.value.some(t => t.key === tab.value)) return openTab('mine')
  load()
}
const onSubmitted = () => {
  refreshInbox()
  if (isLoggedIn.value) openTab('mine')
}
const cancel = async (r) => {
  const { error } = await cancelRequest(r.id)
  notify(error ? '取消失敗：' + error : '已取消這筆', error ? 'error' : 'success')
  reload()
}

onMounted(async () => {
  const { data: { session } } = await supabase.auth.getSession()
  isLoggedIn.value = !!session
  userId.value = session?.user?.id || ''
  username.value = session?.user?.email?.split('@')[0] || ''
  if (session) {
    await refreshInbox()
    // 有待審核的申請時，從頂部列進來直接看到
    if (!formKind.value && inbox.value.review) openTab('review')
  }
  ready.value = true
})
</script>

<style scoped>
.rq-layout { min-height: 100vh; background: var(--c-page); }
.rq-main { max-width: 760px; margin: 0 auto; padding: 24px 16px 48px; display: flex; flex-direction: column; gap: 14px; }
.rq-main h1 { font-size: 20px; color: var(--c-text); }
.rq-main h2 { font-size: 14px; color: var(--c-text-3); margin-top: 10px; }
.rq-lead { font-size: 13px; color: var(--c-muted); }
.rq-admin { display: flex; align-items: center; gap: 8px; min-height: 44px; padding: 8px 14px; border: 1px solid var(--c-warn-border); border-radius: 8px; background: var(--c-warn-soft); color: var(--c-warn-text); font-size: 13px; font-weight: bold; cursor: pointer; text-align: left; }
.rq-admin span { flex: 1; }
.rq-tabs { display: flex; gap: 4px; border-bottom: 1px solid var(--c-border); overflow-x: auto; scrollbar-width: none; }
.rq-tab { min-height: 44px; padding: 8px 14px; border: none; border-bottom: 2px solid transparent; background: none; color: var(--c-text-3); font-size: 14px; font-weight: bold; cursor: pointer; white-space: nowrap; }
.rq-tab.active { color: var(--c-primary-text); border-bottom-color: #2563eb; }
.rq-badge { margin-left: 6px; background: #dc2626; color: #fff; font-size: 11px; padding: 1px 7px; border-radius: 9px; }
.rq-list { display: flex; flex-direction: column; gap: 12px; }
.rq-empty { padding: 28px 12px; text-align: center; color: var(--c-muted); font-size: 13px; }
.rq-note { font-size: 12px; color: var(--c-muted); }
.rq-link { background: none; border: none; color: var(--c-primary-text); font-size: 13px; font-weight: bold; cursor: pointer; }
.rq-cancel { align-self: flex-start; min-height: 36px; }
</style>
