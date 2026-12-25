<template>
  <div class="skill-management">
    <div class="prep-header">
      <div class="header-with-btn">
        <h2>技能管理</h2>
        <button v-if="canEdit" class="btn-primary" @click="openSkillModal()">+ 新增技能</button>
      </div>
      <p class="sub-notice">
        按 <strong>絕技 / 群俠百家 / 流派技能</strong> 三類分別維護本用戶組的技能詞條；這裡維護的內容會作為成員彈窗、排表批量編輯等位置的下拉候選。切換頁籤互不影響，每條記錄在同組同類型下按內容唯一去重。
      </p>
    </div>

    <div class="sub-tabs margin-b">
      <button :class="['sub-tab-btn', { active: skillCategory === 'jueji' }]" @click="skillCategory = 'jueji'">絕技</button>
      <button :class="['sub-tab-btn', { active: skillCategory === 'qunxia' }]" @click="skillCategory = 'qunxia'">群俠百家</button>
      <button :class="['sub-tab-btn', { active: skillCategory === 'liupai' }]" @click="skillCategory = 'liupai'">流派技能</button>
    </div>

    <div class="filter-bar">
      <div class="search-input-wrapper">
        <i class="mdi mdi-magnify search-icon"></i>
        <input type="text" v-model="searchSkillQuery" placeholder="搜尋內容關鍵詞" class="filter-search-input" />
      </div>
      <span class="count-text">共 {{ filteredSkillList.length }} 條</span>
    </div>

    <div class="table-container">
      <table class="data-table">
        <thead>
          <tr>
            <th width="40"></th>
            <th>內容</th>
            <th width="180">創建時間</th>
            <th width="180">最近修改</th>
            <th width="110">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr 
            v-for="(item, idx) in filteredSkillList" 
            :key="item.id"
            :draggable="canSort"
            @dragstart="onSkillDragStart(idx)"
            @dragend="skillDragIndex = null"
            @dragover.prevent
            @drop="onSkillDrop(idx)"
            :class="{ 'dragging-row': skillDragIndex === idx }"
          >
            <td>
              <div v-if="canEdit" :class="['drag-handle-cell', { 'drag-off': !canSort }]" :title="canSort ? '按住拖曳上下拉動排序' : '搜尋中無法排序，請先清除搜尋'">
                <span class="drag-icon">☰</span>
              </div>
            </td>
            <td class="font-bold">{{ item.content }}</td>
            <td class="text-gray">{{ item.createdAt }}</td>
            <td class="text-gray">{{ item.updatedAt }}</td>
            <td>
              <template v-if="canEdit">
                <button class="btn-link" @click="openSkillModal(item)">編輯</button>
                <button class="btn-link text-red margin-l" @click="deleteSkill(item)">刪除</button>
              </template>
              <template v-else>—</template>
            </td>
          </tr>
          <tr v-if="filteredSkillList.length === 0">
            <td colspan="5" class="empty-cell">
              <template v-if="isLoading">載入中...</template>
              <template v-else-if="loadError">
                讀取技能失敗：{{ loadError }}
                <button class="btn-link" @click="loadSkillsFromDB">重試</button>
              </template>
              <template v-else-if="searchSkillQuery.trim()">沒有符合搜尋的技能</template>
              <template v-else>暫無數據{{ canEdit ? '，可點右上角「新增技能」添加' : '' }}</template>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- 技能 Modal -->
    <div v-if="showSkillModal" class="modal-overlay" @click.self="showSkillModal = false">
      <div class="modal-card medium-card">
        <div class="modal-header">
          <h3>{{ editingSkillId ? '編輯技能' : '新增技能' }}</h3>
          <span class="close-btn" @click="showSkillModal = false">&times;</span>
        </div>
        <div class="modal-body">
          <div class="form-row align-start">
            <label>類型：</label>
            <div class="type-value-group">
              <span class="type-badge-btn">{{ skillCategoryLabel }}</span>
              <span class="type-hint-text">類型由當前頁籤決定，不可在此處修改</span>
            </div>
          </div>
          <div class="form-row align-start margin-t">
            <label><span class="req">*</span>內容：</label>
            <div class="textarea-wrapper">
              <textarea 
                v-model="skillForm.content" 
                maxlength="20" 
                placeholder="請輸入技能內容，最長 20 字" 
                class="skill-textarea"
              ></textarea>
              <span class="char-counter">{{ skillForm.content.length }} / 20</span>
            </div>
          </div>
        </div>
        <div class="modal-footer">
          <button class="btn-secondary" @click="showSkillModal = false">取消</button>
          <button class="btn-primary" :disabled="isSaving" @click="saveSkill">{{ isSaving ? '保存中...' : '保存' }}</button>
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
          <button class="btn-primary btn-red" @click="executeConfirmAction">刪除</button>
        </div>
      </div>
    </div>

  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { supabase } from '../../utils/supabase'
