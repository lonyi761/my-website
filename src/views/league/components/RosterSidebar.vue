<template>
  <aside class="pending-sidebar">
    <!-- 幫會資訊 -->
    <div class="guild-select-box">
      <span class="guild-name-display">{{ guildName || '百錵谷酒池肉林' }}</span>
    </div>

    <!-- 搜尋與標題列 -->
    <div class="pending-filter-bar">
      <div class="pending-title-group">
        <div class="title-left-box">
          <span class="pending-title">待選成員</span>
          <button v-if="canEdit && canAddMember" class="btn-icon-add" @click="$emit('open-add-member')" title="新增成員">+</button>
        </div>

        <!-- 流派 / 全員 切換按鈕 -->
        <div class="pending-mode-toggle">
          <button 
            :class="['mode-pill-btn', { active: pendingViewMode === 'school' }]" 
            @click="pendingViewMode = 'school'"
          >
            流派
          </button>
          <button 
            :class="['mode-pill-btn', { active: pendingViewMode === 'all' }]" 
            @click="pendingViewMode = 'all'"
          >
            全員
          </button>
        </div>
      </div>

      <input 
        type="text" 
        v-model="searchMemberQuery" 
        placeholder="輸入名字查詢成員" 
        class="pending-search-input" 
      />

      <!-- 神兵 篩選開關 -->
      <button
        type="button"
        :class="['godly-toggle', { active: onlyGodlyWeapon }]"
        :aria-pressed="onlyGodlyWeapon"
        @click="onlyGodlyWeapon = !onlyGodlyWeapon"
        title="只顯示有神兵的待選成員"
      >
        <span class="godly-toggle-star">★</span>
        <span>只看神兵</span>
        <span class="godly-switch"><span class="godly-switch-knob"></span></span>
      </button>

      <!-- 身分篩選：預設只列本幫（幫眾、學徒），外援／退幫要打開才列出 -->
      <div class="status-toggle-row">
        <button
          type="button"
          :class="['status-toggle', 'ext', { active: showExternal }]"
          :aria-pressed="showExternal"
          title="列出身分為「外援」的成員"
          @click="showExternal = !showExternal"
        >顯示外援<span v-if="statusCount('外援')" class="status-toggle-count">{{ statusCount('外援') }}</span></button>
        <button
          type="button"
          :class="['status-toggle', 'left', { active: showLeft }]"
          :aria-pressed="showLeft"
          title="列出身分為「退幫」的成員"
          @click="showLeft = !showLeft"
        >顯示退幫<span v-if="statusCount('退幫')" class="status-toggle-count">{{ statusCount('退幫') }}</span></button>
      </div>
    </div>

    <!-- 流派 Icon 快篩列 -->
    <div class="school-icon-filter-row">
      <div 
        v-for="s in availableSchools" 
        :key="s.name"
        :class="['icon-filter-item', { active: activeSchoolFilter === s.name }]"
        @click="toggleSchoolFilter(s.name)"
        :title="s.name"
      >
        <img :src="getSchoolImg(s.file)" class="school-filter-img" />
      </div>
    </div>

    <!-- 1. 按流派分類的手風琴列表 (流派模式) -->
    <div v-if="pendingViewMode === 'school'" class="school-accordion-list">
      <div 
        v-for="s in filteredSchoolAccordion" 
        :key="s.name" 
        class="accordion-item"
      >
        <div class="accordion-head" @click="toggleAccordion(s.name)">
          <div class="accordion-head-left">
            <img :src="getSchoolImg(s.file)" class="accordion-school-img" />
            <span class="accordion-school-name">{{ s.name }}</span>
            <span class="accordion-count">({{ getUnassignedCountBySchool(s.name) }})</span>
          </div>
          <i :class="['mdi', expandedSchools.includes(s.name) ? 'mdi-chevron-down' : 'mdi-chevron-right', 'accordion-arrow']"></i>
        </div>

        <!-- 流派折疊區域 (點擊展開) -->
        <div v-if="expandedSchools.includes(s.name)" class="accordion-body">
          <div 
            v-for="m in getUnassignedMembersBySchool(s.name)" 
            :key="m.id + '_' + s.name"
            class="member-drag-card"
            :draggable="canEdit"
            @dragstart="canEdit && $emit('drag-start-member', m)"
            @click="$emit('open-edit-member', m)"
            :title="canEdit ? (canAddMember ? '按住拖拽至排表，或點擊編輯成員資料' : '按住拖拽至排表') : ''"
          >
            <div class="drag-card-icons-group">
              <img :src="getSchoolImgByName(m.currentSchool)" class="drag-card-icon" />
              <img 
                v-if="getSecondarySchool(m)" 
                :src="getSchoolImgByName(getSecondarySchool(m))" 
                class="drag-card-icon-sub" 
                title="副職業"
              />
            </div>
            <span class="drag-card-name">{{ m.name }}</span>
            <span v-if="m.status === '外援' || m.status === '退幫'" :class="['drag-card-status', m.status === '外援' ? 'ext' : 'left']">{{ m.status }}</span>
            <span v-if="canAddMember && m.status === '外援'" class="drag-card-del" title="從成員名單刪除這位外援" @click.stop="$emit('delete-external', m)">&times;</span>
          </div>

          <div v-if="getUnassignedMembersBySchool(s.name).length === 0" class="empty-sub-text">
            無待選成員
          </div>
        </div>
      </div>
    </div>

    <!-- 2. 一整排向下的全員清單 (全員模式) -->
    <div v-else-if="pendingViewMode === 'all'" class="all-members-flow-list">
      <div 
        v-for="m in allUnassignedMembersList" 
        :key="m.id"
        class="member-drag-card"
        :draggable="canEdit"
        @dragstart="canEdit && $emit('drag-start-member', m)"
        @click="$emit('open-edit-member', m)"
        :title="canEdit ? (canAddMember ? '按住拖拽至排表，或點擊編輯成員資料' : '按住拖拽至排表') : ''"
      >
        <div class="drag-card-icons-group">
          <img :src="getSchoolImgByName(m.currentSchool)" class="drag-card-icon" />
          <img 
            v-if="getSecondarySchool(m)" 
            :src="getSchoolImgByName(getSecondarySchool(m))" 
            class="drag-card-icon-sub" 
            title="副職業"
          />
        </div>
        <span class="drag-card-name">{{ m.name }}</span>
        <span v-if="m.status === '外援' || m.status === '退幫'" :class="['drag-card-status', m.status === '外援' ? 'ext' : 'left']">{{ m.status }}</span>
        <span v-if="canAddMember && m.status === '外援'" class="drag-card-del" title="從成員名單刪除這位外援" @click.stop="$emit('delete-external', m)">&times;</span>
      </div>

      <div v-if="allUnassignedMembersList.length === 0" class="empty-sub-text">
        無符合條件之待選成員
      </div>
    </div>
  </aside>
