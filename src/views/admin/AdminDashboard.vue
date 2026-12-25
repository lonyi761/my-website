<template>
  <div class="admin-dashboard">
    <div class="admin-header">
      <div class="header-main">
        <h2>總管理員控制台</h2>
        <div v-if="me" :class="['scope-banner', isScoped ? 'limited' : 'full']">
          <i :class="['mdi', isScoped ? 'mdi-filter-variant' : 'mdi-earth']"></i>
          <span v-if="!isScoped">你的管理範圍：<b>全部幫會</b>（含日後新增的幫會）</span>
          <span v-else>
            你的管理範圍：<b>限定 {{ allGuilds.length }} 個幫會</b>{{ allGuilds.length ? '：' + allGuilds.map(g => g.name).join('、') : '（尚未設定，請聯繫總管理員）' }}。
            控制台只顯示範圍內的幫會，以及屬於這些幫會或尚未指派幫會的帳號。
          </span>
        </div>
      </div>
      <div class="header-actions">
        <button class="btn-secondary" :disabled="loading" @click="fetchData">
          <i :class="['mdi', loading ? 'mdi-loading mdi-spin' : 'mdi-refresh']"></i> 重新整理
        </button>
        <button class="btn-secondary" @click="$emit('back')">返回系統</button>
      </div>
    </div>

    <!-- 分頁 -->
    <div class="admin-tabs">
      <button
        v-for="t in tabs"
        :key="t.key"
        :class="['tab-btn', { active: activeTab === t.key }]"
        @click="activeTab = t.key"
      >
        <i :class="['mdi', t.icon]"></i> {{ t.label }}
        <span class="tab-count">{{ t.count }}</span>
      </button>
    </div>

    <!-- 建議與申請：全部提交的統整 -->
    <AdminRequests v-if="activeTab === 'requests' && me" ref="requestsPanel" :can-delete="!isScoped" :confirm="askConfirm" @open-account="openRequestAccount" />

    <!-- 篩選列：帳號與權限兩個分頁共用 -->
    <div v-if="activeTab === 'accounts' || activeTab === 'perms'" class="filter-bar">
      <div class="filter-search">
        <i class="mdi mdi-magnify"></i>
        <input v-model="userKeyword" placeholder="搜尋帳號名稱或暱稱" />
      </div>
      <select v-model="guildFilter" class="filter-select">
        <option value="">全部幫會</option>
        <option value="__none__">尚未指派幫會</option>
        <option v-for="g in allGuilds" :key="'f_' + g.id" :value="g.id">{{ guildLabel(g) }}</option>
      </select>
      <select v-if="activeTab === 'accounts'" v-model="roleFilter" class="filter-select">
        <option value="">全部角色</option>
        <option value="member">一般幫眾</option>
        <option value="guild_admin">幫主/統戰</option>
        <option value="super_admin">總管理員</option>
      </select>
      <select v-model="statusFilter" class="filter-select">
        <option value="">全部狀態</option>
        <option value="active">使用中</option>
        <option value="expired">已到期</option>
        <option value="banned">已停權</option>
      </select>
      <span class="filter-count">顯示 {{ activeTab === 'perms' ? permUsers.length : filteredUsers.length }} / {{ activeTab === 'perms' ? nonSuperCount : userList.length }} 人</span>
      <button v-if="filtersActive" class="btn-link" @click="clearFilters">清除篩選</button>
    </div>

    <!-- 分頁一：帳號與天數 -->
    <div v-if="activeTab === 'accounts'" class="admin-section-card">
      <table class="admin-table">
        <thead>
          <tr>
            <th width="150">帳號</th>
            <th width="130">角色</th>
            <th>幫會權限</th>
            <th width="100">到期時間</th>
            <th width="130">帳號狀態</th>
            <th width="260">授權天數與帳號操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="user in filteredUsers" :key="'user_' + user.id" :class="{ 'row-self': user.id === currentUserId }">
            <td class="font-bold">
              {{ getUserDisplayName(user) }}
              <span v-if="user.id === currentUserId" class="self-tag">你</span>
              <div v-if="user.nickname" class="nickname-sub" title="使用者自己填的暱稱">暱稱：{{ user.nickname }}</div>
            </td>

            <td>
              <select
                :value="user.role"
                class="select-sm"
                :disabled="!canManageAccount(user)"
                :title="accountLockReason(user)"
                @change="updateUserRole(user, $event)"
              >
                <option value="member">一般幫眾</option>
                <option value="guild_admin">幫主/統戰</option>
                <option value="super_admin" :disabled="isScoped">總管理員</option>
              </select>
            </td>

            <td>
              <button
                class="guild-summary"
                :disabled="user.role === 'super_admin' && isScoped"
                :title="user.role === 'super_admin' ? (isScoped ? '' : '到「總管理員範圍」查看') : '到「幫會權限指派」查看 ' + getUserDisplayName(user)"
                @click="openUserPerms(user)"
              >
                <template v-if="user.role === 'super_admin'">
                  <span :class="['mini-tag', userScope(user) === null ? 'tag-danger' : 'tag-warn']">
                    {{ userScope(user) === null ? '全部幫會' : '限定 ' + scopeGuildCount(user) + ' 個幫會' }}
                  </span>
                </template>
                <template v-else-if="accessIds(user).length === 0">
                  <span class="mini-tag tag-warn">尚未指派幫會</span>
                </template>
                <template v-else>
                  <span class="mini-tag">查看 {{ visibleIds(user.view_guild_ids).length }}</span>
                  <span class="mini-tag tag-success">編輯 {{ visibleIds(user.edit_guild_ids).length }}</span>
                  <span v-if="hiddenCount(user)" class="mini-tag tag-muted">＋{{ hiddenCount(user) }} 範圍外</span>
                </template>
              </button>
            </td>

            <td>{{ formatExpire(user) }}</td>

            <td>
              <div class="status-cell-group">
                <span :class="['status-tag', getUserStatusClass(user)]">{{ getUserStatusLabel(user) }}</span>
                <button
                  class="btn-link-sm margin-l"
                  :disabled="!canManageAccount(user)"
                  :title="accountLockReason(user)"
                  @click="toggleBanStatus(user)"
                >
                  {{ user.status === '已停權' ? '恢復' : '停權' }}
                </button>
              </div>
            </td>

            <td>
              <div v-if="canManageAccount(user)" class="action-btn-group">
                <button class="btn-sm" @click="addDays(user, 30)">+30天</button>
                <button class="btn-sm" @click="addDays(user, 90)">+90天</button>
                <button class="btn-sm" @click="setPermanent(user)">永久</button>
                <button class="btn-link text-red font-bold" @click="confirmDeleteUser(user)">刪除帳號</button>
              </div>
              <div v-else class="lock-hint"><i class="mdi mdi-lock-outline"></i> {{ accountLockShort(user) }}</div>
            </td>
          </tr>
          <tr v-if="filteredUsers.length === 0">
            <td colspan="6" class="empty-hint text-center">{{ userList.length === 0 ? (loading ? '讀取中…' : '暫無註冊人員數據') : '沒有符合篩選條件的帳號' }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- 分頁二：幫會查看與編輯權限指派 -->
    <div v-if="activeTab === 'perms'" class="admin-section-card">
      <p class="section-hint">
        <i class="mdi mdi-information-outline"></i>
        勾選後立即儲存。勾選「可編輯」會自動加上「可查看」；取消「可查看」會一併取消該幫會的「可編輯」。
        幫會名稱可能重複，請以右側編碼確認。<template v-if="isScoped">你只能增減自己管理範圍內的幫會。</template>
      </p>
      <table class="admin-table align-top">
        <thead>
          <tr>
            <th width="150">帳號</th>
            <th>授權【可查看】幫會</th>
            <th>授權【可編輯】幫會</th>
            <th width="70">狀態</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="user in permUsers" :key="'perm_' + user.id">
            <td>
              <div class="font-bold">{{ getUserDisplayName(user) }}</div>
              <div v-if="user.nickname" class="nickname-sub" title="使用者自己填的暱稱">暱稱：{{ user.nickname }}</div>
              <span :class="['role-badge', user.role]">{{ getRoleLabel(user.role) }}</span>
            </td>
            <td>
              <GuildPicker
                :guilds="allGuilds"
                :model-value="user.view_guild_ids"
                :hidden-count="hiddenCountOf(user.view_guild_ids)"
                tone="view"
                @change="ids => saveGuildAccess(user, 'view', ids)"
              />
            </td>
            <td>
              <GuildPicker
                :guilds="allGuilds"
                :model-value="user.edit_guild_ids"
                :hidden-count="hiddenCountOf(user.edit_guild_ids)"
                tone="edit"
                placeholder="未指派編輯權（點擊選擇）"
                @change="ids => saveGuildAccess(user, 'edit', ids)"
              />
            </td>
            <td class="save-cell">
              <span v-if="saving[user.id]" class="save-state"><i class="mdi mdi-loading mdi-spin"></i></span>
              <span v-else-if="savedAt[user.id]" class="save-state ok"><i class="mdi mdi-check"></i> 已儲存</span>
            </td>
          </tr>
          <tr v-if="permUsers.length === 0">
            <td colspan="4" class="empty-hint text-center">{{ nonSuperCount === 0 ? '暫無可指派的帳號' : '沒有符合篩選條件的帳號' }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- 分頁三：總管理員範圍（只有管理全部幫會的總管理員看得到） -->
    <div v-if="activeTab === 'scopes' && !isScoped" class="admin-section-card">
      <p class="section-hint">
        <i class="mdi mdi-information-outline"></i>
        限定範圍的總管理員仍可進入此控制台，但只看得到範圍內的幫會（成員、聯賽、戰備、數據都一樣），
        以及屬於這些幫會或尚未指派幫會的帳號；只能指派範圍內幫會的權限，不能指派總管理員、也不能修改任何人的管理範圍。
        帳號的到期日、停權與刪除，只限所有幫會都在其範圍內的帳號。
      </p>
      <table class="admin-table align-top">
        <thead>
          <tr>
            <th width="150">總管理員</th>
            <th width="200">管理範圍</th>
            <th>可管理的幫會</th>
            <th width="220">預覽（對方會看到）</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="admin in superAdmins" :key="'scope_' + admin.id">
            <td class="font-bold">
              {{ getUserDisplayName(admin) }}
              <span v-if="admin.id === currentUserId" class="self-tag">你</span>
            </td>
            <td>
              <select
                :class="['select-sm', 'scope-select', userScope(admin) === null ? 'mode-all' : 'mode-limited']"
                :value="userScope(admin) === null ? 'all' : 'limited'"
                :disabled="admin.id === currentUserId"
                :title="admin.id === currentUserId ? '不能修改自己的管理範圍' : ''"
                @change="setScopeMode(admin, $event)"
              >
                <option value="all">全部幫會（含日後新增）</option>
                <option value="limited">只限指定幫會</option>
              </select>
            </td>
            <td>
              <div v-if="admin.id === currentUserId" class="lock-hint">
                <i class="mdi mdi-lock-outline"></i> 不能修改自己的管理範圍，以免失去權限
              </div>
              <div v-else-if="userScope(admin) === null" class="all-hint">
                <i class="mdi mdi-check-all"></i> 可查看、編輯全部 {{ allGuilds.length }} 個幫會
              </div>
              <template v-else>
                <GuildPicker
                  :guilds="allGuilds"
                  :model-value="userScope(admin)"
                  tone="scope"
                  placeholder="尚未選擇幫會（點擊選擇）"
                  @change="ids => saveScope(admin, ids)"
                />
                <div v-if="scopeGuildCount(admin) === 0" class="warn-line">
                  <i class="mdi mdi-alert"></i> 尚未選擇任何幫會：對方目前看不到任何幫會
                </div>
              </template>
            </td>
            <td class="preview-cell">
              <!-- 儲存狀態放在同一行，避免列高變動讓左邊的幫會選單跟著移動 -->
              <div class="preview-head">
                <span v-if="userScope(admin) === null">全部幫會、全部帳號</span>
                <span v-else>{{ scopeGuildCount(admin) }} 個幫會、{{ scopePreviewUsers(admin).length }} 個帳號</span>
                <span v-if="saving[admin.id]" class="save-state"><i class="mdi mdi-loading mdi-spin"></i></span>
                <span v-else-if="savedAt[admin.id]" class="save-state ok"><i class="mdi mdi-check"></i> 已儲存</span>
              </div>
              <div v-if="userScope(admin) !== null" class="preview-names" :title="scopePreviewUsers(admin).map(getUserDisplayName).join('、')">
                {{ scopePreviewUsers(admin).map(getUserDisplayName).join('、') || '—' }}
              </div>
            </td>
          </tr>
          <tr v-if="superAdmins.length === 0">
            <td colspan="4" class="empty-hint text-center">暫無總管理員</td>
          </tr>
        </tbody>
      </table>
      <p class="section-foot">要新增總管理員：到「帳號與天數」分頁把對方的角色改為「總管理員」，再回到這裡限定範圍。</p>
    </div>

    <!-- 分頁四：幫會清單與編碼 -->
    <div v-if="activeTab === 'guilds'" class="admin-section-card">
      <div class="section-header">
        <span class="sub-hint">幫會名稱可重複，請以編碼確認。「幫會主」可以審核別人加入自己幫會的申請，並指定審核人；沒有幫會主的由總管理員審核</span>
        <input v-model="guildListKeyword" class="list-search" placeholder="搜尋名稱、編碼或建立者" />
      </div>
      <table class="admin-table">
        <thead>
          <tr>
            <th width="80">編碼</th>
            <th>幫會名稱</th>
            <th width="180">幫會主</th>
            <th width="120">建立者</th>
            <th width="100">建立時間</th>
            <th v-if="!isScoped">可管理的總管理員</th>
            <th>可編輯的帳號</th>
            <th>僅可查看的帳號</th>
            <th width="80"></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="g in guildRows" :key="'g_' + g.id">
            <td><span class="guild-code">{{ g.code || '—' }}</span></td>
            <td class="font-bold">
              {{ g.name }}
              <span v-if="g.sameNameCount > 1" class="dup-tag" :title="'共有 ' + g.sameNameCount + ' 個幫會使用這個名稱'">重名 ×{{ g.sameNameCount }}</span>
            </td>
            <td>
              <div class="owner-cell">
                <span v-for="o in g.owners" :key="o.user_id" :class="['mini-tag', 'owner-tag', { 'tag-warn': !o.valid }]" :title="o.valid ? '' : '帳號已停權、到期，或已沒有這個幫會的編輯權，目前不能審核'">
                  {{ o.name }}{{ o.valid ? '' : '（失效）' }}
                  <button :disabled="savingOwner" :title="'取消 ' + o.name + ' 的幫會主身分'" :aria-label="'取消 ' + o.name + ' 的幫會主身分'" @click="removeOwner(g, o)"><i class="mdi mdi-close"></i></button>
                </span>
                <select v-if="g.ownerOptions.length" class="select-sm" :disabled="savingOwner" value="" :aria-label="'指定 ' + g.name + ' 的幫會主'" @change="addOwner(g, $event)">
                  <option value="">＋ 指定幫會主</option>
                  <option v-for="u in g.ownerOptions" :key="u.id" :value="u.id">{{ getUserDisplayName(u) }}</option>
                </select>
                <span v-else-if="!g.owners.length" class="sub-hint">先給某個帳號編輯權</span>
                <div v-if="g.reviewerNames" class="sub-hint">審核人：{{ g.reviewerNames }}</div>
              </div>
            </td>
            <td>{{ g.creatorName }}</td>
            <td>{{ formatDate(g.created_at) }}</td>
            <td v-if="!isScoped" class="text-red">{{ g.adminNames || '—' }}</td>
            <td class="text-green">{{ g.editorNames || '—' }}</td>
            <td>{{ g.viewerNames || '—' }}</td>
            <td><button class="btn-link" @click="openGuildPerms(g)">指派權限</button></td>
          </tr>
          <tr v-if="guildRows.length === 0">
            <td :colspan="isScoped ? 8 : 9" class="empty-hint text-center">{{ allGuilds.length === 0 ? '暫無幫會資料' : '找不到符合的幫會' }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- 置中確認 Modal -->
    <div v-if="confirmState" class="modal-overlay" @click.self="resolveConfirm(false)">
      <div class="modal-card confirm-modal-card">
        <div class="confirm-modal-body">
          <div :class="['warning-icon-wrapper', { danger: confirmState.danger }]">
            <i class="mdi mdi-alert-circle warning-icon"></i>
          </div>
          <h3 class="confirm-title">{{ confirmState.title }}</h3>
          <p class="confirm-msg">{{ confirmState.message }}</p>
        </div>
        <div class="confirm-modal-footer">
          <button class="btn-secondary" @click="resolveConfirm(false)">取消</button>
          <button :class="['btn-primary', { 'btn-red': confirmState.danger }]" @click="resolveConfirm(true)">{{ confirmState.confirmText }}</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, nextTick } from 'vue'
import { supabase } from '../../utils/supabase'
import { notify } from '../../utils/notify'
import { adminScope, isScopedSuperAdmin } from '../../utils/permissions'
import { inbox, refreshInbox, setGuildOwner } from '../../utils/requestStore'
import GuildPicker from './GuildPicker.vue'
import AdminRequests from './AdminRequests.vue'

const props = defineProps({ initialTab: { type: String, default: '' } })
defineEmits(['back'])

const userList = ref([])
const currentUserId = ref(null)
const allGuilds = ref([])
const loading = ref(false)
const activeTab = ref(props.initialTab || 'accounts')
const requestsPanel = ref(null)
const guildManagers = ref([])
const savingOwner = ref(false)

const userKeyword = ref('')
const roleFilter = ref('')
const statusFilter = ref('')
const guildFilter = ref('')
const guildListKeyword = ref('')

const saving = ref({})
const savedAt = ref({})

// ---------- 目前操作者與管理範圍 ----------
const me = computed(() => userList.value.find(u => u.id === currentUserId.value) || null)
// 限定範圍的總管理員：資料庫只會回傳範圍內的幫會與帳號，這裡負責說明與鎖定按鈕
const isScoped = computed(() => isScopedSuperAdmin(me.value))
const visibleGuildIds = computed(() => new Set(allGuilds.value.map(g => g.id)))

const tabs = computed(() => [
  { key: 'accounts', label: '帳號與天數', icon: 'mdi-account-group', count: userList.value.length },
  { key: 'perms', label: '幫會權限指派', icon: 'mdi-shield-account', count: nonSuperCount.value },
  ...(isScoped.value ? [] : [{ key: 'scopes', label: '總管理員範圍', icon: 'mdi-account-key', count: superAdmins.value.length }]),
  { key: 'guilds', label: '幫會清單與編碼', icon: 'mdi-identifier', count: allGuilds.value.length },
  { key: 'requests', label: '建議與申請', icon: 'mdi-clipboard-list-outline', count: inbox.value.admin }
])

// ---------- 帳號的幫會 ----------
const uniq = (arr) => Array.from(new Set(arr.filter(Boolean)))
// 與資料庫一致：查看＋編輯＋舊欄位 guild_ids／guild_id 都算
const accessIds = (user) => uniq([
  ...(user.view_guild_ids || []), ...(user.edit_guild_ids || []), ...(user.guild_ids || []), user.guild_id
])
const visibleIds = (ids) => (ids || []).filter(id => visibleGuildIds.value.has(id))
// 範圍外幫會數（只有限定範圍的總管理員才會有；全部幫會時是已刪除的幫會，不顯示）
const hiddenCountOf = (ids) => (isScoped.value ? (ids || []).filter(id => !visibleGuildIds.value.has(id)).length : 0)
const hiddenCount = (user) => hiddenCountOf(accessIds(user))

const userScope = (user) => adminScope(user)
const scopeGuildCount = (user) => visibleIds(userScope(user)).length

const superAdmins = computed(() => userList.value.filter(u => u.role === 'super_admin'))
const nonSuperCount = computed(() => userList.value.filter(u => u.role !== 'super_admin').length)

// 限定範圍的總管理員會看到哪些帳號（與資料庫 admin_can_see_profile 一致）
const scopePreviewUsers = (admin) => {
  const scope = userScope(admin) || []
  return userList.value.filter(u => {
    if (u.role === 'super_admin') return false
    const ids = accessIds(u).filter(id => visibleGuildIds.value.has(id))
    return ids.length === 0 || ids.some(id => scope.includes(id))
  })
}

// ---------- 帳號操作權限 ----------
const canManageAccount = (user) => {
  if (!me.value || user.id === currentUserId.value) return false
  if (!isScoped.value) return true
  return user.role !== 'super_admin' && hiddenCount(user) === 0
}
const accountLockShort = (user) => {
  if (user.id === currentUserId.value) return '自己的帳號'
  if (user.role === 'super_admin') return '總管理員帳號'
  if (hiddenCount(user)) return '含範圍外幫會'
  return ''
}
const accountLockReason = (user) => {
  if (canManageAccount(user)) return ''
  if (user.id === currentUserId.value) return '不能修改自己的角色、狀態或刪除自己的帳號'
  if (user.role === 'super_admin') return '總管理員帳號只能由管理「全部幫會」的總管理員修改'
  return '這個帳號也屬於你管理範圍以外的幫會，角色、到期日與停權只能由管理「全部幫會」的總管理員修改'
}

// ---------- 篩選 ----------
const userMatchesGuild = (user, gid) => {
  if (!gid) return true
  if (gid === '__none__') return user.role !== 'super_admin' && accessIds(user).length === 0
  if (user.role === 'super_admin') {
    const scope = userScope(user)
    return scope === null || scope.includes(gid)
  }
  return accessIds(user).includes(gid)
}

// 角色篩選只用在「帳號與天數」分頁；權限分頁固定列出總管理員以外的帳號
const matchesFilters = (u, useRole) => {
  const k = userKeyword.value.trim().toLowerCase()
  if (k && !getUserDisplayName(u).toLowerCase().includes(k) && !(u.nickname || '').toLowerCase().includes(k) && !(u.email || '').toLowerCase().includes(k)) return false
  if (useRole && roleFilter.value && u.role !== roleFilter.value) return false
  if (statusFilter.value && getUserStatusClass(u) !== statusFilter.value) return false
  return userMatchesGuild(u, guildFilter.value)
}
const filteredUsers = computed(() => userList.value.filter(u => matchesFilters(u, true)))
const permUsers = computed(() => userList.value.filter(u => u.role !== 'super_admin' && matchesFilters(u, false)))

const filtersActive = computed(() => !!(userKeyword.value || roleFilter.value || statusFilter.value || guildFilter.value))
const clearFilters = () => {
  userKeyword.value = ''
  roleFilter.value = ''
  statusFilter.value = ''
  guildFilter.value = ''
}

const openUserPerms = (user) => {
  if (user.role === 'super_admin' && isScoped.value) return
  clearFilters()
  userKeyword.value = getUserDisplayName(user)
  activeTab.value = user.role === 'super_admin' && !isScoped.value ? 'scopes' : 'perms'
}
const openGuildPerms = (g) => {
  clearFilters()
  guildFilter.value = g.id
  activeTab.value = 'perms'
}

// ---------- 幫會清單 ----------
const guildLabel = (g) => (g.code ? `${g.name}（${g.code}）` : g.name)
const guildMatches = (g, keyword) => !keyword || (g.name || '').toLowerCase().includes(keyword) || (g.code || '').toLowerCase().includes(keyword)

const guildRows = computed(() => {
  const nameCount = new Map()
  allGuilds.value.forEach(g => nameCount.set(g.name, (nameCount.get(g.name) || 0) + 1))
  const keyword = guildListKeyword.value.trim().toLowerCase()
  const others = userList.value.filter(u => u.role !== 'super_admin')

  return allGuilds.value
    .map(g => {
      const creator = userList.value.find(u => u.id === g.created_by)
      const editors = others.filter(u => (u.edit_guild_ids || []).includes(g.id))
      const viewers = others.filter(u => !(u.edit_guild_ids || []).includes(g.id) && accessIds(u).includes(g.id))
      const admins = superAdmins.value.filter(a => userScope(a) === null || userScope(a).includes(g.id))
      const managers = guildManagers.value.filter(m => m.guild_id === g.id)
      const nameOf = (id) => { const u = userList.value.find(x => x.id === id); return u ? getUserDisplayName(u) : '（看不到的帳號）' }
      const ownerIds = managers.filter(m => m.kind === 'owner').map(m => m.user_id)
      return {
        ...g,
        // 幫會主要有編輯權且帳號使用中才有效（與資料庫 is_active_guild_manager 一致）
        owners: ownerIds.map(id => ({ user_id: id, name: nameOf(id), valid: editors.some(u => u.id === id && getUserStatusClass(u) === 'active') })),
        ownerOptions: editors.filter(u => !ownerIds.includes(u.id) && getUserStatusClass(u) === 'active'),
        reviewerNames: managers.filter(m => m.kind === 'reviewer').map(m => nameOf(m.user_id)).join('、'),
        sameNameCount: nameCount.get(g.name) || 1,
        creatorName: creator ? getUserDisplayName(creator) : (g.created_by ? (isScoped.value ? '（範圍外的帳號）' : '（已刪除的帳號）') : '—'),
        adminNames: admins.map(a => getUserDisplayName(a) + (userScope(a) === null ? '' : '（限定）')).join('、'),
        editorNames: editors.map(getUserDisplayName).join('、'),
        viewerNames: viewers.map(getUserDisplayName).join('、')
      }
    })
    .filter(g => guildMatches(g, keyword) || g.creatorName.toLowerCase().includes(keyword))
})

// ---------- 幫會主 ----------
const saveOwner = async (g, userId, on) => {
  savingOwner.value = true
  const { error } = await setGuildOwner(g.id, userId, on)
  savingOwner.value = false
  if (error) return notify('設定幫會主失敗：' + error)
  notify(on ? '已指定幫會主' : '已取消幫會主', 'success')
  fetchManagers()
  refreshInbox()
}
const addOwner = async (g, event) => {
  const user = userList.value.find(u => u.id === event.target.value)
  event.target.value = ''
  if (!user) return
  const ok = await askConfirm({
    title: '指定幫會主',
    message: `確定要讓【${getUserDisplayName(user)}】成為「${guildLabel(g)}」的幫會主嗎？對方可以讓別人查看或編輯這個幫會，也可以指定審核人。`,
    confirmText: '確定指定'
  })
  if (ok) saveOwner(g, user.id, true)
}
const removeOwner = async (g, owner) => {
  const ok = await askConfirm({
    title: '取消幫會主',
    message: `確定要取消【${owner.name}】在「${guildLabel(g)}」的幫會主身分嗎？對方原本的查看與編輯權不變。`,
    confirmText: '確定取消',
    danger: true
  })
  if (ok) saveOwner(g, owner.user_id, false)
}

// ---------- 建議與申請 ----------
const openRequestAccount = async (request) => {
  const user = userList.value.find(u => u.id === request.user_id)
  if (!user) return notify('找不到這個帳號，可能已刪除，請重新整理。')
  clearFilters()
  await nextTick()
  userKeyword.value = getUserDisplayName(user)
  activeTab.value = request.kind === 'guild_access' ? 'perms' : 'accounts'
}

// ---------- 讀取 ----------
const fetchManagers = async () => {
  const { data, error } = await supabase.from('guild_managers').select('*').order('created_at', { ascending: true })
  if (error) return notify('讀取幫會主失敗：' + error.message)
  guildManagers.value = data || []
}

const fetchData = async () => {
  loading.value = true
  fetchManagers()
  refreshInbox()
  requestsPanel.value?.reload()
  try {
    const { data: { session } } = await supabase.auth.getSession()
    currentUserId.value = session?.user?.id || null

    const [{ data: guildsData, error: guildError }, { data: profilesData, error: profileError }] = await Promise.all([
      supabase.from('guilds').select('*').order('created_at', { ascending: true }),
      supabase.from('profiles').select('*').order('updated_at', { ascending: false })
    ])
    if (guildError || profileError) notify('讀取控制台資料失敗：' + (guildError || profileError).message)
    if (guildsData) allGuilds.value = guildsData

    if (profilesData) {
      userList.value = profilesData.map(p => {
        const defaultGuilds = p.guild_ids || (p.guild_id ? [p.guild_id] : [])
        return {
          ...p,
          view_guild_ids: Array.isArray(p.view_guild_ids) && p.view_guild_ids.length > 0 ? [...p.view_guild_ids] : [...defaultGuilds],
          edit_guild_ids: [...(p.edit_guild_ids || [])],
          status: p.status || '使用中'
        }
      })
    }
  } finally {
    loading.value = false
  }
}

const getUserDisplayName = (user) => user.username || (user.email ? user.email.split('@')[0] : user.id.slice(0, 8))

const getRoleLabel = (role) => {
  if (role === 'super_admin') return '總管理員'
  if (role === 'guild_admin') return '幫主/統戰'
  return '一般幫眾'
}

// ---------- 確認視窗 ----------
const confirmState = ref(null)
const askConfirm = ({ title, message, confirmText = '確定', danger = false }) =>
  new Promise(resolve => { confirmState.value = { title, message, confirmText, danger, resolve } })
const resolveConfirm = (ok) => {
  const state = confirmState.value
  confirmState.value = null
  state?.resolve(ok)
}

// ---------- 儲存狀態 ----------
const timers = {}
const markSaving = (id, on) => { saving.value = { ...saving.value, [id]: on } }
const flashSaved = (id) => {
  savedAt.value = { ...savedAt.value, [id]: Date.now() }
  clearTimeout(timers[id])
  timers[id] = setTimeout(() => {
    const next = { ...savedAt.value }
    delete next[id]
    savedAt.value = next
  }, 1800)
}

const updateProfile = async (user, payload) => {
  markSaving(user.id, true)
  try {
    const { data, error } = await supabase.from('profiles').update(payload).eq('id', user.id).select('id')
    if (error) return error.message
    if (!data || data.length === 0) return '沒有權限修改這個帳號'
    flashSaved(user.id)
    return null
  } finally {
    markSaving(user.id, false)
  }
}

// ---------- 幫會查看／編輯權限 ----------
const saveGuildAccess = async (user, type, nextIds) => {
  const prevView = [...user.view_guild_ids]
  const prevEdit = [...user.edit_guild_ids]
  let view = [...prevView]
  let edit = [...prevEdit]

  if (type === 'view') {
    view = nextIds
    // 取消查看＝一併取消該幫會的編輯
    const removed = prevView.filter(id => !view.includes(id))
    edit = edit.filter(id => !removed.includes(id))
  } else {
    edit = nextIds
    // 可編輯一定可查看
    edit.forEach(id => { if (!view.includes(id)) view.push(id) })
  }

  user.view_guild_ids = view
  user.edit_guild_ids = edit
  const prevGuildIds = user.guild_ids
  const prevGuildId = user.guild_id
  const guildId = view.includes(user.guild_id) ? user.guild_id : (view[0] || null)
  user.guild_ids = view
  user.guild_id = guildId

  const err = await updateProfile(user, { view_guild_ids: view, edit_guild_ids: edit, guild_ids: view, guild_id: guildId })
  if (err) {
    user.view_guild_ids = prevView
    user.edit_guild_ids = prevEdit
    user.guild_ids = prevGuildIds
    user.guild_id = prevGuildId
    notify('變更幫會權限失敗：' + err)
  }
}

// ---------- 總管理員範圍 ----------
const setScopeMode = async (admin, event) => {
  const select = event.target
  const name = getUserDisplayName(admin)
  const current = userScope(admin)
  const toAll = select.value === 'all'
  const revert = () => { select.value = current === null ? 'all' : 'limited' }
  if (toAll === (current === null)) return

  const ok = await askConfirm(toAll
    ? { title: '改為管理全部幫會', message: `確定要讓【${name}】管理全部幫會（含日後新增的幫會）嗎？對方將看得到所有幫會與帳號。`, confirmText: '改為全部幫會', danger: true }
    : { title: '限定管理範圍', message: `確定要限定【${name}】的管理範圍嗎？限定後請在右側勾選對方可以管理的幫會；尚未勾選前，對方看不到任何幫會。`, confirmText: '限定範圍' })
  if (!ok) return revert()

  const next = toAll ? null : []
  const err = await updateProfile(admin, { admin_guild_scope: next })
  if (err) {
    revert()
    return notify('變更管理範圍失敗：' + err)
  }
  admin.admin_guild_scope = next
}

const saveScope = async (admin, ids) => {
  const prev = admin.admin_guild_scope
  admin.admin_guild_scope = ids
  const err = await updateProfile(admin, { admin_guild_scope: ids })
  if (err) {
    admin.admin_guild_scope = prev
    notify('變更管理範圍失敗：' + err)
  }
}

// ---------- 帳號操作 ----------
const updateUserRole = async (user, event) => {
  const select = event.target
  const nextRole = select.value
  const name = getUserDisplayName(user)

  if (!canManageAccount(user)) {
    select.value = user.role
    return notify(accountLockReason(user) || '不能變更這個帳號的角色。')
  }

  let message = `確定要將【${name}】的角色改為「${getRoleLabel(nextRole)}」嗎？`
  if (nextRole === 'super_admin') {
    const scope = userScope({ ...user, role: 'super_admin' })
    message += scope === null
      ? '對方將可以管理全部幫會；如需限定，請到「總管理員範圍」分頁設定。'
      : `對方將沿用先前的限定範圍（${visibleIds(scope).length} 個幫會），可到「總管理員範圍」分頁調整。`
  }
  const ok = await askConfirm({ title: '變更角色', message, confirmText: '確定變更', danger: nextRole === 'super_admin' || user.role === 'super_admin' })
  if (!ok) {
    select.value = user.role
    return
  }

  const err = await updateProfile(user, { role: nextRole })
  if (err) {
    select.value = user.role
    return notify('變更角色失敗：' + err)
  }
  user.role = nextRole
}

const toggleBanStatus = async (user) => {
  if (!canManageAccount(user)) return notify(accountLockReason(user))
  const nextStatus = user.status === '已停權' ? '使用中' : '已停權'
  if (nextStatus === '已停權') {
    const ok = await askConfirm({ title: '停權帳號', message: `確定要停權【${getUserDisplayName(user)}】嗎？停權後對方將無法使用系統。`, confirmText: '確定停權', danger: true })
    if (!ok) return
  }
  const err = await updateProfile(user, { status: nextStatus })
  if (err) return notify('變更狀態失敗：' + err)
  user.status = nextStatus
}

const addDays = async (user, days) => {
  if (!canManageAccount(user)) return notify(accountLockReason(user))
  const base = !user.expire_at || new Date(user.expire_at) < new Date() ? new Date() : new Date(user.expire_at)
  base.setDate(base.getDate() + days)
  const newExpire = base.toISOString()

  const err = await updateProfile(user, { expire_at: newExpire })
  if (err) return notify('延長天數失敗：' + err)
  user.expire_at = newExpire
  notify(`已為【${getUserDisplayName(user)}】延長 ${days} 天，到期日 ${formatDate(newExpire)}`)
}

const setPermanent = async (user) => {
  if (!canManageAccount(user)) return notify(accountLockReason(user))
  const permanentDate = '2099-12-31T23:59:59.000Z'
  const err = await updateProfile(user, { expire_at: permanentDate })
  if (err) return notify('設定永久授權失敗：' + err)
  user.expire_at = permanentDate
  notify(`已為【${getUserDisplayName(user)}】設定永久授權！`)
}

const confirmDeleteUser = async (user) => {
  if (!canManageAccount(user)) return notify(accountLockReason(user))
  const name = getUserDisplayName(user)
  const ok = await askConfirm({ title: '刪除帳號', message: `確定要刪除帳號「${name}」嗎？刪除後對方將無法再登入，且無法恢復。`, confirmText: '確定刪除', danger: true })
  if (!ok) return
  // 透過資料庫函式刪除登入帳號本身（帳號資料會一併刪除）
  const { error } = await supabase.rpc('admin_delete_user', { target: user.id })
  if (error) return notify('刪除帳號失敗：' + error.message)
  userList.value = userList.value.filter(u => u.id !== user.id)
  notify(`已刪除帳號「${name}」`)
}

// ---------- 顯示 ----------
const formatDate = (dateStr) => (dateStr ? dateStr.split('T')[0] : '—')
const formatExpire = (user) => {
  if (user.role === 'super_admin') return '永久'
  if (user.expire_at && user.expire_at.startsWith('2099')) return '永久'
  return formatDate(user.expire_at)
}

const getUserStatusClass = (user) => {
  if (user.status === '已停權') return 'banned'
  if (user.role !== 'super_admin' && user.expire_at && new Date(user.expire_at) < new Date()) return 'expired'
  return 'active'
}
const getUserStatusLabel = (user) => ({ banned: '已停權', expired: '已到期', active: '使用中' })[getUserStatusClass(user)]

onMounted(fetchData)
</script>

<style scoped>
.admin-dashboard { padding: 20px; background: var(--c-page); min-height: 85vh; font-size: 13px; color: var(--c-text); }
.admin-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; border-bottom: 1px solid var(--c-border-strong); padding-bottom: 12px; }
.header-main { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.admin-header h2 { margin: 0; font-size: 17px; color: var(--c-text); }
.header-actions { display: flex; gap: 8px; flex-shrink: 0; }

.scope-banner { display: inline-flex; align-items: flex-start; gap: 6px; padding: 6px 10px; border-radius: 6px; font-size: 12px; line-height: 1.6; border: 1px solid; }
.scope-banner .mdi { font-size: 16px; line-height: 1.2; }
.scope-banner.full { background: var(--c-danger-soft); border-color: var(--c-danger-border); color: var(--c-danger-text); }
.scope-banner.limited { background: var(--c-warn-soft); border-color: var(--c-warn-border); color: var(--c-warn-text); }

.admin-tabs { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 14px; border-bottom: 1px solid var(--c-border); }
.tab-btn { display: inline-flex; align-items: center; gap: 6px; padding: 8px 14px; border: none; border-bottom: 2px solid transparent; background: none; color: var(--c-text-3); font-size: 13px; font-weight: 600; cursor: pointer; margin-bottom: -1px; }
.tab-btn:hover { color: var(--c-text); }
.tab-btn.active { color: var(--c-primary-text); border-bottom-color: var(--c-primary-text); }
.tab-count { background: var(--c-surface-3); color: var(--c-text-3); padding: 0 7px; border-radius: 10px; font-size: 11px; }
.tab-btn.active .tab-count { background: var(--c-primary-soft); color: var(--c-primary-text); }

.filter-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 12px; }
.filter-search { display: flex; align-items: center; gap: 4px; padding: 0 8px; border: 1px solid var(--c-border-strong); border-radius: 6px; background: var(--c-surface); }
.filter-search .mdi { color: var(--c-muted); }
.filter-search input { border: none; outline: none; background: transparent; color: var(--c-text); padding: 6px 2px; font-size: 12px; width: 160px; }
.filter-select { padding: 6px 8px; border: 1px solid var(--c-border-strong); border-radius: 6px; background: var(--c-surface); color: var(--c-text); font-size: 12px; outline: none; max-width: 240px; }
.filter-count { color: var(--c-muted); font-size: 12px; }

.admin-section-card { background: var(--c-surface); border-radius: 8px; border: 1px solid var(--c-border); padding: 14px 16px; box-shadow: 0 1px 3px rgba(0,0,0,0.04); margin-top: 12px; }
.section-header { display: flex; align-items: center; gap: 10px; }
.section-hint { margin: 0 0 4px; padding: 8px 10px; border-radius: 6px; background: var(--c-surface-2); color: var(--c-text-3); font-size: 12px; line-height: 1.6; }
.section-hint .mdi { color: var(--c-primary-text); }
.section-foot { margin: 10px 0 0; color: var(--c-muted); font-size: 12px; }
.sub-hint { font-size: 12px; color: var(--c-muted); }

.admin-table { width: 100%; border-collapse: collapse; margin-top: 10px; }
.admin-table th, .admin-table td { border: 1px solid var(--c-border); padding: 8px 10px; text-align: left; vertical-align: middle; }
.admin-table th { background: var(--c-surface-2); color: var(--c-text-3); font-weight: 600; }
.admin-table tr.row-self td { background: var(--c-primary-soft-2); }

.self-tag { margin-left: 4px; font-size: 10px; padding: 1px 6px; border-radius: 8px; background: var(--c-primary-soft); color: var(--c-primary-text); font-weight: bold; }
.role-badge { margin-top: 4px; padding: 1px 7px; border-radius: 4px; font-size: 11px; font-weight: bold; display: inline-block; }
.role-badge.super_admin { background: var(--c-danger-soft); color: var(--c-danger-text); }
.role-badge.guild_admin { background: var(--c-primary-soft); color: var(--c-primary-text); }
.role-badge.member { background: var(--c-surface-3); color: var(--c-text-3); }

.guild-summary { display: flex; flex-wrap: wrap; gap: 4px; background: none; border: none; padding: 0; cursor: pointer; text-align: left; }
.mini-tag { padding: 1px 7px; border-radius: 10px; font-size: 11px; font-weight: 600; background: var(--c-primary-soft); color: var(--c-primary-text); white-space: nowrap; }
.mini-tag.tag-success { background: var(--c-success-soft); color: var(--c-success-text); }
.mini-tag.tag-warn { background: var(--c-warn-soft); color: var(--c-warn-text); }
.mini-tag.tag-danger { background: var(--c-danger-soft); color: var(--c-danger-text); }
.mini-tag.tag-muted { background: var(--c-surface-3); color: var(--c-muted); font-weight: normal; }
.guild-summary:hover .mini-tag { filter: brightness(0.96); text-decoration: underline; }

.lock-hint { display: flex; align-items: center; gap: 4px; color: var(--c-muted); font-size: 12px; }
.all-hint { color: var(--c-danger-text); font-weight: bold; font-size: 12px; display: flex; align-items: center; gap: 4px; }
.warn-line { margin-top: 4px; color: var(--c-warn-text); font-size: 12px; }

.scope-select { width: 100%; padding: 6px; font-weight: 600; }
.scope-select.mode-all { color: var(--c-danger-text); }
.scope-select.mode-limited { color: var(--c-warn-text); }
.guild-summary:disabled { cursor: default; }
.preview-cell { font-size: 12px; color: var(--c-text-2); }
.preview-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
/* 選單與預覽固定靠上：選取幫會後預覽變長時，選單位置不變 */
.admin-table.align-top td { vertical-align: top; }
.preview-names { color: var(--c-muted); margin-top: 2px; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }

.save-cell { white-space: nowrap; }
.save-state { font-size: 12px; color: var(--c-muted); }
.save-state.ok { color: var(--c-success-text); }

.owner-cell { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
.owner-tag { display: inline-flex; align-items: center; gap: 2px; }
.owner-tag button { background: none; border: none; color: inherit; cursor: pointer; padding: 0 2px; }
.guild-code { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 11px; color: var(--c-muted); background: var(--c-surface-3); padding: 1px 6px; border-radius: 4px; white-space: nowrap; }
.dup-tag { margin-left: 6px; font-size: 10px; font-weight: bold; color: var(--c-warn-text); background: var(--c-warn-soft); padding: 1px 6px; border-radius: 8px; }
.list-search { margin-left: auto; padding: 5px 8px; border: 1px solid var(--c-border-strong); border-radius: 4px; background: var(--c-surface); color: var(--c-text); font-size: 12px; outline: none; width: 200px; }
.text-green { color: var(--c-success-text); }
.empty-hint { padding: 12px; color: var(--c-faint); font-size: 12px; }

.status-cell-group { display: flex; align-items: center; }
.status-tag { padding: 2px 8px; border-radius: 4px; font-size: 11px; font-weight: bold; }
.status-tag.active { background: var(--c-success-soft); color: var(--c-success-text); }
.status-tag.expired { background: var(--c-danger-soft); color: var(--c-danger-text); }
.status-tag.banned { background: var(--c-danger-soft); color: var(--c-danger-text); border: 1px solid var(--c-danger-border); }

.action-btn-group { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.btn-sm { background: var(--c-primary-soft); border: 1px solid var(--c-primary-border); color: var(--c-primary-text); padding: 4px 8px; border-radius: 4px; cursor: pointer; font-size: 11px; }
.btn-sm:hover { background: var(--c-primary-soft-2); }
.btn-secondary { display: inline-flex; align-items: center; gap: 4px; background: var(--c-surface-3); border: 1px solid var(--c-border-strong); padding: 6px 12px; border-radius: 6px; cursor: pointer; color: var(--c-text-2); font-size: 12px; }
.btn-secondary:disabled { opacity: 0.6; cursor: default; }
.select-sm { padding: 4px; border-radius: 4px; border: 1px solid var(--c-border-strong); outline: none; background: var(--c-surface); color: var(--c-text); }
.select-sm:disabled { opacity: 0.6; cursor: not-allowed; }
.btn-link-sm { background: none; border: none; color: #3b82f6; cursor: pointer; font-size: 12px; }
.btn-link-sm:disabled { color: var(--c-faint); cursor: not-allowed; }

/* Modal */
.modal-overlay { position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; background: rgba(0,0,0,0.3); display: flex; justify-content: center; align-items: center; z-index: 200; }
.modal-card { background: var(--c-surface); border-radius: 12px; padding: 20px; color: var(--c-text); }
.confirm-modal-card { width: 400px; max-width: calc(100vw - 32px); text-align: center; padding: 24px; box-sizing: border-box; }
.confirm-modal-body { display: flex; flex-direction: column; align-items: center; gap: 12px; }
.warning-icon-wrapper { width: 48px; height: 48px; border-radius: 50%; background: var(--c-warn-soft); display: flex; align-items: center; justify-content: center; }
.warning-icon-wrapper.danger { background: var(--c-danger-soft); }
.warning-icon { font-size: 28px; color: var(--c-warn-text); }
.warning-icon-wrapper.danger .warning-icon { color: var(--c-danger-text); }
.confirm-title { margin: 0; font-size: 16px; color: var(--c-text); }
.confirm-msg { margin: 0; font-size: 13px; color: var(--c-muted); line-height: 1.6; }
.confirm-modal-footer { display: flex; justify-content: center; gap: 12px; margin-top: 20px; }

.btn-primary { background: #3b82f6; color: white; border: none; padding: 6px 16px; border-radius: 6px; font-size: 12px; cursor: pointer; }
.btn-primary.btn-red { background: #ef4444; }
.btn-link { background: none; border: none; color: #3b82f6; cursor: pointer; font-size: 12px; padding: 0; }

.margin-l { margin-left: 6px; }
.font-bold { font-weight: bold; }
.text-red { color: #ef4444; }
.text-center { text-align: center; }
.nickname-sub { font-size: 11px; font-weight: normal; color: var(--c-muted); margin-top: 2px; }
</style>
