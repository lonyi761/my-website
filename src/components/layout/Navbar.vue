<template>
  <header class="top-navbar">
    <div class="nav-brand">
      <span class="brand-title">逆水寒團隊系統</span>
    </div>

    <!-- 主導航選單 -->
    <nav class="nav-links">
      <router-link to="/members" :class="['nav-item', { active: activeNav === 'members' }]">成員</router-link>
      <router-link to="/league" :class="['nav-item', { active: activeNav === 'league' }]">聯賽</router-link>
      <router-link to="/preparation" :class="['nav-item', { active: activeNav === 'preparation' }]">戰備</router-link>
      <router-link to="/sandbox" :class="['nav-item', { active: activeNav === 'sandbox' }]">幫戰沙盤</router-link>
      <router-link to="/damage-calc" :class="['nav-item', { active: activeNav === 'damage' }]">傷害計算</router-link>
      <router-link to="/quick-stats" :class="['nav-item', { active: activeNav === 'quick' }]">幫戰數據分析</router-link>
    </nav>

    <!-- 右上角：控制台入口＋用戶選單（原本的深色帳號列已整合到這裡） -->
    <div class="nav-right">
      <!-- 亮色／暗色（夜晚版）切換，記在這台裝置 -->
      <button class="btn-theme" :title="theme === 'dark' ? '切換為亮色' : '切換為夜晚版'" @click="toggleTheme">
        <i :class="['mdi', theme === 'dark' ? 'mdi-weather-sunny' : 'mdi-weather-night']"></i>
      </button>
      <router-link to="/requests" :class="['btn-requests', { active: activeNav === 'requests' }]" title="建議與申請" aria-label="建議與申請">
        <i class="mdi mdi-message-plus-outline"></i><span class="requests-label">建議與申請</span>
        <span v-if="requestCount" class="requests-badge">{{ requestCount > 99 ? '99+' : requestCount }}</span>
      </router-link>
      <button v-if="isSuperAdmin" class="btn-admin-nav" title="總管理員控制台" aria-label="總管理員控制台" @click="account.openAdminView()">
        <i class="mdi mdi-cog-outline"></i><span class="admin-label">總管理員控制台</span>
      </button>

    <div class="user-menu-wrapper" @click.stop="showDropdown = !showDropdown">
      <span v-if="roleName" :class="['user-role-badge', profile?.role]">{{ roleName }}</span>
      <span class="user-name">{{ displayName }}</span>
      <i :class="['mdi', 'mdi-chevron-down', 'arrow-icon', { rotate: showDropdown }]"></i>

      <div v-if="showDropdown" class="user-dropdown-menu" @click.stop>
        <div class="account-info">
          <div class="account-info-row"><span>登入帳號</span><b>{{ username || '—' }}</b></div>
          <div class="account-info-row"><span>暱稱</span><b>{{ nickname || '未設定' }}</b></div>
          <div class="account-info-row"><span>授權幫會</span><b>{{ guildNames || '—' }}</b></div>
          <div class="account-info-row"><span>到期日</span><b>{{ expireDate }}</b></div>
        </div>
        <button class="dropdown-item-btn" @click="openProfileModal">
          <i class="mdi mdi-account-outline margin-r"></i> 個人資料
        </button>
        <button class="dropdown-item-btn text-red" @click="handleLogout">
          <i class="mdi mdi-logout margin-r"></i> 登出
        </button>
      </div>
    </div>
    </div>

    <!-- 個人資料 / 修改密碼 Modal -->
    <div v-if="showProfileModal" class="modal-overlay" @click.self="showProfileModal = false">
      <div class="modal-card medium-card">
        <div class="modal-header">
          <h3>修改個人資料</h3>
          <span class="close-btn" @click="showProfileModal = false">&times;</span>
        </div>

        <div class="modal-body">
          <!-- 給瀏覽器密碼管理員辨識帳號用（不顯示），避免它把帳號 ID 自動填進「暱稱」 -->
          <input type="text" name="username" autocomplete="username" :value="username" readonly hidden tabindex="-1" />
          <div class="form-row">
            <label>帳號名稱：</label>
            <input type="text" :value="accountName" class="input-field" disabled />
          </div>
          <div class="form-row">
            <label>暱稱：</label>
            <input ref="nicknameInput" type="text" name="nickname" autocomplete="nickname" v-model="profileForm.nickname" :maxlength="NICKNAME_MAX" placeholder="自己取一個暱稱（選填）" class="input-field" />
          </div>
          <p class="field-hint">暱稱會顯示在右上角，以及排表上方的線上名單（大家會看到是誰在編輯）；留空則顯示帳號名稱。登入時仍使用帳號 ID（{{ username }}）。最多 {{ NICKNAME_MAX }} 字。</p>

          <hr class="divider-line" />
          <div class="section-sub-title">修改密碼 (若無須修改可留空)</div>

          <div class="form-row">
            <label>舊密碼：</label>
            <input type="password" name="current-password" autocomplete="current-password" v-model="profileForm.oldPassword" placeholder="修改密碼須先驗證舊密碼" class="input-field" />
          </div>

          <div class="form-row">
            <label>新密碼：</label>
            <input type="password" name="new-password" autocomplete="new-password" v-model="profileForm.newPassword" placeholder="請輸入新密碼 (至少6位)" class="input-field" />
          </div>

          <div class="form-row">
            <label>確認新密碼：</label>
            <input type="password" name="confirm-password" autocomplete="new-password" v-model="profileForm.confirmPassword" placeholder="請再次輸入新密碼" class="input-field" />
          </div>
        </div>

        <div class="modal-footer">
          <button class="btn-secondary" @click="showProfileModal = false">取消</button>
          <button class="btn-primary" :disabled="isSaving" @click="saveProfile">
            {{ isSaving ? '保存中...' : '確定修改' }}
          </button>
        </div>
      </div>
    </div>

  </header>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount, inject } from 'vue'
