<template>
  <div class="role-management">
    <div class="prep-header">
      <h2>職能管理</h2>
      <p class="sub-notice">
        按個人職能、小隊職能分別維護選項表，互不混用。拖動最左側圖示可保存當前類型內的順序。
      </p>
      <p class="sub-notice">
        <i class="mdi mdi-eye-outline"></i> 「我的選單」只影響你自己（記在這台裝置）：關掉後，排表、成員等地方選職能時就不列出這個選項，減少滑動；已經填過的職能照樣顯示。選單最後有「顯示已隱藏」可臨時展開。
      </p>
    </div>

    <!-- 每個幫會各有一份職能清單，排表用的是該場聯賽所屬幫會的那份；連動的幫會會一起更新 -->
    <div class="link-bar">
      <span class="link-title"><i class="mdi mdi-link-variant"></i> 連動幫會</span>
      <span v-if="linkedGuilds.length === 0" class="link-none">未連動：這裡的修改只影響【{{ currentGuild?.name }}】的排表與成員選單</span>
      <span v-for="g in linkedGuilds" :key="g.id" class="link-chip" :title="g.canEdit ? '在這裡修改職能會一起更新這個幫會' : '你沒有這個幫會的編輯權，你的修改不會更新到這個幫會'">
        {{ g.name }}<template v-if="!g.canEdit">（無編輯權，不會更新）</template>
        <span v-if="canEdit && g.canEdit" class="link-x" title="解除連動" @click="unlinkGuild(g)">&times;</span>
      </span>
      <select v-if="canEdit && linkCandidates.length" class="link-select" :disabled="isLinking" value="" @change="onPickLink">
        <option value="">{{ isLinking ? '處理中…' : '+ 連動其他幫會' }}</option>
        <option v-for="g in linkCandidates" :key="g.id" :value="g.id">{{ g.name }}</option>
      </select>
    </div>

    <div class="toolbar">
      <div class="sub-tabs">
        <button :class="['sub-tab-btn', { active: roleCategory === 'personal' }]" @click="roleCategory = 'personal'">個人職能</button>
        <button :class="['sub-tab-btn', { active: roleCategory === 'squad' }]" @click="roleCategory = 'squad'">小隊職能</button>
      </div>

      <div v-if="canEdit" class="right-actions">
        <button class="btn-primary" @click="openRoleModal()">
          + 新增{{ roleCategory === 'personal' ? '個人' : '小隊' }}職能
        </button>
      </div>
    </div>

    <div class="table-container">
      <table class="data-table">
        <thead>
          <tr>
            <th width="40"></th>
            <th>職能名稱</th>
            <th>描述</th>
            <th width="100">標籤開關</th>
            <th width="100" title="只影響你自己的選單">我的選單</th>
            <th width="110">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr 
            v-for="(role, index) in currentRoleList" 
            :key="role.id"
            :draggable="canEdit"
            @dragstart="onDragStart(index)"
            @dragend="dragIndex = null"
            @dragover.prevent
            @drop="onDrop(index)"
            :class="{ 'dragging-row': dragIndex === index }"
          >
            <td>
              <div class="drag-handle-cell" title="按住拖曳上下拉動排序">
                <span class="drag-icon">☰</span>
              </div>
            </td>
            <td class="font-bold">{{ role.name }}</td>
            <td>{{ role.desc || '—' }}</td>
            <td>
              <label class="switch">
                <input type="checkbox" v-model="role.tagSwitch" :disabled="!canEdit" @change="toggleTagSwitch(role)" />
                <span class="slider"></span>
              </label>
            </td>
            <td>
              <button
                type="button"
                :class="['my-menu-btn', { off: isRoleHidden(roleCategory, role.name) }]"
                :title="isRoleHidden(roleCategory, role.name) ? '目前在你的選單中隱藏，點擊恢復顯示' : '點擊在你的選單中隱藏'"
                @click="toggleRoleHidden(roleCategory, role.name)"
              >
                <i :class="['mdi', isRoleHidden(roleCategory, role.name) ? 'mdi-eye-off-outline' : 'mdi-eye-outline']"></i>
                {{ isRoleHidden(roleCategory, role.name) ? '隱藏' : '顯示' }}
              </button>
            </td>
            <td>
              <template v-if="canEdit">
                <button class="btn-link" @click="openRoleModal(role)">編輯</button>
                <button class="btn-link text-red margin-l" @click="deleteRole(role.id)">刪除</button>
              </template>
              <template v-else>—</template>
            </td>
          </tr>
          <tr v-if="currentRoleList.length === 0">
            <td colspan="6" class="empty-cell">
              <template v-if="isLoading">載入中...</template>
              <template v-else-if="loadError">
                讀取職能失敗：{{ loadError }}
                <button class="btn-link" @click="loadRolesFromDB">重試</button>
              </template>
              <template v-else>暫無職能資料</template>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- 職能 Modal -->
    <div v-if="showRoleModal" class="modal-overlay" @mousedown.self="showRoleModal = false">
      <div class="modal-card small-card">
        <div class="modal-header">
          <h3>{{ editingRoleId ? '編輯' : '新增' }}{{ categoryLabel }}</h3>
          <span class="close-btn" @click="showRoleModal = false">&times;</span>
        </div>
        <div class="modal-body">
          <div class="form-row">
            <label><span class="req">*</span>職能名稱：</label>
            <input type="text" v-model="roleForm.name" placeholder="請輸入職能名稱" @keydown.enter="onFormEnter" />
          </div>
          <div class="form-row">
            <label>描述：</label>
            <input type="text" v-model="roleForm.desc" placeholder="請輸入描述" @keydown.enter="onFormEnter" />
          </div>
        </div>
        <div class="modal-footer">
          <button class="btn-secondary" @click="showRoleModal = false">取消</button>
          <button class="btn-primary" :disabled="isSaving" @click="saveRole">{{ isSaving ? '儲存中…' : '確定' }}</button>
        </div>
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
          <button :class="['btn-primary', { 'btn-red': confirmDanger }]" @click="executeConfirmAction">{{ confirmLabel }}</button>
        </div>
      </div>
    </div>

  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { isRoleHidden, toggleRoleHidden } from '../../utils/hiddenRoles'