</template>

<script setup>
import { ref, computed } from 'vue'

const props = defineProps({
  guildName: String,
  allMembers: { type: Array, default: () => [] },
  availableSchools: { type: Array, default: () => [] },
  showSecondarySchool: Boolean,
  canEdit: { type: Boolean, default: true },
  // 新增成員會寫入幫會成員名單，需要真正的編輯權（無痕草稿只能拖拽排表）
  canAddMember: { type: Boolean, default: true },
  godlyOnly: { type: Boolean, default: false }
})

const emit = defineEmits(['update:godlyOnly', 'open-add-member', 'open-edit-member', 'drag-start-member', 'delete-external'])

const searchMemberQuery = ref('')
const activeSchoolFilter = ref(null)
const pendingViewMode = ref('school')
const onlyGodlyWeapon = computed({
  get: () => props.godlyOnly,
  set: (v) => emit('update:godlyOnly', v)
})

const expandedSchools = ref([])

// 身分篩選（預設只列幫眾、學徒）
const showExternal = ref(false)
const showLeft = ref(false)
const matchStatus = (m) => {
  if (m.status === '外援') return showExternal.value
  if (m.status === '退幫') return showLeft.value
  return true
}
const statusCount = (st) => (props.allMembers || []).filter(m => m && !m.assigned && m.status === st).length

const getSchoolImg = (fileName) => {
  if (!fileName) return ''
  return new URL(`../../../assets/schools/${fileName}.png`, import.meta.url).href
}

const getSchoolImgByName = (schoolName) => {
  const found = props.availableSchools?.find(s => s.name === schoolName)
  return found ? getSchoolImg(found.file) : ''
}

