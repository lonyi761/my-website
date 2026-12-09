<template>
  <div class="admin-dashboard">
    <div class="admin-header">
      <h2>總管理員控制台 - 帳號權限與多幫會指派</h2>
      <button class="btn-secondary" @click="$emit('back')">返回系統</button>
    </div>

    <!-- 區塊一：註冊人員與天數狀態管理 -->
    <div class="admin-section-card margin-t">
      <div class="section-header">
        <h3><i class="mdi mdi-account-group margin-r"></i> 註冊人員與天數狀態管理</h3>
        <span class="count-badge">共 {{ userList.length }} 人</span>
      </div>

      <div class="table-container margin-t">
        <table class="admin-table">
          <thead>
            <tr>
              <th width="140">帳號 (ID)</th>
              <th width="140">全局角色權限</th>
              <th width="130">到期時間</th>
              <th width="110">帳號狀態</th>
              <th>授權天數與帳號操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="user in userList" :key="'user_' + user.id">
              <td class="font-bold">{{ getUserDisplayName(user) }}</td>
              
              <!-- 角色權限 -->
              <td>
                <select :value="user.role" @change="updateUserRole(user, $event)" class="select-sm">
                  <option value="member">一般幫眾</option>
                  <option value="guild_admin">幫主/統戰</option>
                  <option value="super_admin">總管理員</option>
                </select>
              </td>

              <td>{{ formatDate(user.expire_at) }}</td>

              <!-- 狀態與停權按鈕 -->
              <td>
                <div class="status-cell-group">
                  <span :class="['status-tag', getUserStatusClass(user)]">
                    {{ getUserStatusLabel(user) }}
                  </span>
                  <button class="btn-link-sm margin-l" @click="toggleBanStatus(user)">
                    {{ user.status === '已停權' ? '恢復' : '停權' }}
                  </button>
                </div>
              </td>

              <!-- 授權操作 -->
              <td>
                <div class="action-btn-group">
                  <button class="btn-sm" @click="addDays(user, 30)">+30天</button>
                  <button class="btn-sm margin-l" @click="addDays(user, 90)">+90天</button>
                  <button class="btn-sm margin-l" @click="setPermanent(user)">永久授權</button>
                  <button class="btn-link text-red font-bold margin-l" @click="confirmDeleteUser(user)">刪除帳號</button>
                </div>
              </td>
            </tr>
            <tr v-if="userList.length === 0">
              <td colspan="5" class="empty-hint text-center">暫無註冊人員數據</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- 區塊二：幫會查看與編輯權限指派 -->
    <div class="admin-section-card margin-t">
      <div class="section-header">
        <h3><i class="mdi mdi-shield-account margin-r"></i> 幫會查看與編輯權限指派</h3>
        <span class="sub-hint">針對各使用者個別配置「可查看」與「可編輯」的幫會權限</span>
      </div>

      <div class="table-container margin-t">
        <table class="admin-table">
          <thead>
            <tr>
              <th width="140">帳號 (ID)</th>
              <th width="130">全局角色</th>
              <th>授權【可查看】幫會 (多選)</th>
              <th>授權【可編輯】幫會 (多選)</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="user in userList" :key="'perm_' + user.id">
              <td class="font-bold">{{ getUserDisplayName(user) }}</td>
              <td>
                <span :class="['role-badge', user.role]">
                  {{ getRoleLabel(user.role) }}
                </span>
              </td>

              <!-- 可查看幫會複選下拉 -->
              <td>
                <div v-if="user.role === 'super_admin'" class="super-admin-hint">
                  <i class="mdi mdi-check-all"></i> 總管理員具備全幫會查看權限
                </div>
                <div v-else class="multi-guild-picker" @click.stop>
                  <div class="picker-trigger" @click="toggleDropdown(user.id, 'view')">
                    <span class="selected-text">{{ getAssignedGuildNames(user.view_guild_ids) }}</span>
                    <i class="mdi mdi-chevron-down"></i>
                  </div>

                  <div v-if="activeDropdownKey === (user.id + '_view')" class="picker-dropdown">
                    <input v-model="pickerKeyword" class="picker-search" placeholder="搜尋幫會名稱或編碼" />
                    <div 
                      v-for="g in pickerGuilds" 
                      :key="'v_' + g.id" 
                      class="dropdown-checkbox-item"
                      @click="toggleGuildSelection(user, g.id, 'view')"
                    >
                      <input 
                        type="checkbox" 
                        :checked="isGuildInArray(user.view_guild_ids, g.id)" 
                        @click.stop="toggleGuildSelection(user, g.id, 'view')"
                      />
                      <span>{{ g.name }}</span>
                      <span class="guild-code">{{ g.code }}</span>
                    </div>
                    <div v-if="allGuilds.length === 0" class="empty-hint">暫無幫會資料</div>
                    <div v-else-if="pickerGuilds.length === 0" class="empty-hint">找不到符合的幫會</div>
                  </div>
                </div>
              </td>

              <!-- 可編輯幫會複選下拉 -->
              <td>
                <div v-if="user.role === 'super_admin'" class="super-admin-hint">
                  <i class="mdi mdi-check-all"></i> 總管理員具備全幫會編輯權限
                </div>
                <div v-else class="multi-guild-picker" @click.stop>
                  <div class="picker-trigger edit-trigger" @click="toggleDropdown(user.id, 'edit')">
                    <span class="selected-text text-green">{{ getAssignedGuildNames(user.edit_guild_ids) }}</span>
                    <i class="mdi mdi-chevron-down"></i>
                  </div>

                  <div v-if="activeDropdownKey === (user.id + '_edit')" class="picker-dropdown">
                    <input v-model="pickerKeyword" class="picker-search" placeholder="搜尋幫會名稱或編碼" />
                    <div 
                      v-for="g in pickerGuilds" 
                      :key="'e_' + g.id" 
                      class="dropdown-checkbox-item"
                      @click="toggleGuildSelection(user, g.id, 'edit')"
                    >
                      <input 
                        type="checkbox" 
                        :checked="isGuildInArray(user.edit_guild_ids, g.id)" 
                        @click.stop="toggleGuildSelection(user, g.id, 'edit')"
                      />
                      <span>{{ g.name }}</span>
                      <span class="guild-code">{{ g.code }}</span>
                    </div>
                    <div v-if="allGuilds.length === 0" class="empty-hint">暫無幫會資料</div>
                    <div v-else-if="pickerGuilds.length === 0" class="empty-hint">找不到符合的幫會</div>
                  </div>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- 區塊三：幫會清單與編碼 -->
    <div class="admin-section-card margin-t">
      <div class="section-header">
        <h3><i class="mdi mdi-identifier margin-r"></i> 幫會清單與編碼</h3>
        <span class="count-badge">共 {{ allGuilds.length }} 個</span>
        <span class="sub-hint">幫會名稱可重複，指派權限時請以編碼確認；編碼只在此控制台顯示</span>
        <input v-model="guildListKeyword" class="list-search" placeholder="搜尋名稱、編碼或建立者" />
      </div>

      <div class="table-container margin-t">
        <table class="admin-table">
          <thead>
            <tr>
              <th width="90">編碼</th>
              <th>幫會名稱</th>
              <th width="140">建立者</th>
              <th width="130">建立時間</th>
              <th>可編輯的帳號</th>
              <th>僅可查看的帳號</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="g in guildRows" :key="'g_' + g.id">
              <td><span class="guild-code">{{ g.code || '—' }}</span></td>
              <td class="font-bold">
                {{ g.name }}
                <span v-if="g.sameNameCount > 1" class="dup-tag" :title="'共有 ' + g.sameNameCount + ' 個幫會使用這個名稱'">重名 ×{{ g.sameNameCount }}</span>
              </td>
              <td>{{ g.creatorName }}</td>
              <td>{{ formatDate(g.created_at) }}</td>
              <td class="text-green">{{ g.editorNames || '—' }}</td>
              <td>{{ g.viewerNames || '—' }}</td>
            </tr>
            <tr v-if="guildRows.length === 0">
              <td colspan="6" class="empty-hint text-center">{{ allGuilds.length === 0 ? '暫無幫會資料' : '找不到符合的幫會' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- 置中刪除確認 Modal -->
    <div v-if="showConfirmModal" class="modal-overlay" @click.self="showConfirmModal = false">
      <div class="modal-card confirm-modal-card">
        <div class="confirm-modal-body">
          <div class="warning-icon-wrapper">
            <i class="mdi mdi-alert-circle warning-icon"></i>
          </div>
          <h3 class="confirm-title">{{ confirmTitle }}</h3>
          <p class="confirm-msg">{{ confirmMessage }}</p>
        </div>
        <div class="confirm-modal-footer">
          <button class="btn-secondary" @click="showConfirmModal = false">取消</button>
          <button class="btn-primary btn-red" @click="executeConfirmAction">確定刪除</button>
        </div>
      </div>
    </div>

  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { supabase } from '../../utils/supabase'
import { notify } from '../../utils/notify'

defineEmits(['back'])

const userList = ref([])
const currentUserId = ref(null)
const allGuilds = ref([])
const activeDropdownKey = ref(null)
const pickerKeyword = ref('')
const guildListKeyword = ref('')

// 刪除確認 Modal
const showConfirmModal = ref(false)
const confirmTitle = ref('')
const confirmMessage = ref('')
let confirmActionCallback = null

const triggerConfirmModal = (title, message, onConfirm) => {
  confirmTitle.value = title
  confirmMessage.value = message
  confirmActionCallback = onConfirm
  showConfirmModal.value = true
}

const executeConfirmAction = () => {
  if (confirmActionCallback) confirmActionCallback()
  showConfirmModal.value = false
}

const toggleDropdown = (userId, type) => {
  const key = `${userId}_${type}`
  activeDropdownKey.value = activeDropdownKey.value === key ? null : key
  pickerKeyword.value = ''
}

// 幫會名稱可重複，以編碼（例：G0012）區分；名稱或編碼皆可搜尋
const guildMatches = (g, keyword) => {
  const k = keyword.trim().toLowerCase()
  return !k || (g.name || '').toLowerCase().includes(k) || (g.code || '').toLowerCase().includes(k)
}
const guildLabel = (g) => g.code ? `${g.name}（${g.code}）` : g.name

const pickerGuilds = computed(() => allGuilds.value.filter(g => guildMatches(g, pickerKeyword.value)))

const guildRows = computed(() => {
  const nameCount = new Map()
  allGuilds.value.forEach(g => nameCount.set(g.name, (nameCount.get(g.name) || 0) + 1))
  const keyword = guildListKeyword.value.trim().toLowerCase()

  return allGuilds.value
    .map(g => {
      const creator = userList.value.find(u => u.id === g.created_by)
      const others = userList.value.filter(u => u.role !== 'super_admin')
      const editors = others.filter(u => isGuildInArray(u.edit_guild_ids, g.id))
      const viewers = others.filter(u => !isGuildInArray(u.edit_guild_ids, g.id) && isGuildInArray(u.view_guild_ids, g.id))
      return {
        ...g,
        sameNameCount: nameCount.get(g.name) || 1,
        creatorName: creator ? getUserDisplayName(creator) : (g.created_by ? '（已刪除的帳號）' : '—'),
        editorNames: editors.map(getUserDisplayName).join('、'),
        viewerNames: viewers.map(getUserDisplayName).join('、')
      }
    })
    .filter(g => guildMatches(g, keyword) || g.creatorName.toLowerCase().includes(keyword))
})

const fetchData = async () => {
  const { data: { session } } = await supabase.auth.getSession()
  currentUserId.value = session?.user?.id || null

  // 1. 撈取所有幫會
  const { data: guildsData } = await supabase.from('guilds').select('*').order('created_at', { ascending: true })
  if (guildsData) allGuilds.value = guildsData

  // 2. 撈取使用者 Profile 並相容歷史欄位
  const { data: profilesData } = await supabase
    .from('profiles')
    .select('*')
    .order('updated_at', { ascending: false })

  if (profilesData) {
    userList.value = profilesData.map(p => {
      const defaultGuilds = p.guild_ids || (p.guild_id ? [p.guild_id] : [])
      return {
        ...p,
        view_guild_ids: Array.isArray(p.view_guild_ids) && p.view_guild_ids.length > 0 ? p.view_guild_ids : defaultGuilds,
        edit_guild_ids: Array.isArray(p.edit_guild_ids) ? p.edit_guild_ids : (p.role === 'guild_admin' ? defaultGuilds : []),
        status: p.status || '使用中'
      }
    })
  }
}

const getUserDisplayName = (user) => {
  return user.username || (user.email ? user.email.split('@')[0] : user.id.slice(0, 8))
}

const getRoleLabel = (role) => {
  if (role === 'super_admin') return '總管理員'
  if (role === 'guild_admin') return '幫主/統戰'
  return '一般幫眾'
}

const getAssignedGuildNames = (guildIdsArr) => {
  if (!Array.isArray(guildIdsArr) || guildIdsArr.length === 0) return '未指派幫會 (點擊選擇)'
  const names = allGuilds.value
    .filter(g => guildIdsArr.includes(g.id))
    .map(guildLabel)
  return names.length > 0 ? names.join('、') : '未指派幫會 (點擊選擇)'
}

const isGuildInArray = (arr, guildId) => Array.isArray(arr) && arr.includes(guildId)

// 切換「查看」或「編輯」幫會勾選並更新 Supabase
const toggleGuildSelection = async (user, guildId, type) => {
  const targetProp = type === 'view' ? 'view_guild_ids' : 'edit_guild_ids'
  if (!Array.isArray(user[targetProp])) user[targetProp] = []

  const idx = user[targetProp].indexOf(guildId)
  if (idx > -1) {
    user[targetProp].splice(idx, 1)
  } else {
    user[targetProp].push(guildId)
    // 若勾選了可編輯，自動幫其勾選可查看，確保權限一致
    if (type === 'edit' && !user.view_guild_ids.includes(guildId)) {
      user.view_guild_ids.push(guildId)
    }
  }

  const payload = {
    view_guild_ids: user.view_guild_ids,
    edit_guild_ids: user.edit_guild_ids,
    guild_ids: user.view_guild_ids,
    guild_id: user.view_guild_ids[0] || null
  }

  const { error } = await supabase.from('profiles').update(payload).eq('id', user.id)
  if (error) {
    notify('變更幫會權限失敗：' + error.message)
  }
}

const updateUserRole = async (user, event) => {
  const select = event.target
  const nextRole = select.value
  const name = getUserDisplayName(user)

  if (user.id === currentUserId.value) {
    select.value = user.role
    return notify('不能變更自己的角色，以免失去總管理員權限。')
  }
  if (!confirm(`確定要將【${name}】的角色改為「${getRoleLabel(nextRole)}」嗎？`)) {
    select.value = user.role
    return
  }

  const { error } = await supabase.from('profiles').update({ role: nextRole }).eq('id', user.id)
  if (error) {
    select.value = user.role
    return notify('變更角色失敗：' + error.message)
  }
  user.role = nextRole
}

const toggleBanStatus = async (user) => {
  if (user.id === currentUserId.value) return notify('不能停權自己的帳號。')
  const nextStatus = user.status === '已停權' ? '使用中' : '已停權'
  if (nextStatus === '已停權' && !confirm(`確定要停權【${getUserDisplayName(user)}】嗎？停權後對方將無法使用系統。`)) return

  const { error } = await supabase.from('profiles').update({ status: nextStatus }).eq('id', user.id)
  if (error) return notify('變更狀態失敗：' + error.message)
  user.status = nextStatus
}

const addDays = async (user, days) => {
  const current = new Date(user.expire_at < new Date().toISOString() ? new Date() : user.expire_at)
  current.setDate(current.getDate() + days)
  const newExpire = current.toISOString()

  const { error } = await supabase.from('profiles').update({ expire_at: newExpire }).eq('id', user.id)
  if (error) return notify('延長天數失敗：' + error.message)
  user.expire_at = newExpire
  notify(`已為【${getUserDisplayName(user)}】延長 ${days} 天！`)
}

const setPermanent = async (user) => {
  const permanentDate = '2099-12-31T23:59:59.000Z'
  const { error } = await supabase.from('profiles').update({ expire_at: permanentDate }).eq('id', user.id)
  if (error) return notify('設定永久授權失敗：' + error.message)
  user.expire_at = permanentDate
  notify(`已為【${getUserDisplayName(user)}】設定永久授權！`)
}

const confirmDeleteUser = (user) => {
  if (user.id === currentUserId.value) return notify('不能刪除自己的帳號。')
  const name = getUserDisplayName(user)
  triggerConfirmModal(
    '刪除帳號',
    `確定要刪除帳號「${name}」嗎？刪除後對方將無法再登入，且無法恢復。`,
    async () => {
      // 透過資料庫函式刪除登入帳號本身（帳號資料會一併刪除）
      const { error } = await supabase.rpc('admin_delete_user', { target: user.id })
      if (!error) {
        userList.value = userList.value.filter(u => u.id !== user.id)
      } else {
        notify('刪除帳號失敗：' + error.message)
      }
    }
  )
}

const formatDate = (dateStr) => dateStr ? dateStr.split('T')[0] : '—'

const getUserStatusLabel = (user) => {
  if (user.status === '已停權') return '已停權'
  if (new Date(user.expire_at) < new Date()) return '已到期'
  return '使用中'
}

const getUserStatusClass = (user) => {
  if (user.status === '已停權') return 'banned'
  if (new Date(user.expire_at) < new Date()) return 'expired'
  return 'active'
}

onMounted(() => {
  fetchData()
  window.addEventListener('click', () => { activeDropdownKey.value = null })
})
</script>

<style scoped>
.admin-dashboard { padding: 20px; background: var(--c-page); min-height: 85vh; font-size: 13px; }
.admin-header { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid var(--c-border-strong); padding-bottom: 12px; }
.admin-header h2 { margin: 0; font-size: 16px; color: var(--c-text); }

.admin-section-card { background: var(--c-surface); border-radius: 8px; border: 1px solid var(--c-border); padding: 18px; box-shadow: 0 1px 3px rgba(0,0,0,0.04); }
.section-header { display: flex; align-items: center; gap: 10px; border-bottom: 1px solid var(--c-border-soft); padding-bottom: 10px; }
.section-header h3 { margin: 0; font-size: 15px; color: var(--c-text); display: flex; align-items: center; }
.count-badge { background: var(--c-primary-soft); color: var(--c-primary-text); padding: 2px 8px; border-radius: 12px; font-size: 11px; font-weight: bold; }
.sub-hint { font-size: 12px; color: var(--c-muted); margin-left: 6px; }

.admin-table { width: 100%; border-collapse: collapse; margin-top: 10px; }
.admin-table th, .admin-table td { border: 1px solid var(--c-border); padding: 10px; text-align: left; vertical-align: middle; }
.admin-table th { background: var(--c-surface-2); color: var(--c-text-3); font-weight: 600; }

.role-badge { padding: 2px 8px; border-radius: 4px; font-size: 11px; font-weight: bold; display: inline-block; }
.role-badge.super_admin { background: var(--c-danger-soft); color: var(--c-danger-text); }
.role-badge.guild_admin { background: var(--c-primary-soft); color: var(--c-primary-text); }
.role-badge.member { background: var(--c-surface-3); color: var(--c-text-3); }

.super-admin-hint { color: var(--c-danger-text); font-weight: bold; font-size: 12px; display: flex; align-items: center; gap: 4px; }

/* 多選幫會元件樣式 */
.multi-guild-picker { position: relative; width: 100%; }
.picker-trigger { display: flex; justify-content: space-between; align-items: center; padding: 6px 10px; border: 1px solid var(--c-border-strong); border-radius: 6px; background: var(--c-surface); cursor: pointer; min-height: 20px; }
.picker-trigger.edit-trigger { border-color: var(--c-success-border); background: var(--c-success-soft-2); }
.selected-text { color: var(--c-primary-text); font-weight: bold; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 260px; }
.selected-text.text-green { color: var(--c-success-text); }

.picker-dropdown { position: absolute; top: 100%; left: 0; width: 100%; min-width: 200px; margin-top: 4px; background: var(--c-surface); border: 1px solid var(--c-border-strong); border-radius: 6px; box-shadow: 0 4px 12px rgba(0,0,0,0.12); z-index: 100; max-height: 180px; overflow-y: auto; padding: 4px 0; }
.dropdown-checkbox-item { display: flex; align-items: center; gap: 8px; padding: 6px 12px; cursor: pointer; transition: background 0.15s; }
.dropdown-checkbox-item:hover { background: var(--c-primary-soft); }
.empty-hint { padding: 8px 12px; color: var(--c-faint); font-size: 12px; }
.picker-search { display: block; box-sizing: border-box; width: calc(100% - 16px); margin: 4px 8px 6px; padding: 5px 8px; border: 1px solid var(--c-border-strong); border-radius: 4px; background: var(--c-surface); color: var(--c-text); font-size: 12px; outline: none; }
.guild-code { margin-left: auto; font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 11px; color: var(--c-muted); background: var(--c-surface-3); padding: 1px 6px; border-radius: 4px; white-space: nowrap; }
.dup-tag { margin-left: 6px; font-size: 10px; font-weight: bold; color: var(--c-warn-text); background: var(--c-warn-soft); padding: 1px 6px; border-radius: 8px; }
.list-search { margin-left: auto; padding: 5px 8px; border: 1px solid var(--c-border-strong); border-radius: 4px; background: var(--c-surface); color: var(--c-text); font-size: 12px; outline: none; width: 200px; }
.text-green { color: var(--c-success-text); }

.status-cell-group { display: flex; align-items: center; }
.status-tag { padding: 2px 8px; border-radius: 4px; font-size: 11px; font-weight: bold; }
.status-tag.active { background: var(--c-success-soft); color: var(--c-success-text); }
.status-tag.expired { background: var(--c-danger-soft); color: var(--c-danger-text); }
.status-tag.banned { background: var(--c-danger-soft); color: var(--c-danger-text); border: 1px solid var(--c-danger-border); }

.action-btn-group { display: flex; align-items: center; gap: 4px; }
.btn-sm { background: var(--c-primary-soft); border: 1px solid var(--c-primary-border); color: var(--c-primary-text); padding: 4px 8px; border-radius: 4px; cursor: pointer; font-size: 11px; }
.btn-sm:hover { background: var(--c-primary-soft-2); }
.btn-secondary { background: var(--c-surface-3); border: 1px solid var(--c-border-strong); padding: 6px 12px; border-radius: 6px; cursor: pointer; color: var(--c-text-2); }
.select-sm { padding: 4px; border-radius: 4px; border: 1px solid var(--c-border-strong); outline: none; background: var(--c-surface); }
.btn-link-sm { background: none; border: none; color: #3b82f6; cursor: pointer; font-size: 12px; }

/* Modal 通用樣式 */
.modal-overlay { position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; background: rgba(0,0,0,0.3); display: flex; justify-content: center; align-items: center; z-index: 200; }
.modal-card { background: var(--c-surface); border-radius: 12px; padding: 20px; color: var(--c-text); }
.confirm-modal-card { width: 380px; text-align: center; padding: 24px; }
.confirm-modal-body { display: flex; flex-direction: column; align-items: center; gap: 12px; }
.warning-icon-wrapper { width: 48px; height: 48px; border-radius: 50%; background: var(--c-warn-soft); display: flex; align-items: center; justify-content: center; }
.warning-icon { font-size: 28px; color: var(--c-warn-text); }
.confirm-title { margin: 0; font-size: 16px; color: var(--c-text); }
.confirm-msg { margin: 0; font-size: 13px; color: var(--c-muted); line-height: 1.5; }
.confirm-modal-footer { display: flex; justify-content: center; gap: 12px; margin-top: 20px; }

.btn-primary { background: #3b82f6; color: white; border: none; padding: 6px 16px; border-radius: 6px; font-size: 12px; cursor: pointer; }
.btn-primary.btn-red { background: #ef4444; }
.btn-link { background: none; border: none; color: #3b82f6; cursor: pointer; font-size: 12px; }

.margin-l { margin-left: 6px; }
.margin-r { margin-right: 6px; }
.margin-t { margin-top: 12px; }
.font-bold { font-weight: bold; }
.text-red { color: #ef4444; }
.text-center { text-align: center; }
</style>