<template>
  <div class="roster-board-layout" @click="closeAllSkillDropdowns">
    <!-- 頂部 Header -->
    <div class="roster-header-bar">
      <div class="header-left-info">
        <button class="btn-back-link" @click="$emit('back')">&lt; 返回聯賽列表</button>
        <span class="league-title-tag">{{ leagueInfo.title }}</span>
        <span class="league-type-tag">{{ leagueInfo.type }}</span>
        <span class="league-time-text">{{ leagueInfo.startTime }}</span>
        <span v-if="incognito" class="incognito-badge margin-l"><i class="mdi mdi-incognito"></i> 無痕草稿</span>
        <span v-else-if="!canEditCurrentGuild" class="readonly-badge margin-l">唯讀模式</span>
      </div>

      <div class="header-right-actions">
        <!-- 即時多人編輯：誰在這張排表 -->
        <div v-if="collabStatus !== 'idle'" class="collab-strip" :title="collabStripTitle">
          <span :class="['collab-dot', collabStatus]"></span>
          <span class="collab-status-text">{{ collabStatusText }}</span>
          <div class="collab-peers">
            <span
              v-for="p in visiblePeers"
              :key="p.uid"
              :class="['collab-chip', { self: p.self, editing: p.editing, incognito: p.incognito, viewer: !p.canEdit }]"
              :title="peerTitle(p)"
            >
              <span class="collab-avatar" :style="{ backgroundColor: peerColor(p.uid) }">{{ (p.name || '?').slice(0, 1) }}</span>
              <span class="collab-name">{{ p.name }}<template v-if="p.self">（你）</template></span>
              <span v-if="p.editing" class="collab-tag editing"><i class="mdi mdi-pencil"></i> 編輯中</span>
              <i v-else-if="p.incognito" class="mdi mdi-incognito collab-icon" title="無痕修改中（個人草稿）"></i>
              <i v-else-if="!p.canEdit" class="mdi mdi-eye-outline collab-icon" title="僅查看"></i>
            </span>
            <span v-if="hiddenPeerCount > 0" class="collab-more" :title="peers.slice(MAX_VISIBLE_PEERS).map(p => p.name).join('、')">+{{ hiddenPeerCount }}</span>
          </div>
        </div>
        <!-- 點擊觸發導出預覽 Modal -->
        <button class="btn-export" @click="openExportPreviewModal">導出圖片 <i class="mdi mdi-chevron-down"></i></button>
      </div>
    </div>

    <div class="roster-main-container">
      
      <!-- 1. 左側待選成員組件 -->
      <RosterSidebar v-model:godlyOnly="showGodlyStar" 
        :guildName="leagueInfo.guild"
        :allMembers="allMembers"
        :availableSchools="availableSchools"
        :showSecondarySchool="showSecondarySchool"
        :canEdit="canEditBoard"
        :canAddMember="canEditCurrentGuild"
        @open-add-member="openAddMemberModal"
        @open-edit-member="openFullMemberEditModal"
        @drag-start-member="onDragStartPendingMember"
        @delete-external="confirmDeleteExternal"
      />

      <!-- 右側內容區 -->
      <main v-if="!boardLoaded" class="matrix-content-area">
        <!-- 排表讀取完成前不顯示也不能編輯：避免預設的空白排表被當成修改自動儲存，蓋掉原本的排表 -->
        <div class="board-state-card">
          <template v-if="loadError">
            <i class="mdi mdi-alert-circle-outline"></i>
            <p>讀取排表失敗：{{ loadError }}</p>
            <button class="btn-primary" @click="loadBoard">重試</button>
          </template>
          <p v-else>讀取排表中...</p>
        </div>
      </main>
      <main v-else class="matrix-content-area">
        <!-- 無痕修改：個人預計排表（只存在這台裝置） -->
        <div v-if="incognito" class="incognito-banner">
          <i class="mdi mdi-incognito incognito-banner-icon"></i>
          <div class="incognito-banner-text">
            <b>無痕修改中</b>：這是你個人的預計排表，只存在這台裝置，其他人看不到，也不會改動共用排表。
            <span v-if="draftSavedAt" class="incognito-saved">草稿已存 {{ formatClock(draftSavedAt) }}</span>
          </div>
          <div class="incognito-banner-actions">
            <button class="btn-secondary-sm" @click="confirmResetDraft">以共用排表重新開始</button>
            <button v-if="canEditCurrentGuild" class="btn-primary-sm" @click="confirmPublishDraft">套用到共用排表</button>
            <button class="btn-secondary-sm" @click="exitIncognito">離開無痕</button>
          </div>
        </div>

        <!-- 團隊工具列 -->
        <div class="matrix-toolbar">
          <div class="toolbar-left">
            <span class="toolbar-section-title">團隊配置</span>
            <!-- 排表即時同步、自動儲存，不需要按保存；只有儲存失敗時才出現「重試」 -->
            <template v-if="!incognito && canEditCurrentGuild">
              <span :class="['save-state-text', 'margin-l', saveState]" :title="saveStateTitle"><i :class="['mdi', saveState === 'error' ? 'mdi-cloud-alert' : 'mdi-cloud-check-outline']"></i> {{ saveStateText || '即時同步・自動儲存' }}</span>
              <button v-if="saveState === 'error'" class="btn-secondary-sm margin-l" @click="saveSharedBoard({ manual: true })">重試</button>
            </template>
            <button v-if="canEditBoard && matrixTeams.length < 5" class="btn-primary-sm margin-l" @click="addTeam">+ 添加團隊</button>
            <!-- 顯示副職開關 -->
            <div class="inline-switch-group margin-l">
              <span class="switch-label-text">顯示副職</span>
              <label class="switch-sm">
                <input type="checkbox" v-model="showSecondarySchool" />
                <span class="slider-sm"></span>
              </label>
            </div>

            <!-- 顯示詳情開關 -->
            <div class="inline-switch-group margin-l">
              <span class="switch-label-text">顯示詳情</span>
              <label class="switch-sm">
                <input type="checkbox" v-model="showDetails" />
                <span class="slider-sm"></span>
              </label>
            </div>

            <button
              v-if="canEditBoard"
              :class="['btn-select-mode', 'margin-l', { active: selectMode }]"
              title="勾選多個席位，一次指定職能、技能、絕技（空格子會寫入格子設定）"
              @click="selectMode ? exitSelectMode() : enterSelectMode()"
            >
              <i class="mdi mdi-checkbox-multiple-marked-outline"></i> {{ selectMode ? '結束勾選' : '勾選模式' }}
            </button>
            <button
              class="btn-secondary-sm margin-l"
              :disabled="!canEditBoard"
              :title="batchEditScopeIds ? '只編輯勾選的 ' + batchEditScopeIds.length + ' 位成員' : '編輯全部已排入的成員'"
              @click="openBatchEditModal"
            >批量編輯<template v-if="batchEditScopeIds">（已勾選 {{ batchEditScopeIds.length }}）</template></button>

            <button v-if="canEditBoard" class="btn-link text-red margin-l font-bold" @click="confirmClearRoster">清空陣容</button>

            <span
              v-if="canEditBoard && tplPreferTemplate"
              class="tpl-prefer-chip margin-l"
              title="本場放人時職能衝突一律以格子為主（不再詢問）。點擊恢復詢問"
              @click="resetTplPrefer"
            >職能衝突：以格子為主 &times;</span>

            <button
              :class="['btn-incognito', 'margin-l', { active: incognito }]"
              :disabled="!boardLoaded"
              :title="incognito ? '回到共用排表（草稿會保留在這台裝置）' : '個人預計排表：只存在這台裝置，其他人看不到，也不會改動共用排表'"
              @click="incognito ? exitIncognito() : enterIncognito()"
            >
              <i class="mdi mdi-incognito"></i> {{ incognito ? '離開無痕' : (hasStoredDraft ? '無痕修改（有草稿）' : '無痕修改') }}
            </button>
          </div>

          <div class="toolbar-right">
            <span class="template-select-label">團隊排表</span>
            <div class="custom-select-wrapper" @click.stop>
              <div class="custom-select-input" :class="{ disabled: !canEditBoard }" @click="canEditBoard && (showTemplateDropdown = !showTemplateDropdown)">
                <span>{{ appliedTemplateName || '選擇陣容模板' }}</span>
                <i class="mdi mdi-chevron-down select-arrow"></i>
              </div>
              <div v-if="showTemplateDropdown && canEditBoard" class="custom-select-dropdown">
                <div 
                  v-for="tpl in templateOptions" 
                  :key="tpl.id" 
                  class="dropdown-item"
                  @click="applyRosterTemplate(tpl)"
                >
                  {{ tpl.name }}
                </div>
                <div v-if="templateOptions.length === 0" class="dropdown-item dropdown-empty">
                  尚無模板，請到「戰備 → 排表模板」建立
                </div>
              </div>
            </div>

            <!-- 版型切換按鈕組 -->
            <div class="layout-switch-btn-group margin-l">
              <button 
                :class="['layout-icon-btn', { active: layoutMode === 'matrix' }]" 
                @click="layoutMode = 'matrix'" 
                title="矩陣卡片視圖"
              >
                <i class="mdi mdi-view-grid-outline"></i>
              </button>
              <button 
                :class="['layout-icon-btn', { active: layoutMode === 'table' }]" 
                @click="layoutMode = 'table'" 
                title="試算表視圖"
              >
                <i class="mdi mdi-table"></i>
              </button>
            </div>
          </div>
        </div>

        <!-- 上陣職業數量統計欄 -->
        <div class="onboard-stats-bar">
          <span class="stats-bar-title">上陣職業統計：</span>
          <div class="stats-icons-list">
            <div v-for="s in availableSchools" :key="s.name" class="stats-icon-item">
              <img :src="getSchoolImg(s.file)" class="stats-school-img" :title="s.name" />
              <span 
                :class="['stats-count-badge', { active: schoolAssignedCounts[s.name] > 0 }]"
              >
                {{ schoolAssignedCounts[s.name] || 0 }}
              </span>
            </div>
          </div>
          <span class="stats-bar-note">不含候補／不出席</span>
        </div>

        <!-- 候補 / 不出席 席位區 (不計入上陣職業統計) -->
        <RosterBenchZone :showGodlyStar="showGodlyStar"
          :substitutes="benchSeats.substitutes"
          :absentees="benchSeats.absentees"
          :availableSchools="availableSchools"
          :schoolColorMap="schoolColorMap"
          :showSecondarySchool="showSecondarySchool"
          :canEdit="canEditBoard"
          @drag-start-bench="onDragStartBench"
          @drop-bench="onDropOnBench"
          @remove-bench="removeMemberFromBench"
        />

        <!-- 2. 右側矩陣視圖 -->
        <RosterMatrixView :showGodlyStar="showGodlyStar" 
          v-if="layoutMode === 'matrix'"
          :matrixTeams="matrixTeams"
          :availableSchools="availableSchools"
          :schoolColorMap="schoolColorMap"
          :showSecondarySchool="showSecondarySchool"
          :showDetails="showDetails"
          :canEdit="canEditBoard"
          :remoteMarks="remoteMarks"
          :selectedSlotIds="selectMode ? selectedSlotIds : []"
          @open-edit-team="openEditTeamModal"
          @add-squad="addSquadToTeam"
          @drag-start-squad="onDragStartSquad"
          @drop-squad-column="onDropOnSquadColumn"
          @drag-start-slot="onDragStartSlot"
          @drop-slot="onDropOnSlot"
          @click-slot="handleSlotClick"
          @remove-member-slot="removeMemberFromSlot"
        />

        <!-- 3. 右側試算表視圖 -->
        <RosterTableView :showGodlyStar="showGodlyStar" 
          v-else-if="layoutMode === 'table'"
          :leagueInfo="leagueInfo"
          :matrixTeams="matrixTeams"
          :availableSchools="availableSchools"
          :schoolColorMap="schoolColorMap"
          v-model:topNote="topNoteText"
          v-model:topNoteFontSize="topNoteFontSize"
          :canEdit="canEditBoard"
          :remoteMarks="remoteMarks"
          :selectedSlotIds="selectMode ? selectedSlotIds : []"
          @click-slot="handleSlotClick"
          @drag-start-slot="onDragStartSlot"
          @drop-slot="onDropOnSlot"
          @open-edit-team="openEditTeamModal"
        />

        <!-- 勾選模式操作列 -->
        <div v-if="selectMode && canEditBoard" class="select-mode-bar">
          <span class="select-mode-count">
            已勾選 <b>{{ selectedSlotIds.length }}</b> 格
            <span class="select-mode-sub">（有人 {{ selectedSlotStats.filled }}／空格 {{ selectedSlotStats.empty }}）</span>
          </span>
          <button class="btn-secondary-sm" @click="selectAllFilledSlots">全選有人席位</button>
          <button class="btn-secondary-sm" :disabled="!selectedSlotIds.length" @click="selectedSlotIds = []">清除勾選</button>
          <button class="btn-secondary-sm" :disabled="!selectedSlotStats.filled" title="把格子預設的職能、技能、絕技套用到勾選格子上的人" @click="applyTemplateToSelected">套用格子設定</button>
          <button class="btn-primary-sm" :disabled="!selectedSlotIds.length" @click="openBulkAssignModal">指定職能／技能…</button>
          <button class="btn-secondary-sm" @click="exitSelectMode">完成</button>
        </div>

      </main>
    </div>

    <!-- ================= Modals 集中管理 ================= -->

    <!-- 導出圖片預覽 Modal -->
    <div v-if="showExportModal" class="modal-overlay full-screen-overlay" @click.self="showExportModal = false">
      <div class="export-modal-container">
        <div class="export-modal-topbar">
          <button class="btn-back-link" @click="showExportModal = false">&lt; 返回排表</button>
          <span class="export-modal-title">導出圖片預覽</span>
          <span class="close-btn" @click="showExportModal = false">&times;</span>
        </div>

        <div class="export-modal-body">
          <div class="export-sidebar-controls simple-sidebar">
            <div class="sidebar-info-card margin-b">
              <h4 class="sidebar-card-title">圖片導出說明</h4>
              <p class="sidebar-card-desc">預覽畫面即為最終導出之 PNG 高畫質圖片，畫面純淨不含水印與網址。</p>
            </div>

            <div class="export-control-section margin-b">
              <div class="export-section-title">圖片配色</div>
              <div class="export-theme-picker">
                <button v-for="t in EXPORT_THEMES" :key="t.key" type="button" :class="['export-theme-btn', { active: exportTheme === t.key }]" @click="exportTheme = t.key">
                  <i :class="['mdi', t.icon]"></i> {{ t.label }}
                </button>
              </div>
            </div>

            <div class="export-control-section margin-b">
              <div class="export-section-title">表頭</div>
              <div class="control-switch-item">
                <span>顯示名稱</span>
                <label class="switch-sm">
                  <input type="checkbox" v-model="exportHeaderTitleVisible" />
                  <span class="slider-sm"></span>
                </label>
              </div>
              <div class="control-switch-item">
                <span>顯示備註</span>
                <label class="switch-sm">
                  <input type="checkbox" v-model="exportHeaderNoteVisible" />
                  <span class="slider-sm"></span>
                </label>
              </div>
            </div>

            <div class="export-control-section margin-b">
              <div class="export-section-title">隊伍 (導入團隊)</div>
              <div v-for="team in matrixTeams" :key="team.id" class="control-switch-item">
                <span class="team-switch-label">
                  <span v-if="team.color" class="team-color-dot-sm" :style="{ backgroundColor: team.color }"></span>
                  {{ team.name }}
                </span>
                <label class="switch-sm">
                  <input type="checkbox" :value="team.id" v-model="exportVisibleTeamIds" />
                  <span class="slider-sm"></span>
                </label>
              </div>
            </div>

            <div class="export-control-section margin-b">
              <div class="export-section-title">候補／請假</div>
              <div class="control-switch-item">
                <span>顯示候補名單 ({{ benchSeats.substitutes.length }})</span>
                <label class="switch-sm">
                  <input type="checkbox" v-model="exportSubstitutesVisible" :disabled="benchSeats.substitutes.length === 0" />
                  <span class="slider-sm"></span>
                </label>
              </div>
              <div class="control-switch-item">
                <span>顯示請假／不出席 ({{ benchSeats.absentees.length }})</span>
                <label class="switch-sm">
                  <input type="checkbox" v-model="exportAbsenteesVisible" :disabled="benchSeats.absentees.length === 0" />
                  <span class="slider-sm"></span>
                </label>
              </div>
              <p class="sidebar-card-desc">請假／不出席預設不顯示，打開後會列在圖片最下方。</p>
            </div>

            <div class="export-actions-bottom margin-t">
              <button class="btn-primary full-w btn-lg" :disabled="isExporting" @click="downloadExportImage">
                <i class="mdi mdi-download margin-r"></i> {{ isExporting ? '正在生成圖片...' : '導出 PNG 圖片' }}
              </button>
              <button class="btn-secondary full-w margin-t" @click="showExportModal = false">取消</button>
            </div>
          </div>

          <div class="export-preview-stage">
            <div class="preview-canvas-paper" :data-theme="exportTheme">
              <RosterMatrixView :showGodlyStar="showGodlyStar" 
                v-if="layoutMode === 'matrix'"
                :matrixTeams="exportFilteredTeams"
                :availableSchools="availableSchools"
                :schoolColorMap="schoolColorMap"
                :showSecondarySchool="showSecondarySchool"
                :showDetails="showDetails"
                :canEdit="false"
              />
              <RosterTableView :showGodlyStar="showGodlyStar"
                v-else-if="layoutMode === 'table'"
                :leagueInfo="leagueInfo"
                :matrixTeams="exportFilteredTeams"
                :availableSchools="availableSchools"
                :schoolColorMap="schoolColorMap"
                :showHeaderTitle="exportHeaderTitleVisible"
                :showHeaderNote="exportHeaderNoteVisible"
                :topNote="topNoteText"
                :topNoteFontSize="topNoteFontSize"
                :canEdit="false"
              />
              <RosterBenchZone :showGodlyStar="showGodlyStar"
                v-if="exportSubstitutesVisible && benchSeats.substitutes.length > 0"
                exportMode
                :substitutes="benchSeats.substitutes"
                :availableSchools="availableSchools"
                :schoolColorMap="schoolColorMap"
                :showSecondarySchool="showSecondarySchool"
                :canEdit="false"
              />
              <RosterBenchZone :showGodlyStar="showGodlyStar"
                v-if="exportAbsenteesVisible && benchSeats.absentees.length > 0"
                exportMode
                exportZone="absentees"
                :absentees="benchSeats.absentees"
                :availableSchools="availableSchools"
                :schoolColorMap="schoolColorMap"
                :showSecondarySchool="showSecondarySchool"
                :canEdit="false"
              />
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 交換兩隊位置 Modal -->
    <div v-if="showSwapSquadModal" class="modal-overlay" @click.self="showSwapSquadModal = false">
      <div class="modal-card confirm-modal-card wide-swap-card">
        <div class="modal-header">
          <h3>交換兩隊位置</h3>
          <span class="close-btn" @click="showSwapSquadModal = false">&times;</span>
        </div>
        <div class="modal-body text-left">
          <p class="sub-hint-text margin-b">將交換兩隊全部成員。還可勾選是否一併交換：</p>
          <div class="swap-checkbox-list">
            <label class="checkbox-label"><input type="checkbox" v-model="swapOptions.name" /> <span>交換隊伍名稱</span></label>
            <label class="checkbox-label"><input type="checkbox" v-model="swapOptions.zhineng" /> <span>交換小隊職能</span></label>
            <label class="checkbox-label"><input type="checkbox" v-model="swapOptions.desc" /> <span>交換小隊備註</span></label>
            <label class="checkbox-label"><input type="checkbox" v-model="swapOptions.template" /> <span>交換排表模板</span></label>
          </div>
        </div>
        <div class="confirm-modal-footer space-between">
          <button class="btn-primary" @click="executeSwapSquad">確定套用</button>
          <button class="btn-secondary" @click="showSwapSquadModal = false">取消</button>
        </div>
      </div>
    </div>

    <!-- 批量編輯 Modal -->
    <div v-if="showBatchEditModal" class="modal-overlay" @click.self="showBatchEditModal = false">
      <div class="modal-card wide-card batch-modal-card">
        <div class="modal-header">
          <h3>批量編輯成員職能與配裝</h3>
          <span class="close-btn" @click="showBatchEditModal = false">&times;</span>
        </div>
        <div class="modal-body">
          <div class="batch-toolbar-top">
            <span>已選 {{ selectedBatchMembers.length }} 人</span>
            <button class="btn-secondary-sm margin-l" @click="selectedBatchMembers = []">清空選擇</button>

            <button class="btn-primary-sm margin-l" @click="openBatchRoleSelectModal">配置職能</button>
            <button class="btn-primary-sm margin-l" @click="openBatchJuejiSelectModal">配置絕技</button>
            <button class="btn-primary-sm margin-l" @click="openBatchQunxiaSelectModal">配置群俠百家</button>
            <button class="btn-primary-sm margin-l" @click="openBatchLiupaiSelectModal">配置流派技能</button>
          </div>

          <div class="batch-table-container margin-t">
            <div v-for="group in batchMemberGroups" :key="group.title" class="batch-group-block">
              <div class="batch-group-title">
                <input type="checkbox" @change="toggleGroupBatchSelect(group, $event)" />
                <span class="margin-l">{{ group.title }}</span>
              </div>
              <table class="batch-table">
                <thead>
                  <tr>
                    <th width="40"></th>
                    <th width="90">成員</th>
                    <th width="70">流派</th>
                    <th width="180">職能</th>
                    <th width="130">絕技</th>
                    <th>群俠百家</th>
                    <th>流派技能</th>
                  </tr>
                </thead>
                <tbody>
                  <tr 
                    v-for="m in group.members" 
                    :key="m.slotId"
                    :style="getRowSchoolBgStyle(m.school)"
                  >
                    <td><input type="checkbox" :value="m.slotId" v-model="selectedBatchMembers" /></td>
                    <td class="font-bold">{{ m.name }}</td>
                    <td>{{ m.school }}</td>
                    
                    <td>
                      <div class="custom-dropdown-container">
                        <div 
                          class="batch-roles-display clickable-select"
                          @click.stop="toggleBatchRowDropdown('role_' + m.slotId)"
                        >
                          <span class="text-truncate">{{ Array.isArray(m.rolesList) && m.rolesList.length > 0 ? m.rolesList.join('、') : '選擇職能' }}</span>
                          <i class="mdi mdi-chevron-down select-arrow"></i>
                        </div>
                        <div v-if="activeBatchDropdown === ('role_' + m.slotId)" class="skill-dropdown-panel" @click.stop>
                          <div 
                            v-for="r in pickRoles(personalRoleOptions, m.rolesList)" 
                            :key="r" 
                            :class="['dropdown-item', { selected: isBatchRowRoleSelected(m, r) }]"
                            @click.stop="toggleBatchRowRole(m, r)"
                          >
                            <span>{{ r }}</span>
                            <i v-if="isBatchRowRoleSelected(m, r)" class="mdi mdi-check check-icon"></i>
                          </div>
                          <div class="dropdown-hidden-toggle-row"><HiddenRolesToggle :options="personalRoleOptions" /></div>
                        </div>
                      </div>
                    </td>

                    <td>
                      <div class="custom-dropdown-container">
                        <input type="text" v-model="m.jueji" placeholder="輸入或選擇絕技" class="table-inline-input" @click.stop />
                        <button type="button" class="dropdown-toggle-btn" @click.stop="toggleBatchRowDropdown('jueji_' + m.slotId)">
                          <i :class="['mdi', 'mdi-chevron-down', { rotate: activeBatchDropdown === ('jueji_' + m.slotId) }]"></i>
                        </button>
                        <div v-if="activeBatchDropdown === ('jueji_' + m.slotId)" class="skill-dropdown-panel" @click.stop>
                          <div v-for="j in juejiOptions" :key="j" class="dropdown-item" @click.stop="m.jueji = j; activeBatchDropdown = null">
                            {{ j }}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td>
                      <div class="custom-dropdown-container">
                        <input type="text" v-model="m.qunxia" placeholder="輸入或選擇群俠百家" class="table-inline-input" @click.stop />
                        <button type="button" class="dropdown-toggle-btn" @click.stop="toggleBatchRowDropdown('qunxia_' + m.slotId)">
                          <i :class="['mdi', 'mdi-chevron-down', { rotate: activeBatchDropdown === ('qunxia_' + m.slotId) }]"></i>
                        </button>
                        <div v-if="activeBatchDropdown === ('qunxia_' + m.slotId)" class="skill-dropdown-panel" @click.stop>
                          <div 
                            v-for="q in qunxiaOptions" 
                            :key="q" 
                            :class="['dropdown-item', { selected: isBatchRowQunxiaSelected(m, q) }]"
                            @click.stop="toggleBatchRowQunxia(m, q)"
                          >
                            <span>{{ q }}</span>
                            <i v-if="isBatchRowQunxiaSelected(m, q)" class="mdi mdi-check check-icon"></i>
                          </div>
                        </div>
                      </div>
                    </td>

                    <td>
                      <div class="custom-dropdown-container">
                        <input type="text" v-model="m.zhuangbei" placeholder="輸入或選擇流派技能" class="table-inline-input" @click.stop />
                        <button type="button" class="dropdown-toggle-btn" @click.stop="toggleBatchRowDropdown('liupai_' + m.slotId)">
                          <i :class="['mdi', 'mdi-chevron-down', { rotate: activeBatchDropdown === ('liupai_' + m.slotId) }]"></i>
                        </button>
                        <div v-if="activeBatchDropdown === ('liupai_' + m.slotId)" class="skill-dropdown-panel" @click.stop>
                          <div 
                            v-for="l in liupaiSkillOptions" 
                            :key="l" 
                            :class="['dropdown-item', { selected: isBatchRowLiupaiSelected(m, l) }]"
                            @click.stop="toggleBatchRowLiupai(m, l)"
                          >
                            <span>{{ l }}</span>
                            <i v-if="isBatchRowLiupaiSelected(m, l)" class="mdi mdi-check check-icon"></i>
                          </div>
                        </div>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
        <div class="modal-footer space-between">
          <button class="btn-primary" @click="saveBatchEdit">保存</button>
          <button class="btn-secondary" @click="showBatchEditModal = false">取消</button>
        </div>
      </div>
    </div>

    <!-- 批量【職能】Modal -->
    <div v-if="showBatchRoleDialog" class="modal-overlay" @click.self="showBatchRoleDialog = false">
      <div class="modal-card small-card wide-dialog">
        <div class="modal-header">
          <h3>批量配置職能</h3>
          <span class="close-btn" @click="showBatchRoleDialog = false">&times;</span>
        </div>
        <div class="modal-body">
          <p class="sub-hint-text margin-b">將為選中的 {{ selectedBatchMembers.length }} 名成員統一設定職能 (可多選)：</p>
          <div class="role-pills-grid">
            <button 
              v-for="r in pickRoles(personalRoleOptions, tempBatchRolePills)" 
              :key="r"
              :class="['role-pill-btn', { active: tempBatchRolePills.includes(r) }]"
              @click="toggleTempBatchRolePill(r)"
            >
              {{ r }}
            </button>
            <HiddenRolesToggle :options="personalRoleOptions" />
          </div>
        </div>
        <div class="modal-footer space-between gap-large margin-t">
          <button class="btn-primary" @click="applyBatchRoleSelection">確定套用</button>
          <button class="btn-secondary" @click="showBatchRoleDialog = false">取消</button>
        </div>
      </div>
    </div>

    <!-- 批量【絕技】Modal -->
    <div v-if="showBatchJuejiDialog" class="modal-overlay" @click.self="showBatchJuejiDialog = false">
      <div class="modal-card small-card">
        <div class="modal-header">
          <h3>批量配置絕技</h3>
          <span class="close-btn" @click="showBatchJuejiDialog = false">&times;</span>
        </div>
        <div class="modal-body">
          <p class="sub-hint-text margin-b">選取的絕技 (單選)：</p>
          <select v-model="tempBatchJuejiVal" class="select-field flex-1 full-w">
            <option value="">清空 / 不設置</option>
            <option v-for="j in uniqueList([...juejiOptions, tempBatchJuejiVal].filter(Boolean))" :key="j" :value="j">{{ j }}</option>
          </select>
        </div>
        <div class="modal-footer space-between gap-large margin-t">
          <button class="btn-primary" @click="applyBatchJuejiSelection">確定套用</button>
          <button class="btn-secondary" @click="showBatchJuejiDialog = false">取消</button>
        </div>
      </div>
    </div>

    <!-- 批量【群俠百家】Modal -->
    <div v-if="showBatchQunxiaDialog" class="modal-overlay" @click.self="showBatchQunxiaDialog = false">
      <div class="modal-card small-card">
        <div class="modal-header">
          <h3>批量配置群俠百家</h3>
          <span class="close-btn" @click="showBatchQunxiaDialog = false">&times;</span>
        </div>
        <div class="modal-body">
          <p class="sub-hint-text margin-b">選擇或手動輸入群俠百家 (可複選)：</p>
          <div class="role-pills-grid margin-b">
            <button 
              v-for="q in qunxiaOptions" 
              :key="q"
              :class="['role-pill-btn', { active: isBatchQunxiaPillSelected(q) }]"
              @click="toggleBatchQunxiaPill(q)"
            >
              {{ q }}
            </button>
          </div>
          <input type="text" v-model="tempBatchQunxiaVal" placeholder="輸入或選擇，最長20字" class="input-field full-w" />
        </div>
        <div class="modal-footer space-between gap-large margin-t">
          <button class="btn-primary" @click="applyBatchQunxiaSelection">確定套用</button>
          <button class="btn-secondary" @click="showBatchQunxiaDialog = false">取消</button>
        </div>
      </div>
    </div>

    <!-- 批量【流派技能】Modal -->
    <div v-if="showBatchLiupaiDialog" class="modal-overlay" @click.self="showBatchLiupaiDialog = false">
      <div class="modal-card small-card">
        <div class="modal-header">
          <h3>批量配置流派技能</h3>
          <span class="close-btn" @click="showBatchLiupaiDialog = false">&times;</span>
        </div>
        <div class="modal-body">
          <p class="sub-hint-text margin-b">選擇或手動輸入流派技能 (可複選)：</p>
          <div class="role-pills-grid margin-b">
            <button 
              v-for="l in liupaiSkillOptions" 
              :key="l"
              :class="['role-pill-btn', { active: isBatchLiupaiPillSelected(l) }]"
              @click="toggleBatchLiupaiPill(l)"
            >
              {{ l }}
            </button>
          </div>
          <input type="text" v-model="tempBatchLiupaiVal" placeholder="輸入或選擇，最長20字" class="input-field full-w" />
        </div>
        <div class="modal-footer space-between gap-large margin-t">
          <button class="btn-primary" @click="applyBatchLiupaiSelection">確定套用</button>
          <button class="btn-secondary" @click="showBatchLiupaiDialog = false">取消</button>
        </div>
      </div>
    </div>

    <!-- 編輯團隊 Modal -->
    <div v-if="showEditTeamModal" class="modal-overlay" @mousedown.self="dismissEditTeamModal">
      <div class="modal-card wide-card">
        <div class="modal-header">
          <div class="modal-title-with-sub">
            <h3>編輯團隊</h3>
            <span class="modal-sub-desc">團隊名稱、顏色、備註與小隊職能維護</span>
          </div>
          <span class="close-btn" @click="dismissEditTeamModal">&times;</span>
        </div>

        <div class="modal-body">
          <div class="team-tab-pills-row">
            <button 
              v-for="(t, idx) in editTeamsDraft" 
              :key="t.id"
              :class="['team-tab-pill', { active: activeEditTeamIndex === idx }]"
              @click="activeEditTeamIndex = idx"
            >
              <span v-if="t.color" class="team-color-circle-sm" :style="{ backgroundColor: t.color }"></span>
              {{ t.name }}
            </button>
          </div>

          <div v-if="currentEditingTeam" class="edit-team-content-body margin-t">
            <div class="form-row">
              <label><span class="req">*</span>團隊名稱：</label>
              <input 
                type="text" 
                v-model="currentEditingTeam.name" 
                maxlength="12" 
                placeholder="請輸入團隊名稱" 
                class="flex-1 input-field"
              />
              <button 
                class="btn-link text-red font-bold margin-l" 
                @click="deleteCurrentEditingTeam"
              >
                移除團隊
              </button>
            </div>

            <div class="form-row margin-t">
              <label>團隊顏色：</label>
              <div class="team-color-picker-flex">
                <button 
                  type="button"
                  :class="['color-clear-btn', { active: !currentEditingTeam.color }]"
                  @click="currentEditingTeam.color = ''"
                >
                  無顏色
                </button>
                <button 
                  v-for="c in teamColorOptions" 
                  :key="c.color"
                  type="button"
                  :class="['color-dot-btn', { active: currentEditingTeam.color === c.color }]"
                  :style="{ backgroundColor: c.color }"
                  :title="c.label"
                  @click="currentEditingTeam.color = c.color"
                >
                  <i v-if="currentEditingTeam.color === c.color" class="mdi mdi-check check-white"></i>
                </button>
              </div>
            </div>

            <div class="form-block margin-t">
              <div class="block-title">團隊備註</div>
              <div class="input-with-counter">
                <input 
                  type="text" 
                  v-model="currentEditingTeam.desc" 
                  maxlength="30" 
                  placeholder="選填，最多 30 字" 
                  class="counter-input"
                />
                <span class="input-char-counter">{{ (currentEditingTeam.desc || '').length }} / 30</span>
              </div>
            </div>

            <div class="form-block margin-t">
              <div class="squad-title-header">
                <div class="block-title">小隊 (最多 5 隊) <span class="role-source-hint">職能選項來自【{{ leagueInfo.guild }}】的職能管理</span></div>
                <button 
                  v-if="currentEditingTeam.squads.length < 5" 
                  class="add-squad-link-btn" 
                  @click="addSquadToEditingTeam"
                >
                  + 添加小隊
                </button>
              </div>

              <div class="team-squads-table-wrapper">
                <table class="edit-squads-table">
                  <thead>
                    <tr>
                      <th width="150">小隊名</th>
                      <th width="150">職能</th>
                      <th>備註</th>
                      <th width="70" class="text-center">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="(sq, sIdx) in currentEditingTeam.squads" :key="sq.id">
                      <td>
                        <input type="text" v-model="sq.name" maxlength="8" class="table-input" />
                      </td>
                      <td>
                        <select v-model="sq.zhineng" class="table-select flex-1">
                          <option value="">選擇職能</option>
                          <option v-for="roleOpt in pickRoles(squadRoleOptions, sq.zhineng, 'squad')" :key="roleOpt" :value="roleOpt">
                            {{ roleOpt }}
                          </option>
                        </select>
                      </td>
                      <td>
                        <input type="text" v-model="sq.desc" placeholder="選填" class="table-input" />
                      </td>
                      <td class="text-center">
                        <button class="btn-link text-red" @click="currentEditingTeam.squads.splice(sIdx, 1)">刪除</button>
                      </td>
                    </tr>
                    <tr v-if="currentEditingTeam.squads.length === 0">
                      <td colspan="4" class="empty-cell-sm">暫無小隊，點右上角「+ 添加小隊」新增</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

          </div>
          <div v-else class="empty-cell-sm margin-t">團隊都已移除，按「確定」套用，或按「取消」還原。</div>
        </div>

        <div class="modal-footer space-between">
          <button class="btn-primary" @click="confirmEditTeams">確定</button>
          <button class="btn-secondary" @click="showEditTeamModal = false">取消</button>
        </div>
      </div>
    </div>

    <!-- 4. 排表信息 Modal (含唯讀鎖定) -->
    <div v-if="showSlotInfoModal" class="modal-overlay" @click.self="showSlotInfoModal = false">
      <div class="modal-card slot-info-modal" @click.stop>
        <div class="modal-header">
          <h3>排表信息</h3>
          <div class="modal-header-actions">
            <button v-if="canEditCurrentGuild" class="btn-link" @click="openFullMemberEditModal(activeSlotForModal?.assignedMember)">修改成員</button>
            <button v-if="canEditBoard" class="btn-link text-red margin-l" @click="removeMemberFromSlot(activeSlotForModal)">移除席位</button>
            <span class="close-btn margin-l" @click="showSlotInfoModal = false">&times;</span>
          </div>
        </div>

        <div class="modal-body">
          <div class="slot-member-profile-card">
            <img :src="getSchoolImgByName(activeSlotForModal?.assignedMember?.currentSchool)" class="profile-school-img" />
            <div class="profile-text-group">
              <span class="profile-name">{{ activeSlotForModal?.assignedMember?.name }}</span>
              <span class="profile-school-tag">{{ activeSlotForModal?.assignedMember?.currentSchool }}</span>
            </div>
          </div>

          <div class="info-details-box margin-t">
            <div class="info-row">
              <span class="info-label">職能偏好：</span>
              <span class="info-val">{{ formatArrayText(activeSlotForModal?.assignedMember?.rolePreference) }}</span>
            </div>
            <div class="info-row">
              <span class="info-label">一線牽：</span>
              <span class="info-val">{{ activeSlotForModal?.assignedMember?.tether || '—' }}</span>
            </div>
          </div>

          <div class="form-block margin-t">
            <div class="block-title">◆ 聯賽職能 <span class="role-source-hint">選項來自【{{ leagueInfo.guild }}】的職能管理</span></div>
            <div class="role-pills-grid margin-t">
              <button 
                v-for="r in pickRoles(personalRoleOptions, tempSlotRoles)" 
                :key="r"
                :class="['role-pill-btn', { active: tempSlotRoles.includes(r) }]"
                @click="canEditBoard && toggleTempSlotRole(r)"
              >
                {{ r }}
              </button>
              <HiddenRolesToggle v-if="canEditBoard" :options="personalRoleOptions" />
            </div>
          </div>

          <div class="form-block margin-t">
            <div class="block-title">◆ 推薦技能</div>
            
            <div class="skill-input-row margin-t">
              <label>絕技：</label>
              <div class="custom-dropdown-container">
                <input type="text" v-model="tempSlotJueji" :disabled="!canEditBoard" placeholder="輸入或選擇絕技" class="skill-field flex-1" />
                <button v-if="canEditBoard" type="button" class="dropdown-toggle-btn" @click.stop="toggleSkillDropdown('jueji_info')">
                  <i :class="['mdi', 'mdi-chevron-down', { rotate: activeSkillDropdown === 'jueji_info' }]"></i>
                </button>
                <div v-if="activeSkillDropdown === 'jueji_info'" class="skill-dropdown-panel" @click.stop>
                  <div v-for="j in juejiOptions" :key="j" class="dropdown-item" @mousedown.prevent.stop="tempSlotJueji = j; activeSkillDropdown = null">
                    {{ j }}
                  </div>
                </div>
              </div>
            </div>

            <div class="skill-input-row margin-t">
              <label>群俠百家：</label>
              <div class="custom-dropdown-container">
                <input type="text" v-model="tempSlotQunxia" :disabled="!canEditBoard" placeholder="輸入或選擇群俠百家" class="skill-field flex-1" />
                <button v-if="canEditBoard" type="button" class="dropdown-toggle-btn" @click.stop="toggleSkillDropdown('qunxia_info')">
                  <i :class="['mdi', 'mdi-chevron-down', { rotate: activeSkillDropdown === 'qunxia_info' }]"></i>
                </button>
                <div v-if="activeSkillDropdown === 'qunxia_info'" class="skill-dropdown-panel" @click.stop>
                  <div 
                    v-for="q in qunxiaOptions" 
                    :key="q" 
                    :class="['dropdown-item', { selected: isInfoQunxiaSelected(q) }]" 
                    @mousedown.prevent.stop="toggleInfoQunxia(q)"
                  >
                    <span>{{ q }}</span>
                    <i v-if="isInfoQunxiaSelected(q)" class="mdi mdi-check check-icon"></i>
                  </div>
                </div>
              </div>
            </div>

            <div class="skill-input-row margin-t">
              <label>流派技能：</label>
              <div class="custom-dropdown-container">
                <input type="text" v-model="tempSlotZhuangbei" :disabled="!canEditBoard" placeholder="輸入或選擇流派技能" class="skill-field flex-1" />
                <button v-if="canEditBoard" type="button" class="dropdown-toggle-btn" @click.stop="toggleSkillDropdown('liupai_info')">
                  <i :class="['mdi', 'mdi-chevron-down', { rotate: activeSkillDropdown === 'liupai_info' }]"></i>
                </button>
                <div v-if="activeSkillDropdown === 'liupai_info'" class="skill-dropdown-panel" @click.stop>
                  <div 
                    v-for="l in liupaiSkillOptions" 
                    :key="l" 
                    :class="['dropdown-item', { selected: isInfoLiupaiSelected(l) }]" 
                    @mousedown.prevent.stop="toggleInfoLiupai(l)"
                  >
                    <span>{{ l }}</span>
                    <i v-if="isInfoLiupaiSelected(l)" class="mdi mdi-check check-icon"></i>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="modal-footer space-between">
          <button
            v-if="canEditBoard && slotHasTemplateInfo(activeSlotForModal)"
            class="btn-secondary margin-r-auto"
            :title="'格子設定：' + describeTemplate(activeSlotForModal)"
            @click="fillSlotInfoFromTemplate"
          >套用格子設定</button>
          <button v-if="canEditBoard" class="btn-primary" @click="saveSlotInfo">保存</button>
          <button class="btn-secondary" @click="showSlotInfoModal = false">{{ canEditBoard ? '取消' : '關閉' }}</button>
        </div>
      </div>
    </div>

    <!-- 5. 席位配置 Modal -->
    <div v-if="showSlotConfigModal" class="modal-overlay" @click.self="showSlotConfigModal = false">
      <div class="modal-card slot-modal-card" @click.stop>
        <div class="modal-header">
          <h3>席位配置</h3>
          <span class="close-btn" @click="showSlotConfigModal = false">&times;</span>
        </div>

        <div class="modal-body">
          <div class="slot-location-tag">
            {{ activeSlotTeamName }} - {{ activeSlotSquadName }} - 第 {{ activeSlotIndex + 1 }} 席
          </div>

          <div class="form-block">
            <div class="block-title"><span class="req">*</span>推薦流派</div>
            <div class="school-pills-group">
              <button 
                v-for="s in availableSchools" 
                :key="s.name"
                :class="['school-btn-card', { active: tempConfigSchools.includes(s.name) }]"
                :style="{ '--badge-color': s.color, '--badge-bg': s.bg }"
                @click="toggleConfigSchool(s.name)"
              >
                <img :src="getSchoolImg(s.file)" class="btn-img-icon" />
                <span>{{ s.name }}</span>
              </button>
            </div>
          </div>

          <!-- 推薦職能 (動態帶入 13 項個人職能) -->
          <div class="form-block margin-t">
            <div class="block-title">推薦職能</div>
            <div class="role-tag-grid">
              <button 
                v-for="rName in pickRoles(personalRoleOptions, tempConfigRoles)" 
                :key="rName"
                :class="['role-tag-btn', { active: tempConfigRoles.includes(rName) }]"
                @click="toggleConfigRole(rName)"
              >
                {{ rName }}
              </button>
              <HiddenRolesToggle :options="personalRoleOptions" />
            </div>
          </div>

          <div class="form-block margin-t">
            <div class="block-title">推薦技能</div>
            
            <div class="skill-input-row margin-t">
              <label>絕技：</label>
              <div class="custom-dropdown-container">
                <input type="text" v-model="tempConfigJueji" placeholder="輸入或選擇絕技" class="skill-field flex-1" />
                <button type="button" class="dropdown-toggle-btn" @click.stop="toggleSkillDropdown('jueji_cfg')">
                  <i :class="['mdi', 'mdi-chevron-down', { rotate: activeSkillDropdown === 'jueji_cfg' }]"></i>
                </button>
                <div v-if="activeSkillDropdown === 'jueji_cfg'" class="skill-dropdown-panel" @click.stop>
                  <div v-for="j in juejiOptions" :key="j" class="dropdown-item" @mousedown.prevent.stop="tempConfigJueji = j; activeSkillDropdown = null">
                    {{ j }}
                  </div>
                </div>
              </div>
            </div>

            <div class="skill-input-row margin-t">
              <label>群俠百家：</label>
              <div class="custom-select-wrapper flex-1" @click.stop>
                <input type="text" v-model="tempConfigQunxia" placeholder="輸入或選擇群俠百家" class="skill-field flex-1" />
                <button type="button" class="dropdown-toggle-btn" @click.stop="toggleSkillDropdown('qunxia_cfg')">
                  <i :class="['mdi', 'mdi-chevron-down', { rotate: activeSkillDropdown === 'qunxia_cfg' }]"></i>
                </button>
                <div v-if="activeSkillDropdown === 'qunxia_cfg'" class="skill-dropdown-panel" @click.stop>
                  <div 
                    v-for="q in qunxiaOptions" 
                    :key="q" 
                    :class="['dropdown-item', { selected: isConfigQunxiaSelected(q) }]" 
                    @mousedown.prevent.stop="toggleConfigQunxia(q)"
                  >
                    <span>{{ q }}</span>
                    <i v-if="isConfigQunxiaSelected(q)" class="mdi mdi-check check-icon"></i>
                  </div>
                </div>
              </div>
            </div>

            <div class="skill-input-row margin-t">
              <label>流派技能：</label>
              <div class="custom-dropdown-container">
                <input type="text" v-model="tempConfigZhuangbei" placeholder="輸入或選擇流派技能" class="skill-field flex-1" />
                <button type="button" class="dropdown-toggle-btn" @click.stop="toggleSkillDropdown('liupai_cfg')">
                  <i :class="['mdi', 'mdi-chevron-down', { rotate: activeSkillDropdown === 'liupai_cfg' }]"></i>
                </button>
                <div v-if="activeSkillDropdown === 'liupai_cfg'" class="skill-dropdown-panel" @click.stop>
                  <div 
                    v-for="l in liupaiSkillOptions" 
                    :key="l" 
                    :class="['dropdown-item', { selected: isConfigLiupaiSelected(l) }]" 
                    @mousedown.prevent.stop="toggleConfigLiupai(l)"
                  >
                    <span>{{ l }}</span>
                    <i v-if="isConfigLiupaiSelected(l)" class="mdi mdi-check check-icon"></i>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div class="form-block margin-t">
            <div class="block-title">描述</div>
            <textarea v-model="tempConfigDesc" maxlength="200" placeholder="選填，例如這部分的戰術職能" class="skill-textarea h-80 margin-t"></textarea>
          </div>
        </div>

        <div class="modal-footer space-between">
          <button class="btn-primary" @click="saveSlotConfig">確定</button>
          <button class="btn-secondary" @click="showSlotConfigModal = false">取消</button>
        </div>
      </div>
    </div>

    <!-- 6. 編輯成員數據 Modal -->
    <div v-if="showMemberEditModal" class="modal-overlay" @click.self="showMemberEditModal = false">
      <div class="modal-card large-card">
        <div class="modal-header">
          <h3>編輯成員</h3>
          <span class="close-btn" @click="showMemberEditModal = false">&times;</span>
        </div>
        <div class="modal-body form-grid">
          <div class="form-section">
            <h4 class="section-title">基礎資訊</h4>
            
            <div class="form-row">
              <label><span class="req">*</span>角色名：</label>
              <input type="text" v-model="memberEditForm.name" placeholder="請輸入角色名" class="flex-1 input-field" />
            </div>

            <div class="form-row">
              <label><span class="req">*</span>流派列表：</label>
              <div class="school-selector">
                <button 
                  v-for="s in availableSchools" 
                  :key="s.name" 
                  :class="['school-btn-card', { active: memberEditForm.schools.includes(s.name) }]"
                  :style="{ '--badge-color': s.color, '--badge-bg': s.bg }"
                  @click="toggleMemberEditSchool(s.name)"
                >
                  <img :src="getSchoolImg(s.file)" class="btn-img-icon" />
                  <span>{{ s.name }}</span>
                </button>
              </div>
            </div>

            <div class="form-row" v-if="memberEditForm.schools.length > 0">
              <label><span class="req">*</span>當前流派：</label>
              <select v-model="memberEditForm.currentSchool" class="flex-1 select-field">
                <option v-for="s in memberEditForm.schools" :key="s" :value="s">{{ s }}</option>
              </select>
            </div>

            <div class="form-row">
              <label>神兵：</label>
              <input type="checkbox" v-model="memberEditForm.hasGodlyWeapon" />
            </div>

            <div class="form-row">
              <label>所屬幫會：</label>
              <select v-model="memberEditForm.guild" class="flex-1 select-field" disabled>
                <option :value="leagueInfo.guild">{{ leagueInfo.guild }}</option>
              </select>

              <label class="margin-l">幫眾狀態：</label>
              <select v-model="memberEditForm.status" class="flex-1 select-field">
                <option value="幫眾">幫眾</option>
                <option value="學徒">學徒</option>
                <option value="外援">外援</option>
                <option value="退幫">退幫</option>
              </select>
            </div>

            <div class="form-row">
              <label>聯繫方式：</label>
              <input type="text" v-model="memberEditForm.contact" placeholder="DC名稱" class="flex-1 input-field" />
            </div>

            <div class="form-row">
              <label>成員備註：</label>
              <input type="text" v-model="memberEditForm.notes" placeholder="請輸入備註" class="flex-1 input-field" />
            </div>

            <div class="form-row">
              <label>一線牽：</label>
              <input type="text" v-model="memberEditForm.tether" placeholder="輸入對方角色名（選填）" class="flex-1 input-field" />
            </div>

            <div class="form-row align-start">
              <label>職能偏好：</label>
              <div class="custom-select-wrapper flex-1" @click.stop>
                <div class="custom-select-input" @click="showRoleDropdownInMemberEdit = !showRoleDropdownInMemberEdit">
                  <span>{{ memberEditForm.rolePrefList.length > 0 ? memberEditForm.rolePrefList.join(', ') : '未設置 (可多選)' }}</span>
                  <i class="mdi mdi-chevron-down select-arrow"></i>
                </div>
                <div v-if="showRoleDropdownInMemberEdit" class="custom-select-dropdown">
                  <div 
                    v-for="r in pickRoles(personalRoleOptions, memberEditForm.rolePrefList)" 
                    :key="r" 
                    :class="['dropdown-item', { selected: memberEditForm.rolePrefList.includes(r) }]"
                    @click="toggleRolePrefInMemberEdit(r)"
                  >
                    <span>{{ r }}</span>
                    <i v-if="memberEditForm.rolePrefList.includes(r)" class="mdi mdi-check check-icon"></i>
                  </div>
                  <div class="dropdown-hidden-toggle-row"><HiddenRolesToggle :options="personalRoleOptions" /></div>
                </div>
              </div>
            </div>

          </div>
        </div>

        <div class="modal-footer space-between">
          <button
            v-if="canEditCurrentGuild && editingMemberRef?.status === '外援'"
            class="btn-secondary text-red margin-r-auto"
            title="外援不是本幫成員，可直接從名單刪除"
            @click="confirmDeleteExternal(editingMemberRef)"
          >刪除外援</button>
          <button class="btn-primary" @click="saveFullMemberEdit">提交</button>
          <button class="btn-secondary" @click="showMemberEditModal = false">取消</button>
        </div>
      </div>
    </div>

    <!-- 7. 新增成員 Modal -->
    <div v-if="showAddMemberModal" class="modal-overlay" @click.self="showAddMemberModal = false">
      <div class="modal-card large-card">
        <div class="modal-header">
          <h3>新增成員至【{{ leagueInfo.guild || '授權幫會' }}】</h3>
          <span class="close-btn" @click="showAddMemberModal = false">&times;</span>
        </div>
        <div class="modal-body form-grid">
          <div class="form-section">
            <h4 class="section-title">基礎資訊</h4>
            
            <div class="form-row">
              <label><span class="req">*</span>角色名：</label>
              <input type="text" v-model="newMemberForm.name" placeholder="請輸入角色名" class="flex-1 input-field" />
            </div>

            <div class="form-row">
              <label><span class="req">*</span>流派列表：</label>
              <div class="school-selector">
                <button 
                  v-for="s in availableSchools" 
                  :key="s.name" 
                  :class="['school-btn-card', { active: newMemberForm.schools.includes(s.name) }]"
                  :style="{ '--badge-color': s.color, '--badge-bg': s.bg }"
                  @click="toggleNewMemberSchool(s.name)"
                >
                  <img :src="getSchoolImg(s.file)" class="btn-img-icon" />
                  <span>{{ s.name }}</span>
                </button>
              </div>
            </div>

            <div class="form-row" v-if="newMemberForm.schools.length > 0">
              <label><span class="req">*</span>當前流派：</label>
              <select v-model="newMemberForm.currentSchool" class="flex-1 select-field">
                <option v-for="s in newMemberForm.schools" :key="s" :value="s">{{ s }}</option>
              </select>
            </div>

            <div class="form-row">
              <label>神兵：</label>
              <input type="checkbox" v-model="newMemberForm.hasGodlyWeapon" />
            </div>

            <div class="form-row">
              <label>所屬幫會：</label>
              <select v-model="newMemberForm.guild" class="flex-1 select-field">
                <option :value="leagueInfo.guild">{{ leagueInfo.guild }}</option>
              </select>

              <label class="margin-l">幫眾狀態：</label>
              <select v-model="newMemberForm.status" class="flex-1 select-field">
                <option value="幫眾">幫眾</option>
                <option value="學徒">學徒</option>
                <option value="外援">外援</option>
                <option value="退幫">退幫</option>
              </select>
            </div>

            <div class="form-row">
              <label>聯繫方式：</label>
              <input type="text" v-model="newMemberForm.contact" placeholder="DC名稱" class="flex-1 input-field" />
            </div>

            <div class="form-row">
              <label>成員備註：</label>
              <input type="text" v-model="newMemberForm.notes" placeholder="請輸入備註" class="flex-1 input-field" />
            </div>

            <div class="form-row">
              <label>一線牽：</label>
              <input type="text" v-model="newMemberForm.tether" placeholder="輸入對方角色名（選填）" class="flex-1 input-field" />
            </div>

            <div class="form-row align-start">
              <label>職能偏好：</label>
              <div class="custom-select-wrapper flex-1" @click.stop>
                <div class="custom-select-input" @click="showRoleDropdownInNewMember = !showRoleDropdownInNewMember">
                  <span>{{ newMemberForm.rolePrefList.length > 0 ? newMemberForm.rolePrefList.join(', ') : '未設置 (可多選)' }}</span>
                  <i class="mdi mdi-chevron-down select-arrow"></i>
                </div>
                <div v-if="showRoleDropdownInNewMember" class="custom-select-dropdown">
                  <div 
                    v-for="r in pickRoles(personalRoleOptions, newMemberForm.rolePrefList)" 
                    :key="r" 
                    :class="['dropdown-item', { selected: newMemberForm.rolePrefList.includes(r) }]"
                    @click="toggleRolePrefInNewMember(r)"
                  >
                    <span>{{ r }}</span>
                    <i v-if="newMemberForm.rolePrefList.includes(r)" class="mdi mdi-check check-icon"></i>
                  </div>
                  <div class="dropdown-hidden-toggle-row"><HiddenRolesToggle :options="personalRoleOptions" /></div>
                </div>
              </div>
            </div>

          </div>
        </div>

        <div class="modal-footer space-between">
          <button class="btn-primary" @click="saveNewMember">提交</button>
          <button class="btn-secondary" @click="showAddMemberModal = false">取消</button>
        </div>
      </div>
    </div>

    <!-- 放人時：成員擅長與格子設定的職能不同，詢問以哪個為主 -->
    <div v-if="tplApplyPrompt" class="modal-overlay" @click.self="resolveTplPrompt(false)">
      <div class="modal-card confirm-modal-card" @click.stop>
        <div class="confirm-modal-body">
          <div class="warning-icon-wrapper">
            <i class="mdi mdi-swap-horizontal-circle warning-icon tpl-prompt-icon"></i>
          </div>
          <h3 class="confirm-title">套用格子設定？</h3>
          <p class="confirm-msg">
            <b>{{ tplApplyPrompt.memberName }}</b> 自己的擅長職能和這個格子的設定不同：
          </p>
          <div class="tpl-compare-box">
            <div><span class="tpl-compare-label">成員擅長</span>{{ tplApplyPrompt.memberRoles.join('、') }}</div>
            <div><span class="tpl-compare-label">格子設定</span>{{ tplApplyPrompt.tplRoles.join('、') }}</div>
          </div>
          <label class="tpl-dont-ask">
            <input type="checkbox" v-model="tplApplyDontAsk" />
            本場不再詢問，之後一律以格子為主（格子沒填職能時仍用成員擅長）
          </label>
        </div>
        <div class="confirm-modal-footer space-between">
          <button class="btn-primary" @click="resolveTplPrompt(true)">套用格子設定</button>
          <button class="btn-secondary" @click="resolveTplPrompt(false)">保留成員擅長</button>
        </div>
      </div>
    </div>

    <!-- 勾選模式：批量指定職能／技能／絕技 -->
    <div v-if="showBulkAssignModal" class="modal-overlay" @click.self="showBulkAssignModal = false">
      <div class="modal-card slot-info-modal" @click.stop>
        <div class="modal-header">
          <h3>指定職能／技能（{{ selectedSlotIds.length }} 格）</h3>
          <span class="close-btn" @click="showBulkAssignModal = false">&times;</span>
        </div>
        <div class="modal-body">
          <p class="bulk-hint">
            沒選或空白的欄位<b>不變更</b>。有人的格子改成員的聯賽職能與技能；
            空格子則寫入<b>格子設定</b>，之後放人時會自動套用。
          </p>

          <div class="form-block margin-t">
            <div class="block-title">
              ◆ 職能
              <label class="bulk-clear-toggle"><input type="checkbox" v-model="bulkForm.clearRoles" /> 清空職能</label>
            </div>
            <div class="role-pills-grid margin-t">
              <button
                v-for="r in pickRoles(personalRoleOptions, bulkForm.roles)"
                :key="r"
                :disabled="bulkForm.clearRoles"
                :class="['role-pill-btn', { active: bulkForm.roles.includes(r) }]"
                @click="toggleBulkListItem('roles', r)"
              >{{ r }}</button>
              <HiddenRolesToggle :options="personalRoleOptions" />
            </div>
          </div>

          <div class="form-block margin-t">
            <div class="block-title">◆ 絕技</div>
            <div class="role-pills-grid margin-t">
              <button
                v-for="j in juejiOptions"
                :key="j"
                :class="['role-pill-btn', { active: bulkForm.jueji === j }]"
                @click="bulkForm.jueji = bulkForm.jueji === j ? '' : j"
              >{{ j }}</button>
            </div>
            <input type="text" v-model="bulkForm.jueji" placeholder="或自行輸入絕技（空白＝不變更）" class="skill-field bulk-field margin-t" />
          </div>

          <div class="form-block margin-t">
            <div class="block-title">◆ 群俠百家</div>
            <div class="role-pills-grid margin-t">
              <button
                v-for="q in qunxiaOptions"
                :key="q"
                :class="['role-pill-btn', { active: bulkForm.qunxia.includes(q) }]"
                @click="toggleBulkListItem('qunxia', q)"
              >{{ q }}</button>
            </div>
          </div>

          <div class="form-block margin-t">
            <div class="block-title">◆ 流派技能</div>
            <div class="role-pills-grid margin-t">
              <button
                v-for="l in liupaiSkillOptions"
                :key="l"
                :class="['role-pill-btn', { active: bulkForm.zhuangbei.includes(l) }]"
                @click="toggleBulkListItem('zhuangbei', l)"
              >{{ l }}</button>
            </div>
          </div>
        </div>
        <div class="modal-footer space-between">
          <button class="btn-primary" @click="applyBulkAssign">套用到 {{ selectedSlotIds.length }} 格</button>
          <button class="btn-secondary" @click="showBulkAssignModal = false">取消</button>
        </div>
      </div>
    </div>

    <!-- 8. 置中刪除確認 Modal -->
    <div v-if="showConfirmModal" class="modal-overlay" @click.self="showConfirmModal = false">
      <div class="modal-card confirm-modal-card">
        <div class="confirm-modal-body">
          <div class="warning-icon-wrapper">
            <i class="mdi mdi-alert-circle warning-icon"></i>
          </div>
          <h3 class="confirm-title">{{ confirmTitle }}</h3>
          <p class="confirm-msg">{{ confirmMessage }}</p>
        </div>
        <div class="confirm-modal-footer space-between">
          <button class="btn-primary btn-red" @click="executeConfirmAction">確定</button>
          <button class="btn-secondary" @click="showConfirmModal = false">取消</button>
        </div>
      </div>
    </div>

  </div>