const getSecondarySchool = (member) => {
  if (!member || !member.schools || member.schools.length < 2) return ''
  return member.schools.find(s => s !== member.currentSchool) || ''
}

const toggleSchoolFilter = (sName) => {
  activeSchoolFilter.value = activeSchoolFilter.value === sName ? null : sName
  if (activeSchoolFilter.value && !expandedSchools.value.includes(sName)) {
    expandedSchools.value.push(sName)
  }
}

const toggleAccordion = (sName) => {
  const idx = expandedSchools.value.indexOf(sName)
  if (idx > -1) expandedSchools.value.splice(idx, 1)
  else expandedSchools.value.push(sName)
}

const filteredSchoolAccordion = computed(() => {
  if (activeSchoolFilter.value) {
    return props.availableSchools.filter(s => s.name === activeSchoolFilter.value)
  }
  return props.availableSchools
})

const getUnassignedMembersBySchool = (schoolName) => {
  return (props.allMembers || []).filter(m => {
    if (!m) return false
    const notAssigned = !m.assigned
    const matchSearch = !searchMemberQuery.value || (m.name && m.name.toLowerCase().includes(searchMemberQuery.value.trim().toLowerCase()))

    let matchSchool = false
    const mSchool = (m.currentSchool || '').trim()
    if (props.showSecondarySchool) {
      matchSchool = m.schools ? m.schools.includes(schoolName) : (mSchool === schoolName)
    } else {
      matchSchool = (mSchool === schoolName)
    }

    const matchGodly = !onlyGodlyWeapon.value || !!m.hasGodlyWeapon

    return matchSchool && notAssigned && matchSearch && matchGodly && matchStatus(m)
  })
}

const getUnassignedCountBySchool = (schoolName) => {
  return getUnassignedMembersBySchool(schoolName).length
}

const allUnassignedMembersList = computed(() => {
  if (!Array.isArray(props.allMembers)) return []
  return props.allMembers.filter(m => {
    if (!m) return false
    const notAssigned = !m.assigned
    const matchSearch = !searchMemberQuery.value || (m.name && m.name.toLowerCase().includes(searchMemberQuery.value.trim().toLowerCase()))

    let matchSchool = true
    if (activeSchoolFilter.value) {
      const mSchool = (m.currentSchool || '').trim()
      if (props.showSecondarySchool) {
        matchSchool = m.schools ? m.schools.includes(activeSchoolFilter.value) : (mSchool === activeSchoolFilter.value)
      } else {
        matchSchool = (mSchool === activeSchoolFilter.value)
      }
    }

    const matchGodly = !onlyGodlyWeapon.value || !!m.hasGodlyWeapon

    return notAssigned && matchSearch && matchSchool && matchGodly && matchStatus(m)
  })
})
</script>

<style scoped>
.pending-sidebar {
  width: 230px;
  background: var(--c-surface);
  border-radius: 8px;
  border: 1px solid var(--c-border);
  display: flex;
  flex-direction: column;
  padding: 12px;
  box-shadow: 0 1px 3px rgba(0,0,0,0.04);
  position: sticky;
  top: 16px;
  max-height: calc(100vh - 32px);
  box-sizing: border-box;
  z-index: 10;
}

.guild-select-box { background: var(--c-surface-2); border: 1px solid var(--c-border); padding: 8px 12px; border-radius: 6px; font-weight: bold; font-size: 13px; color: var(--c-text); margin-bottom: 12px; }