import { supabase } from '../../utils/supabase'
import { getWriteError } from '../../utils/writeResult'
import { notify } from '../../utils/notify'

const roleCategory = ref('personal')

// 預設 13 項個人職能
const DEFAULT_PERSONAL_ROLES = [
  '保鑣', '埋頭猛拆', '塔仇御鐵', '潮砲', '奶絕奶',
  '增益奶', '輔潮', '燒屍體', '騰龍合軸', '拆塔指揮',
  '保鑣指揮', '防守指揮', '點殺'
]

// 預設 5 項小隊職能
const DEFAULT_SQUAD_ROLES = [
  '保鑣隊', '拆塔隊', '塔前隊', '塔後隊', '防守隊'
]

const personalRoleList = ref([])
const squadRoleList = ref([])

// 置中刪除確認 Modal
const showConfirmModal = ref(false)
const confirmTitle = ref('')
const confirmMessage = ref('')
const confirmLabel = ref('刪除')
const confirmDanger = ref(true)
let confirmActionCallback = null

const triggerConfirmModal = (title, message, onConfirm, { label = '刪除', danger = true } = {}) => {
  confirmLabel.value = label
  confirmDanger.value = danger
  confirmTitle.value = title
  confirmMessage.value = message
  confirmActionCallback = onConfirm
  showConfirmModal.value = true
}

const executeConfirmAction = () => {
  if (confirmActionCallback) confirmActionCallback()
  showConfirmModal.value = false
}

// 目前幫會由戰備頁左上角的幫會切換決定
const props = defineProps({
  guildId: { type: String, default: null },
  canEdit: { type: Boolean, default: false },
  // 可查看的幫會：{ id, name, role_group, canEdit }
  guilds: { type: Array, default: () => [] }
})
const emit = defineEmits(['guilds-changed'])