</template>

<script setup>
import HiddenRolesToggle from '../../components/HiddenRolesToggle.vue'
import { pickRoles } from '../../utils/hiddenRoles'
import { ref, computed, onMounted, onBeforeUnmount, watch, inject, toRaw } from 'vue'
import { supabase } from '../../utils/supabase'
import { flattenBoard, diffMaps, applyPatch, fullPatch, memberIdsInPatch, materializeBoard, reconcileBoard, dedupeBoardIds, DEFAULT_NOTE_SIZE } from './rosterSync'
import { useRosterCollab } from './useRosterCollab'
import { getWriteError } from '../../utils/writeResult'
import RosterSidebar from './components/RosterSidebar.vue'
import RosterMatrixView from './components/RosterMatrixView.vue'
import RosterTableView from './components/RosterTableView.vue'
import RosterBenchZone from './components/RosterBenchZone.vue'
import { createEmptyBench, splitBenchFromTeams, mergeBenchIntoTeams } from './rosterBench'
import { notify } from '../../utils/notify'
import { enabledRoleNames, enabledSkillNames } from '../../utils/prepOptions'
import { theme } from '../../utils/theme'
import { canEditGuild } from '../../utils/permissions'
import { uniqueList } from '../../utils/uniqueList'
import { SCHOOLS, schoolBgMap, getSchoolImg } from '../../constants/schools'

