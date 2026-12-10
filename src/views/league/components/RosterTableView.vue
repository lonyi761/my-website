<template>
  <div class="spreadsheet-view-wrapper">
    
    <!-- 頂部 Banner 資訊列 -->
    <div v-if="showHeaderTitle" class="spreadsheet-header-banner">
      <span class="banner-title">
        {{ leagueInfo.guild || '百錵谷酒池肉林' }} &nbsp;&nbsp; {{ leagueInfo.type || '幫會聯賽' }} &nbsp;&nbsp; {{ formatShortDate(leagueInfo.startTime) }}
      </span>
    </div>

    <!-- 中間可編輯備註橫幅 -->
    <div v-if="showHeaderNote && (canEdit || topBannerText)" class="top-editable-banner-box" @click="canEdit && startEditTopBanner()">
      <!-- 1. 展示模式 -->
      <div 
        v-if="!isEditingTopBanner" 
        class="banner-display-text" 
        :style="{ fontSize: topBannerFontSize + 'px' }"
      >
        <span class="banner-text-content">
          {{ topBannerText || (canEdit ? '可編輯備註區 (點擊任意處編輯)' : '備註區') }}
        </span>
      </div>

      <!-- 2. 編輯模式 -->
      <div v-else-if="canEdit" class="banner-edit-container" @click.stop>
        <input 
          type="text" 
          v-model="topBannerText" 
          class="banner-input-field text-center" 
          :style="{ fontSize: topBannerFontSize + 'px' }"
          placeholder="請輸入橫幅備註內容..." 
          v-focus
          @keyup.enter="isEditingTopBanner = false"
        />
        <div class="font-size-controls">
          <button type="button" class="btn-font-size" @click="changeTopFontSize(-1)" title="縮小字體">A-</button>
          <span class="size-label">{{ topBannerFontSize }}px</span>
          <button type="button" class="btn-font-size" @click="changeTopFontSize(1)" title="放大字體">A+</button>
          <button type="button" class="btn-done-sm" @click="isEditingTopBanner = false">完成</button>
        </div>
      </div>
    </div>

    <!-- 團隊表格 -->
    <div class="spreadsheet-teams-grid">
      <div 
        v-for="(team, tIdx) in matrixTeams" 
        :key="team.id" 
        class="spreadsheet-team-card"
      >
        <!-- 團隊名稱頂部欄位 -->
        <div 
          class="spreadsheet-team-header-bar" 
          @click="canEdit && $emit('open-edit-team', tIdx)"
        >
          <span class="team-header-title">
            <span class="team-color-dot" :style="{ backgroundColor: getTeamColor(team, tIdx) }"></span>
            <span class="team-name-text">{{ team.name }}</span>
          </span>
          <i v-if="canEdit" class="mdi mdi-pencil-outline header-edit-pencil"></i>
        </div>

        <!-- 表格內容區塊 -->
        <div class="table-scroll-container">
          <table class="spreadsheet-squad-table">
            <thead>
              <tr>
                <th width="85" class="th-squad">小隊</th>
                <th width="140" class="th-member">暱稱</th>
                <th width="150" class="th-role">職能</th>
                <th width="140" class="th-skill">技能分配</th>
                <th width="140" class="th-skill">技能分配</th>
                <th width="120" class="th-jueji">絕技</th>
              </tr>
            </thead>
            <tbody>
              <template v-for="(squad, sqIdx) in team.squads" :key="squad.id">
                <tr 
                  v-for="(slot, slotIdx) in squad.slots" 
                  :key="slot.id"
                  :class="['slot-data-row', { 'remote-edited': !!remoteMarks[slot.id], 'slot-selected': selectedSlotIds.includes(slot.id) }]"
                  :style="remoteMarks[slot.id] ? { '--remote-color': remoteMarks[slot.id].color } : null"
                  :title="remoteMarks[slot.id] ? remoteMarks[slot.id].name + ' 剛修改了這個席位' : null"
                  @dragover.prevent
                  @drop="canEdit && $emit('drop-slot', { team, squad, slot })"
                  @click="$emit('click-slot', { team, squad, slot, slotIdx })"
                >
                  <!-- 小隊欄位 -->
                  <td 
                    v-if="slotIdx === 0" 
                    :rowspan="squad.slots.length" 
                    class="squad-info-cell"
                    @click.stop="canEdit && $emit('open-edit-team', tIdx)"
                    :title="canEdit ? '點擊編輯團隊與小隊名稱/職能' : squad.name"
                  >
                    <div class="squad-info-box">
                      <div class="squad-title-text">{{ squad.name }}</div>
                      <div v-if="squad.zhineng" class="squad-role-text">({{ squad.zhineng }})</div>
                      <div v-if="squad.desc" class="squad-desc-text">({{ squad.desc }})</div>
                    </div>
                  </td>

                  <!-- 成員欄位 -->
                  <td 
                    class="member-cell" 
                    :style="getSlotRowStyle(slot)"
                    :draggable="canEdit && !!slot.assignedMember" 
                    @dragstart.stop="canEdit && $emit('drag-start-slot', { team, squad, slot })"
                  >
                    <template v-if="slot.assignedMember">
                      <img :src="getSchoolImgByName(slot.assignedMember.currentSchool)" class="slot-school-icon" />
                      <span class="member-name-text"><span v-if="showGodlyStar && slot.assignedMember.hasGodlyWeapon" class="godly-star" title="有神兵">★</span>{{ slot.assignedMember.name }}</span>
                    </template>
                    <template v-else-if="slot.templateConfig && slot.templateConfig.schools && slot.templateConfig.schools.length > 0">
                      <div class="guideline-school-icons">
                        <img 
                          v-for="sName in slot.templateConfig.schools" 
                          :key="sName" 
                          :src="getSchoolImgByName(sName)" 
                          class="slot-school-icon" 
                        />
                      </div>
                      <span class="slot-placeholder-text">席位配置</span>
                    </template>
                    <template v-else>
                      <span class="slot-placeholder-text">{{ canEdit ? '點擊配置席位' : '未配置' }}</span>
                    </template>
                  </td>

                  <!-- 職能 -->
                  <td class="role-cell" :style="getSlotRowStyle(slot)">
                    {{ getSlotRoleSummary(slot) }}
                  </td>

                  <!-- 技能分配 (群俠百家) -->
                  <td class="skill-cell" :style="getSlotRowStyle(slot)">
                    {{ slot.qunxia || slot.templateConfig?.qunxia || '—' }}
                  </td>

                  <!-- 技能分配 (流派技能) -->
                  <td class="skill-cell" :style="getSlotRowStyle(slot)">
                    {{ slot.zhuangbei || slot.templateConfig?.zhuangbei || '—' }}
                  </td>

                  <!-- 絕技 -->
                  <td class="jueji-cell" :style="getSlotRowStyle(slot)">
                    {{ slot.jueji || slot.templateConfig?.jueji || '—' }}
                  </td>
                </tr>
              </template>
            </tbody>
          </table>
        </div>

        <!-- 團隊底部備註 -->
        <div v-if="canEdit || team.desc || team.bottomNote" class="spreadsheet-team-footer">
          <!-- 1. 團隊備註區塊 -->
          <div v-if="canEdit || team.desc" class="team-note-wrapper" @click="canEdit && (editingTeamDescId = team.id)">
            <div 
              v-if="editingTeamDescId !== team.id || !canEdit" 
              class="note-display-box" 
              :style="{ fontSize: (team.descFontSize || 14) + 'px' }"
              :title="canEdit ? '點擊任意處編輯團隊備註' : '團隊備註'"
            >
              <span v-if="team.desc" class="note-text-bold">{{ team.desc }}</span>
              <span v-else class="placeholder-note-text">{{ canEdit ? '點擊新增團隊備註' : '—' }}</span>
            </div>

            <div v-else class="note-edit-box" @click.stop>
              <input 
                type="text" 
                v-model="team.desc" 
                class="note-inline-input" 
                :style="{ fontSize: (team.descFontSize || 14) + 'px' }"
                placeholder="請輸入團隊備註..." 
                v-focus
                @keyup.enter="editingTeamDescId = null"
              />
              <div class="font-size-controls">
                <button type="button" class="btn-font-size" @click="adjustTeamDescFontSize(team, -1)">A-</button>
                <span class="size-label">{{ team.descFontSize || 14 }}px</span>
                <button type="button" class="btn-font-size" @click="adjustTeamDescFontSize(team, 1)">A+</button>
                <button type="button" class="btn-done-sm" @click="editingTeamDescId = null">完成</button>
              </div>
            </div>
          </div>

          <!-- 2. 下方可編輯備註區 -->
          <div v-if="canEdit || team.bottomNote" class="team-note-wrapper" @click="canEdit && (editingTeamBottomNoteId = team.id)">
            <div 
              v-if="editingTeamBottomNoteId !== team.id || !canEdit" 
              class="note-display-box extra-note-box" 
              :style="{ fontSize: (team.bottomNoteFontSize || 14) + 'px' }"
              :title="canEdit ? '點擊任意處編輯自訂備註' : '自訂備註'"
            >
              <span v-if="team.bottomNote" class="note-text-bold">{{ team.bottomNote }}</span>
              <span v-else class="placeholder-note-text">{{ canEdit ? '可編輯備註區' : '—' }}</span>
            </div>

            <div v-else class="note-edit-box" @click.stop>
              <input 
                type="text" 
                v-model="team.bottomNote" 
                class="note-inline-input" 
                :style="{ fontSize: (team.bottomNoteFontSize || 14) + 'px' }"
                placeholder="請輸入自訂備註..." 
                v-focus
                @keyup.enter="editingTeamBottomNoteId = null"
              />
              <div class="font-size-controls">
                <button type="button" class="btn-font-size" @click="adjustTeamBottomFontSize(team, -1)">A-</button>
                <span class="size-label">{{ team.bottomNoteFontSize || 14 }}px</span>
                <button type="button" class="btn-font-size" @click="adjustTeamBottomFontSize(team, 1)">A+</button>
                <button type="button" class="btn-done-sm" @click="editingTeamBottomNoteId = null">完成</button>
              </div>
            </div>
          </div>
        </div>

      </div>
    </div>

  </div>