.pending-filter-bar { display: flex; flex-direction: column; gap: 8px; margin-bottom: 12px; }
.pending-title-group { display: flex; justify-content: space-between; align-items: center; width: 100%; }
.title-left-box { display: flex; align-items: center; gap: 4px; }
.pending-title { font-weight: bold; font-size: 13px; color: var(--c-text-2); }
.btn-icon-add { background: none; border: none; color: #3b82f6; font-size: 18px; font-weight: bold; cursor: pointer; }

.pending-mode-toggle { display: flex; border: 1px solid var(--c-border-strong); border-radius: 6px; overflow: hidden; background: var(--c-surface); }
.mode-pill-btn { padding: 2px 8px; border: none; background: var(--c-surface); font-size: 11px; cursor: pointer; color: var(--c-muted); }
.mode-pill-btn.active { background: #5b7db1; color: white; font-weight: bold; }

.pending-search-input { width: 100%; padding: 6px 10px; border: 1px solid var(--c-border-strong); border-radius: 6px; font-size: 12px; outline: none; box-sizing: border-box; }

.status-toggle-row { display: flex; gap: 6px; margin-top: 6px; }
.status-toggle { flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 4px; padding: 4px 6px; border: 1px solid var(--c-border-strong); border-radius: 6px; background: var(--c-surface); color: var(--c-muted); font-size: 12px; cursor: pointer; white-space: nowrap; }
.status-toggle.ext.active { border-color: #f59e0b; color: var(--c-warn-text); background: var(--c-warn-soft); }
.status-toggle.left.active { border-color: var(--c-text-2); color: var(--c-text); background: var(--c-surface-3); }
.status-toggle-count { font-size: 10px; padding: 0 5px; border-radius: 999px; background: var(--c-surface-3); color: var(--c-text-2); }
.drag-card-del { flex-shrink: 0; margin-left: 2px; color: var(--c-muted); font-size: 14px; line-height: 1; padding: 0 2px; cursor: pointer; }
.drag-card-del:hover { color: #ef4444; }
.drag-card-status { margin-left: auto; font-size: 10px; padding: 0 5px; border-radius: 4px; flex-shrink: 0; }
.drag-card-status.ext { background: var(--c-warn-soft); color: var(--c-warn-text); }
.drag-card-status.left { background: var(--c-surface-3); color: var(--c-muted); }
.godly-toggle { display: flex; align-items: center; gap: 6px; width: 100%; padding: 5px 10px; border: 1px solid var(--c-border-strong); border-radius: 6px; background: var(--c-surface); color: var(--c-muted); font-size: 12px; cursor: pointer; box-sizing: border-box; }
.godly-toggle-star { color: #f59e0b; font-size: 13px; }
.godly-toggle.active { border-color: #f59e0b; color: var(--c-text); font-weight: bold; }
.godly-switch { margin-left: auto; width: 28px; height: 16px; border-radius: 8px; background: var(--c-border-strong); position: relative; transition: background 0.15s; }
.godly-switch-knob { position: absolute; top: 2px; left: 2px; width: 12px; height: 12px; border-radius: 50%; background: #fff; transition: transform 0.15s; }
.godly-toggle.active .godly-switch { background: #f59e0b; }
.godly-toggle.active .godly-switch-knob { transform: translateX(12px); }

.school-icon-filter-row { display: flex; flex-wrap: wrap; gap: 4px; padding-bottom: 8px; border-bottom: 1px solid var(--c-border-soft); margin-bottom: 8px; }
.icon-filter-item { width: 26px; height: 26px; border-radius: 4px; border: 1px solid transparent; display: flex; align-items: center; justify-content: center; cursor: pointer; }
.icon-filter-item.active, .icon-filter-item:hover { background: var(--c-primary-soft); border-color: #3b82f6; }
.school-filter-img { width: 18px; height: 18px; object-fit: contain; }

.school-accordion-list { flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 4px; }
.accordion-item { border-bottom: 1px solid var(--c-border-soft); }
.accordion-head { display: flex; justify-content: space-between; align-items: center; padding: 8px 4px; cursor: pointer; font-size: 12px; }
.accordion-head-left { display: flex; align-items: center; gap: 6px; font-weight: 500; }
.accordion-school-img { width: 16px; height: 16px; object-fit: contain; }
.accordion-count { color: var(--c-faint); }
.accordion-arrow { font-size: 16px; color: var(--c-faint); }

.accordion-body { padding: 4px 0 8px 10px; display: flex; flex-direction: column; gap: 4px; }

.all-members-flow-list { flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 6px; padding-top: 4px; }

.member-drag-card { display: flex; align-items: center; gap: 6px; background: var(--c-primary-soft); border: 1px solid #bae6fd; padding: 6px 10px; border-radius: 6px; font-size: 12px; cursor: grab; color: var(--c-primary-text); transition: transform 0.15s; }
.member-drag-card:hover { transform: translateX(2px); }
.drag-card-icons-group { display: flex; align-items: center; gap: 2px; }
.drag-card-icon { width: 16px; height: 16px; object-fit: contain; }
.drag-card-icon-sub { width: 13px; height: 13px; object-fit: contain; opacity: 0.85; }
.empty-sub-text { font-size: 11px; color: var(--c-faint-2); padding: 4px 0; }
</style>