const props = defineProps({
  leagueItem: {
    type: Object,
    default: () => ({
      title: '幫會聯賽',
      type: '幫會聯賽',
      startTime: '2026-10-10 20:00',
      guild: '百錵谷酒池肉林',
      participant: '百錵谷酒池肉林'
    })
  },
  userProfile: {
    type: Object,
    default: () => null
  }
})

defineEmits(['back'])

// 常數宣告 (最頂層)
const availableSchools = SCHOOLS

const teamColorOptions = [
  { color: '#84cc16', label: '淺綠色' },
  { color: '#eab308', label: '金黃色' },
  { color: '#06b6d4', label: '淺藍色' },
  { color: '#3b82f6', label: '深藍色' },
  { color: '#a855f7', label: '淡紫色' }
]

const schoolColorMap = schoolBgMap(SCHOOLS)

// 所有 State 宣告
const allMembers = ref([])
const showSecondarySchool = ref(false)
const showGodlyStar = ref(false)
const showDetails = ref(false)
const layoutMode = ref('matrix')
const currentGuildId = ref(null)
const localUserProfile = ref(null)

const showTemplateDropdown = ref(false)
const appliedTemplateName = ref('')
const activeSkillDropdown = ref(null)

// 新版 13 項個人與 5 項小隊職能預設
const DEFAULT_PERSONAL_ROLES = [
  '保鑣', '埋頭猛拆', '塔仇御鐵', '潮砲', '奶絕奶',
  '增益奶', '輔潮', '燒屍體', '騰龍合軸', '拆塔指揮',
  '保鑣指揮', '防守指揮', '點殺'
]
const DEFAULT_SQUAD_ROLES = ['保鑣隊', '拆塔隊', '塔前隊', '塔後隊', '防守隊']
const DEFAULT_JUEJI = ['太極圖', '奶絕', '鈞天浩意', '蝶舞清夢', '花縈凌波', '九天雷引', '冰火絕滅', '昀光神劍', '大鬧天宮', '劍魂沖霄', '天遁白虹', '殘心三絕劍', '九靈本家絕', '騰龍躍淵']
const DEFAULT_QUNXIA = ['咚咚跳台', '冰牆', '風雪載圖。同歸', '不攻', '雲影濯香', '潮傾浪野', '清弦鳴絕', '不動禪心', '四大皆空', '心眼無量', '猿戲功', '流月無痕']
const DEFAULT_LIUPAI = ['約定', '山盟', '清泉', '鐵壁', '碧海靈佑']