import { getWriteError } from '../../utils/writeResult'
import { notify } from '../../utils/notify'

// 目前幫會由戰備頁左上角的幫會切換決定；新增的技能是跨幫會共用（guild_id 為空）
const props = defineProps({
  guildId: { type: String, default: null },
  canEdit: { type: Boolean, default: false }
})

const CATEGORY_LABELS = { jueji: '絕技', qunxia: '群俠百家', liupai: '流派技能' }

// 第一次使用時寫入的預設技能
const DEFAULT_SKILLS = {
  jueji: [
    '太極圖', '奶絕', '鈞天浩意', '蝶舞清夢', '花縈凌波',
    '九天雷引', '冰火絕滅', '昀光神劍', '大鬧天宮', '劍魂沖霄',
    '天遁白虹', '殘心三絕劍', '九靈本家絕', '騰龍躍淵'
  ],
  qunxia: [
    '咚咚跳台', '冰牆', '風雪載圖。同歸', '不攻', '雲影濯香',
    '潮傾浪野', '清弦鳴絕', '不動禪心', '四大皆空', '心眼無量',
    '猿戲功', '流月無痕'
  ],
  liupai: ['約定', '山盟', '清泉', '鐵壁', '碧海靈佑']
}

const skillCategory = ref('jueji')
const searchSkillQuery = ref('')
const skillRows = ref([])
const isLoading = ref(true)
const loadError = ref('')

const formatTime = (value) => {
  const d = new Date(value)
  if (!value || isNaN(d)) return '—'
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

// 本幫會專屬＋跨幫會共用 (guild_id 為空)
const inScope = (q) => props.guildId
  ? q.or(`guild_id.eq.${props.guildId},guild_id.is.null`)
  : q.is('guild_id', null)
const querySkills = () => inScope(supabase.from('preparation_skills').select('*')).order('sort_order', { ascending: true })

// 讀取失敗時顯示原因與「重試」，不顯示無法操作的假資料
const loadSkillsFromDB = async () => {
  isLoading.value = true
  loadError.value = ''
  try {
    let { data, error } = await querySkills()
    if (error) throw error

    // 只在完全沒有任何技能時（第一次使用）才寫入預設；否則刪光某一類後，預設會在下次載入時又被加回來
    if (data.length === 0 && props.guildId && props.canEdit) {
      const { error: seedError } = await supabase.from('preparation_skills').insert(
        Object.entries(DEFAULT_SKILLS).flatMap(([category, list]) => list.map((content, idx) => ({
          guild_id: props.guildId, category, content, is_enabled: true, sort_order: idx + 1
        })))
      )
      if (seedError) throw seedError
      ;({ data, error } = await querySkills())
      if (error) throw error
    }
    skillRows.value = data
  } catch (err) {
    console.error('讀取技能失敗:', err)
    loadError.value = err.message || '請稍後再試'
    notify('讀取技能失敗：' + loadError.value)
  } finally {
    isLoading.value = false
  }
}

// 同一個技能可能有本幫會與共用兩份，畫面只顯示一筆（新增、改名、刪除、排序都會處理每一份）
const currentSkillList = computed(() => {
  const seen = new Set()
  return skillRows.value
    .filter(s => s.category === skillCategory.value && !seen.has(s.content) && seen.add(s.content))
    .map(s => ({
      id: s.id,
      content: s.content,
      createdAt: formatTime(s.created_at),
      updatedAt: formatTime(s.updated_at || s.created_at)
    }))
})

const filteredSkillList = computed(() => {
  const keyword = searchSkillQuery.value.trim().toLowerCase()
  return keyword ? currentSkillList.value.filter(s => s.content.toLowerCase().includes(keyword)) : currentSkillList.value
})

const skillCategoryLabel = computed(() => CATEGORY_LABELS[skillCategory.value])

// 同分類、同名稱在本幫會與共用中的所有資料列
const sameSkillRows = (q, category, content) => inScope(q.eq('category', category).eq('content', content))

// 拖拽排序。搜尋時只看得到部分項目，位置對不上，所以不能排序
const canSort = computed(() => props.canEdit && !searchSkillQuery.value.trim())
const skillDragIndex = ref(null)
const onSkillDragStart = (index) => { skillDragIndex.value = index }
const onSkillDrop = async (targetIndex) => {
  const from = skillDragIndex.value
  skillDragIndex.value = null
  if (!canSort.value || from === null || from === targetIndex) return

  const category = skillCategory.value
  const names = currentSkillList.value.map(s => s.content)
  names.splice(targetIndex, 0, names.splice(from, 1)[0])

  // 先更新畫面，再寫回資料庫
  const orderOf = new Map(names.map((name, i) => [name, i + 1]))
  skillRows.value = skillRows.value
    .map(s => (s.category === category ? { ...s, sort_order: orderOf.get(s.content) ?? s.sort_order } : s))
    .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))

  const results = await Promise.all(names.map((name, i) =>
    sameSkillRows(supabase.from('preparation_skills').update({ sort_order: i + 1 }), category, name).select('id')
  ))
  const error = results.map(getWriteError).find(Boolean)
  if (error) {
    notify('排序儲存失敗：' + error)
    await loadSkillsFromDB()
  }
}