// ---- 連動幫會：guilds.role_group 相同的幫會，職能清單一起更新 ----
const currentGuild = computed(() => props.guilds.find(g => g.id === props.guildId))
const linkedGuilds = computed(() => {
  const group = currentGuild.value?.role_group
  return group ? props.guilds.filter(g => g.id !== props.guildId && g.role_group === group) : []
})
const linkCandidates = computed(() => props.guilds.filter(g => g.canEdit && g.id !== props.guildId && !linkedGuilds.value.includes(g)))
const linkedIds = computed(() => linkedGuilds.value.filter(g => g.canEdit).map(g => g.id))

const isLinking = ref(false)
const setRoleGroup = async (ids, group) => {
  const result = await supabase.from('guilds').update({ role_group: group }).in('id', ids).select('id')
  return getWriteError(result) || (result.data.length < ids.length ? '部分幫會沒有編輯權' : null)
}

const onPickLink = (e) => {
  const target = props.guilds.find(g => g.id === e.target.value)
  e.target.value = ''
  if (!target) return
  triggerConfirmModal(
    '連動職能清單',
    `【${target.name}】會補上【${currentGuild.value.name}】有的職能，之後在任一邊新增、改名、刪除、開關、排序都會一起更新。【${target.name}】原本多出的職能不會刪除。`,
    () => linkGuild(target),
    { label: '連動', danger: false }
  )
}

const linkGuild = async (target) => {
  isLinking.value = true
  try {
    const { data, error } = await supabase.from('preparation_roles').select('*').in('guild_id', [props.guildId, target.id]).order('sort_order', { ascending: true })
    if (error) return notify('連動失敗：' + error.message)
    const missing = data.filter(r => r.guild_id === props.guildId &&
      !data.some(t => t.guild_id === target.id && t.type === r.type && t.name === r.name))
    if (missing.length) {
      const insertError = getWriteError(await supabase.from('preparation_roles').insert(missing.map(r => ({
        guild_id: target.id, type: r.type, name: r.name, description: r.description, is_enabled: r.is_enabled, sort_order: r.sort_order
      }))).select('id'))
      if (insertError) return notify('連動失敗：' + insertError)
    }
    const groupError = await setRoleGroup([props.guildId, target.id], currentGuild.value.role_group || props.guildId)
    if (groupError) return notify('連動失敗：' + groupError)
    notify(`已連動【${target.name}】${missing.length ? `，補上 ${missing.length} 項職能` : ''}。`)
  } finally {
    isLinking.value = false
    emit('guilds-changed')
  }
}

const unlinkGuild = (target) => {
  triggerConfirmModal(
    '解除連動',
    `解除後，【${target.name}】的職能清單會維持現在的內容，但不再跟著更新。`,
    async () => {
      const error = await setRoleGroup([target.id], null)
      if (error) notify('解除連動失敗：' + error)
      emit('guilds-changed')
    },
    { label: '解除連動', danger: false }
  )
}

// 套用到連動幫會同類別、同名稱的職能；本幫會已經成功，失敗時只提示
const applyToLinked = async (action) => {
  if (!linkedIds.value.length) return
  const error = await action(linkedIds.value)
  if (error) notify('本幫會已更新，但連動幫會更新失敗：' + (error.message || error))
}
const linkedRows = (query, ids, type, name) => query.in('guild_id', ids).eq('type', type).eq('name', name)
const isLoading = ref(true)
const loadError = ref('')
const categoryLabel = computed(() => roleCategory.value === 'personal' ? '個人職能' : '小隊職能')

const toRoleItem = (r) => ({
  id: r.id,
  name: r.name,
  desc: r.description || '—',
  tagSwitch: r.is_enabled !== false,
  sortOrder: r.sort_order
})

const queryRoles = () => supabase
  .from('preparation_roles')
  .select('*')
  .eq('guild_id', props.guildId)
  .order('sort_order', { ascending: true })