const personalRoleOptions = ref([...DEFAULT_PERSONAL_ROLES])
const squadRoleOptions = ref([...DEFAULT_SQUAD_ROLES])
const juejiOptions = ref([...DEFAULT_JUEJI])
const qunxiaOptions = ref([...DEFAULT_QUNXIA])
const liupaiSkillOptions = ref([...DEFAULT_LIUPAI])

// Modals State
const showExportModal = ref(false)
const isExporting = ref(false)
const exportHeaderTitleVisible = ref(true)
const exportHeaderNoteVisible = ref(true)
const exportVisibleTeamIds = ref([])
const exportSubstitutesVisible = ref(true)
const exportAbsenteesVisible = ref(false)
// 導出圖片配色：預設跟目前網站主題相同，可在預覽側欄切換；預覽畫面會跟著變
const exportTheme = ref('light')
const EXPORT_THEMES = [
  { key: 'light', label: '亮色', icon: 'mdi-weather-sunny' },
  { key: 'dark', label: '暗色', icon: 'mdi-weather-night' }
]
// 圖片底色＝預覽紙的底色（theme.css 的 --c-surface）
const EXPORT_PAPER_BG = { light: '#ffffff', dark: '#151e2e' }

const showSwapSquadModal = ref(false)
const swapOptions = ref({ name: true, zhineng: true, desc: true, template: true })

const showBatchEditModal = ref(false)
const selectedBatchMembers = ref([])
const batchMemberGroups = ref([])
const activeBatchDropdown = ref(null)

const showBatchRoleDialog = ref(false)
const tempBatchRolePills = ref([])
const showBatchJuejiDialog = ref(false)
const tempBatchJuejiVal = ref('')
const showBatchQunxiaDialog = ref(false)
const tempBatchQunxiaVal = ref('')
const showBatchLiupaiDialog = ref(false)
const tempBatchLiupaiVal = ref('')

const showEditTeamModal = ref(false)
const activeEditTeamIndex = ref(0)
const editTeamsDraft = ref([])
const editTeamsOriginal = ref([])

const showSlotInfoModal = ref(false)
const showSlotConfigModal = ref(false)
const activeSlotForModal = ref(null)
const activeSlotTeamName = ref('')
const activeSlotSquadName = ref('')
const activeSlotIndex = ref(0)

const tempSlotRoles = ref([])
const tempSlotJueji = ref('')
const tempSlotQunxia = ref('')
const tempSlotZhuangbei = ref('')

const tempConfigSchools = ref([])
const tempConfigRoles = ref([])
const tempConfigJueji = ref('')
const tempConfigQunxia = ref('')
const tempConfigZhuangbei = ref('')
const tempConfigDesc = ref('')

const showMemberEditModal = ref(false)
const showRoleDropdownInMemberEdit = ref(false)
const editingMemberRef = ref(null)
const memberEditForm = ref({
  name: '', schools: ['鐵衣'], currentSchool: '鐵衣',
  hasGodlyWeapon: false, guild: '', status: '幫眾',
  contact: '', notes: '', tether: '', rolePrefList: []
})

const showAddMemberModal = ref(false)
const showRoleDropdownInNewMember = ref(false)
const newMemberForm = ref({
  name: '', schools: ['鐵衣'], currentSchool: '鐵衣',
  hasGodlyWeapon: false, guild: '', status: '幫眾',
  contact: '', notes: '', tether: '', rolePrefList: []
})

const showConfirmModal = ref(false)
const confirmTitle = ref('')
const confirmMessage = ref('')
let confirmActionCallback = null

// 團隊盤面矩陣資料 State
const matrixTeams = ref([
  {
    id: 1,
    name: '進攻一團',
    desc: '',
    color: '#84cc16',
    squads: Array.from({ length: 5 }, (_, i) => ({
      id: 10 + i,
      name: `${i + 1}隊`,
      zhineng: i === 0 ? '拆塔隊' : (i === 1 ? '保鑣隊' : ''),
      desc: '',
      slots: createDefaultSlots()
    }))
  }
])

// 候補 / 不出席席位區 (不屬於任何團隊，不計入上陣職業統計)
const benchSeats = ref(createEmptyBench())

// 排表頂部備註（guild_rosters.board_note）：會出現在導出圖片，給其他團隊看
// 與聯賽列表的「備註」(notes，本場注意事項) 分開，隨保存陣容寫回
const topNoteText = ref('')
const topNoteFontSize = ref(DEFAULT_NOTE_SIZE) // guild_rosters.top_banner_font_size

function createDefaultSlots() {
  return Array.from({ length: 6 }, () => ({
    id: Math.random(),
    assignedMember: null,
    roles: [],
    jueji: '', qunxia: '', zhuangbei: '',
    templateConfig: { schools: [], roles: [], jueji: '', qunxia: '', zhuangbei: '', desc: '' }
  }))
}

// Computed 計算屬性
const leagueInfo = computed(() => {
  const item = props.leagueItem || {}
  const gName = item.participant || item.guild || '百錵谷酒池肉林'
  return { ...item, guild: gName, participant: gName }
})

// 整合 Props 與自動撈取的 Profile
const currentUserProfile = computed(() => props.userProfile || localUserProfile.value)

// ★ 核心：當前使用者是否具備編輯該幫會陣容之權限 ★
const canEditCurrentGuild = computed(() => canEditGuild(currentUserProfile.value, currentGuildId.value))

// ================= 即時多人編輯 ＋ 無痕修改 =================
// 共用排表：每次修改會即時送給同一張排表的線上成員，停手 1.5 秒後自動儲存到雲端。
// 無痕修改：個人預計排表，只存在這台裝置（localStorage），不送出、不儲存；
//   沒有編輯權的人也能用；期間別人的修改仍會在背景更新共用排表，離開無痕時就會看到。
const account = inject('account', null)
const sessionUser = ref(null)
const incognito = ref(false)
// 排表上的操作（拖拽、席位設定、團隊…）；新增／修改成員資料仍需真正的編輯權
const canEditBoard = computed(() => boardLoaded.value && (incognito.value || canEditCurrentGuild.value))

const myProfile = computed(() => account?.profile?.value || currentUserProfile.value)
const myUserId = computed(() => sessionUser.value?.id || myProfile.value?.id || null)
const myDisplayName = computed(() =>
  (myProfile.value?.nickname || '').trim() || myProfile.value?.username || sessionUser.value?.email?.split('@')[0] || '未命名'
)

const SAVE_DELAY_MS = 1500
const FLUSH_DELAY_MS = 120
const REMOTE_MARK_MS = 4000
const MAX_VISIBLE_PEERS = 6

const boardLoaded = ref(false)
const loadError = ref('')
const saveState = ref('idle') // idle | dirty | saving | saved | error
const lastSavedAt = ref(null)
const lastSaveError = ref('')
const remoteMarks = ref({})
const hasStoredDraft = ref(false)
const draftSavedAt = ref(null)

let syncedMap = null // 目前所知的共用排表（含自己已送出的修改）
let flushTimer = null
let saveTimer = null
let dirty = false // 共用排表有自己的修改還沒存到雲端
let savingPromise = null
let resaveQueued = null
let saveErrorNotified = false
const markTimers = new Map()
const memberCache = new Map() // 排表快照與別人送來的成員資料（本機成員名單沒有時使用）

const memberById = computed(() => new Map((allMembers.value || []).filter(m => m && m.id != null).map(m => [m.id, m])))
const resolveMember = (id) =>
  memberById.value.get(id) || memberCache.get(id) || { id, name: '未知成員', schools: [], currentSchool: '', rolePreference: [], rolePrefList: [] }
const cacheMembers = (list) => (list || []).forEach(m => { if (m && m.id != null) memberCache.set(m.id, m) })
const cleanMember = (m) => {
  if (!m) return null
  const { assigned, ...rest } = toRaw(m)
  return rest
}
const memberSnapshots = (ids) => ids.map(id => cleanMember(memberById.value.get(id) || memberCache.get(id))).filter(Boolean)

const currentBoardMap = () => flattenBoard({ teams: matrixTeams.value, bench: benchSeats.value, note: topNoteText.value, noteSize: topNoteFontSize.value })

const formatClock = (d) => (d ? new Date(d).toLocaleTimeString('zh-TW', { hour12: false }) : '')

const peerColor = (uid) => {
  let h = 0
  for (const ch of String(uid || '')) h = (h * 31 + ch.codePointAt(0)) % 360
  return `hsl(${h}, 60%, 45%)`
}

const {
  status: collabStatus,
  peers,
  connect: collabConnect,
  updateMeta: collabUpdateMeta,
  send: collabSend,
  disconnect: collabDisconnect
} = useRosterCollab({
  supabase,
  onPatch: (payload) => handleRemotePatch(payload),
  onFull: (payload) => handleFullState(payload),
  onPeerJoin: (meta, amResponder) => { if (amResponder) sendFullStateTo(meta.tab) }
})

const visiblePeers = computed(() => peers.value.slice(0, MAX_VISIBLE_PEERS))
const hiddenPeerCount = computed(() => Math.max(0, peers.value.length - MAX_VISIBLE_PEERS))
const collabStatusText = computed(() => {
  if (collabStatus.value === 'connecting') return '連線中…'
  if (collabStatus.value === 'retrying') return '重新連線中…'
  if (collabStatus.value === 'live') return peers.value.length > 1 ? `${peers.value.length} 人在線` : '即時同步'
  return '即時同步中斷'
})
const collabStripTitle = computed(() =>
  collabStatus.value === 'live' || collabStatus.value === 'connecting'
    ? '同一張排表的修改會即時同步給線上的人'
    : collabStatus.value === 'retrying'
    ? '連線暫時失敗，正在自動重新連線；你的修改仍會自動儲存到雲端'
    : '即時同步連線中斷：你的修改仍會自動儲存到雲端，但看不到別人的即時修改；重新整理頁面可重新連線'
)
const peerTitle = (p) => {
  const state = p.incognito ? '無痕修改中（個人草稿，不影響共用排表）' : (p.canEdit ? (p.editing ? '正在編輯' : '可編輯') : '僅查看')
  return `${p.name}${p.self ? '（你）' : ''}：${state}${p.tabs > 1 ? `（${p.tabs} 個分頁）` : ''}`
}

const saveStateText = computed(() => ({
  dirty: '待儲存…',
  saving: '儲存中…',
  saved: `已自動儲存 ${formatClock(lastSavedAt.value)}`,
  error: '自動儲存失敗'
})[saveState.value] || '')
const saveStateTitle = computed(() =>
  saveState.value === 'error'
    ? `儲存失敗：${lastSaveError.value}（按「重試」再試一次）`
    : '修改會即時同步給線上的人，並自動儲存到雲端'
)

const applyMapToBoard = (map) => {
  const r = reconcileBoard({ teams: matrixTeams.value, bench: benchSeats.value }, map, resolveMember)
  if (r.teams !== matrixTeams.value) matrixTeams.value = r.teams
  if (r.substitutes !== benchSeats.value.substitutes) benchSeats.value.substitutes = r.substitutes
  if (r.absentees !== benchSeats.value.absentees) benchSeats.value.absentees = r.absentees
  if (r.note !== topNoteText.value) topNoteText.value = r.note
  if (r.noteSize !== topNoteFontSize.value) topNoteFontSize.value = r.noteSize
}

// 本機修改：共用排表 → 送出差異並排程自動儲存；無痕 → 只存草稿
const flushLocalChanges = () => {
  clearTimeout(flushTimer)
  flushTimer = null
  if (!boardLoaded.value) return
  const cur = currentBoardMap()
  if (incognito.value) return storeDraft(cur)
  if (!canEditCurrentGuild.value) return
  const patch = diffMaps(syncedMap, cur)
  if (!patch) return
  syncedMap = cur
  collabSend('patch', { patch, members: memberSnapshots(memberIdsInPatch(patch)) })
  markDirty()
}

const scheduleFlush = () => {
  if (!boardLoaded.value) return
  clearTimeout(flushTimer)
  flushTimer = setTimeout(flushLocalChanges, FLUSH_DELAY_MS)
}

// 只追蹤會同步的欄位（成員的 assigned 等畫面狀態不算）
watch(currentBoardMap, scheduleFlush)

const scheduleSave = () => {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => saveSharedBoard(), SAVE_DELAY_MS)
}

const markDirty = () => {
  dirty = true
  if (saveState.value !== 'saving') saveState.value = 'dirty'
  scheduleSave()
}

// 儲存「共用排表」到雲端（無痕模式下也只會存共用排表，不會存到草稿）
const saveSharedBoard = async ({ manual = false } = {}) => {
  clearTimeout(saveTimer)
  saveTimer = null
  if (!canEditCurrentGuild.value) return manual && notify('您目前僅具備該幫會之查看權限，無法保存陣容！')
  if (!props.leagueItem?.id) return manual && notify('找不到對應的聯賽，無法保存陣容！')
  if (!boardLoaded.value || !syncedMap) return
  if (!incognito.value) flushLocalChanges()
  if (savingPromise) {
    resaveQueued = { manual: manual || !!resaveQueued?.manual }
    return savingPromise
  }

  dirty = false
  saveState.value = 'saving'
  const board = materializeBoard(syncedMap, resolveMember)
  const payload = JSON.parse(JSON.stringify(
    { matrix_teams: mergeBenchIntoTeams(board.teams, board.bench), board_note: board.note.trim(), top_banner_font_size: board.noteSize },
    (key, value) => (key === 'assigned' ? undefined : value)
  ))
  savingPromise = (async () => {
    try {
      const error = getWriteError(await supabase
        .from('guild_rosters')
        .update({ ...payload, updated_at: new Date().toISOString() })
        .eq('id', props.leagueItem.id)
        .select('id'))
      if (error) throw new Error(error)
      lastSavedAt.value = new Date()
      lastSaveError.value = ''
      saveErrorNotified = false
      saveState.value = dirty ? 'dirty' : 'saved'
      if (manual) notify('陣容已儲存至雲端資料庫！同幫會成員登入即可看到最新排表。')
    } catch (err) {
      console.error('儲存失敗:', err)
      dirty = true
      saveState.value = 'error'
      lastSaveError.value = err.message
      if (manual || !saveErrorNotified) notify('陣容保存失敗：' + err.message)
      saveErrorNotified = true
    } finally {
      savingPromise = null
    }
  })()
  await savingPromise
  if (resaveQueued) {
    const next = resaveQueued
    resaveQueued = null
    return saveSharedBoard(next)
  }
}

const markRemoteSlots = (patch, uid, name) => {
  if (!uid) return
  const color = peerColor(uid)
  const next = { ...remoteMarks.value }
  Object.keys(patch.set || {}).forEach(key => {
    const [kind, tid, qid, idx] = key.split('|')
    if (kind !== 's') return
    const team = matrixTeams.value.find(t => String(t.id) === tid)
    const slot = team?.squads?.find(q => String(q.id) === qid)?.slots?.[Number(idx)]
    if (!slot) return
    const slotId = slot.id
    next[slotId] = { name: name || '其他人', color }
    clearTimeout(markTimers.get(slotId))
    markTimers.set(slotId, setTimeout(() => {
      const rest = { ...remoteMarks.value }
      delete rest[slotId]
      remoteMarks.value = rest
      markTimers.delete(slotId)
    }, REMOTE_MARK_MS))
  })
  remoteMarks.value = next
}

// 別人的修改：與自己還沒送出的修改合併（不同單位兩邊都保留）
const handleRemotePatch = ({ patch, members, uid, name }) => {
  if (!boardLoaded.value || !patch) return
  cacheMembers(members)
  if (incognito.value) {
    syncedMap = applyPatch(syncedMap, patch)
    return
  }
  const local = currentBoardMap()
  syncedMap = applyPatch(syncedMap, patch)
  applyMapToBoard(applyPatch(local, patch))
  markRemoteSlots(patch, uid, name)
  // 自己也有修改待存時，等大家都停手再存，存到的才是合併後的排表
  if (dirty) scheduleSave()
}

// 剛加入時，由線上的編輯者送來整份排表（可能有還沒存到雲端的修改）
const handleFullState = ({ patch, members }) => {
  if (!boardLoaded.value || !patch) return
  cacheMembers(members)
  const delta = diffMaps(syncedMap, applyPatch({}, patch))
  if (delta) handleRemotePatch({ patch: delta, members })
}

const sendFullStateTo = (tab) => {
  if (!boardLoaded.value || !syncedMap || !canEditCurrentGuild.value) return
  if (!incognito.value) flushLocalChanges()
  const patch = fullPatch(syncedMap)
  collabSend('full', { to: tab, patch, members: memberSnapshots(memberIdsInPatch(patch)) })
}

// ---- 無痕草稿（每個帳號、每場聯賽一份，存在這台裝置） ----
const draftStorageKey = () => `roster-draft:${props.leagueItem?.id || 'none'}:${myUserId.value || 'anon'}`
const readStoredDraft = () => {
  try {
    const raw = localStorage.getItem(draftStorageKey())
    const draft = raw ? JSON.parse(raw) : null
    return draft && draft.map ? draft : null
  } catch (e) {
    return null
  }
}
const storeDraft = (map) => {
  try {
    localStorage.setItem(draftStorageKey(), JSON.stringify({
      map,
      members: memberSnapshots(memberIdsInPatch(fullPatch(map))),
      savedAt: Date.now()
    }))
    draftSavedAt.value = new Date()
    hasStoredDraft.value = true
  } catch (e) {
    notify('無痕草稿儲存失敗（瀏覽器儲存空間不足或已停用）。')
  }
}
const clearStoredDraft = () => {
  try { localStorage.removeItem(draftStorageKey()) } catch (e) { /* 無法存取時略過 */ }
  hasStoredDraft.value = false
  draftSavedAt.value = null
}

const enterIncognito = () => {
  if (incognito.value || !boardLoaded.value) return
  flushLocalChanges()
  const stored = readStoredDraft()
  incognito.value = true
  if (stored) {
    cacheMembers(stored.members)
    applyMapToBoard(stored.map)
    draftSavedAt.value = stored.savedAt ? new Date(stored.savedAt) : null
  } else {
    draftSavedAt.value = null
  }
  collabUpdateMeta({ mode: 'incognito' })
  notify(stored
    ? '已進入無痕修改，載入你上次的草稿。'
    : '已進入無痕修改：從目前的共用排表開始，之後的修改只存在這台裝置。')
}

const exitIncognito = () => {
  if (!incognito.value) return
  clearTimeout(flushTimer)
  const draft = currentBoardMap()
  // 草稿與共用排表相同時不留草稿，下次進入會從當時的共用排表開始
  if (diffMaps(syncedMap, draft)) storeDraft(draft)
  else clearStoredDraft()
  incognito.value = false
  applyMapToBoard(syncedMap)
  collabUpdateMeta({ mode: 'live' })
}

const confirmResetDraft = () => {
  triggerConfirmModal('以共用排表重新開始', '無痕草稿會被目前的共用排表取代，草稿裡的修改將會消失。', () => {
    applyMapToBoard(syncedMap)
    flushLocalChanges()
  })
}