const showSkillModal = ref(false)
const editingSkillId = ref(null)
const editingOldContent = ref('')
const skillForm = ref({ content: '' })
const isSaving = ref(false)

const openSkillModal = (item = null) => {
  editingSkillId.value = item?.id || null
  editingOldContent.value = item?.content || ''
  skillForm.value = { content: item?.content || '' }
  showSkillModal.value = true
}

const saveSkill = async () => {
  if (!props.canEdit || isSaving.value) return
  const content = skillForm.value.content.trim()
  if (!content) return notify('請輸入技能內容！')

  const category = skillCategory.value
  const isEdit = !!editingSkillId.value
  if (isEdit && content === editingOldContent.value) {
    showSkillModal.value = false
    return
  }
  if (currentSkillList.value.some(s => s.content === content)) {
    return notify(`${skillCategoryLabel.value}「${content}」已存在，請換一個名稱。`, 'warning')
  }

  isSaving.value = true
  try {
    const orders = skillRows.value.filter(s => s.category === category).map(s => s.sort_order || 0)
    const error = getWriteError(isEdit
      ? await sameSkillRows(supabase.from('preparation_skills').update({ content, updated_at: new Date().toISOString() }), category, editingOldContent.value).select('id')
      : await supabase.from('preparation_skills').insert([{
          guild_id: null, // 跨幫會共用
          category,
          content,
          is_enabled: true,
          sort_order: Math.max(0, ...orders) + 1
        }]).select('id'))
    if (error) return notify((isEdit ? '更新失敗：' : '新增失敗：') + error)

    showSkillModal.value = false
    await loadSkillsFromDB()
  } finally {
    isSaving.value = false
  }
}

// 置中刪除確認 Modal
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

const executeConfirmAction = async () => {
  const action = confirmActionCallback
  confirmActionCallback = null
  showConfirmModal.value = false
  if (action) await action()
}

const deleteSkill = ({ content }) => {
  const category = skillCategory.value
  triggerConfirmModal(
    '刪除技能',
    `確定要刪除${skillCategoryLabel.value}「${content}」嗎？跨幫會共用的那份也會一起刪除，刪除後無法恢復。`,
    async () => {
      const error = getWriteError(await sameSkillRows(supabase.from('preparation_skills').delete(), category, content).select('id'))
      if (error) return notify('刪除失敗：' + error)
      await loadSkillsFromDB()
      if (skillRows.value.some(s => s.category === category && s.content === content)) {
        notify(`「${content}」還有部分資料沒有權限刪除，請聯絡總管理員。`)
      }
    }
  )
}

onMounted(loadSkillsFromDB)
</script>