import { useRouter } from 'vue-router'
import { supabase } from '../../utils/supabase'
import { notify } from '../../utils/notify'
import { getWriteError } from '../../utils/writeResult'
import { theme, toggleTheme } from '../../utils/theme'
import { inbox, refreshInbox } from '../../utils/requestStore'

const props = defineProps({
  activeNav: String,
  username: String
})

const router = useRouter()

// 由 App.vue 提供的帳號資訊（登入頁以外的頁面都有）
const account = inject('account', null)
const profile = computed(() => account?.profile.value || null)
const guildNames = computed(() => account?.guildNames.value || '')
const roleName = computed(() => (profile.value ? account.roleName.value : ''))
const isSuperAdmin = computed(() => profile.value?.role === 'super_admin')
// 帳號名稱（總管理員看到的名稱）；暱稱由使用者自己填，有填就優先顯示
const NICKNAME_MAX = 20
const accountName = computed(() => profile.value?.username || props.username || '')
const nickname = computed(() => (profile.value?.nickname || '').trim())
const displayName = computed(() => nickname.value || accountName.value)
const expireDate = computed(() => {
  if (profile.value?.role === 'super_admin') return '永久'
  return profile.value?.expire_at ? profile.value.expire_at.split('T')[0] : '—'
})
// 待我審核（幫會主、審核人）＋待總管理員處理的件數
const requestCount = computed(() => inbox.value.review + inbox.value.admin)
const showDropdown = ref(false)
const showProfileModal = ref(false)
const isSaving = ref(false)
const nicknameInput = ref(null)

// 欄位內容是否是瀏覽器自動填入、使用者還沒動過（Chrome 會把帳號 ID 填進暱稱、把已存的密碼填進舊密碼）
const isAutofilled = (el) => {
  if (!el) return false
  try { return el.matches(':autofill') } catch (e) {
    try { return el.matches(':-webkit-autofill') } catch (e2) { return false }
  }
}

const profileForm = ref({
  nickname: '',
  oldPassword: '',
  newPassword: '',
  confirmPassword: ''
})

const closeDropdown = () => { showDropdown.value = false }

const openProfileModal = () => {
  showDropdown.value = false
  profileForm.value = {
    nickname: nickname.value,
    oldPassword: '',
    newPassword: '',
    confirmPassword: ''
  }
  showProfileModal.value = true
}

const handleLogout = async () => {
  showDropdown.value = false
  if (account) return account.logout()
  await supabase.auth.signOut()
  router.push('/login')
}