const confirmPublishDraft = () => {
  if (!canEditCurrentGuild.value) return
  triggerConfirmModal('套用到共用排表', '共用排表會改成你目前的無痕草稿，並立即同步給線上的其他人、自動儲存到雲端。', () => {
    incognito.value = false
    collabUpdateMeta({ mode: 'live' })
    clearStoredDraft()
    // 草稿與共用排表的差異會當成一般修改送出並自動儲存
    flushLocalChanges()
  })
}

// 載入完成後開始同步
const initBoardSync = () => {
  dedupeBoardIds(matrixTeams.value)
  syncedMap = currentBoardMap()
  hasStoredDraft.value = !!readStoredDraft()
  boardLoaded.value = true
  if (!props.leagueItem?.id) return
  collabConnect(`roster:${props.leagueItem.id}`, {
    uid: myUserId.value,
    name: myDisplayName.value,
    canEdit: canEditCurrentGuild.value,
    mode: 'live',
    at: Date.now()
  })
}

watch(myDisplayName, (name) => collabUpdateMeta({ name }))

const handleBeforeUnload = (e) => {
  if (dirty || savingPromise) {
    e.preventDefault()
    e.returnValue = ''
  }
}

const assignedMemberIds = computed(() => {
  const set = new Set()
  if (Array.isArray(matrixTeams.value)) {
    matrixTeams.value.forEach(team => {
      team.squads?.forEach(squad => {
        squad.slots?.forEach(slot => {
          if (slot.assignedMember?.id) {
            set.add(slot.assignedMember.id)
          }
        })
      })
    })
  }
  // 席位區成員同樣視為已安排，不再出現在待選清單
  benchSeats.value.substitutes.forEach(m => m?.id && set.add(m.id))
  benchSeats.value.absentees.forEach(m => m?.id && set.add(m.id))
  return set
})

const schoolAssignedCounts = computed(() => {
  const counts = {}
  availableSchools.forEach(s => counts[s.name] = 0)

  if (Array.isArray(matrixTeams.value)) {
    matrixTeams.value.forEach(team => {
      if (team && Array.isArray(team.squads)) {
        team.squads.forEach(squad => {
          if (squad && Array.isArray(squad.slots)) {
            squad.slots.forEach(slot => {
              if (slot?.assignedMember?.currentSchool) {
                const sch = slot.assignedMember.currentSchool
                if (counts[sch] !== undefined) counts[sch]++
              }
            })
          }
        })
      }
    })
  }
  return counts
})

const exportFilteredTeams = computed(() => {
  return matrixTeams.value.filter(team => exportVisibleTeamIds.value.includes(team.id))
})

// 「編輯團隊」視窗改的是草稿，按「確定」才套用到排表
const currentEditingTeam = computed(() => editTeamsDraft.value[activeEditTeamIndex.value] || null)

// 方法與事件
const updateMembersAssignedStatus = () => {
  if (Array.isArray(allMembers.value)) {
    allMembers.value.forEach(m => {
      if (m) {
        m.assigned = assignedMemberIds.value.has(m.id)
      }
    })
  }
}

watch(assignedMemberIds, () => {
  updateMembersAssignedStatus()
}, { immediate: true })

const getSchoolImgByName = (schoolName) => {
  const found = availableSchools.find(s => s.name === schoolName)
  return found ? getSchoolImg(found.file) : ''
}

const getRowSchoolBgStyle = (schoolName) => {
  const bg = schoolColorMap[schoolName] || 'var(--c-surface)'
  return { backgroundColor: bg }
}

const fetchRoleOptions = async (guildId) => {
  let rQuery = supabase.from('preparation_roles').select('*').order('sort_order', { ascending: true })
  if (guildId) rQuery = rQuery.or(`guild_id.eq.${guildId},guild_id.is.null`)
  const { data: rData, error } = await rQuery
  if (error) return console.warn('載入職能選項失敗，沿用目前的選項:', error)

  if (rData && rData.length > 0) {
    // 本幫會有自己的設定時只看本幫會清單（即使全部停用），沒有才用共用或內建預設
    if (rData.some(r => r.type === 'personal' || r.guild_id != null)) personalRoleOptions.value = enabledRoleNames(rData, 'personal')
    if (rData.some(r => r.type === 'squad' || r.guild_id != null)) squadRoleOptions.value = enabledRoleNames(rData, 'squad')
  }
}

// 打開要選職能的視窗時重新讀取，別人（或其他分頁）剛新增的職能不用重新整理就選得到
const refreshRoleOptions = () => fetchRoleOptions(currentGuildId.value).catch(err => console.warn('更新職能選項失敗:', err))

const fetchPrepDataFromDB = async (guildId) => {
  try {
    await fetchRoleOptions(guildId)

    let sQuery = supabase.from('preparation_skills').select('*').order('sort_order', { ascending: true })
    if (guildId) sQuery = sQuery.or(`guild_id.eq.${guildId},guild_id.is.null`)
    const { data: skData } = await sQuery

    if (skData && skData.length > 0) {
      const has = (c) => skData.some(s => s.category === c)
      if (has('jueji')) juejiOptions.value = enabledSkillNames(skData, 'jueji')
      if (has('qunxia')) qunxiaOptions.value = enabledSkillNames(skData, 'qunxia')
      if (has('liupai')) liupaiSkillOptions.value = enabledSkillNames(skData, 'liupai')
    }
    const { data: tplData } = guildId
      ? await supabase.from('lineup_templates').select('id, name, teams').eq('guild_id', guildId).order('updated_at', { ascending: false })
      : { data: [] }
    templateOptions.value = tplData || []
  } catch (err) {
    console.warn('載入戰備資料備用:', err)
  }
}

const toggleSkillDropdown = (type) => {
  if (activeSkillDropdown.value === type) activeSkillDropdown.value = null
  else activeSkillDropdown.value = type
}

const closeAllSkillDropdowns = () => {
  activeSkillDropdown.value = null
  showTemplateDropdown.value = false
  activeBatchDropdown.value = null
}

const fetchRosterDataFromDB = async () => {
  const { data: { session } } = await supabase.auth.getSession()
  sessionUser.value = session?.user || null
  // 自動補抓 Profile 備用
  if (!props.userProfile && session) {
    const { data: profile } = await supabase.from('profiles').select('*').eq('id', session.user.id).maybeSingle()
    if (profile) localUserProfile.value = profile
  }

  const targetGuildName = leagueInfo.value.guild

  const { data: guildsData } = await supabase.from('guilds').select('*')
  let targetGuildId = props.leagueItem?.guild_id

  if (!targetGuildId && guildsData) {
    const foundG = guildsData.find(g => g.name === targetGuildName)
    if (foundG) targetGuildId = foundG.id
  }

  currentGuildId.value = targetGuildId

  await fetchPrepDataFromDB(targetGuildId)

  const memberError = await fetchGuildMembersFromDB()
  if (memberError) throw new Error(memberError)

  if (!props.leagueItem?.id) throw new Error('找不到對應的聯賽')
  const { data: rosterData, error: rosterError } = await supabase
    .from('guild_rosters')
    .select('*')
    .eq('id', props.leagueItem.id)
    .maybeSingle()
  if (rosterError) throw rosterError
  if (!rosterData) throw new Error('這場聯賽已被刪除，或你沒有查看權限')

  topNoteText.value = rosterData.board_note || ''
  topNoteFontSize.value = rosterData.top_banner_font_size || DEFAULT_NOTE_SIZE

  if (rosterData.matrix_teams && rosterData.matrix_teams.length > 0) {
    const { teams, bench } = splitBenchFromTeams(rosterData.matrix_teams)
    // 排表裡的成員快照：成員已不在名單時（例如被刪除）仍顯示得出來
    teams.forEach(t => t.squads?.forEach(q => q.slots?.forEach(s => cacheMembers([s?.assignedMember]))))
    cacheMembers([...bench.substitutes, ...bench.absentees])
    if (teams.length > 0) matrixTeams.value = teams
    benchSeats.value = bench
    syncRosterMembersWithLatest()
  }
}

// 保存的排表裡成員是「當時的快照」，讀取後要換成最新的成員資料，
// 否則神兵、流派等異動不會反映，從席位按「修改成員」存檔還會把舊值寫回資料庫
const syncRosterMembersWithLatest = () => {
  const latest = new Map((allMembers.value || []).filter(m => m && m.id).map(m => [m.id, m]))
  const refresh = (m) => (m && m.id && latest.get(m.id)) || m
  if (Array.isArray(matrixTeams.value)) {
    matrixTeams.value.forEach(team => {
      team.squads?.forEach(squad => {
        squad.slots?.forEach(slot => {
          if (slot.assignedMember) slot.assignedMember = refresh(slot.assignedMember)
        })
      })
    })
  }
  const bench = benchSeats.value
  if (bench) {
    bench.substitutes = (bench.substitutes || []).map(refresh)
    bench.absentees = (bench.absentees || []).map(refresh)
  }
  updateMembersAssignedStatus()
}

// 只重新載入本幫會成員（新增／編輯成員後使用），不覆蓋尚未保存的排表；失敗時回傳錯誤訊息
const fetchGuildMembersFromDB = async () => {
  const targetGuildId = currentGuildId.value
  const targetGuildName = leagueInfo.value.guild
  if (!targetGuildId) {
    allMembers.value = []
    return
  }

  const { data: membersData, error: memberErr } = await supabase
    .from('guild_members')
    .select('*')
    .eq('guild_id', targetGuildId)

  if (memberErr) return '讀取成員名單失敗，' + memberErr.message
  if (membersData) {
    allMembers.value = membersData.map(m => {
      const currSch = (m.current_school || m.currentSchool || (m.schools && m.schools[0]) || '鐵衣').trim()
      const schList = (m.schools && m.schools.length > 0) ? m.schools : [currSch]
      return {
        id: m.id,
        name: m.name || '未知',
        formerNames: m.former_names || [],
        schools: schList,
        currentSchool: currSch,
        hasGodlyWeapon: m.has_godly_weapon || false,
        guild: targetGuildName,
        status: m.status || '幫眾',
        contact: m.contact || '',
        notes: m.notes || '',
        tether: m.tether || '',
        rolePreference: m.role_preference || [],
        rolePrefList: m.role_preference || [],
        assigned: false
      }
    })

    syncRosterMembersWithLatest()
  }
}


const openExportPreviewModal = () => {
  exportVisibleTeamIds.value = matrixTeams.value.map(t => t.id)
  exportHeaderTitleVisible.value = true
  exportHeaderNoteVisible.value = true
  exportSubstitutesVisible.value = benchSeats.value.substitutes.length > 0
  exportAbsenteesVisible.value = false
  exportTheme.value = theme.value
  showExportModal.value = true
}

// 導出圖片套件改用已安裝的 html2canvas（不依賴外部 CDN）；用到時才載入
const loadHtml2CanvasScript = async () => (await import('html2canvas')).default

const downloadExportImage = async () => {
  const targetEl = document.querySelector('.preview-canvas-paper')
  if (!targetEl) return notify('找不到預覽畫面！')

  isExporting.value = true
  try {
    const html2canvas = await loadHtml2CanvasScript()
    const canvas = await html2canvas(targetEl, {
      scale: 2,
      useCORS: true,
      // 預覽紙本身帶 data-theme，複製出來的畫面也是同一套配色
      backgroundColor: EXPORT_PAPER_BG[exportTheme.value],
      logging: false
    })

    const image = canvas.toDataURL('image/png')
    const link = document.createElement('a')
    link.href = image
    link.download = `${leagueInfo.value.guild}_${leagueInfo.value.title}${exportTheme.value === 'dark' ? '_暗色' : ''}.png`
    link.click()

    showExportModal.value = false
  } catch (err) {
    notify('導出圖片失敗，請稍微重試。')
  } finally {
    isExporting.value = false
  }
}

const openAddMemberModal = () => {
  if (!canEditCurrentGuild.value) return
  newMemberForm.value = {
    name: '',
    schools: ['鐵衣'],
    currentSchool: '鐵衣',
    hasGodlyWeapon: false,
    guild: leagueInfo.value.guild,
    status: '幫眾',
    contact: '',
    notes: '',
    tether: '',
    rolePrefList: []
  }
  showAddMemberModal.value = true
}

const toggleNewMemberSchool = (sName) => {
  const idx = newMemberForm.value.schools.indexOf(sName)
  if (idx > -1) {
    if (newMemberForm.value.schools.length > 1) {
      newMemberForm.value.schools.splice(idx, 1)
      if (newMemberForm.value.currentSchool === sName) {
        newMemberForm.value.currentSchool = newMemberForm.value.schools[0]
      }
    }
  } else {
    if (newMemberForm.value.schools.length >= 2) return notify('最多只能選擇 2 個流派！')
    newMemberForm.value.schools.push(sName)
  }
}

const toggleRolePrefInNewMember = (rName) => {
  const idx = newMemberForm.value.rolePrefList.indexOf(rName)
  if (idx > -1) newMemberForm.value.rolePrefList.splice(idx, 1)
  else newMemberForm.value.rolePrefList.push(rName)
}

// 同幫會不能有同名成員（與成員頁相同）
const nameTaken = (name, exceptId = null) => {
  const key = name.toLowerCase()
  if (!allMembers.value.some(m => m.id !== exceptId && m.name.trim().toLowerCase() === key)) return false
  notify(`幫會【${leagueInfo.value.guild}】中已存在角色名「${name}」，請勿重複新增！`)
  return true
}

const isSavingMember = ref(false)
const refreshMembersAfterSave = async () => {
  const error = await fetchGuildMembersFromDB()
  if (error) notify('成員已儲存，但' + error)
}

const saveNewMember = async () => {
  if (!canEditCurrentGuild.value || isSavingMember.value) return
  const cleanName = newMemberForm.value.name.trim()
  if (!cleanName) return notify('請輸入角色名！')
  if (nameTaken(cleanName)) return

  // 用本場聯賽的幫會 ID（幫會名稱可能重複，不能用名稱查）
  const targetGuildId = currentGuildId.value
  if (!targetGuildId) return notify('找不到本場聯賽的所屬幫會，無法新增成員。')

  isSavingMember.value = true
  const { data: { session } } = await supabase.auth.getSession()
  const { error } = await supabase.from('guild_members').insert([{
    guild_id: targetGuildId,
    created_by: session ? session.user.id : null,
    name: cleanName,
    schools: newMemberForm.value.schools,
    current_school: newMemberForm.value.currentSchool,
    has_godly_weapon: newMemberForm.value.hasGodlyWeapon,
    status: newMemberForm.value.status,
    contact: newMemberForm.value.contact.trim(),
    notes: newMemberForm.value.notes.trim(),
    tether: newMemberForm.value.tether.trim(),
    role_preference: newMemberForm.value.rolePrefList
  }])

  isSavingMember.value = false
  if (error) return notify('新增成員失敗：' + error.message)

  await refreshMembersAfterSave()
  showAddMemberModal.value = false
}

const addTeam = () => {
  if (!canEditBoard.value) return
  if (matrixTeams.value.length >= 5) return notify('最多只能創建 5 個團隊！')
  const num = matrixTeams.value.length + 1
  const defaultColor = teamColorOptions[(num - 1) % teamColorOptions.length].color
  matrixTeams.value.push({
    id: Date.now(),
    name: `團隊 ${num}`,
    desc: '',
    color: defaultColor,
    squads: Array.from({ length: 5 }, (_, i) => ({
      id: Date.now() + i,
      name: `${i + 1}隊`,
      zhineng: '',
      desc: '',
      slots: createDefaultSlots()
    }))
  })
}

const addSquadToTeam = (team) => {
  if (!canEditBoard.value) return
  if (team.squads.length >= 5) return notify('每個團隊最多只能創建 5 個小隊！')
  const squadNum = team.squads.length + 1
  team.squads.push({
    id: Date.now(),
    name: `${squadNum}隊`,
    zhineng: '',
    desc: '',
    slots: createDefaultSlots()
  })
}

// 拖拽與交換
let draggedType = null
let draggedPendingMember = null
let draggedSlotRef = null
let draggedSquadRef = null
let targetSquadRef = null
let draggedBenchRef = null

const onDragStartPendingMember = (member) => {
  if (!canEditBoard.value) return
  draggedType = 'pendingMember'
  draggedPendingMember = member
}

const onDragStartSlot = ({ team, squad, slot }) => {
  if (!canEditBoard.value || !slot.assignedMember) return
  draggedType = 'slotMember'
  draggedSlotRef = slot
}

const onDragStartSquad = ({ team, squad }) => {
  if (!canEditBoard.value) return
  draggedType = 'squad'
  draggedSquadRef = squad
}

const onDragStartBench = ({ zone, index }) => {
  if (!canEditBoard.value) return
  draggedType = 'benchMember'
  draggedBenchRef = { zone, index }
}

const resetDragState = () => {
  draggedType = null
  draggedPendingMember = null
  draggedSlotRef = null
  draggedBenchRef = null
}

// 技能、絕技、職能是跟著人的：人離開席位就一起清掉，否則會留給下一位排進來的人（格子設定 templateConfig 不受影響）
const clearSlotLoadout = (slot) => {
  slot.roles = []
  SKILL_KEYS.forEach(k => { slot[k] = '' })
}

const onDropOnSlot = ({ team, squad, slot: targetSlot }) => {
  if (!canEditBoard.value) return
  // 舊排表的空席位可能還留著前一位的技能
  if (!targetSlot.assignedMember) clearSlotLoadout(targetSlot)
  if (draggedType === 'pendingMember' && draggedPendingMember) {
    if (targetSlot.assignedMember) targetSlot.assignedMember.assigned = false
    targetSlot.assignedMember = draggedPendingMember
    draggedPendingMember.assigned = true
    applyRolesOnPlace(targetSlot, draggedPendingMember)
  } else if (draggedType === 'benchMember' && draggedBenchRef) {
    // 席位區 → 排表：原席位上的成員與之互換，回到同一個席位區的相同位置
    const { zone, index } = draggedBenchRef
    const list = benchSeats.value[zone]
    const benchMember = list[index]
    if (benchMember) {
      const displaced = targetSlot.assignedMember
      if (displaced) list.splice(index, 1, displaced)
      else list.splice(index, 1)
      targetSlot.assignedMember = benchMember
      applyRolesOnPlace(targetSlot, benchMember)
    }
  } else if (draggedType === 'slotMember' && draggedSlotRef) {
    if (draggedSlotRef === targetSlot) return
    const tempMember = targetSlot.assignedMember
    const tempRoles = Array.isArray(targetSlot.roles) ? [...targetSlot.roles] : []
    const tempJueji = targetSlot.jueji
    const tempQunxia = targetSlot.qunxia
    const tempZhuangbei = targetSlot.zhuangbei

    targetSlot.assignedMember = draggedSlotRef.assignedMember
    targetSlot.roles = Array.isArray(draggedSlotRef.roles) ? [...draggedSlotRef.roles] : []
    targetSlot.jueji = draggedSlotRef.jueji
    targetSlot.qunxia = draggedSlotRef.qunxia
    targetSlot.zhuangbei = draggedSlotRef.zhuangbei

    draggedSlotRef.assignedMember = tempMember
    draggedSlotRef.roles = tempRoles
    draggedSlotRef.jueji = tempJueji
    draggedSlotRef.qunxia = tempQunxia
    draggedSlotRef.zhuangbei = tempZhuangbei
  }

  resetDragState()
}

// 拖入候補 / 不出席席位區：可來自待選成員、排表席位或另一個席位區
const onDropOnBench = ({ zone }) => {
  if (!canEditBoard.value) return
  const targetList = benchSeats.value[zone]
  if (!targetList) return resetDragState()

  if (draggedType === 'pendingMember' && draggedPendingMember) {
    targetList.push(draggedPendingMember)
    draggedPendingMember.assigned = true
  } else if (draggedType === 'slotMember' && draggedSlotRef?.assignedMember) {
    targetList.push(draggedSlotRef.assignedMember)
    draggedSlotRef.assignedMember = null
    clearSlotLoadout(draggedSlotRef)
  } else if (draggedType === 'benchMember' && draggedBenchRef && draggedBenchRef.zone !== zone) {
    const [moved] = benchSeats.value[draggedBenchRef.zone].splice(draggedBenchRef.index, 1)
    if (moved) targetList.push(moved)
  }

  resetDragState()
}

const removeMemberFromBench = ({ zone, index }) => {
  if (!canEditBoard.value) return
  const [removed] = benchSeats.value[zone]?.splice(index, 1) || []
  if (removed) removed.assigned = false
}

const onDropOnSquadColumn = ({ team, squad: targetSquad }) => {
  if (!canEditBoard.value) return
  if (draggedType === 'squad' && draggedSquadRef && draggedSquadRef !== targetSquad) {
    targetSquadRef = targetSquad
    showSwapSquadModal.value = true
  }
}