</template>

<script setup>
import { ref, computed } from 'vue'

const props = defineProps({
  leagueInfo: { type: Object, default: () => ({}) },
  matrixTeams: { type: Array, default: () => [] },
  availableSchools: { type: Array, default: () => [] },
  schoolColorMap: { type: Object, default: () => ({}) },
  showGodlyStar: { type: Boolean, default: false },
  showHeaderTitle: { type: Boolean, default: true },
  showHeaderNote: { type: Boolean, default: true },
  topNote: { type: String, default: '' },
  topNoteFontSize: { type: Number, default: 15 },
  canEdit: { type: Boolean, default: true },
  // 其他人剛改過的席位：{ 席位 id: { name, color } }（即時多人編輯）
  remoteMarks: { type: Object, default: () => ({}) },
  // 勾選模式下被勾選的席位 id
  selectedSlotIds: { type: Array, default: () => [] }
})

const emit = defineEmits(['click-slot', 'drag-start-slot', 'drop-slot', 'open-edit-team', 'update:topNote', 'update:topNoteFontSize'])

const vFocus = {
  mounted: (el) => el.focus()
}

// 頂部備註由父層 (RosterBoard) 保管，排表與導出預覽共用同一份並隨陣容保存
const isEditingTopBanner = ref(false)
const topBannerText = computed({
  get: () => props.topNote,
  set: (val) => emit('update:topNote', val)
})
const topBannerFontSize = computed({
  get: () => props.topNoteFontSize,
  set: (val) => emit('update:topNoteFontSize', val)
})