// 載入職能資料；讀取失敗時保留畫面上的清單並提示，不顯示無法操作的假資料
const loadRolesFromDB = async () => {
  if (!props.guildId) return
  isLoading.value = true
  loadError.value = ''
  try {
    let { data, error } = await queryRoles()
    if (error) throw error

    // 只在本幫會完全沒有任何職能時（第一次使用）才寫入預設；
    // 否則刪光某一類後，預設會在下次載入時又被加回來
    if (data.length === 0 && props.canEdit) {
      const defaults = (names, type) => names.map((name, idx) => ({
        guild_id: props.guildId, name, type, description: '—', is_enabled: true, sort_order: idx + 1
      }))
      const { error: seedError } = await supabase.from('preparation_roles').insert([
        ...defaults(DEFAULT_PERSONAL_ROLES, 'personal'),
        ...defaults(DEFAULT_SQUAD_ROLES, 'squad')
      ])
      if (seedError) throw seedError
      ;({ data, error } = await queryRoles())
      if (error) throw error
    }

    personalRoleList.value = data.filter(r => r.type === 'personal').map(toRoleItem)
    squadRoleList.value = data.filter(r => r.type === 'squad').map(toRoleItem)
  } catch (err) {
    console.error('讀取職能失敗:', err)
    loadError.value = err.message || '請稍後再試'
    notify('讀取職能失敗：' + loadError.value)
  } finally {
    isLoading.value = false
  }
}

const currentRoleList = computed(() => {
  return roleCategory.value === 'personal' ? personalRoleList.value : squadRoleList.value
})

// 拖拽排序
const dragIndex = ref(null)
const onDragStart = (index) => { dragIndex.value = index }
const onDrop = async (targetIndex) => {
  if (!props.canEdit || dragIndex.value === null || dragIndex.value === targetIndex) return
  const list = currentRoleList.value
  const movedItem = list.splice(dragIndex.value, 1)[0]
  list.splice(targetIndex, 0, movedItem)
  dragIndex.value = null

  const results = await Promise.all(list.map((item, i) =>
    supabase.from('preparation_roles').update({ sort_order: i + 1 }).eq('id', item.id).select('id')
  ))
  const error = results.map(getWriteError).find(Boolean)
  if (error) {
    notify('排序儲存失敗：' + error)
    await loadRolesFromDB()
    return
  }
  list.forEach((item, i) => { item.sortOrder = i + 1 })
  const type = roleCategory.value
  await applyToLinked(async (ids) => (await Promise.all(list.map((item, i) =>
    linkedRows(supabase.from('preparation_roles').update({ sort_order: i + 1 }), ids, type, item.name)
  ))).find(r => r.error)?.error)
}

const toggleTagSwitch = async (role) => {
  const error = getWriteError(await supabase.from('preparation_roles').update({ is_enabled: role.tagSwitch }).eq('id', role.id).select('id'))
  if (error) {
    role.tagSwitch = !role.tagSwitch
    return notify('切換失敗：' + error)
  }
  const type = roleCategory.value
  await applyToLinked(async (ids) =>
    (await linkedRows(supabase.from('preparation_roles').update({ is_enabled: role.tagSwitch }), ids, type, role.name)).error)
}

const showRoleModal = ref(false)
const editingRoleId = ref(null)
const roleForm = ref({ name: '', desc: '' })

const openRoleModal = (role = null) => {
  if (role) {
    editingRoleId.value = role.id
    roleForm.value = { name: role.name, desc: role.desc === '—' ? '' : role.desc }
  } else {
    editingRoleId.value = null
    roleForm.value = { name: '', desc: '' }
  }
  showRoleModal.value = true
}

// 用輸入法選字時按的 Enter 不算送出
const onFormEnter = (e) => { if (!e.isComposing) saveRole() }