// 核心：保存個人資料與驗證舊密碼修改新密碼
const saveProfile = async () => {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) return router.push('/login')

  // 瀏覽器自動填入的暱稱不是使用者填的，維持原本的暱稱
  const newNickname = isAutofilled(nicknameInput.value) ? nickname.value : profileForm.value.nickname.trim()
  const { oldPassword, newPassword, confirmPassword } = profileForm.value

  if (newNickname.length > NICKNAME_MAX) return notify(`暱稱最多 ${NICKNAME_MAX} 個字！`)

  // 有填新密碼才進行改密碼流程（只有舊密碼有值多半是瀏覽器自動填入，不算要改密碼）
  if (newPassword || confirmPassword) {
    if (!oldPassword) return notify('修改密碼請先輸入舊密碼！')
    if (!newPassword) return notify('請輸入新密碼！')
    if (newPassword.length < 6) return notify('新密碼長度至少需要 6 個字元！')
    if (newPassword !== confirmPassword) return notify('兩次輸入的新密碼不一致！')

    isSaving.value = true
    try {
      // 1. 使用舊密碼嘗試重登驗證舊密碼是否正確
      const { error: authErr } = await supabase.auth.signInWithPassword({
        email: session.user.email,
        password: oldPassword
      })

      if (authErr) {
        notify('舊密碼不正確，驗證失敗！')
        isSaving.value = false
        return
      }

      // 2. 舊密碼驗證成功，更新 Supabase Auth 密碼
      const { error: updatePassErr } = await supabase.auth.updateUser({
        password: newPassword
      })

      if (updatePassErr) throw updatePassErr

      notify('密碼修改成功！下次登入請使用新密碼。')
    } catch (err) {
      notify('修改密碼失敗：' + err.message)
      isSaving.value = false
      return
    }
  } else {
    isSaving.value = true
  }

  // 3. 更新暱稱（profiles.nickname，留空＝顯示帳號名稱）
  try {
    const error = getWriteError(await supabase
      .from('profiles')
      .update({ nickname: newNickname || null })
      .eq('id', session.user.id)
      .select('id'))
    if (error) throw new Error(error)

    // 直接更新頂部列的名稱，不用重新整理頁面（提示才不會被刷新蓋掉）
    if (account?.profile.value) account.profile.value.nickname = newNickname || null
    showProfileModal.value = false
    notify('個人資料已更新！')
  } catch (err) {
    notify('更新資料失敗：' + err.message)
  } finally {
    isSaving.value = false
  }
}

onMounted(() => {
  window.addEventListener('click', closeDropdown)
  refreshInbox()
})
onBeforeUnmount(() => window.removeEventListener('click', closeDropdown))
</script>

<style scoped>
.top-navbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: var(--c-surface);
  padding: 0 24px;
  height: 56px;
  border-bottom: 1px solid var(--c-border);
  box-shadow: 0 1px 3px rgba(0,0,0,0.02);
  position: relative;
  z-index: 100;
}

.brand-title {
  font-size: 16px;
  font-weight: bold;
  color: var(--c-text);
}

.nav-links {
  display: flex;
  gap: 24px;
}
.nav-item {
  text-decoration: none;
  font-size: 14px;
  color: var(--c-muted);
  font-weight: 500;
  padding: 16px 0;
  border-bottom: 2px solid transparent;
  transition: all 0.2s;
}
.nav-item.active, .nav-item:hover {
  color: var(--c-primary-text);
  border-bottom-color: #2563eb;
  font-weight: bold;
}

.user-menu-wrapper {
  position: relative;
  display: flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  padding: 6px 10px;
  border-radius: 6px;
  transition: background 0.2s;
}
.user-menu-wrapper:hover {
  background: var(--c-surface-3);
}
.user-name {
  font-size: 13px;
  font-weight: bold;
  color: var(--c-text-2);
}
.arrow-icon {
  font-size: 16px;
  color: var(--c-faint);
  transition: transform 0.2s;
}
.arrow-icon.rotate {
  transform: rotate(180deg);
}