const startEditTopBanner = () => {
  isEditingTopBanner.value = true
}

const editingTeamDescId = ref(null)
const editingTeamBottomNoteId = ref(null)

const defaultTeamColors = ['#84cc16', '#eab308', '#06b6d4', '#3b82f6', '#a855f7']

const changeTopFontSize = (delta) => {
  topBannerFontSize.value = Math.max(12, Math.min(28, topBannerFontSize.value + delta))
}

const adjustTeamDescFontSize = (team, delta) => {
  if (!team.descFontSize) team.descFontSize = 14
  team.descFontSize = Math.max(12, Math.min(28, team.descFontSize + delta))
}

const adjustTeamBottomFontSize = (team, delta) => {
  if (!team.bottomNoteFontSize) team.bottomNoteFontSize = 14
  team.bottomNoteFontSize = Math.max(12, Math.min(28, team.bottomNoteFontSize + delta))
}

const formatShortDate = (timeStr) => {
  if (!timeStr) return '10/10 20:00'
  return timeStr.replace(/^\d{4}-/, '').replace('-', '/')
}

const getSchoolImg = (fileName) => {
  if (!fileName) return ''
  return new URL(`../../../assets/schools/${fileName}.png`, import.meta.url).href
}

const getSchoolImgByName = (schoolName) => {
  if (!props.availableSchools) return ''
  const found = props.availableSchools.find(s => s.name === schoolName)
  return found ? getSchoolImg(found.file) : ''
}

const getTeamColor = (team, tIdx) => {
  if (team && team.color) return team.color
  return defaultTeamColors[tIdx % defaultTeamColors.length]
}