// 確定保存（寫入 Supabase 並檢測 SQL 錯誤）
const isSaving = ref(false)
const saveRole = async () => {
  if (!props.canEdit || isSaving.value) return
  const name = roleForm.value.name.trim()
  if (!name) return notify('請輸入職能名稱！')
  const description = roleForm.value.desc.trim() || '—'
  const list = currentRoleList.value
  if (list.some(r => r.name === name && r.id !== editingRoleId.value)) {
    return notify(`${categoryLabel.value}「${name}」已存在，請換一個名稱。`, 'warning')
  }

  isSaving.value = true
  try {
    const isEdit = !!editingRoleId.value
    const type = roleCategory.value
    const oldName = list.find(r => r.id === editingRoleId.value)?.name
    // 刪除過項目後筆數會小於最大排序，用最大值 +1 才會排在最後
    const newSortOrder = Math.max(0, ...list.map(r => r.sortOrder || 0)) + 1
    const error = getWriteError(isEdit
      ? await supabase.from('preparation_roles').update({ name, description }).eq('id', editingRoleId.value).select('id')
      : await supabase.from('preparation_roles').insert([{
          guild_id: props.guildId,
          type,
          name,
          description,
          is_enabled: true,
          sort_order: newSortOrder
        }]).select('id'))
    if (error) return notify((isEdit ? '更新失敗：' : '新增失敗：') + error)

    await applyToLinked(async (ids) => {
      // 連動幫會已經有新名稱時不再改名／新增，避免重複
      const { data, error: readError } = await supabase.from('preparation_roles').select('guild_id, name')
        .in('guild_id', ids).eq('type', type).in('name', [name, oldName || name])
      if (readError) return readError
      const has = (gid, n) => data.some(r => r.guild_id === gid && r.name === n)
      const toRename = isEdit ? ids.filter(gid => has(gid, oldName) && (name === oldName || !has(gid, name))) : []
      const toInsert = ids.filter(gid => !has(gid, name) && !toRename.includes(gid))
      if (toRename.length) {
        const res = await linkedRows(supabase.from('preparation_roles').update({ name, description }), toRename, type, oldName)
        if (res.error) return res.error
      }
      if (toInsert.length) {
        const current = list.find(r => r.id === editingRoleId.value)
        return (await supabase.from('preparation_roles').insert(toInsert.map(gid => ({
          guild_id: gid, type, name, description, is_enabled: current ? current.tagSwitch : true, sort_order: current?.sortOrder || newSortOrder
        })))).error
      }
    })

    showRoleModal.value = false
    await loadRolesFromDB() // 重新載入最新雲端資料
  } finally {
    isSaving.value = false
  }
}

const deleteRole = (id) => {
  const type = roleCategory.value
  const targetName = currentRoleList.value.find(r => r.id === id)?.name || ''

  triggerConfirmModal(
    `刪除${categoryLabel.value}`,
    `確定要刪除${categoryLabel.value}「${targetName}」嗎？${linkedIds.value.length ? '連動幫會的同名職能也會一起刪除。' : ''}刪除後無法恢復。`,
    async () => {
      const error = getWriteError(await supabase.from('preparation_roles').delete().eq('id', id).select('id'))
      if (error) return notify('刪除失敗：' + error)
      await applyToLinked(async (ids) => (await linkedRows(supabase.from('preparation_roles').delete(), ids, type, targetName)).error)
      await loadRolesFromDB()
    }
  )
}

onMounted(loadRolesFromDB)
</script>