const executeSwapSquad = () => {
  if (!canEditBoard.value) return
  if (draggedSquadRef && targetSquadRef) {
    const tempSlots = draggedSquadRef.slots
    draggedSquadRef.slots = targetSquadRef.slots
    targetSquadRef.slots = tempSlots

    // 不交換排表模板：把格子設定依位置換回原本的小隊
    if (!swapOptions.value.template) {
      const n = Math.min(draggedSquadRef.slots.length, targetSquadRef.slots.length)
      for (let i = 0; i < n; i++) {
        const a = draggedSquadRef.slots[i]
        const b = targetSquadRef.slots[i]
        ;[a.templateConfig, b.templateConfig] = [b.templateConfig, a.templateConfig]
      }
    }

    if (swapOptions.value.name) {
      const tempName = draggedSquadRef.name
      draggedSquadRef.name = targetSquadRef.name
      targetSquadRef.name = tempName
    }
    if (swapOptions.value.zhineng) {
      const tempZhineng = draggedSquadRef.zhineng
      draggedSquadRef.zhineng = targetSquadRef.zhineng
      targetSquadRef.zhineng = tempZhineng
    }
    if (swapOptions.value.desc) {
      const tempDesc = draggedSquadRef.desc
      draggedSquadRef.desc = targetSquadRef.desc
      targetSquadRef.desc = tempDesc
    }
  }

  showSwapSquadModal.value = false
  draggedType = null
  draggedSquadRef = null
  targetSquadRef = null
}

const toTeamDraft = (team) => ({
  id: team.id,
  name: team.name || '',
  desc: team.desc || '',
  color: team.color || '',
  squads: (team.squads || []).map(q => ({ id: q.id, name: q.name || '', zhineng: q.zhineng || '', desc: q.desc || '' }))
})

const openEditTeamModal = (idx) => {
  if (!canEditBoard.value) return
  editTeamsOriginal.value = matrixTeams.value.map(toTeamDraft)
  editTeamsDraft.value = matrixTeams.value.map(toTeamDraft)
  activeEditTeamIndex.value = idx
  showEditTeamModal.value = true
}

// 按 × 或點視窗外：有修改時先不關，避免誤觸遺失
const dismissEditTeamModal = () => {
  if (JSON.stringify(editTeamsDraft.value) !== JSON.stringify(editTeamsOriginal.value)) {
    return notify('請按「確定」套用修改，或按「取消」放棄。')
  }
  showEditTeamModal.value = false
}

const addSquadToEditingTeam = () => {
  const squads = currentEditingTeam.value?.squads
  if (!squads) return
  if (squads.length >= 5) return notify('每個團隊最多只能創建 5 個小隊！')
  squads.push({ id: Date.now(), name: `${squads.length + 1}隊`, zhineng: '', desc: '' })
}

// 把草稿套用到排表：只寫入有改的欄位，視窗開著時別人做的其他修改才不會被蓋掉
const confirmEditTeams = () => {
  if (!canEditBoard.value) return
  const unnamed = editTeamsDraft.value.findIndex(t => !t.name.trim())
  if (unnamed > -1) {
    activeEditTeamIndex.value = unnamed
    return notify('請輸入團隊名稱！')
  }

  const byId = (list) => new Map(list.map(x => [x.id, x]))
  const copyChanged = (target, draft, base, keys) => keys.forEach(k => { if (draft[k] !== base[k]) target[k] = draft[k] })
  const removedIds = (base, draft) => {
    const kept = byId(draft)
    return new Set(base.filter(x => !kept.has(x.id)).map(x => x.id))
  }

  const baseTeams = byId(editTeamsOriginal.value)
  const goneTeams = removedIds(editTeamsOriginal.value, editTeamsDraft.value)
  if (goneTeams.size) matrixTeams.value = matrixTeams.value.filter(t => !goneTeams.has(t.id))

  let skipped = false
  editTeamsDraft.value.forEach(draft => {
    const team = matrixTeams.value.find(t => t.id === draft.id)
    if (!team) return // 視窗開著時已被別人移除
    const base = baseTeams.get(draft.id)
    copyChanged(team, draft, base, ['name', 'desc', 'color'])

    const goneSquads = removedIds(base.squads, draft.squads)
    if (goneSquads.size) team.squads = team.squads.filter(q => !goneSquads.has(q.id))

    const baseSquads = byId(base.squads)
    draft.squads.forEach(dq => {
      const bq = baseSquads.get(dq.id)
      if (!bq) {
        if (team.squads.length >= 5) skipped = true
        else team.squads.push({ ...dq, slots: createDefaultSlots() })
        return
      }
      const squad = team.squads.find(q => q.id === dq.id)
      if (squad) copyChanged(squad, dq, bq, ['name', 'zhineng', 'desc'])
    })
  })

  updateMembersAssignedStatus()
  showEditTeamModal.value = false
  if (skipped) notify('每個團隊最多 5 個小隊，其他人剛新增了小隊，部分新小隊沒有加入。', 'warning')
}

const deleteCurrentEditingTeam = () => {
  if (!canEditBoard.value || !currentEditingTeam.value) return
  triggerConfirmModal(
    '移除團隊',
    `確定要移除團隊「${currentEditingTeam.value.name}」嗎？回到編輯視窗按「確定」後才會生效。`,
    () => {
      editTeamsDraft.value.splice(activeEditTeamIndex.value, 1)
      activeEditTeamIndex.value = Math.max(0, activeEditTeamIndex.value - 1)
    }
  )
}

const removeMemberFromSlot = (slot) => {
  if (!canEditBoard.value) return
  if (slot && slot.assignedMember) {
    slot.assignedMember.assigned = false
    slot.assignedMember = null
    clearSlotLoadout(slot)
  }
  showSlotInfoModal.value = false
}

const isInfoQunxiaSelected = (qName) => typeof tempSlotQunxia.value === 'string' && tempSlotQunxia.value.split(',').map(s => s.trim()).includes(qName)
const toggleInfoQunxia = (qName) => {
  if (!canEditBoard.value) return
  let list = (typeof tempSlotQunxia.value === 'string' && tempSlotQunxia.value) ? tempSlotQunxia.value.split(',').map(s => s.trim()).filter(Boolean) : []
  const idx = list.indexOf(qName)
  if (idx > -1) list.splice(idx, 1)
  else list.push(qName)
  tempSlotQunxia.value = list.join(', ')
}

const isInfoLiupaiSelected = (lName) => typeof tempSlotZhuangbei.value === 'string' && tempSlotZhuangbei.value.split(',').map(s => s.trim()).includes(lName)
const toggleInfoLiupai = (lName) => {
  if (!canEditBoard.value) return
  let list = (typeof tempSlotZhuangbei.value === 'string' && tempSlotZhuangbei.value) ? tempSlotZhuangbei.value.split(',').map(s => s.trim()).filter(Boolean) : []
  const idx = list.indexOf(lName)
  if (idx > -1) list.splice(idx, 1)
  else list.push(lName)
  tempSlotZhuangbei.value = list.join(', ')
}

const isConfigQunxiaSelected = (qName) => typeof tempConfigQunxia.value === 'string' && tempConfigQunxia.value.split(',').map(s => s.trim()).includes(qName)
const toggleConfigQunxia = (qName) => {
  if (!canEditBoard.value) return
  let list = (typeof tempConfigQunxia.value === 'string' && tempConfigQunxia.value) ? tempConfigQunxia.value.split(',').map(s => s.trim()).filter(Boolean) : []
  const idx = list.indexOf(qName)
  if (idx > -1) list.splice(idx, 1)
  else list.push(qName)
  tempConfigQunxia.value = list.join(', ')
}

const isConfigLiupaiSelected = (lName) => typeof tempConfigZhuangbei.value === 'string' && tempConfigZhuangbei.value.split(',').map(s => s.trim()).includes(lName)
const toggleConfigLiupai = (lName) => {
  if (!canEditBoard.value) return
  let list = (typeof tempConfigZhuangbei.value === 'string' && tempConfigZhuangbei.value) ? tempConfigZhuangbei.value.split(',').map(s => s.trim()).filter(Boolean) : []
  const idx = list.indexOf(lName)
  if (idx > -1) list.splice(idx, 1)
  else list.push(lName)
  tempConfigZhuangbei.value = list.join(', ')
}

const handleSlotClick = ({ team, squad, slot, slotIdx }) => {
  if (selectMode.value && canEditBoard.value) return toggleSlotSelected(slot)
  activeSlotForModal.value = slot
  activeSlotTeamName.value = team.name
  activeSlotSquadName.value = squad.name
  activeSlotIndex.value = slotIdx

  if (slot.assignedMember) {
    tempSlotRoles.value = [...(slot.roles || [])]
    tempSlotJueji.value = slot.jueji || ''
    tempSlotQunxia.value = slot.qunxia || ''
    tempSlotZhuangbei.value = slot.zhuangbei || ''
    showSlotInfoModal.value = true
  } else {
    if (!canEditBoard.value) return
    const cfg = slot.templateConfig || {}
    tempConfigSchools.value = [...(cfg.schools || [])]
    tempConfigRoles.value = [...(cfg.roles || [])]
    tempConfigJueji.value = cfg.jueji || ''
    tempConfigQunxia.value = cfg.qunxia || ''
    tempConfigZhuangbei.value = cfg.zhuangbei || ''
    tempConfigDesc.value = cfg.desc || ''
    showSlotConfigModal.value = true
  }
}

const toggleTempSlotRole = (r) => {
  if (!canEditBoard.value) return
  const idx = tempSlotRoles.value.indexOf(r)
  if (idx > -1) tempSlotRoles.value.splice(idx, 1)
  else tempSlotRoles.value.push(r)
}

const saveSlotInfo = () => {
  if (!canEditBoard.value) return
  if (activeSlotForModal.value) {
    activeSlotForModal.value.roles = [...tempSlotRoles.value]
    activeSlotForModal.value.jueji = tempSlotJueji.value.trim()
    activeSlotForModal.value.qunxia = tempSlotQunxia.value.trim()
    activeSlotForModal.value.zhuangbei = tempSlotZhuangbei.value.trim()
  }
  showSlotInfoModal.value = false
}

// ================= 格子設定套用到成員 =================
// 格子（席位）可預先設定流派／職能／技能／絕技（templateConfig）。
// 放入同流派（或格子沒限定流派）的成員時：
//   格子沒填職能 → 用成員擅長；成員沒擅長 → 用格子；兩者都有且不同 → 詢問。
// 「本場不再詢問」記在這台裝置，之後本場衝突一律以格子為主。
const SKILL_KEYS = ['jueji', 'qunxia', 'zhuangbei']
const tplPreferKey = () => `roster-tpl-prefer:${props.leagueItem?.id || 'none'}`
const tplPreferTemplate = ref(false)
const tplApplyPrompt = ref(null) // { slotId, memberId, memberName, memberRoles, tplRoles }
const tplApplyDontAsk = ref(false)

watch(() => props.leagueItem?.id, () => {
  try { tplPreferTemplate.value = localStorage.getItem(tplPreferKey()) === '1' } catch (e) { tplPreferTemplate.value = false }
}, { immediate: true })

const resetTplPrefer = () => {
  tplPreferTemplate.value = false
  try { localStorage.removeItem(tplPreferKey()) } catch (e) { /* 無法存取時略過 */ }
}

const findSlotById = (id) => {
  for (const team of matrixTeams.value || []) {
    for (const squad of team.squads || []) {
      const hit = (squad.slots || []).find(s => s.id === id)
      if (hit) return hit
    }
  }
  return null
}

const sameRoleSet = (a, b) => a.length === b.length && a.every(x => b.includes(x))

// 格子是否適用這位成員：格子沒限定流派，或包含成員目前流派
const templateFitsMember = (slot, member) => {
  const cfg = slot?.templateConfig
  if (!cfg || !member) return false
  const schools = cfg.schools || []
  return schools.length === 0 || schools.includes(member.currentSchool)
}

const slotHasTemplateInfo = (slot) => {
  const cfg = slot?.templateConfig
  return !!cfg && ((cfg.roles || []).length > 0 || SKILL_KEYS.some(k => cfg[k]))
}

const describeTemplate = (slot) => {
  const cfg = slot?.templateConfig || {}
  return [
    (cfg.roles || []).join('、'),
    cfg.jueji && `絕技 ${cfg.jueji}`,
    cfg.qunxia && `群俠 ${cfg.qunxia}`,
    cfg.zhuangbei && `技能 ${cfg.zhuangbei}`
  ].filter(Boolean).join('；')
}

// 放人進格子時決定職能與技能
const applyRolesOnPlace = (slot, member) => {
  const memberRoles = Array.isArray(member.rolePreference) ? [...member.rolePreference] : []
  if (!templateFitsMember(slot, member)) {
    if (member.rolePreference) slot.roles = memberRoles
    return
  }
  const cfg = slot.templateConfig
  // 成員本身沒有技能/絕技資料，空白的就帶入格子設定
  SKILL_KEYS.forEach(k => { if (!slot[k] && cfg[k]) slot[k] = cfg[k] })

  const tplRoles = [...(cfg.roles || [])]
  if (tplRoles.length === 0) {
    slot.roles = memberRoles
  } else if (memberRoles.length === 0 || sameRoleSet(memberRoles, tplRoles) || tplPreferTemplate.value) {
    slot.roles = tplRoles
  } else {
    // 先顯示成員擅長，等使用者決定
    slot.roles = memberRoles
    tplApplyDontAsk.value = false
    tplApplyPrompt.value = { slotId: slot.id, memberId: member.id, memberName: member.name, memberRoles, tplRoles }
  }
}

const resolveTplPrompt = (useTemplate) => {
  const p = tplApplyPrompt.value
  if (!p) return
  if (useTemplate && canEditBoard.value) {
    const slot = findSlotById(p.slotId)
    if (slot && slot.assignedMember?.id === p.memberId) slot.roles = [...p.tplRoles]
  }
  if (tplApplyDontAsk.value) {
    tplPreferTemplate.value = true
    try { localStorage.setItem(tplPreferKey(), '1') } catch (e) { /* 無法存取時略過 */ }
  }
  tplApplyPrompt.value = null
}

// 排表信息視窗：把格子設定填進表單（按保存才生效）
const fillSlotInfoFromTemplate = () => {
  const cfg = activeSlotForModal.value?.templateConfig
  if (!cfg) return
  if ((cfg.roles || []).length) tempSlotRoles.value = [...cfg.roles]
  if (cfg.jueji) tempSlotJueji.value = cfg.jueji
  if (cfg.qunxia) tempSlotQunxia.value = cfg.qunxia
  if (cfg.zhuangbei) tempSlotZhuangbei.value = cfg.zhuangbei
}

// ================= 勾選模式 =================
const selectMode = ref(false)
const selectedSlotIds = ref([])
const showBulkAssignModal = ref(false)
watch(() => showSlotInfoModal.value || showSlotConfigModal.value || showBatchEditModal.value || showBulkAssignModal.value ||
  showMemberEditModal.value || showAddMemberModal.value || showEditTeamModal.value, (open) => { if (open) refreshRoleOptions() }, { flush: 'post' })
const bulkForm = ref({ roles: [], clearRoles: false, jueji: '', qunxia: [], zhuangbei: [] })

const selectedSlots = computed(() => selectedSlotIds.value.map(findSlotById).filter(Boolean))
// 批量編輯的範圍：勾選模式中有勾到有人的席位 → 只編輯那些；否則 null（全部）
const batchEditScopeIds = computed(() => {
  if (!selectMode.value) return null
  const ids = selectedSlots.value.filter(s => s.assignedMember).map(s => s.id)
  return ids.length ? ids : null
})
const selectedSlotStats = computed(() => {
  const filled = selectedSlots.value.filter(s => s.assignedMember).length
  return { filled, empty: selectedSlots.value.length - filled }
})

const enterSelectMode = () => {
  if (!canEditBoard.value) return
  selectMode.value = true
  selectedSlotIds.value = []
}
const exitSelectMode = () => {
  selectMode.value = false
  selectedSlotIds.value = []
  showBulkAssignModal.value = false
}
watch(canEditBoard, (v) => { if (!v) exitSelectMode() })

const toggleSlotSelected = (slot) => {
  const idx = selectedSlotIds.value.indexOf(slot.id)
  if (idx > -1) selectedSlotIds.value.splice(idx, 1)
  else selectedSlotIds.value.push(slot.id)
}

const selectAllFilledSlots = () => {
  const ids = []
  ;(matrixTeams.value || []).forEach(t => (t.squads || []).forEach(sq => (sq.slots || []).forEach(s => {
    if (s.assignedMember) ids.push(s.id)
  })))
  selectedSlotIds.value = ids
}

// 勾選的有人格子：套用格子設定（格子有填的欄位才覆蓋）
const applyTemplateToSelected = () => {
  if (!canEditBoard.value) return
  let applied = 0
  let skipped = 0
  selectedSlots.value.forEach(slot => {
    if (!slot.assignedMember) return
    if (!slotHasTemplateInfo(slot) || !templateFitsMember(slot, slot.assignedMember)) { skipped++; return }
    const cfg = slot.templateConfig
    if ((cfg.roles || []).length) slot.roles = [...cfg.roles]
    SKILL_KEYS.forEach(k => { if (cfg[k]) slot[k] = cfg[k] })
    applied++
  })
  notify(applied
    ? `已套用格子設定到 ${applied} 人${skipped ? `；${skipped} 格沒有格子設定或流派不符，未變更` : ''}。`
    : '勾選的格子沒有可套用的格子設定（或流派不符）。')
}

const openBulkAssignModal = () => {
  if (!canEditBoard.value || !selectedSlotIds.value.length) return
  bulkForm.value = { roles: [], clearRoles: false, jueji: '', qunxia: [], zhuangbei: [] }
  showBulkAssignModal.value = true
}

const toggleBulkListItem = (key, val) => {
  const list = bulkForm.value[key]
  const idx = list.indexOf(val)
  if (idx > -1) list.splice(idx, 1)
  else list.push(val)
}

const applyBulkAssign = () => {
  if (!canEditBoard.value) return
  const f = bulkForm.value
  const roles = f.clearRoles ? [] : (f.roles.length ? [...f.roles] : null) // null = 不變更
  const values = {
    jueji: f.jueji.trim(),
    qunxia: f.qunxia.join(', '),
    zhuangbei: f.zhuangbei.join(', ')
  }
  if (roles === null && !SKILL_KEYS.some(k => values[k])) return notify('請至少選一項要指定的職能或技能。')

  selectedSlots.value.forEach(slot => {
    // 有人 → 改成員在這格的設定；空格 → 改格子設定（之後放人自動套用）
    if (!slot.assignedMember) {
      slot.templateConfig = { schools: [], roles: [], jueji: '', qunxia: '', zhuangbei: '', desc: '', ...(slot.templateConfig || {}) }
    }
    // 從響應式物件重新取，確保修改會觸發同步
    const target = slot.assignedMember ? slot : slot.templateConfig
    if (roles !== null) target.roles = [...roles]
    SKILL_KEYS.forEach(k => { if (values[k]) target[k] = values[k] })
  })
  const { filled, empty } = selectedSlotStats.value
  showBulkAssignModal.value = false
  notify(`已更新 ${filled} 位成員${empty ? `、${empty} 個格子設定` : ''}。`)
}

const toggleConfigSchool = (sName) => {
  if (!canEditBoard.value) return
  const idx = tempConfigSchools.value.indexOf(sName)
  if (idx > -1) tempConfigSchools.value.splice(idx, 1)
  else tempConfigSchools.value.push(sName)
}

const toggleConfigRole = (rName) => {
  if (!canEditBoard.value) return
  const idx = tempConfigRoles.value.indexOf(rName)
  if (idx > -1) tempConfigRoles.value.splice(idx, 1)
  else tempConfigRoles.value.push(rName)
}

const saveSlotConfig = () => {
  if (!canEditBoard.value) return
  if (activeSlotForModal.value) {
    activeSlotForModal.value.templateConfig = {
      schools: [...tempConfigSchools.value],
      roles: [...tempConfigRoles.value],
      jueji: tempConfigJueji.value.trim(),
      qunxia: tempConfigQunxia.value.trim(),
      zhuangbei: tempConfigZhuangbei.value.trim(),
      desc: tempConfigDesc.value.trim()
    }
  }
  showSlotConfigModal.value = false
}

const openFullMemberEditModal = (member) => {
  if (!canEditCurrentGuild.value || !member) return
  member = allMembers.value.find(m => m.id === member.id) || member
  editingMemberRef.value = member
  memberEditForm.value = {
    name: member.name,
    schools: [...(member.schools || [member.currentSchool])],
    currentSchool: member.currentSchool,
    hasGodlyWeapon: member.hasGodlyWeapon || false,
    guild: member.guild || leagueInfo.value.guild,
    status: member.status || '幫眾',
    contact: member.contact || '',
    notes: member.notes || '',
    tether: member.tether || '',
    rolePrefList: [...(member.rolePrefList || member.rolePreference || [])]
  }
  showSlotInfoModal.value = false
  showMemberEditModal.value = true
}

const toggleMemberEditSchool = (sName) => {
  const idx = memberEditForm.value.schools.indexOf(sName)
  if (idx > -1) {
    if (memberEditForm.value.schools.length > 1) {
      memberEditForm.value.schools.splice(idx, 1)
      if (memberEditForm.value.currentSchool === sName) {
        memberEditForm.value.currentSchool = memberEditForm.value.schools[0]
      }
    }
  } else {
    if (memberEditForm.value.schools.length >= 2) return notify('最多只能選擇 2 個流派！')
    memberEditForm.value.schools.push(sName)
  }
}