.user-dropdown-menu {
  position: absolute;
  top: 100%;
  right: 0;
  margin-top: 6px;
  background: var(--c-surface);
  border: 1px solid var(--c-border-strong);
  border-radius: 8px;
  box-shadow: 0 4px 16px rgba(0,0,0,0.1);
  padding: 4px 0;
  min-width: 130px;
  z-index: 120;
}
.dropdown-item-btn {
  width: 100%;
  text-align: left;
  background: none;
  border: none;
  padding: 8px 16px;
  font-size: 12px;
  cursor: pointer;
  color: var(--c-text-2);
  display: flex;
  align-items: center;
}
.dropdown-item-btn:hover {
  background: var(--c-surface-3);
}
.margin-r { margin-right: 6px; }
.text-red { color: #ef4444; }

.nav-right { display: flex; align-items: center; gap: 10px; }
.btn-theme { width: 32px; height: 32px; border-radius: 50%; border: 1px solid var(--c-border-strong); background: var(--c-surface); color: var(--c-text-3); cursor: pointer; display: flex; align-items: center; justify-content: center; font-size: 17px; }
.btn-theme:hover { background: var(--c-surface-3); }
.btn-requests { position: relative; display: flex; align-items: center; gap: 4px; min-height: 32px; padding: 5px 10px; border-radius: 6px; border: 1px solid var(--c-primary-border); background: var(--c-primary-soft); color: var(--c-primary-text); font-size: 12px; font-weight: bold; text-decoration: none; white-space: nowrap; }
.btn-requests:hover, .btn-requests.active { border-color: #3b82f6; }
.btn-requests .mdi { font-size: 15px; }
.requests-badge { background: #dc2626; color: #fff; font-size: 11px; line-height: 16px; min-width: 16px; padding: 0 5px; border-radius: 9px; text-align: center; }
.btn-admin-nav { background: var(--c-warn-soft); color: var(--c-warn-text); border: 1px solid var(--c-warn-border); padding: 5px 10px; border-radius: 6px; font-size: 12px; font-weight: bold; cursor: pointer; display: flex; align-items: center; gap: 4px; }
.btn-admin-nav:hover { background: #fde68a; }
.user-role-badge { font-size: 10px; color: #fff; background: #64748b; padding: 1px 6px; border-radius: 4px; }
.user-role-badge.super_admin { background: #ef4444; }
.user-role-badge.guild_admin { background: #3b82f6; }
.account-info { padding: 8px 16px 10px; border-bottom: 1px solid var(--c-border-soft); margin-bottom: 4px; min-width: 260px; }
.account-info-row { display: flex; justify-content: space-between; gap: 12px; font-size: 12px; color: var(--c-faint); padding: 2px 0; }
.account-info-row span { white-space: nowrap; }
.account-info-row b { color: var(--c-text-2); font-weight: 600; text-align: right; }
.field-hint { margin: -6px 0 10px; font-size: 11px; color: var(--c-faint); }

/* Modal 通用 */
.modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  background: rgba(0,0,0,0.3);
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 200;
}
.modal-card {
  background: var(--c-surface);
  border-radius: 12px;
  padding: 20px;
  color: var(--c-text);
}
.medium-card { width: 440px; }
.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 15px;
}
.close-btn {
  cursor: pointer;
  font-size: 20px;
  color: var(--c-faint);
}
.form-row {
  display: flex;
  align-items: center;
  margin-bottom: 12px;
  font-size: 13px;
}
.form-row label {
  width: 90px;
  font-weight: bold;
  color: var(--c-text-2);
}
.input-field {
  flex: 1;
  padding: 6px 10px;
  border: 1px solid var(--c-border-strong);
  border-radius: 6px;
  font-size: 13px;
  outline: none;
}
.divider-line {
  border: none;
  border-top: 1px solid var(--c-border);
  margin: 16px 0 12px 0;
}
.section-sub-title {
  font-size: 12px;
  font-weight: bold;
  color: var(--c-primary-text);
  margin-bottom: 12px;
}
.modal-footer {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 20px;
}
.btn-primary {
  background: #3b82f6;
  color: white;
  border: none;
  padding: 6px 16px;
  border-radius: 6px;
  font-size: 12px;
  cursor: pointer;
}
.btn-secondary {
  background: var(--c-surface-3);
  color: var(--c-text-2);
  border: 1px solid var(--c-border-strong);
  padding: 6px 16px;
  border-radius: 6px;
  font-size: 12px;
  cursor: pointer;
}

.brand-title, .nav-item, .user-name, .btn-admin-nav { white-space: nowrap; }
.medium-card { max-width: calc(100vw - 24px); box-sizing: border-box; }

/* 中等寬度：控制台只留圖示，避免按鈕與導航擠在一起 */
@media (max-width: 1240px) {
  .nav-links { gap: 18px; }
  .btn-admin-nav .admin-label { display: none; }
  .btn-admin-nav { min-height: 32px; }
}
/* 手機／窄螢幕：品牌與右側按鈕一列，導航改到第二列並可左右滑動 */
@media (max-width: 1000px) {
  .top-navbar { flex-wrap: wrap; height: auto; padding: 6px 12px 0; row-gap: 2px; }
  .brand-title { font-size: 15px; }
  .nav-right { gap: 6px; }
  .btn-admin-nav { padding: 6px 8px; }
  .btn-admin-nav .admin-label, .btn-requests .requests-label { display: none; }
  .btn-requests { min-width: 36px; min-height: 36px; justify-content: center; padding: 6px 8px; }
  .btn-requests .mdi { font-size: 18px; }
  .btn-requests .requests-badge { position: absolute; top: -4px; right: -6px; }
  .user-menu-wrapper { padding: 6px; }
  .user-name { max-width: 90px; overflow: hidden; text-overflow: ellipsis; }
  .nav-links { order: 3; width: 100%; gap: 20px; overflow-x: auto; scrollbar-width: none; }
  .nav-links::-webkit-scrollbar { display: none; }
  .nav-item { padding: 10px 0; flex-shrink: 0; }
}
@media (max-width: 400px) {
  .user-role-badge { display: none; }
}
</style>