<style scoped>
.my-menu-btn { display: inline-flex; align-items: center; gap: 4px; background: var(--c-surface); border: 1px solid var(--c-border-strong); color: var(--c-text-2); padding: 3px 10px; border-radius: 999px; font-size: 12px; cursor: pointer; white-space: nowrap; }
.my-menu-btn.off { color: var(--c-muted); border-style: dashed; opacity: 0.75; }
.prep-header h2 { margin: 0 0 8px 0; font-size: 16px; }
.sub-notice { font-size: 12px; color: var(--c-muted); line-height: 1.5; margin: 0 0 20px 0; background: var(--c-surface-2); padding: 10px 14px; border-radius: 6px; border-left: 3px solid #3b82f6; }
.link-bar { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 15px; font-size: 12px; color: var(--c-text-2); }
.link-title { font-weight: bold; }
.link-none { color: var(--c-muted); }
.link-chip { display: inline-flex; align-items: center; gap: 4px; background: var(--c-primary-soft); color: var(--c-primary-text); padding: 3px 10px; border-radius: 999px; }
.link-x { cursor: pointer; font-size: 14px; line-height: 1; }
.link-select { padding: 4px 8px; border: 1px dashed var(--c-border-strong); border-radius: 6px; font-size: 12px; background: var(--c-surface); color: var(--c-text-2); }
.toolbar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 15px; }
.sub-tabs { display: flex; gap: 15px; border-bottom: 1px solid var(--c-border); }
.sub-tab-btn { background: none; border: none; padding: 8px 4px; font-size: 13px; cursor: pointer; color: var(--c-muted); position: relative; }
.sub-tab-btn.active { color: var(--c-primary-text); font-weight: bold; }
.sub-tab-btn.active::after { content: ''; position: absolute; bottom: -1px; left: 0; width: 100%; height: 2px; background: #2563eb; }
.btn-primary { background: #3b82f6; color: white; border: none; padding: 6px 14px; border-radius: 6px; font-size: 13px; cursor: pointer; }
.btn-primary:disabled { opacity: 0.6; cursor: default; }
.btn-primary.btn-red { background: #ef4444; }
.btn-secondary { background: var(--c-surface-3); color: var(--c-text-2); border: 1px solid var(--c-border-strong); padding: 6px 14px; border-radius: 6px; font-size: 13px; cursor: pointer; }
.btn-link { background: none; border: none; color: #3b82f6; cursor: pointer; font-size: 12px; }
.text-red { color: #ef4444; }
.margin-l { margin-left: 10px; }
.font-bold { font-weight: bold; }
.table-container { overflow-x: auto; }
@media (max-width: 760px) {
  .data-table th { white-space: nowrap; }
  .data-table td { min-width: 3em; }
}
.data-table { width: 100%; border-collapse: collapse; font-size: 13px; text-align: left; }
.data-table th, .data-table td { padding: 10px 12px; border-bottom: 1px solid var(--c-border-soft); }
.data-table th { background: var(--c-surface-2); color: var(--c-muted); font-weight: 600; }
.data-table tr[draggable="true"] { cursor: grab; }
.data-table tr.dragging-row { opacity: 0.4; background: var(--c-surface-3); }
.drag-handle-cell { display: flex; align-items: center; justify-content: center; color: var(--c-muted); user-select: none; }
.drag-icon { font-size: 16px; color: var(--c-faint); }

.switch { position: relative; display: inline-block; width: 34px; height: 18px; }
.switch input { opacity: 0; width: 0; height: 0; }
.slider { position: absolute; cursor: pointer; top: 0; left: 0; right: 0; bottom: 0; background-color: var(--c-border-strong); transition: .3s; border-radius: 18px; }
.slider:before { position: absolute; content: ""; height: 14px; width: 14px; left: 2px; bottom: 2px; background-color: var(--c-surface); transition: .3s; border-radius: 50%; }
input:checked + .slider { background-color: #3b82f6; }
input:checked + .slider:before { transform: translateX(16px); }

.modal-overlay { position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; background: rgba(0,0,0,0.3); display: flex; justify-content: center; align-items: center; z-index: 100; }
.modal-card { background: var(--c-surface); border-radius: 12px; padding: 20px; color: var(--c-text); }
.small-card { width: 380px; }
.modal-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 15px; }
.close-btn { cursor: pointer; font-size: 20px; color: var(--c-faint); }
.form-row { display: flex; align-items: center; margin-bottom: 12px; font-size: 13px; }
.form-row label { width: 80px; font-weight: bold; }
.form-row input[type="text"] { flex: 1; padding: 6px 10px; border: 1px solid var(--c-border-strong); border-radius: 4px; font-size: 13px; }
.req { color: #ef4444; }

/* 置中刪除確認 Modal */
.confirm-modal-card { width: 380px; text-align: center; padding: 24px; }
.confirm-modal-body { display: flex; flex-direction: column; align-items: center; gap: 12px; }
.warning-icon-wrapper { width: 48px; height: 48px; border-radius: 50%; background: var(--c-warn-soft); display: flex; align-items: center; justify-content: center; }
.warning-icon { font-size: 28px; color: var(--c-warn-text); }
.confirm-title { margin: 0; font-size: 16px; color: var(--c-text); }
.confirm-msg { margin: 0; font-size: 13px; color: var(--c-muted); line-height: 1.5; }
.confirm-modal-footer { display: flex; justify-content: center; gap: 12px; margin-top: 20px; }

.modal-footer { display: flex; justify-content: flex-end; gap: 10px; margin-top: 20px; }
.empty-cell { text-align: center; color: var(--c-faint); padding: 20px; }
</style>