const getSlotRowStyle = (slot) => {
  if (slot.assignedMember) {
    const bg = props.schoolColorMap[slot.assignedMember.currentSchool] || 'var(--c-primary-soft)'
    return { backgroundColor: bg }
  }
  if (slot.templateConfig && slot.templateConfig.schools && slot.templateConfig.schools.length > 0) {
    const firstSchool = slot.templateConfig.schools[0]
    const bg = props.schoolColorMap[firstSchool] || 'var(--c-surface-2)'
    return { backgroundColor: bg }
  }
  return { backgroundColor: 'var(--c-surface)' }
}

const getSlotRoleSummary = (slot) => {
  if (slot.roles && slot.roles.length > 0) return slot.roles.join('、')
  if (slot.assignedMember && slot.assignedMember.rolePreference && slot.assignedMember.rolePreference.length > 0) {
    return slot.assignedMember.rolePreference.join('、')
  }
  if (slot.templateConfig && slot.templateConfig.roles && slot.templateConfig.roles.length > 0) {
    return slot.templateConfig.roles.join('、')
  }
  return ''
}
</script>

<style scoped>
.spreadsheet-view-wrapper {
  background: var(--c-surface);
  border-radius: 8px;
  border: 1px solid var(--c-border);
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.spreadsheet-header-banner {
  background: var(--c-primary-soft);
  border: 1px solid var(--c-primary-border);
  border-radius: 8px;
  padding: 14px 20px;
  text-align: center;
}
.banner-title {
  font-size: 18px;
  font-weight: bold;
  color: var(--c-primary-text);
  letter-spacing: 0.5px;
}

.top-editable-banner-box {
  background: var(--c-surface);
  border: 1px solid var(--c-border-strong);
  border-radius: 6px;
  padding: 10px 16px;
  display: flex;
  justify-content: center;
  align-items: center;
  width: 100%;
  cursor: pointer;
  box-sizing: border-box;
}
.top-editable-banner-box:hover {
  border-color: #3b82f6;
  background: var(--c-primary-soft);
}

.banner-display-text {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  font-weight: bold;
  color: var(--c-text);
  min-height: 24px;
}
.banner-edit-container {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
}
.banner-input-field {
  flex: 1;
  border: 1px solid #3b82f6;
  border-radius: 4px;
  padding: 6px 10px;
  outline: none;
  font-weight: bold;
  color: var(--c-text);
  background: var(--c-surface);
}
.text-center {
  text-align: center;
}

.font-size-controls {
  display: flex;
  align-items: center;
  gap: 4px;
  background: var(--c-surface-3);
  padding: 3px 8px;
  border-radius: 4px;
  border: 1px solid var(--c-border-strong);
}
.btn-font-size {
  background: var(--c-surface);
  border: 1px solid var(--c-border-strong);
  border-radius: 3px;
  font-size: 11px;
  padding: 2px 6px;
  cursor: pointer;
  color: var(--c-text-2);
  font-weight: bold;
}
.btn-font-size:hover {
  background: #3b82f6;
  color: white;
  border-color: #3b82f6;
}
.size-label {
  font-size: 11px;
  color: var(--c-muted);
  min-width: 28px;
  text-align: center;
}
.btn-done-sm {
  background: #3b82f6;
  color: white;
  border: none;
  border-radius: 3px;
  font-size: 11px;
  padding: 2px 8px;
  cursor: pointer;
  margin-left: 4px;
}

.spreadsheet-teams-grid {
  display: flex;
  flex-direction: column;
  gap: 20px;
  width: 100%;
}

.spreadsheet-team-card {
  border: 1px solid var(--c-border-strong);
  border-radius: 6px;
  background: var(--c-surface);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow: 0 1px 3px rgba(0,0,0,0.05);
}

.spreadsheet-team-header-bar {
  padding: 12px 16px;
  font-size: 16px;
  font-weight: bold;
  display: flex;
  align-items: center;
  justify-content: space-between;
  cursor: pointer;
  background: var(--c-surface-2);
  border-bottom: 2px solid var(--c-border);
  transition: background 0.15s;
}
.spreadsheet-team-header-bar:hover {
  background: var(--c-surface-3) !important;
}

.team-header-title {
  display: flex;
  align-items: center;
  gap: 8px;
}
.team-color-dot {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  display: inline-block;
}
.team-name-text {
  color: var(--c-text);
  font-weight: bold;
}
.header-edit-pencil {
  font-size: 16px;
  color: var(--c-faint);
  margin-left: 8px;
}

.table-scroll-container {
  overflow-x: auto;
  width: 100%;
}
.spreadsheet-squad-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
  text-align: center;
}
.spreadsheet-squad-table th {
  background: var(--c-surface-2);
  color: var(--c-text-2);
  padding: 10px 8px;
  border: 1px solid var(--c-border-strong);
  font-weight: bold;
  font-size: 13px;
}
.spreadsheet-squad-table td {
  padding: 10px 12px;
  border: 1px solid var(--c-border);
}