<style scoped>
.drag-off { opacity: 0.35; cursor: not-allowed; }
.prep-header h2 { margin: 0; }
.header-with-btn { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
.sub-notice { font-size: 12px; color: var(--c-muted); line-height: 1.5; margin: 0 0 20px 0; background: var(--c-surface-2); padding: 10px 14px; border-radius: 6px; border-left: 3px solid #3b82f6; }
.sub-tabs { display: flex; gap: 15px; border-bottom: 1px solid var(--c-border); }
.sub-tab-btn { background: none; border: none; padding: 8px 4px; font-size: 13px; cursor: pointer; color: var(--c-muted); position: relative; }
.sub-tab-btn.active { color: var(--c-primary-text); font-weight: bold; }
.sub-tab-btn.active::after { content: ''; position: absolute; bottom: -1px; left: 0; width: 100%; height: 2px; background: #2563eb; }

.filter-bar { display: flex; align-items: center; gap: 12px; margin-bottom: 15px; }
.search-input-wrapper { position: relative; width: 220px; display: flex; align-items: center; }
.search-icon { position: absolute; left: 8px; color: var(--c-faint); font-size: 16px; }
.filter-search-input { width: 100%; padding: 6px 12px 6px 28px; border: 1px solid var(--c-border-strong); border-radius: 6px; font-size: 12px; outline: none; }
.count-text { font-size: 12px; color: var(--c-muted); }
.text-gray { color: var(--c-muted); }
.font-bold { font-weight: bold; }

.btn-primary { background: #3b82f6; color: white; border: none; padding: 6px 14px; border-radius: 6px; font-size: 13px; cursor: pointer; }
.btn-primary.btn-red { background: #ef4444; }
.btn-secondary { background: var(--c-surface-3); color: var(--c-text-2); border: 1px solid var(--c-border-strong); padding: 6px 14px; border-radius: 6px; font-size: 13px; cursor: pointer; }
.btn-link { background: none; border: none; color: #3b82f6; cursor: pointer; font-size: 12px; }
.text-red { color: #ef4444; }
.margin-l { margin-left: 10px; }
.margin-b { margin-bottom: 15px; }
.margin-t { margin-top: 10px; }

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

.modal-overlay { position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; background: rgba(0,0,0,0.3); display: flex; justify-content: center; align-items: center; z-index: 100; }
.modal-card { background: var(--c-surface); border-radius: 12px; padding: 20px; color: var(--c-text); }
.medium-card { width: 480px; }
.modal-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 15px; }
.close-btn { cursor: pointer; font-size: 20px; color: var(--c-faint); }
.form-row { display: flex; align-items: center; margin-bottom: 12px; font-size: 13px; }
.form-row.align-start { align-items: flex-start; }
.form-row label { width: 80px; font-weight: bold; }
.req { color: #ef4444; }

.type-value-group { display: flex; align-items: center; gap: 8px; flex: 1; }
.type-badge-btn { border: 1px solid var(--c-border-strong); background: var(--c-surface); padding: 2px 12px; border-radius: 6px; font-size: 12px; color: var(--c-text-2); }
.type-hint-text { font-size: 12px; color: var(--c-faint); }

.textarea-wrapper { position: relative; flex: 1; display: flex; flex-direction: column; }
.skill-textarea { width: 100%; height: 80px; padding: 8px 10px; border: 1px solid var(--c-border-strong); border-radius: 6px; font-size: 13px; resize: none; box-sizing: border-box; outline: none; }
.char-counter { position: absolute; right: 10px; bottom: 8px; font-size: 11px; color: var(--c-faint); pointer-events: none; }

/* 置中刪除確認 Modal */
.confirm-modal-card { width: 380px; text-align: center; padding: 24px; }
.confirm-modal-body { display: flex; flex-direction: column; align-items: center; gap: 12px; }
.warning-icon-wrapper { width: 48px; height: 48px; border-radius: 50%; background: var(--c-warn-soft); display: flex; align-items: center; justify-content: center; }
.warning-icon { font-size: 28px; color: var(--c-warn-text); }
.confirm-title { margin: 0; font-size: 16px; color: var(--c-text); }
.confirm-msg { margin: 0; font-size: 13px; color: var(--c-muted); line-height: 1.5; }
.confirm-modal-footer { display: flex; justify-content: center; gap: 12px; margin-top: 20px; }

.modal-footer { display: flex; justify-content: flex-end; gap: 10px; margin-top: 20px; }
.empty-cell { text-align: center; color: var(--c-faint); padding: 30px; }
</style>