const toggleRolePrefInMemberEdit = (rName) => {
  const idx = memberEditForm.value.rolePrefList.indexOf(rName)
  if (idx > -1) memberEditForm.value.rolePrefList.splice(idx, 1)
  else memberEditForm.value.rolePrefList.push(rName)
}

// 外援：從幫會成員名單刪除，並移出本場排表與候補／不出席
const confirmDeleteExternal = (member) => {
  if (!canEditCurrentGuild.value || !member?.id || member.status !== '外援') return
  triggerConfirmModal(
    '刪除外援',
    `要把外援「${member.name}」從${leagueInfo.value.guild || '本幫會'}的成員名單刪除嗎？本場排表中的他也會一併移除。以前場次的戰績不受影響。`,
    async () => {
      const error = getWriteError(await supabase.from('guild_members').delete().eq('id', member.id).select('id'))
      if (error) return notify('刪除外援失敗：' + error)
      matrixTeams.value.forEach(team => (team.squads || []).forEach(squad => (squad.slots || []).forEach(slot => {
        if (slot.assignedMember?.id !== member.id) return
        slot.assignedMember = null
        clearSlotLoadout(slot)
      })))
      ;['substitutes', 'absentees'].forEach(zone => {
        const list = benchSeats.value[zone]
        if (Array.isArray(list)) benchSeats.value[zone] = list.filter(m => m?.id !== member.id)
      })
      showMemberEditModal.value = false
      await refreshMembersAfterSave()
      notify(`已刪除外援「${member.name}」。`)
    }
  )
}

const saveFullMemberEdit = async () => {
  if (!canEditCurrentGuild.value) return
  const cleanName = memberEditForm.value.name.trim()
  if (!cleanName) return notify('請輸入角色名！')
  if (nameTaken(cleanName, editingMemberRef.value?.id)) return

  const payload = {
    name: cleanName,
    schools: memberEditForm.value.schools,
    current_school: memberEditForm.value.currentSchool,
    has_godly_weapon: memberEditForm.value.hasGodlyWeapon,
    status: memberEditForm.value.status,
    contact: memberEditForm.value.contact.trim(),
    notes: memberEditForm.value.notes.trim(),
    tether: memberEditForm.value.tether.trim(),
    role_preference: memberEditForm.value.rolePrefList
  }

  if (editingMemberRef.value?.id) {
    const error = getWriteError(await supabase
      .from('guild_members')
      .update(payload)
      .eq('id', editingMemberRef.value.id)
      .select('id'))

    if (error) {
      return notify('編輯成員同步至資料庫失敗：' + error)
    }
  }

  await refreshMembersAfterSave()
  showMemberEditModal.value = false
}

const toggleBatchRowDropdown = (key) => {
  activeBatchDropdown.value = activeBatchDropdown.value === key ? null : key
}

const isBatchRowRoleSelected = (m, roleName) => Array.isArray(m?.rolesList) && m.rolesList.includes(roleName)
const toggleBatchRowRole = (m, roleName) => {
  if (!m) return
  if (!Array.isArray(m.rolesList)) m.rolesList = []
  const idx = m.rolesList.indexOf(roleName)
  if (idx > -1) m.rolesList.splice(idx, 1)
  else m.rolesList.push(roleName)
}

const isBatchRowQunxiaSelected = (m, qName) => typeof m?.qunxia === 'string' && m.qunxia.split(',').map(s => s.trim()).includes(qName)
const toggleBatchRowQunxia = (m, qName) => {
  if (!m) return
  let list = (typeof m.qunxia === 'string' && m.qunxia) ? m.qunxia.split(',').map(s => s.trim()).filter(Boolean) : []
  const idx = list.indexOf(qName)
  if (idx > -1) list.splice(idx, 1)
  else list.push(qName)
  m.qunxia = list.join(', ')
}

const isBatchRowLiupaiSelected = (m, lName) => typeof m?.zhuangbei === 'string' && m.zhuangbei.split(',').map(s => s.trim()).includes(lName)
const toggleBatchRowLiupai = (m, lName) => {
  if (!m) return
  let list = (typeof m.zhuangbei === 'string' && m.zhuangbei) ? m.zhuangbei.split(',').map(s => s.trim()).filter(Boolean) : []
  const idx = list.indexOf(lName)
  if (idx > -1) list.splice(idx, 1)
  else list.push(lName)
  m.zhuangbei = list.join(', ')
}

const openBatchEditModal = () => {
  if (!canEditBoard.value) return
  try {
    const groups = []
    if (Array.isArray(matrixTeams.value)) {
      matrixTeams.value.forEach(team => {
        if (team && Array.isArray(team.squads)) {
          team.squads.forEach(squad => {
            if (squad && Array.isArray(squad.slots)) {
              const scope = batchEditScopeIds.value
              const assignedSlots = squad.slots.filter(s => s && s.assignedMember && (!scope || scope.includes(s.id)))
              if (assignedSlots.length > 0) {
                groups.push({
                  title: `${team.name || ''}--${squad.name || ''}`,
                  members: assignedSlots.map(s => ({
                    slotId: s.id || Math.random(),
                    slotRef: s,
                    name: s.assignedMember?.name || '未知',
                    school: s.assignedMember?.currentSchool || '鐵衣',
                    rolesList: Array.isArray(s.roles) ? [...s.roles] : [],
                    jueji: typeof s.jueji === 'string' ? s.jueji : '',
                    qunxia: typeof s.qunxia === 'string' ? s.qunxia : '',
                    zhuangbei: typeof s.zhuangbei === 'string' ? s.zhuangbei : ''
                  }))
                })
              }
            }
          })
        }
      })
    }
    batchMemberGroups.value = groups
    // 從勾選模式進來時，預先勾好這些成員，可直接按「配置職能」等
    selectedBatchMembers.value = batchEditScopeIds.value
      ? groups.flatMap(g => g.members.map(m => m.slotId))
      : []
    activeBatchDropdown.value = null
    showBatchEditModal.value = true
  } catch (err) {
    notify("批量編輯資料載入失敗，請稍後重試。")
  }
}

const toggleGroupBatchSelect = (group, event) => {
  if (!group || !Array.isArray(group.members)) return
  const isChecked = event.target.checked
  group.members.forEach(m => {
    const idx = selectedBatchMembers.value.indexOf(m.slotId)
    if (isChecked && idx === -1) selectedBatchMembers.value.push(m.slotId)
    else if (!isChecked && idx > -1) selectedBatchMembers.value.splice(idx, 1)
  })
}

// 批量視窗的預設值：勾選的人目前都一樣就帶入，否則留空（不預先選任何項目）
const commonBatchValue = (read) => {
  const values = batchMemberGroups.value
    .flatMap(g => g?.members || [])
    .filter(m => selectedBatchMembers.value.includes(m.slotId))
    .map(read)
  return values.length && values.every(v => v === values[0]) ? values[0] : ''
}

const openBatchRoleSelectModal = () => {
  if (selectedBatchMembers.value.length === 0) return notify('請先勾選要批量修改的成員！')
  tempBatchRolePills.value = commonBatchValue(m => (m.rolesList || []).join('\n')).split('\n').filter(Boolean)
  showBatchRoleDialog.value = true
}

const toggleTempBatchRolePill = (r) => {
  const idx = tempBatchRolePills.value.indexOf(r)
  if (idx > -1) tempBatchRolePills.value.splice(idx, 1)
  else tempBatchRolePills.value.push(r)
}

const applyBatchRoleSelection = () => {
  batchMemberGroups.value.forEach(g => {
    if (g && Array.isArray(g.members)) {
      g.members.forEach(m => {
        if (selectedBatchMembers.value.includes(m.slotId)) {
          m.rolesList = [...tempBatchRolePills.value]
        }
      })
    }
  })
  showBatchRoleDialog.value = false
}

const openBatchJuejiSelectModal = () => {
  if (selectedBatchMembers.value.length === 0) return notify('請先勾選要批量修改的成員！')
  tempBatchJuejiVal.value = commonBatchValue(m => m.jueji || '')
  showBatchJuejiDialog.value = true
}

const applyBatchJuejiSelection = () => {
  batchMemberGroups.value.forEach(g => {
    if (g && Array.isArray(g.members)) {
      g.members.forEach(m => {
        if (selectedBatchMembers.value.includes(m.slotId)) {
          m.jueji = tempBatchJuejiVal.value
        }
      })
    }
  })
  showBatchJuejiDialog.value = false
}

const openBatchQunxiaSelectModal = () => {
  if (selectedBatchMembers.value.length === 0) return notify('請先勾選要批量修改的成員！')
  tempBatchQunxiaVal.value = commonBatchValue(m => m.qunxia || '')
  showBatchQunxiaDialog.value = true
}

const isBatchQunxiaPillSelected = (q) => typeof tempBatchQunxiaVal.value === 'string' && tempBatchQunxiaVal.value.split(',').map(s => s.trim()).includes(q)
const toggleBatchQunxiaPill = (q) => {
  let list = (typeof tempBatchQunxiaVal.value === 'string' && tempBatchQunxiaVal.value) ? tempBatchQunxiaVal.value.split(',').map(s => s.trim()).filter(Boolean) : []
  const idx = list.indexOf(q)
  if (idx > -1) list.splice(idx, 1)
  else list.push(q)
  tempBatchQunxiaVal.value = list.join(', ')
}

const applyBatchQunxiaSelection = () => {
  batchMemberGroups.value.forEach(g => {
    if (g && Array.isArray(g.members)) {
      g.members.forEach(m => {
        if (selectedBatchMembers.value.includes(m.slotId)) {
          m.qunxia = tempBatchQunxiaVal.value.trim()
        }
      })
    }
  })
  showBatchQunxiaDialog.value = false
}

const openBatchLiupaiSelectModal = () => {
  if (selectedBatchMembers.value.length === 0) return notify('請先勾選要批量修改的成員！')
  tempBatchLiupaiVal.value = commonBatchValue(m => m.zhuangbei || '')
  showBatchLiupaiDialog.value = true
}

const isBatchLiupaiPillSelected = (l) => typeof tempBatchLiupaiVal.value === 'string' && tempBatchLiupaiVal.value.split(',').map(s => s.trim()).includes(l)
const toggleBatchLiupaiPill = (l) => {
  let list = (typeof tempBatchLiupaiVal.value === 'string' && tempBatchLiupaiVal.value) ? tempBatchLiupaiVal.value.split(',').map(s => s.trim()).filter(Boolean) : []
  const idx = list.indexOf(l)
  if (idx > -1) list.splice(idx, 1)
  else list.push(l)
  tempBatchLiupaiVal.value = list.join(', ')
}

const applyBatchLiupaiSelection = () => {
  batchMemberGroups.value.forEach(g => {
    if (g && Array.isArray(g.members)) {
      g.members.forEach(m => {
        if (selectedBatchMembers.value.includes(m.slotId)) {
          m.zhuangbei = tempBatchLiupaiVal.value.trim()
        }
      })
    }
  })
  showBatchLiupaiDialog.value = false
}

const saveBatchEdit = () => {
  if (!canEditBoard.value) return
  if (Array.isArray(batchMemberGroups.value)) {
    batchMemberGroups.value.forEach(g => {
      if (g && Array.isArray(g.members)) {
        g.members.forEach(m => {
          if (m && m.slotRef) {
            m.slotRef.roles = Array.isArray(m.rolesList) ? [...m.rolesList] : []
            m.slotRef.jueji = m.jueji || ''
            m.slotRef.qunxia = m.qunxia || ''
            m.slotRef.zhuangbei = m.zhuangbei || ''
          }
        })
      }
    })
  }
  showBatchEditModal.value = false
}

const confirmClearRoster = () => {
  if (!canEditBoard.value) return
  triggerConfirmModal(
    '清空陣容',
    incognito.value
      ? '將清空你無痕草稿中的全部席位與候補／不出席區（不影響共用排表）。'
      : '將清空本場全部席位與候補／不出席區，並立即同步給線上的其他人、自動儲存到雲端。',
    () => {
      matrixTeams.value.forEach(team => team.squads.forEach(squad => squad.slots.forEach(slot => {
        if (slot.assignedMember) slot.assignedMember.assigned = false
        slot.assignedMember = null
        clearSlotLoadout(slot)
      })))
      benchSeats.value = createEmptyBench()
    }
  )
}

const triggerConfirmModal = (title, message, onConfirm) => {
  confirmTitle.value = title
  confirmMessage.value = message
  confirmActionCallback = onConfirm
  showConfirmModal.value = true
}

const executeConfirmAction = () => {
  if (!canEditBoard.value) return
  const action = confirmActionCallback
  confirmActionCallback = null
  showConfirmModal.value = false
  if (action) action()
}

// 戰備頁「排表模板」(lineup_templates) 中本幫會的模板
const templateOptions = ref([])

// 戰備頁模板的席位格式 → 排表席位的 templateConfig 格式
const toTemplateConfig = (tplSlot = {}) => ({
  schools: [...(tplSlot.liupai_list || [])],
  roles: [...(tplSlot.zhineng_list || [])],
  jueji: tplSlot.jueji_pz || '',
  qunxia: tplSlot.qunxia_pz || '',
  zhuangbei: tplSlot.zhuangbei_pz || '',
  desc: tplSlot.desc || ''
})

// 依位置套用模板：團隊／小隊名稱與各席位設定以模板為準，缺少的團隊、小隊、席位會補上；
// 已排入的成員、候補與不出席區不變，多出來的團隊與小隊保留不刪
const applyRosterTemplate = (tpl) => {
  if (!canEditBoard.value) return
  showTemplateDropdown.value = false
  const tplTeams = Array.isArray(tpl.teams) ? tpl.teams : []
  if (tplTeams.length === 0) return notify(`模板「${tpl.name}」還沒有任何團隊設定。`)
  if (!confirm(`確定套用模板「${tpl.name}」嗎？\n團隊、小隊名稱與各席位的模板設定會被取代，已排入的成員不會變動。`)) return

  tplTeams.forEach((tplTeam, tIdx) => {
    let team = matrixTeams.value[tIdx]
    if (!team) {
      team = {
        id: Date.now() + tIdx,
        name: tplTeam.name,
        desc: '',
        color: teamColorOptions[tIdx % teamColorOptions.length].color,
        squads: []
      }
      matrixTeams.value.push(team)
    }
    team.name = tplTeam.name || team.name
    if (tplTeam.desc) team.desc = tplTeam.desc

    ;(tplTeam.squads || []).forEach((tplSquad, sIdx) => {
      let squad = team.squads[sIdx]
      if (!squad) {
        squad = { id: Date.now() + tIdx * 100 + sIdx, name: tplSquad.name, zhineng: '', desc: '', slots: createDefaultSlots() }
        team.squads.push(squad)
      }
      squad.name = tplSquad.name || squad.name
      if (tplSquad.zhineng) squad.zhineng = tplSquad.zhineng
      if (tplSquad.desc) squad.desc = tplSquad.desc

      ;(tplSquad.slots || []).forEach((tplSlot, slotIdx) => {
        if (!squad.slots[slotIdx]) squad.slots.push(createDefaultSlots()[0])
        squad.slots[slotIdx].templateConfig = toTemplateConfig(tplSlot)
      })
    })
  })

  appliedTemplateName.value = tpl.name
  updateMembersAssignedStatus()
}

const formatArrayText = (arr) => {
  if (!arr || !Array.isArray(arr) || arr.length === 0) return '—'
  return arr.join('、')
}

// 讀取成功才開始同步與自動儲存；失敗時顯示原因與「重試」
let unmounted = false
const loadBoard = async () => {
  loadError.value = ''
  try {
    await fetchRosterDataFromDB()
  } catch (err) {
    console.error('載入排表失敗:', err)
    loadError.value = err.message || '請稍後再試'
    return
  }
  if (!unmounted) initBoardSync()
}

onMounted(() => {
  window.addEventListener('beforeunload', handleBeforeUnload)
  loadBoard()
})

onBeforeUnmount(() => {
  unmounted = true
  window.removeEventListener('beforeunload', handleBeforeUnload)
  markTimers.forEach(t => clearTimeout(t))
  markTimers.clear()
  if (boardLoaded.value) flushLocalChanges()
  // 返回聯賽列表時，還沒存的共用排表修改立刻存
  if (dirty) saveSharedBoard()
  else clearTimeout(saveTimer)
  collabDisconnect()
})
</script>