.squad-info-cell {
  background-color: var(--c-surface-2) !important;
  vertical-align: middle;
  text-align: center;
  padding: 10px 4px !important;
  cursor: pointer;
  position: relative;
  z-index: 2;
  transition: background 0.15s;
}
.squad-info-cell:hover {
  background-color: var(--c-surface-3) !important;
}
.squad-info-box {
  text-align: center;
  width: 100%;
  margin: 0 auto;
}
.squad-title-text {
  font-weight: bold;
  font-size: 13px;
  color: var(--c-text);
  margin-bottom: 2px;
}
.squad-role-text {
  font-size: 11px;
  color: var(--c-text-3);
  margin-bottom: 2px;
}
.squad-desc-text {
  font-size: 10px;
  color: var(--c-faint);
}

.slot-data-row {
  cursor: pointer;
  transition: background 0.15s;
}
.slot-data-row:hover {
  filter: brightness(0.96);
}

.member-cell {
  vertical-align: middle;
  text-align: center;
  font-weight: bold;
  font-size: 13px;
  color: var(--c-text) !important;
}
.guideline-school-icons {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  vertical-align: middle;
}
.slot-school-icon {
  width: 18px;
  height: 18px;
  object-fit: contain;
  vertical-align: middle;
  display: inline-block;
  margin-right: 4px;
}
.godly-star { color: #f59e0b; margin-right: 2px; }
.member-name-text {
  color: var(--c-text) !important;
  vertical-align: middle;
  display: inline-block;
}
.slot-placeholder-text {
  color: var(--c-faint);
  font-weight: normal;
  vertical-align: middle;
}

.role-cell, .skill-cell, .jueji-cell {
  color: var(--c-text) !important;
  font-weight: 500;
  font-size: 13px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  vertical-align: middle;
}

.spreadsheet-team-footer {
  background: var(--c-surface-2);
  border-top: 1px solid var(--c-border);
  padding: 12px 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.team-note-wrapper {
  width: 100%;
}
.note-display-box {
  padding: 8px 12px;
  background: var(--c-surface);
  border: 1px dashed var(--c-border-strong);
  border-radius: 6px;
  cursor: pointer;
  color: var(--c-text);
  width: 100%;
  box-sizing: border-box;
  min-height: 36px;
  display: flex;
  align-items: center;
  transition: all 0.15s;
}
.note-display-box:hover {
  border-color: #3b82f6;
  background: var(--c-primary-soft);
}
.note-text-bold {
  font-weight: bold;
}
.placeholder-note-text {
  color: var(--c-faint);
  font-size: 13px;
}
.note-edit-box {
  display: flex;
  align-items: center;
  gap: 8px;
  background: var(--c-surface);
  padding: 6px 10px;
  border: 1px solid #3b82f6;
  border-radius: 6px;
  width: 100%;
  box-sizing: border-box;
}
.note-inline-input {
  flex: 1;
  border: none;
  outline: none;
  font-weight: bold;
  color: var(--c-text);
}

/* 其他人剛改過的席位（即時多人編輯） */
.slot-data-row.remote-edited > td:not(.squad-info-cell) { box-shadow: inset 0 2px 0 var(--remote-color, #f59e0b), inset 0 -2px 0 var(--remote-color, #f59e0b); }
.slot-data-row.slot-selected > td:not(.squad-info-cell) { box-shadow: inset 0 2px 0 #3b82f6, inset 0 -2px 0 #3b82f6; }
.slot-data-row.slot-selected > td.member-cell { box-shadow: inset 3px 0 0 #3b82f6, inset 0 2px 0 #3b82f6, inset 0 -2px 0 #3b82f6; }
.slot-data-row.remote-edited > td.member-cell { box-shadow: inset 3px 0 0 var(--remote-color, #f59e0b), inset 0 2px 0 var(--remote-color, #f59e0b), inset 0 -2px 0 var(--remote-color, #f59e0b); }
</style>