<style scoped>
.role-source-hint { font-size: 11px; font-weight: normal; color: var(--c-muted); margin-left: 6px; }
.board-state-card { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 60px 20px; background: var(--c-surface); border: 1px solid var(--c-border); border-radius: 8px; color: var(--c-muted); }
.board-state-card .mdi { font-size: 32px; color: #ef4444; }

.roster-board-layout { display: flex; flex-direction: column; min-height: calc(100vh - 60px); background: var(--c-page); font-family: var(--font-sans); }

/* 頂部 Header */
.roster-header-bar { display: flex; justify-content: space-between; align-items: center; padding: 12px 20px; background: var(--c-surface); border-bottom: 1px solid var(--c-border); }
.header-left-info { display: flex; align-items: center; gap: 12px; }
.btn-back-link { background: none; border: 1px solid var(--c-border-strong); padding: 4px 10px; border-radius: 6px; font-size: 12px; cursor: pointer; color: var(--c-text-3); }
.league-title-tag { font-size: 16px; font-weight: bold; color: var(--c-text); }
.league-type-tag { background: var(--c-primary-soft); color: var(--c-primary-text); padding: 2px 8px; border-radius: 4px; font-size: 11px; font-weight: bold; }
.league-time-text { font-size: 12px; color: var(--c-muted); }
.readonly-badge { background: var(--c-warn-soft); color: var(--c-warn-text); border: 1px solid var(--c-warn-border); padding: 2px 8px; border-radius: 4px; font-size: 11px; font-weight: bold; }
.btn-export { background: #3b82f6; color: white; border: none; padding: 6px 14px; border-radius: 6px; font-size: 12px; cursor: pointer; }
.header-right-actions { display: flex; align-items: center; gap: 12px; min-width: 0; }

/* 即時多人編輯：線上名單 */
.collab-strip { display: flex; align-items: center; gap: 8px; min-width: 0; padding: 3px 10px 3px 8px; border: 1px solid var(--c-border); border-radius: 18px; background: var(--c-surface-2); }
.collab-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--c-faint); flex-shrink: 0; }
.collab-dot.live { background: #22c55e; box-shadow: 0 0 0 3px rgba(34, 197, 94, 0.2); }
.collab-dot.connecting, .collab-dot.retrying { background: #f59e0b; }
.collab-dot.error, .collab-dot.offline { background: #ef4444; }
.collab-status-text { font-size: 12px; color: var(--c-text-3); font-weight: bold; white-space: nowrap; }
.collab-peers { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; min-width: 0; }
.collab-chip { display: inline-flex; align-items: center; gap: 4px; padding: 1px 8px 1px 2px; border-radius: 12px; background: var(--c-surface); border: 1px solid var(--c-border); font-size: 12px; color: var(--c-text-2); white-space: nowrap; max-width: 180px; }
.collab-chip.self { border-color: var(--c-primary-border); }
.collab-chip.editing { border-color: #f59e0b; background: var(--c-warn-soft); }
.collab-chip.incognito, .collab-chip.viewer { opacity: 0.75; }
.collab-avatar { width: 20px; height: 20px; border-radius: 50%; color: #fff; font-size: 11px; font-weight: bold; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
.collab-name { overflow: hidden; text-overflow: ellipsis; }
.collab-icon { font-size: 13px; color: var(--c-muted); }
.collab-tag.editing { font-size: 11px; font-weight: bold; color: var(--c-warn-text); }
.collab-more { font-size: 12px; color: var(--c-muted); font-weight: bold; }

/* 儲存狀態與無痕修改 */
.save-state-text { font-size: 12px; color: var(--c-muted); white-space: nowrap; }
.save-state-text.saved { color: #16a34a; }
.save-state-text.saving, .save-state-text.dirty { color: var(--c-warn-text); }
.save-state-text.error { color: #ef4444; font-weight: bold; }
.btn-incognito { display: inline-flex; align-items: center; gap: 4px; background: var(--c-surface); border: 1px solid #8b5cf6; color: #7c3aed; padding: 4px 12px; border-radius: 6px; font-size: 12px; font-weight: bold; cursor: pointer; white-space: nowrap; }
.btn-incognito.active { background: #7c3aed; color: #fff; }
.btn-incognito:disabled { opacity: 0.5; cursor: not-allowed; }
.incognito-badge { background: #7c3aed; color: #fff; padding: 2px 8px; border-radius: 4px; font-size: 11px; font-weight: bold; }
.incognito-banner { display: flex; align-items: center; gap: 12px; padding: 10px 16px; border-radius: 8px; border: 1px solid #a78bfa; background: rgba(139, 92, 246, 0.1); color: var(--c-text-2); font-size: 13px; }
.incognito-banner-icon { font-size: 22px; color: #7c3aed; }
.incognito-banner-text { flex: 1; min-width: 0; line-height: 1.5; }
.incognito-saved { margin-left: 8px; font-size: 12px; color: var(--c-muted); white-space: nowrap; }
.incognito-banner-actions { display: flex; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }
/* 勾選模式與格子設定套用 */
.btn-select-mode { display: inline-flex; align-items: center; gap: 4px; background: var(--c-surface); border: 1px solid #3b82f6; color: #2563eb; padding: 4px 12px; border-radius: 6px; font-size: 12px; font-weight: bold; cursor: pointer; white-space: nowrap; }
.btn-select-mode.active { background: #3b82f6; color: #fff; }
html[data-theme="dark"] .btn-select-mode { color: #93c5fd; }
html[data-theme="dark"] .btn-select-mode.active { color: #fff; }
.tpl-prefer-chip { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; padding: 3px 8px; border-radius: 999px; background: rgba(59,130,246,0.12); color: var(--c-text-2); border: 1px solid rgba(59,130,246,0.4); cursor: pointer; white-space: nowrap; }
.select-mode-bar { position: sticky; bottom: 12px; z-index: 40; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 12px; padding: 10px 14px; border-radius: 10px; background: var(--c-surface); border: 1px solid #3b82f6; box-shadow: 0 6px 20px rgba(0,0,0,0.25); }
.select-mode-count { font-size: 13px; color: var(--c-text); margin-right: auto; }
.select-mode-sub { font-size: 12px; color: var(--c-muted); }
.btn-primary-sm:disabled { opacity: 0.5; cursor: not-allowed; }
.margin-r-auto { margin-right: auto; }
.dropdown-hidden-toggle-row { padding: 6px 10px; }
.tpl-prompt-icon { color: #3b82f6; }
.tpl-compare-box { margin-top: 10px; padding: 8px 12px; border-radius: 8px; background: var(--c-surface-2); text-align: left; font-size: 13px; color: var(--c-text); display: flex; flex-direction: column; gap: 4px; }
.tpl-compare-label { display: inline-block; width: 64px; color: var(--c-muted); font-size: 12px; }
.tpl-dont-ask { display: flex; align-items: flex-start; gap: 6px; margin-top: 12px; font-size: 12px; color: var(--c-text-2); text-align: left; cursor: pointer; }
.tpl-dont-ask input { margin-top: 2px; }
.bulk-hint { margin: 0; font-size: 12px; color: var(--c-muted); line-height: 1.6; }
.bulk-clear-toggle { float: right; font-size: 12px; font-weight: normal; color: var(--c-muted); cursor: pointer; }
.bulk-field { width: 100%; box-sizing: border-box; }
.role-pill-btn:disabled { opacity: 0.4; cursor: not-allowed; }
html[data-theme="dark"] .btn-incognito { color: #c4b5fd; border-color: #8b5cf6; }
html[data-theme="dark"] .btn-incognito.active { color: #fff; }
html[data-theme="dark"] .incognito-banner-icon { color: #c4b5fd; }

/* 主要內容容器 */
.roster-main-container { flex: 1; display: flex; gap: 16px; padding: 16px 20px; overflow: visible; align-items: flex-start; }

/* 右側內容區 */
.matrix-content-area { flex: 1; display: flex; flex-direction: column; gap: 12px; overflow-x: auto; width: 100%; }
.matrix-toolbar { display: flex; justify-content: space-between; align-items: center; background: var(--c-surface); padding: 10px 16px; border-radius: 8px; border: 1px solid var(--c-border); flex-wrap: wrap; gap: 8px; }
.toolbar-left, .toolbar-right { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.toolbar-section-title { font-size: 14px; font-weight: bold; color: var(--c-text); }

.inline-switch-group { display: flex; align-items: center; gap: 6px; }
.switch-label-text { font-size: 12px; color: var(--c-text-3); font-weight: bold; }

.switch-sm { position: relative; display: inline-block; width: 30px; height: 16px; }
.switch-sm input { opacity: 0; width: 0; height: 0; }
.slider-sm { position: absolute; cursor: pointer; top: 0; left: 0; right: 0; bottom: 0; background-color: var(--c-border-strong); transition: .3s; border-radius: 16px; }
.slider-sm:before { position: absolute; content: ""; height: 12px; width: 12px; left: 2px; bottom: 2px; background-color: var(--c-surface); transition: .3s; border-radius: 50%; }
input:checked + .slider-sm { background-color: #3b82f6; }
input:checked + .slider-sm:before { transform: translateX(14px); }

.layout-switch-btn-group { display: flex; border: 1px solid var(--c-border-strong); border-radius: 6px; overflow: hidden; background: var(--c-surface); }
.layout-icon-btn { border: none; background: var(--c-surface); padding: 4px 10px; font-size: 15px; color: var(--c-muted); cursor: pointer; transition: all 0.2s; display: flex; align-items: center; justify-content: center; }
.layout-icon-btn.active { background: #3b82f6; color: white; }

.btn-secondary-sm { background: var(--c-surface); border: 1px solid var(--c-border-strong); padding: 4px 12px; border-radius: 6px; font-size: 12px; cursor: pointer; color: var(--c-text-2); }
.btn-secondary-sm:disabled { opacity: 0.5; cursor: not-allowed; }
.btn-primary-sm { background: #3b82f6; color: white; border: none; padding: 4px 12px; border-radius: 6px; font-size: 12px; cursor: pointer; }
.template-select-label { font-size: 12px; color: var(--c-muted); font-weight: bold; }

.custom-select-wrapper { position: relative; width: 160px; }
.custom-select-input { display: flex; align-items: center; justify-content: space-between; padding: 4px 10px; border: 1px solid var(--c-border-strong); border-radius: 6px; background: var(--c-surface); cursor: pointer; font-size: 12px; }
.custom-select-input.disabled { background: var(--c-surface-2); cursor: not-allowed; opacity: 0.7; }
.custom-select-dropdown { position: absolute; top: 100%; right: 0; width: 100%; margin-top: 4px; background: var(--c-surface); border: 1px solid var(--c-border-strong); border-radius: 6px; box-shadow: 0 4px 12px rgba(0,0,0,0.1); z-index: 100; }
.dropdown-item { padding: 8px 12px; font-size: 12px; cursor: pointer; }
.dropdown-item:hover { background: var(--c-surface-3); }

/* 上陣職業數量統計欄 */
.onboard-stats-bar { display: flex; align-items: center; gap: 12px; background: var(--c-surface); padding: 8px 16px; border-radius: 8px; border: 1px solid var(--c-border); }
.stats-bar-title { font-size: 12px; font-weight: bold; color: var(--c-text-3); }
.stats-bar-note { margin-left: auto; font-size: 11px; color: var(--c-faint); white-space: nowrap; }
.stats-icons-list { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
.stats-icon-item { display: flex; align-items: center; gap: 4px; }
.stats-school-img { width: 18px; height: 18px; object-fit: contain; }
.stats-count-badge { font-size: 12px; font-weight: bold; color: var(--c-faint); }
.stats-count-badge.active { color: var(--c-primary-text); }

/* 導出圖片預覽 Modal 樣式 */
.full-screen-overlay { z-index: 200; background: rgba(15, 23, 42, 0.6); backdrop-filter: blur(4px); }
.export-modal-container { width: 95vw; height: 92vh; background: var(--c-surface-2); border-radius: 12px; display: flex; flex-direction: column; overflow: hidden; box-shadow: 0 20px 25px -5px rgba(0,0,0,0.2); }
.export-modal-topbar { display: flex; justify-content: space-between; align-items: center; padding: 12px 20px; background: var(--c-surface); border-bottom: 1px solid var(--c-border); }
.export-modal-title { font-size: 16px; font-weight: bold; color: var(--c-text); }

.export-modal-body { flex: 1; display: flex; overflow: hidden; }

.export-sidebar-controls.simple-sidebar { width: 260px; background: var(--c-surface); border-right: 1px solid var(--c-border); padding: 20px 16px; display: flex; flex-direction: column; overflow-y: auto; }
.sidebar-info-card { background: var(--c-surface-2); border: 1px solid var(--c-border); padding: 12px; border-radius: 8px; }
.sidebar-card-title { margin: 0 0 6px 0; font-size: 13px; color: var(--c-text); }
.sidebar-card-desc { margin: 0; font-size: 11px; color: var(--c-muted); line-height: 1.4; }

.export-control-section { background: var(--c-surface-2); border: 1px solid var(--c-border); border-radius: 8px; padding: 12px; display: flex; flex-direction: column; gap: 10px; }
.export-section-title { font-size: 13px; font-weight: bold; color: var(--c-text); border-bottom: 1px solid var(--c-border); padding-bottom: 6px; }
.control-switch-item { display: flex; justify-content: space-between; align-items: center; font-size: 12px; color: var(--c-text-2); font-weight: 500; }
.team-switch-label { display: flex; align-items: center; gap: 6px; }
.team-color-dot-sm { width: 10px; height: 10px; border-radius: 50%; display: inline-block; }
.export-theme-picker { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.export-theme-btn { border: 1px solid var(--c-border-strong); background: var(--c-surface); color: var(--c-text-2); border-radius: 6px; padding: 6px 0; font-size: 12px; cursor: pointer; display: inline-flex; justify-content: center; align-items: center; gap: 4px; }
.export-theme-btn:hover { background: var(--c-surface-3); }
.export-theme-btn.active { background: #3b82f6; border-color: #3b82f6; color: #ffffff; font-weight: bold; }

.export-actions-bottom { display: flex; flex-direction: column; margin-top: auto; }
.btn-lg { padding: 12px; font-size: 14px; font-weight: bold; }
.margin-r { margin-right: 6px; }

.export-preview-stage { flex: 1; background: var(--c-surface-4); padding: 24px; overflow: auto; display: flex; justify-content: center; align-items: flex-start; }
.preview-canvas-paper { background: var(--c-surface); padding: 20px; border-radius: 8px; box-shadow: 0 10px 15px -3px rgba(0,0,0,0.1); min-width: 800px; max-width: 1200px; width: 100%; }

/* 下拉選單組件 */
.custom-dropdown-container { position: relative; flex: 1; display: flex; align-items: center; }
.dropdown-toggle-btn { position: absolute; right: 4px; background: none; border: none; color: var(--c-faint); cursor: pointer; padding: 4px 6px; font-size: 16px; display: flex; align-items: center; justify-content: center; }
.dropdown-toggle-btn i { transition: transform 0.2s; }
.dropdown-toggle-btn i.rotate { transform: rotate(180deg); }

.skill-dropdown-panel { position: absolute; top: 100%; left: 0; width: 100%; margin-top: 4px; background: var(--c-surface); border: 1px solid var(--c-border-strong); border-radius: 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.1); max-height: 160px; overflow-y: auto; z-index: 120; padding: 4px 0; }

/* 編輯團隊 Modal */
.modal-title-with-sub { display: flex; align-items: baseline; gap: 8px; }
.modal-sub-desc { font-size: 12px; color: var(--c-faint); font-weight: normal; }

.team-tab-pills-row { display: flex; gap: 8px; border-bottom: 1px solid var(--c-border); padding-bottom: 10px; }
.team-tab-pill { background: var(--c-surface); border: 1px solid var(--c-border-strong); padding: 6px 16px; border-radius: 6px; font-size: 13px; cursor: pointer; color: var(--c-text-3); display: flex; align-items: center; }
.team-tab-pill.active { background: var(--c-primary-soft); color: var(--c-primary-text); border-color: #3b82f6; font-weight: bold; }

.squad-title-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; }
.add-squad-link-btn { background: none; border: none; color: #3b82f6; font-weight: bold; font-size: 12px; cursor: pointer; }

.team-squads-table-wrapper { border: 1px solid var(--c-border); border-radius: 6px; overflow: hidden; }
.edit-squads-table { width: 100%; border-collapse: collapse; font-size: 12px; }
.edit-squads-table th, .edit-squads-table td { padding: 8px 10px; border-bottom: 1px solid var(--c-border-soft); text-align: left; }
.edit-squads-table th { background: var(--c-surface-2); color: var(--c-muted); font-weight: 600; }
.table-input { width: 100%; padding: 4px 8px; border: 1px solid var(--c-border-strong); border-radius: 4px; font-size: 12px; box-sizing: border-box; outline: none; }
.table-select { padding: 4px 8px; border: 1px solid var(--c-border-strong); border-radius: 4px; font-size: 12px; outline: none; }

.empty-cell-sm { text-align: center; color: var(--c-faint); padding: 15px; }

/* Modal 通用 */
.modal-overlay { position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; background: rgba(0,0,0,0.3); display: flex; justify-content: center; align-items: center; z-index: 100; }
.modal-card { background: var(--c-surface); border-radius: 12px; padding: 20px; color: var(--c-text); }
.slot-info-modal { width: 500px; max-height: 85vh; overflow-y: auto; }
.slot-modal-card { width: 520px; max-height: 85vh; overflow-y: auto; }
.large-card { width: 680px; max-height: 85vh; overflow-y: auto; }
.wide-card { width: 840px; max-height: 85vh; overflow-y: auto; }
.wide-swap-card { width: 440px; }

.modal-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 15px; }
.modal-header-actions { display: flex; align-items: center; }
.close-btn { cursor: pointer; font-size: 20px; color: var(--c-faint); }

.slot-member-profile-card { display: flex; align-items: center; gap: 12px; background: var(--c-surface-2); padding: 12px; border-radius: 8px; border: 1px solid var(--c-border); }
.profile-school-img { width: 32px; height: 32px; object-fit: contain; }
.profile-name { font-size: 15px; font-weight: bold; color: var(--c-text); }
.profile-school-tag { background: var(--c-primary-soft); color: var(--c-primary-text); padding: 2px 6px; border-radius: 4px; font-size: 11px; margin-left: 8px; }

.info-details-box { display: flex; flex-direction: column; gap: 6px; font-size: 12px; color: var(--c-muted); }
.info-label { font-weight: bold; width: 80px; display: inline-block; }

.slot-location-tag { background: var(--c-primary-soft); color: var(--c-primary-text); border: 1px solid var(--c-primary-border); padding: 6px 12px; border-radius: 6px; font-size: 12px; font-weight: bold; margin-bottom: 15px; }

.form-block { display: flex; flex-direction: column; gap: 8px; }
.block-title { font-size: 13px; font-weight: bold; color: var(--c-text); }
.role-pills-grid, .role-tag-grid { display: flex; flex-wrap: wrap; gap: 6px; }
.role-pill-btn, .role-tag-btn { border: 1px solid var(--c-border-strong); background: var(--c-surface); padding: 4px 10px; border-radius: 12px; font-size: 12px; cursor: pointer; color: var(--c-text-3); }
.role-pill-btn.active, .role-tag-btn.active { background: #3b82f6; color: white; border-color: #3b82f6; font-weight: bold; }

.school-pills-group { display: flex; flex-wrap: wrap; gap: 8px; flex: 1; }
.school-btn-card { border: 1px solid var(--c-border-strong); background: var(--c-surface); padding: 4px 12px; border-radius: 20px; font-size: 12px; cursor: pointer; display: flex; align-items: center; gap: 6px; transition: all 0.2s; }
.school-btn-card.active { border-color: var(--badge-color); background: var(--badge-bg); color: var(--badge-color); font-weight: bold; }
.btn-img-icon { width: 18px; height: 18px; object-fit: contain; }

.skill-input-row { display: flex; align-items: center; gap: 10px; font-size: 13px; }
.skill-input-row label { width: 80px; font-weight: bold; }
.skill-field, .input-field, .select-field { padding: 6px 10px; border: 1px solid var(--c-border-strong); border-radius: 6px; font-size: 13px; outline: none; }
.skill-textarea { width: 100%; height: 80px; padding: 8px 10px; border: 1px solid var(--c-border-strong); border-radius: 6px; font-size: 13px; resize: none; box-sizing: border-box; outline: none; }

.form-section-title { font-weight: bold; font-size: 14px; border-left: 3px solid #3b82f6; padding-left: 8px; margin-bottom: 15px; }
.form-row { display: flex; align-items: center; margin-bottom: 12px; font-size: 13px; }
.form-row.align-start { align-items: flex-start; }
.form-row label { width: 100px; font-weight: bold; }
.req { color: #ef4444; }

.school-selector { display: flex; flex-wrap: wrap; gap: 8px; flex: 1; align-items: center; }

.input-with-counter { position: relative; flex: 1; display: flex; align-items: center; }
.counter-input { width: 100%; padding: 6px 60px 6px 10px; border: 1px solid var(--c-border-strong); border-radius: 6px; font-size: 13px; outline: none; box-sizing: border-box; }
.input-char-counter { position: absolute; right: 10px; font-size: 11px; color: var(--c-faint); pointer-events: none; }

/* 批量編輯 Modal */
.batch-modal-card { max-height: 85vh; overflow-y: auto; }
.batch-toolbar-top { display: flex; align-items: center; font-size: 13px; font-weight: bold; flex-wrap: wrap; gap: 8px; }
.batch-table-container { display: flex; flex-direction: column; gap: 16px; overflow: visible; }
.batch-group-block { border: 1px solid var(--c-border); border-radius: 6px; overflow: visible; }
.batch-group-title { background: var(--c-surface-2); padding: 8px 12px; font-size: 12px; font-weight: bold; color: var(--c-text-3); border-bottom: 1px solid var(--c-border); display: flex; align-items: center; }
.batch-table { width: 100%; border-collapse: collapse; font-size: 12px; }
.batch-table th, .batch-table td { padding: 8px 10px; border-bottom: 1px solid var(--c-border-soft); text-align: left; position: relative; }
.batch-table th { background: var(--c-surface); color: var(--c-muted); font-weight: 600; }
.table-inline-input { width: 100%; padding: 4px 6px; border: 1px solid var(--c-border-strong); border-radius: 4px; font-size: 12px; box-sizing: border-box; outline: none; background: var(--c-surface); }
.batch-roles-display { border: 1px solid var(--c-border-strong); background: var(--c-surface); padding: 4px 8px; border-radius: 4px; font-size: 12px; min-height: 20px; color: var(--c-text-2); cursor: pointer; display: flex; align-items: center; justify-content: space-between; }

.team-color-picker-flex { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.color-clear-btn { border: 1px solid var(--c-border-strong); background: var(--c-surface); padding: 3px 10px; border-radius: 12px; font-size: 12px; cursor: pointer; color: var(--c-muted); }
.color-clear-btn.active { border-color: #3b82f6; color: var(--c-primary-text); font-weight: bold; background: var(--c-primary-soft); }
.color-dot-btn { width: 22px; height: 22px; border-radius: 50%; border: 2px solid transparent; cursor: pointer; display: flex; align-items: center; justify-content: center; transition: transform 0.15s; }
.color-dot-btn:hover { transform: scale(1.15); }
.color-dot-btn.active { border-color: var(--c-text); box-shadow: 0 0 0 2px white inset; }
.check-white { font-size: 14px; color: white; }

.full-w { width: 100%; }
.text-truncate { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 140px; }

/* 交換團隊 Modal */
.swap-checkbox-list { display: flex; flex-direction: column; gap: 10px; padding: 10px 0; }
.checkbox-label { display: flex; align-items: center; gap: 8px; font-size: 13px; cursor: pointer; color: var(--c-text-2); }

/* 置中刪除確認 Modal */
.confirm-modal-card { width: 380px; text-align: center; padding: 24px; }
.confirm-modal-body { display: flex; flex-direction: column; align-items: center; gap: 12px; }
.warning-icon-wrapper { width: 48px; height: 48px; border-radius: 50%; background: var(--c-warn-soft); display: flex; align-items: center; justify-content: center; }
.warning-icon { font-size: 28px; color: var(--c-warn-text); }
.confirm-title { margin: 0; font-size: 16px; color: var(--c-text); }
.confirm-msg { margin: 0; font-size: 13px; color: var(--c-muted); line-height: 1.5; }

.modal-footer.space-between, .confirm-modal-footer.space-between { display: flex; justify-content: flex-end; gap: 16px; margin-top: 20px; }

.btn-primary { background: #3b82f6; color: white; border: none; padding: 6px 18px; border-radius: 6px; font-size: 12px; cursor: pointer; }
.btn-primary.btn-red { background: #ef4444; }
.btn-secondary { background: var(--c-surface-3); color: var(--c-text-2); border: 1px solid var(--c-border-strong); padding: 6px 18px; border-radius: 6px; font-size: 12px; cursor: pointer; }
.btn-link { background: none; border: none; color: #3b82f6; cursor: pointer; font-size: 12px; padding: 0; }
.text-red { color: #ef4444; }
.text-left { text-align: left; }
.font-bold { font-weight: bold; }
.text-center { text-align: center; }
.flex-1 { flex: 1; }
.margin-l { margin-left: 10px; }
.margin-b { margin-bottom: 10px; }
.margin-t { margin-top: 12px; }
.dropdown-empty { color: var(--c-faint); cursor: default; font-size: 12px; }
</style>