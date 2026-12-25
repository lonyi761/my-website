<template>
  <div class="members-layout light-theme" @click="closePopover">
    <Navbar 
      activeNav="members" 
      :username="username" 
    />

    <div class="members-main">
      <!-- 左側：授權幫會清單 -->
      <aside class="guild-sidebar">
        <div class="sidebar-header">
          <h3>授權幫會</h3>
          <button class="btn-add-guild" @click="openAddGuildModal">+ 新增幫會</button>
        </div>
        <ul class="guild-list">
          <li 
            v-for="guild in accessibleGuildList" 
            :key="guild.id" 
            :class="['guild-item', { active: currentGuildId === guild.id }]"
            @click="currentGuildId = guild.id"
          >
            <div class="guild-info">
              <span class="guild-name">{{ guild.name }}</span>
              <span class="guild-count">{{ getGuildMemberCount(guild.id) }} 人</span>
            </div>
            <div v-if="canEditGuild(guild.id)" class="guild-actions" @click.stop>
              <button class="btn-icon-sm" @click="openEditGuildModal(guild)" title="幫會設定">
                <i class="mdi mdi-cog-outline"></i>
              </button>
            </div>
          </li>
        </ul>
        <div v-if="accessibleGuildList.length === 0" class="no-guild-hint">
          尚未擁有任何幫會權限。可點右上「+ 新增幫會」建立自己的幫會，或<router-link to="/requests?kind=guild_access">申請加入已有的幫會</router-link>。
        </div>
      </aside>

      <!-- 第一次使用（還沒有任何幫會）：引導建立幫會 -->
      <main v-if="isLoaded && accessibleGuildList.length === 0" class="content-area">
        <div class="welcome-card">
          <i class="mdi mdi-flag-variant-outline welcome-icon"></i>
          <h2>歡迎！先建立你的幫會</h2>
          <p>建立後會一步步帶你加入成員：可以從幫戰數據拉人、只輸入名字再拖拽分配職業，或用截圖／Excel 導入。</p>
          <button class="btn-primary btn-large" @click="openAddGuildModal"><i class="mdi mdi-plus"></i> 建立我的幫會</button>
          <p class="welcome-sub">如果你是要加入別人的幫會，可以直接向該幫會的幫會主申請權限：</p>
          <router-link to="/requests?kind=guild_access" class="btn-secondary btn-join"><i class="mdi mdi-account-key-outline"></i> 申請加入已有的幫會</router-link>
        </div>
      </main>

      <!-- 右側：成員資料表格 -->
      <main v-else class="content-area">
        <div class="toolbar">
          <div class="left-actions">
            <input type="text" v-model="searchQuery" placeholder="搜尋角色名..." class="search-input" />
            <button class="btn-primary" :disabled="!currentGuildName || !canEditCurrentGuild" @click="openMemberModal()">新增成員</button>
            <button class="btn-secondary" :disabled="!currentGuildName || !canEditCurrentGuild" title="從幫戰數據拉人，或只輸入名字再拖拽分配職業" @click="openOnboarding">快速加入成員</button>
            <button class="btn-secondary" :disabled="!currentGuildName || !canEditCurrentGuild" @click="openImportModal">截圖/EXCEL導入</button>
            <button class="btn-secondary" @click="openBatchModal" :disabled="selectedMemberIds.length === 0 || !canEditCurrentGuild">
              批量操作 {{ selectedMemberIds.length > 0 ? `(${selectedMemberIds.length})` : '' }}
            </button>

            <!-- 顯示副職開關 -->
            <div class="inline-switch-group margin-l">
              <span class="switch-label-text">顯示副職</span>
              <label class="switch-sm">
                <input type="checkbox" v-model="showSecondarySchool" />
                <span class="slider-sm"></span>
              </label>
            </div>

            <!-- 只看神兵開關 -->
            <div class="inline-switch-group margin-l">
              <span class="switch-label-text"><span style="color:#f59e0b">★</span> 只看神兵</span>
              <label class="switch-sm">
                <input type="checkbox" v-model="onlyGodlyWeapon" />
                <span class="slider-sm"></span>
              </label>
            </div>
          </div>

          <div class="right-actions">
            <button class="btn-icon" @click="showColumnModal = true" title="表格列設置">
              <i class="mdi mdi-cog-outline"></i>
            </button>
          </div>
        </div>

        <!-- 流派 Icon 快篩列 -->
        <div class="school-filter-bar margin-b">
          <span class="filter-label">流派快篩：</span>
          <div class="filter-badges-container">
            <div 
              v-for="s in availableSchools" 
              :key="s.name"
              :class="['school-filter-pill', { active: activeSchoolFilter === s.name }]"
              :style="{ '--badge-color': s.color, '--badge-bg': s.bg }"
              @click="toggleSchoolFilter(s.name)"
            >
              <img v-if="s.file" :src="getSchoolImg(s.file)" class="filter-pill-img" />
              <span>{{ s.name }}</span>
            </div>
            <button v-if="activeSchoolFilter" class="btn-link-reset" @click="activeSchoolFilter = ''">
              重置篩選
            </button>
          </div>
        </div>

        <div class="table-container">
          <table class="data-table">
            <thead>
              <tr>
                <th width="40"><input type="checkbox" @change="toggleSelectAll" :checked="isAllSelected" /></th>
                <th>角色名</th>

                <!-- 點擊排序：流派 -->
                <th v-if="columns.school" class="sortable-th" @click="toggleSort('school')">
                  流派
                  <i :class="['mdi', getSortIcon('school'), 'sort-icon', { active: sortField === 'school' }]"></i>
                </th>

                <!-- 點擊排序：幫眾狀態 -->
                <th v-if="columns.status" class="sortable-th" @click="toggleSort('status')">
                  幫眾狀態
                  <i :class="['mdi', getSortIcon('status'), 'sort-icon', { active: sortField === 'status' }]"></i>
                </th>

                <th v-if="columns.godlyWeapon">神兵</th>
                <th v-if="columns.rolePref">職能偏好</th>
                <th v-if="columns.notes">成員備註</th>
                <th v-if="columns.contact">聯繫方式</th>

                <!-- 點擊排序：匯入時間 -->
                <th v-if="columns.importTime" class="sortable-th" @click="toggleSort('importTime')">
                  匯入時間
                  <i :class="['mdi', getSortIcon('importTime'), 'sort-icon', { active: sortField === 'importTime' }]"></i>
                </th>

                <th width="65">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="member in filteredMembers" :key="member.id">
                <td><input type="checkbox" :value="member.id" v-model="selectedMemberIds" /></td>
                <td class="font-bold">{{ member.name }}</td>

                <td v-if="columns.school">
                  <div class="school-popover-wrapper" @click.stop>
                    <div 
                      :class="['school-cell', { clickable: canEditMember(member) }]" 
                      @click="canEditMember(member) && toggleSchoolPopover(member.id)"
                    >
                      <img 
                        v-if="getSchoolInfo(member.currentSchool).file"
                        :src="getSchoolImg(getSchoolInfo(member.currentSchool).file)" 
                        class="school-img-badge" 
                      />
                      <span v-else class="school-text-badge">{{ member.currentSchool }}</span>
                    </div>

                    <div v-if="activePopoverMemberId === member.id" class="school-popover-box">
                      <div class="popover-arrow"></div>
                      <button 
                        v-for="sName in (member.schools.length > 0 ? member.schools : [member.currentSchool])" 
                        :key="sName"
                        :class="['popover-school-btn', { active: member.currentSchool === sName }]"
                        @click="quickSwitchSchool(member, sName)"
                      >
                        <img v-if="getSchoolImg(getSchoolInfo(sName).file)" :src="getSchoolImg(getSchoolInfo(sName).file)" class="popover-btn-img" />
                        <span>{{ sName }}</span>
                      </button>
                    </div>
                  </div>
                </td>

                <td v-if="columns.status">
                  <div class="status-popover-wrapper" @click.stop>
                    <span 
                      :class="['status-badge', getStatusClass(member.status), { clickable: canEditMember(member) }]"
                      @click="canEditMember(member) && toggleStatusPopover(member.id)"
                    >
                      {{ member.status }}
                    </span>

                    <div v-if="activeStatusPopoverMemberId === member.id" class="status-popover-box">
                      <div class="popover-arrow"></div>
                      <button 
                        v-for="st in ['幫眾', '學徒', '外援', '退幫']" 
                        :key="st"
                        :class="['popover-status-btn', getStatusClass(st), { active: member.status === st }]"
                        @click="quickSwitchStatus(member, st)"
                      >
                        {{ st }}
                      </button>
                    </div>
                  </div>
                </td>

                <td v-if="columns.godlyWeapon">{{ member.hasGodlyWeapon ? '有' : '—' }}</td>
                <td v-if="columns.rolePref">{{ member.rolePref || '未設置' }}</td>
                <td v-if="columns.notes">{{ member.notes || '—' }}</td>
                <td v-if="columns.contact">{{ member.contact || '—' }}</td>
                <td v-if="columns.importTime" class="text-gray-sm">{{ member.importTimeFormatted || '—' }}</td>
                <td>
                  <template v-if="canEditMember(member)">
                    <div class="action-btn-stacked">
                      <button class="btn-link" @click="openMemberModal(member)">編輯</button>
                      <button class="btn-link text-red" @click="deleteMember(member.id)">刪除</button>
                    </div>
                  </template>
                  <template v-else>
                    <span class="text-gray-hint">僅供查看</span>
                  </template>
                </td>
              </tr>
              <tr v-if="filteredMembers.length === 0">
                <td :colspan="11" class="empty-cell">
                  <!-- 幫會還沒有任何成員：提供導引入口 -->
                  <div v-if="isLoaded && currentGuildId && canEditCurrentGuild && getGuildMemberCount(currentGuildId) === 0" class="empty-guide">
                    <p>「{{ currentGuildName }}」還沒有成員。</p>
                    <button class="btn-primary" @click="openOnboarding"><i class="mdi mdi-account-multiple-plus-outline"></i> 開始加入成員</button>
                    <span>可從幫戰數據拉人、只輸入名字再拖拽分配職業，或用截圖／Excel 導入</span>
                  </div>
                  <template v-else>{{ accessibleGuildList.length === 0 ? '請先新增幫會或聯繫管理員指派幫會權限' : '暫無成員資料' }}</template>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </main>
    </div>

    <!-- 表格列設置彈窗 -->
    <div v-if="showColumnModal" class="modal-overlay" @click.self="showColumnModal = false">
      <div class="modal-card wide-card">
        <div class="modal-header">
          <h3>表格列設置</h3>
          <span class="close-btn" @click="showColumnModal = false">&times;</span>
        </div>
        <div class="modal-body">
          <div class="column-grid">
            <div v-for="col in columnList" :key="col.key" class="column-item">
              <label>
                <input type="checkbox" v-model="columns[col.key]" />
                {{ col.label }}
              </label>
            </div>
          </div>
        </div>
        <div class="modal-footer">
          <button class="btn-primary" @click="showColumnModal = false">確定</button>
        </div>
      </div>
    </div>

    <!-- 幫會設定彈窗 -->
    <div v-if="showGuildEditModal" class="modal-overlay" @click.self="showGuildEditModal = false">
      <div class="modal-card small-card">
        <div class="modal-header">
          <h3>幫會設定</h3>
          <span class="close-btn" @click="showGuildEditModal = false">&times;</span>
        </div>
        <div class="modal-body">
          <div class="form-row">
            <label>幫會名稱：</label>
            <input type="text" v-model="editingGuildName" />
          </div>
          <button v-if="isSuperAdmin" class="btn-danger full-width margin-t" @click="deleteGuild">刪除幫會與其成員</button>
        </div>
        <div class="modal-footer">
          <button class="btn-secondary" @click="showGuildEditModal = false">取消</button>
          <button class="btn-primary" @click="saveGuildName">儲存</button>
        </div>
      </div>
    </div>

    <!-- 新增 / 編輯成員彈窗 -->
    <div v-if="showMemberModal" class="modal-overlay" @click.self="showMemberModal = false">
      <div class="modal-card large-card">
        <div class="modal-header">
          <h3>{{ editingMemberId ? '編輯成員' : '新增成員' }}</h3>
          <span class="close-btn" @click="showMemberModal = false">&times;</span>
        </div>
        <div class="modal-body form-grid">
          <div class="form-section">
            <h4 class="section-title">基礎資訊</h4>
            
            <div class="form-row">
              <label><span class="req">*</span>角色名：</label>
              <input type="text" v-model="memberForm.name" placeholder="請輸入角色名" />
              <button class="btn-link margin-l" @click="showFormerNamesModal = true">
                曾用名 ({{ memberForm.formerNames.length }})
              </button>
            </div>

            <div class="form-row">
              <label><span class="req">*</span>流派列表：</label>
              <div class="school-selector">
                <button 
                  v-for="s in availableSchools" 
                  :key="s.name" 
                  :class="['school-btn-card', { active: memberForm.schools.includes(s.name) }]"
                  :style="{ '--badge-color': s.color, '--badge-bg': s.bg }"
                  @click="toggleSchoolSelection(s.name)"
                >
                  <img v-if="s.file" :src="getSchoolImg(s.file)" class="btn-img-icon" />
                  <span>{{ s.name }}</span>
                </button>
              </div>
            </div>

            <div class="form-row" v-if="memberForm.schools.length > 0">
              <label><span class="req">*</span>當前流派：</label>
              <select v-model="memberForm.currentSchool">
                <option v-for="s in memberForm.schools" :key="s" :value="s">{{ s }}</option>
              </select>
            </div>

            <div class="form-row">
              <label>神兵：</label>
              <input type="checkbox" v-model="memberForm.hasGodlyWeapon" />
            </div>

            <div class="form-row">
              <label>所屬幫會：</label>
              <select v-model="memberForm.guildId">
                <option v-for="g in memberFormGuilds" :key="g.id" :value="g.id">{{ g.name }}</option>
              </select>

              <label class="margin-l">幫眾狀態：</label>
              <select v-model="memberForm.status">
                <option value="幫眾">幫眾</option>
                <option value="學徒">學徒</option>
                <option value="外援">外援</option>
                <option value="退幫">退幫</option>
              </select>
            </div>

            <div class="form-row">
              <label>聯繫方式：</label>
              <input type="text" v-model="memberForm.contact" placeholder="DC名稱" />
            </div>

            <div class="form-row">
              <label>成員備註：</label>
              <input type="text" v-model="memberForm.notes" placeholder="請輸入備註" />
            </div>

            <div class="form-row">
              <label>一線牽：</label>
              <input type="text" v-model="memberForm.tether" placeholder="輸入對方角色名（選填）" />
            </div>

            <!-- 職能偏好：13 項個人職能 -->
            <div class="form-row align-start">
              <label>職能偏好：</label>
              <div class="custom-select-wrapper" @click.stop>
                <div class="custom-select-input" @click="showRoleDropdown = !showRoleDropdown">
                  <span :class="{ 'placeholder-text': !memberForm.rolePrefList || memberForm.rolePrefList.length === 0 }">
                    {{ displayRolePref }}
                  </span>
                  <i :class="['mdi', 'mdi-chevron-down', 'select-arrow', { rotate: showRoleDropdown }]"></i>
                </div>

                <div v-if="showRoleDropdown" class="custom-select-dropdown">
                  <div 
                    v-for="roleName in pickRoles(personalRoleOptions, memberForm.rolePrefList)" 
                    :key="roleName" 
                    :class="['dropdown-option-item', { selected: isRoleSelected(roleName) }]"
                    @click="toggleRolePref(roleName)"
                  >
                    <span>{{ roleName }}</span>
                    <i v-if="isRoleSelected(roleName)" class="mdi mdi-check check-icon"></i>
                  </div>
                  <div class="dropdown-hidden-toggle-row" style="padding: 6px 10px"><HiddenRolesToggle :options="personalRoleOptions" /></div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="modal-footer">
          <button class="btn-secondary" @click="showMemberModal = false">取消</button>
          <button class="btn-primary" @click="saveMember">提交</button>
        </div>
      </div>
    </div>

    <!-- 曾用名彈窗 -->
    <div v-if="showFormerNamesModal" class="modal-overlay" @click.self="showFormerNamesModal = false">
      <div class="modal-card small-card">
        <div class="modal-header">
          <h3>編輯曾用名</h3>
          <span class="close-btn" @click="showFormerNamesModal = false">&times;</span>
        </div>
        <div class="modal-body">
          <div v-for="(name, idx) in memberForm.formerNames" :key="idx" class="former-name-item margin-v">
            <input type="text" v-model="memberForm.formerNames[idx]" />
            <button class="btn-link text-red margin-l" @click="memberForm.formerNames.splice(idx, 1)">刪除</button>
          </div>
          <button class="btn-secondary full-width margin-t" @click="memberForm.formerNames.push('')">+ 新增歷史曾用名</button>
        </div>
        <div class="modal-footer">
          <button class="btn-primary" @click="showFormerNamesModal = false">確定</button>
        </div>
      </div>
    </div>

    <!-- 截圖 / EXCEL 導入彈窗 -->
    <div v-if="showImportModal" class="modal-overlay" @click.self="preventCloseDuringImport">
      <div class="modal-card medium-card">
        <div class="modal-header">
          <h3>成員資料導入 (截圖 / Excel)</h3>
          <span v-if="!isImporting && !isParsingImage" class="close-btn" @click="finishImportModal">&times;</span>
        </div>
        <div class="modal-body">
          <!-- 強制預設空白，且僅可選取具備編輯權限之幫會 -->
          <div class="form-row">
            <label>導入到幫會：</label>
            <select v-model="importTargetGuild" :disabled="isImporting || isImportComplete || isParsingImage">
              <option value="" disabled>-- 請選擇匯入幫會 --</option>
              <option v-for="g in editableGuildList" :key="g.id" :value="g.id">{{ g.name }}</option>
            </select>
          </div>

          <div v-if="!isImporting && !isImportComplete && !isParsingImage" class="upload-box" @click="triggerFileUpload">
            <i class="mdi mdi-cloud-upload-outline upload-icon"></i>
            <p>點擊上傳幫會成員列表截圖 (JPG / PNG) 或 Excel 檔案 (.xlsx / .xls)</p>
            <input type="file" ref="fileInput" @change="handleFileUpload" accept="image/*,.xlsx,.xls" hidden />
          </div>

          <!-- 識別結果預覽列表 -->
          <div v-if="ocrPreviewList.length > 0 && !isImporting && !isImportComplete && !isParsingImage" class="ocr-result-box">
            <h4>識別結果預覽 (共 {{ ocrPreviewList.length }} 人)：</h4>
            <ul class="preview-list">
              <li v-for="(item, idx) in ocrPreviewList" :key="idx">
                <span class="font-bold">{{ item.name }}</span>
                <span class="margin-l text-blue font-bold">主流派: {{ item.school }}</span>
                <span v-if="item.subSchool" class="margin-l text-blue">副流派: {{ item.subSchool }}</span>
                <span class="margin-l text-gray">身份: {{ item.status }}</span>
              </li>
            </ul>
          </div>

          <div v-if="isParsingImage" class="progress-container">
            <div class="progress-info">
              <span>正在智慧識別截圖內容，請稍候...</span>
            </div>
          </div>

          <div v-if="isImporting || isImportComplete" class="progress-container">
            <div class="progress-bar-bg">
              <div class="progress-bar-fill" :style="{ width: importProgress + '%' }"></div>
            </div>
            <div class="progress-info">
              <span>{{ importStatusText }}</span>
              <span>{{ importProgress }}%</span>
            </div>
            <div v-if="isImportComplete" class="success-summary">
              <i class="mdi mdi-check-circle margin-r-xs"></i> {{ importSummaryText }}
            </div>
          </div>
        </div>

        <div class="modal-footer space-between align-center">
          <a href="/成員上傳範本.xlsx" download="成員上傳範本.xlsx" class="btn-template-download">
            <i class="mdi mdi-file-excel-outline margin-r-xs"></i> 範本下載
          </a>

          <div class="right-modal-btns">
            <template v-if="!isImportComplete">
              <button class="btn-secondary" :disabled="isImporting || isParsingImage" @click="finishImportModal">取消</button>
              <button class="btn-primary margin-l" :disabled="isImporting || isParsingImage || ocrPreviewList.length === 0" @click="confirmImport">
                {{ isImporting ? '處理中...' : '開始導入' }}
              </button>
            </template>

            <template v-else>
              <button class="btn-primary btn-green" @click="finishImportModal">完成</button>
            </template>
          </div>
        </div>
      </div>
    </div>

    <!-- 批量操作彈窗 -->
    <div v-if="showBatchModal" class="modal-overlay" @click.self="preventCloseDuringBatch">
      <div class="modal-card medium-card">
        <div class="modal-header">
          <h3>批量操作</h3>
          <span v-if="!isBatchProcessing" class="close-btn" @click="finishBatchModal">&times;</span>
        </div>
        <div class="modal-body">
          <p class="sub-desc font-bold text-blue">已勾選 {{ selectedMemberIds.length }} 名成員</p>

          <template v-if="!isBatchProcessing && !isBatchComplete">
            <!-- 1. 批量編輯資訊區 -->
            <div class="batch-section-card margin-v">
              <h4 class="batch-section-title">批量編輯成員資訊</h4>

              <div class="form-row margin-t">
                <label>神兵：</label>
                <select v-model="batchGodlyWeapon">
                  <option value="no_change">不修改</option>
                  <option value="has">設為「有神兵」</option>
                  <option value="none">設為「無神兵」</option>
                </select>
              </div>

              <div class="form-row margin-t">
                <label>幫眾狀態：</label>
                <select v-model="batchStatus">
                  <option value="">不修改</option>
                  <option value="幫眾">幫眾</option>
                  <option value="學徒">學徒</option>
                  <option value="外援">外援</option>
                  <option value="退幫">退幫</option>
                </select>
              </div>

              <div class="form-row margin-t">
                <label>成員備註：</label>
                <input type="text" v-model="batchNotes" placeholder="留空則不修改，填寫將統一覆蓋" />
              </div>

              <button class="btn-primary full-width margin-t" @click="handleBatchUpdateAttributes">
                套用批量編輯資訊
              </button>
            </div>

            <hr class="divider-v" />

            <!-- 2. 移動到幫會 -->
            <div class="form-row margin-v">
              <label>移動到幫會：</label>
              <select v-model="batchTargetGuild">
                <option v-for="g in editableGuildList" :key="g.id" :value="g.id">{{ g.name }}</option>
              </select>
              <button class="btn-secondary margin-l" @click="handleBatchMove">套用移動</button>
            </div>

            <hr class="divider-v" />

            <!-- 3. 批量刪除 -->
            <button class="btn-danger full-width margin-t" @click="handleBatchDelete">批量刪除選中成員</button>
          </template>

          <div v-if="isBatchProcessing || isBatchComplete" class="progress-container">
            <div class="progress-bar-bg">
              <div class="progress-bar-fill" :style="{ width: batchProgress + '%' }"></div>
            </div>
            <div class="progress-info">
              <span>{{ batchStatusText }}</span>
              <span>{{ batchProgress }}%</span>
            </div>
            <div v-if="isBatchComplete" class="success-summary">
              <i class="mdi mdi-check-circle margin-r-xs"></i> {{ batchSummaryText }}
            </div>
          </div>
        </div>

        <div class="modal-footer" v-if="isBatchComplete">
          <button class="btn-primary btn-green full-width" @click="finishBatchModal">完成</button>
        </div>
      </div>
    </div>

    <!-- 新幫會導引／快速加入成員 -->
    <GuildOnboarding
      v-if="onboarding"
      :guild="onboarding.guild"
      :members="members"
      :guilds="allGuilds"
      @guild-created="onGuildCreated"
      @members-created="fetchCloudData"
      @open-import="openImportFromGuide"
      @close="onboarding = null"
    />

    <!-- 刪除確認 Modal -->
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
import HiddenRolesToggle from '../components/HiddenRolesToggle.vue'
import { pickRoles } from '../utils/hiddenRoles'
import { ref, computed, onMounted, watch } from 'vue'
import { supabase } from '../utils/supabase'
import { getWriteError } from '../utils/writeResult'
import Navbar from '../components/layout/Navbar.vue'
import { notify } from '../utils/notify'
import { isSuperAdmin as isSuperAdminProfile, canEditGuild as canEditGuildFor, viewableGuilds, editableGuilds } from '../utils/permissions'
import { uniqueList } from '../utils/uniqueList'
import { ROLES, loadOptions as loadPrepOptions } from '../utils/prepStore'
import { SCHOOLS, SCHOOL_NAMES, getSchoolImg } from '../constants/schools'
import GuildOnboarding from './members/GuildOnboarding.vue'

const username = ref('VIP')
const userProfile = ref(null)

const activePopoverMemberId = ref(null)
const activeStatusPopoverMemberId = ref(null)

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

const personalRoleOptions = ref([...ROLES.defaults.personal])

// 個人職能與本幫會的「職能管理」一致；讀不到時用預設，不會留著上一個幫會的選項
const fetchPrepRoles = async (guildId) => {
  const { error, options } = await loadPrepOptions(ROLES, guildId)
  if (guildId !== currentGuildId.value) return // 讀取期間又切換了幫會
  if (error) console.warn('載入戰備個人職能失敗，使用預設:', error)
  personalRoleOptions.value = options?.personal || [...ROLES.defaults.personal]
}

const showRoleDropdown = ref(false)

const toggleSchoolPopover = (memberId) => {
  activeStatusPopoverMemberId.value = null
  activePopoverMemberId.value = activePopoverMemberId.value === memberId ? null : memberId
}

const toggleStatusPopover = (memberId) => {
  activePopoverMemberId.value = null
  activeStatusPopoverMemberId.value = activeStatusPopoverMemberId.value === memberId ? null : memberId
}

const closePopover = () => {
  activePopoverMemberId.value = null
  activeStatusPopoverMemberId.value = null
  showRoleDropdown.value = false
}

const allGuilds = ref([])
const currentGuildId = ref(null)
const showGuildEditModal = ref(false)
const targetEditGuild = ref(null)
const editingGuildName = ref('')

const availableSchools = ref(SCHOOLS)

const members = ref([])
const searchQuery = ref('')
const selectedMemberIds = ref([])

// 流派快篩與欄位排序 State
const showSecondarySchool = ref(false)
const onlyGodlyWeapon = ref(false)
const activeSchoolFilter = ref('')
const sortField = ref('') // 'school' | 'status' | 'importTime' | ''
const sortOrder = ref('asc') // 'asc' | 'desc'

const toggleSchoolFilter = (schoolName) => {
  if (activeSchoolFilter.value === schoolName) {
    activeSchoolFilter.value = ''
  } else {
    activeSchoolFilter.value = schoolName
  }
}

const toggleSort = (field) => {
  if (sortField.value === field) {
    if (sortOrder.value === 'asc') sortOrder.value = 'desc'
    else { sortField.value = ''; sortOrder.value = 'asc'; }
  } else {
    sortField.value = field
    sortOrder.value = 'asc'
  }
}

const getSortIcon = (field) => {
  if (sortField.value !== field) return 'mdi-swap-vertical'
  return sortOrder.value === 'asc' ? 'mdi-arrow-up' : 'mdi-arrow-down'
}

const showColumnModal = ref(false)
const columnList = [
  { key: 'school', label: '流派' },
  { key: 'status', label: '幫眾狀態' },
  { key: 'godlyWeapon', label: '神兵' },
  { key: 'rolePref', label: '職能偏好' },
  { key: 'notes', label: '成員備註' },
  { key: 'contact', label: '聯繫方式' },
  { key: 'importTime', label: '匯入時間' }
]
const columns = ref({ school: true, status: true, godlyWeapon: true, rolePref: true, notes: true, contact: true, importTime: true })

const showMemberModal = ref(false)
const showFormerNamesModal = ref(false)
const editingMemberId = ref(null)

const memberForm = ref({
  name: '', formerNames: [], schools: ['鐵衣'], currentSchool: '鐵衣',
  hasGodlyWeapon: false, guildId: '', status: '幫眾', contact: '', notes: '', tether: '', rolePrefList: []
})

const showImportModal = ref(false)
const importTargetGuild = ref('') // 幫會 ID
const fileInput = ref(null)
const ocrPreviewList = ref([])
const isParsingImage = ref(false)

const isImporting = ref(false)
const importProgress = ref(0)
const importStatusText = ref('')
const isImportComplete = ref(false)
const importSummaryText = ref('')

const showBatchModal = ref(false)
const batchTargetGuild = ref('') // 幫會 ID
// 第一次讀完幫會清單後才決定要不要顯示「建立我的幫會」，避免讀取中閃一下
const isLoaded = ref(false)
const isBatchProcessing = ref(false)
const batchProgress = ref(0)
const batchStatusText = ref('')
const isBatchComplete = ref(false)
const batchSummaryText = ref('')

// 批量編輯成員屬性 State
const batchGodlyWeapon = ref('no_change')
const batchStatus = ref('')
const batchNotes = ref('')

// 可查看幫會清單 (兼容查看權限與編輯權限；總管理員依管理範圍)
const accessibleGuildList = computed(() => viewableGuilds(userProfile.value, allGuilds.value))

// 可編輯與匯入幫會清單 (僅限被指派編輯權限之幫會；總管理員依管理範圍)
const editableGuildList = computed(() => editableGuilds(userProfile.value, allGuilds.value))

// 成員表單的所屬幫會：只能選有編輯權的幫會（加上這位成員目前所在的幫會）
const memberFormGuilds = computed(() => {
  const current = editingMemberId.value ? members.value.find(m => m.id === editingMemberId.value)?.guildId : null
  return accessibleGuildList.value.filter(g => canEditGuild(g.id) || g.id === current)
})

const isSuperAdmin = computed(() => isSuperAdminProfile(userProfile.value))

// 指定幫會是否具備【編輯權限】
const canEditGuild = (guildId) => canEditGuildFor(userProfile.value, guildId)

// 當前幫會是否具備【編輯權限】
const canEditCurrentGuild = computed(() => canEditGuild(currentGuildId.value))

// 單一成員編輯權限（具備幫會編輯權 或 為個人親自新增之成員）
const canEditMember = (member) => {
  if (canEditCurrentGuild.value) return true
  if (member && member.created_by && userProfile.value && member.created_by === userProfile.value.id) {
    return true
  }
  return false
}

// 格式化日期時間工具函式
const formatDateTime = (dateStr) => {
  if (!dateStr) return '—'
  const d = new Date(dateStr)
  if (isNaN(d.getTime())) return '—'
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${y}-${m}-${day} ${hh}:${mm}`
}

const fetchCloudData = async () => {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) return // 未登入由路由守衛導向登入頁

  username.value = session.user.email.split('@')[0]

  const { data: profile, error: profileError } = await supabase.from('profiles').select('*').eq('id', session.user.id).maybeSingle()
  if (profile) userProfile.value = profile

  const { data: guildsData, error: guildsError } = await supabase.from('guilds').select('*').order('created_at', { ascending: true })
  if (profileError || guildsError) return notify('讀取幫會資料失敗，請重新整理頁面：' + (profileError || guildsError).message)
  if (guildsData) {
    allGuilds.value = guildsData
    
    if (accessibleGuildList.value.length > 0) {
      if (!currentGuildId.value || !accessibleGuildList.value.find(g => g.id === currentGuildId.value)) {
        currentGuildId.value = accessibleGuildList.value[0].id
      }
      if (!batchTargetGuild.value && editableGuildList.value.length > 0) batchTargetGuild.value = editableGuildList.value[0].id
    }
  }

  await fetchPrepRoles(currentGuildId.value)

  const { data: membersData, error: membersError } = await supabase.from('guild_members').select('*')
  if (membersError) return notify('讀取成員失敗，請重新整理頁面：' + membersError.message)
  if (membersData) {
    members.value = membersData.map(m => ({
      id: m.id,
      name: m.name,
      formerNames: m.former_names || [],
      schools: m.schools || [m.current_school],
      currentSchool: m.current_school,
      hasGodlyWeapon: m.has_godly_weapon || false,
      guildId: m.guild_id,
      guild: getGuildNameById(m.guild_id),
      status: m.status || '幫眾',
      contact: m.contact || '',
      notes: m.notes || '',
      tether: m.tether || '',
      rolePref: (m.role_preference && m.role_preference.length > 0) ? m.role_preference.join(', ') : '未設置',
      rolePrefList: m.role_preference || [],
      created_by: m.created_by || null,
      createdAt: m.created_at || '',
      importTimeFormatted: formatDateTime(m.created_at)
    }))
  }
  isLoaded.value = true
}

watch(currentGuildId, (newGId) => {
  if (newGId) fetchPrepRoles(newGId)
})

const getGuildNameById = (guildId) => {
  const found = allGuilds.value.find(g => g.id === guildId)
  return found ? found.name : ''
}

const currentGuildName = computed(() => {
  const g = accessibleGuildList.value.find(item => item.id === currentGuildId.value)
  return g ? g.name : ''
})

const filteredMembers = computed(() => {
  if (!currentGuildName.value) return []
  
  let list = members.value.filter(m => {
    const matchGuild = m.guildId === currentGuildId.value
    const matchSearch = !searchQuery.value || m.name.toLowerCase().includes(searchQuery.value.toLowerCase())
    
    // 流派快篩：開啟「顯示副職」時比對全流派（含副流派），未開啟時僅比對當前主流派
    let matchSchoolFilter = true
    if (activeSchoolFilter.value) {
      if (showSecondarySchool.value) {
        matchSchoolFilter = (m.schools && m.schools.includes(activeSchoolFilter.value)) || m.currentSchool === activeSchoolFilter.value
      } else {
        matchSchoolFilter = m.currentSchool === activeSchoolFilter.value
      }
    }
    
    const matchGodly = !onlyGodlyWeapon.value || !!m.hasGodlyWeapon

    return matchGuild && matchSearch && matchSchoolFilter && matchGodly
  })

  if (sortField.value === 'school') {
    list.sort((a, b) => {
      const res = (a.currentSchool || '').localeCompare(b.currentSchool || '', 'zh-TW')
      return sortOrder.value === 'asc' ? res : -res
    })
  } else if (sortField.value === 'status') {
    const statusOrder = { '幫眾': 1, '學徒': 2, '外援': 3, '退幫': 4 }
    list.sort((a, b) => {
      const orderA = statusOrder[a.status] || 99
      const orderB = statusOrder[b.status] || 99
      const res = orderA - orderB
      return sortOrder.value === 'asc' ? res : -res
    })
  } else if (sortField.value === 'importTime') {
    list.sort((a, b) => {
      const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0
      const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0
      const res = timeA - timeB
      return sortOrder.value === 'asc' ? res : -res
    })
  }

  return list
})

const getGuildMemberCount = (guildId) => members.value.filter(m => m.guildId === guildId).length

const getSchoolInfo = (schoolName) => {
  const found = availableSchools.value.find(s => s.name === schoolName)
  return found || { name: schoolName, file: '', color: '#64748b', bg: 'var(--c-surface-3)' }
}

const isAllSelected = computed(() => filteredMembers.value.length > 0 && selectedMemberIds.value.length === filteredMembers.value.length)

const toggleSelectAll = (e) => {
  if (e.target.checked) selectedMemberIds.value = filteredMembers.value.map(m => m.id)
  else selectedMemberIds.value = []
}

// 切換幫會、搜尋或篩選後，移除畫面上已看不到的勾選，避免批量操作動到隱藏的成員
watch(filteredMembers, (list) => {
  const visibleIds = new Set(list.map(m => m.id))
  if (selectedMemberIds.value.some(id => !visibleIds.has(id))) {
    selectedMemberIds.value = selectedMemberIds.value.filter(id => visibleIds.has(id))
  }
})

const getStatusClass = (status) => {
  if (status === '幫眾') return 'status-green'
  if (status === '學徒') return 'status-blue'
  if (status === '外援') return 'status-orange'
  return 'status-gray'
}

const quickSwitchSchool = async (member, schoolName) => {
  if (!canEditMember(member)) return
  const previous = member.currentSchool
  member.currentSchool = schoolName
  activePopoverMemberId.value = null
  const error = getWriteError(await supabase.from('guild_members').update({ current_school: schoolName }).eq('id', member.id).select('id'))
  if (error) {
    member.currentSchool = previous
    notify('切換流派失敗：' + error)
  }
}

const quickSwitchStatus = async (member, status) => {
  if (!canEditMember(member)) return
  const previous = member.status
  member.status = status
  activeStatusPopoverMemberId.value = null
  const error = getWriteError(await supabase.from('guild_members').update({ status: status }).eq('id', member.id).select('id'))
  if (error) {
    member.status = previous
    notify('切換狀態失敗：' + error)
  }
}

// 新幫會導引：{ guild: null } 從建立幫會開始；{ guild } 直接到加入成員
const onboarding = ref(null)

const openAddGuildModal = () => {
  onboarding.value = { guild: null }
}

const openOnboarding = () => {
  const g = accessibleGuildList.value.find(item => item.id === currentGuildId.value)
  if (g && canEditGuild(g.id)) onboarding.value = { guild: { id: g.id, name: g.name } }
}

// 導引中建立了幫會（資料庫函式已把幫會加入建立者的查看、編輯權限）：重新讀取並切到新幫會
const onGuildCreated = async (guild) => {
  await fetchCloudData()
  currentGuildId.value = guild.id
}

// 導引選了「截圖 / Excel 導入」：改開原本的導入彈窗，並預先選好幫會
const openImportFromGuide = (guildId) => {
  onboarding.value = null
  openImportModal()
  importTargetGuild.value = guildId
}

const openEditGuildModal = (guild) => {
  targetEditGuild.value = guild
  editingGuildName.value = guild.name
  showGuildEditModal.value = true
}

const saveGuildName = async () => {
  if (!targetEditGuild.value) return
  const name = editingGuildName.value.trim()
  if (!name) return notify('請輸入幫會名稱！', 'warning')
  const error = getWriteError(await supabase.from('guilds').update({ name }).eq('id', targetEditGuild.value.id).select('id'))
  if (error) return notify('修改幫會名稱失敗：' + error)
  await fetchCloudData()
  showGuildEditModal.value = false
}

const deleteGuild = () => {
  triggerConfirmModal('刪除幫會', `確定要刪除幫會【${targetEditGuild.value.name}】嗎？`, async () => {
    const error = getWriteError(await supabase.from('guilds').delete().eq('id', targetEditGuild.value.id).select('id'))
    if (error) return notify('刪除幫會失敗：' + error)
    await fetchCloudData()
    showGuildEditModal.value = false
  })
}

const toggleSchoolSelection = (schoolName) => {
  const idx = memberForm.value.schools.indexOf(schoolName)
  if (idx > -1) {
    if (memberForm.value.schools.length > 1) {
      memberForm.value.schools.splice(idx, 1)
      if (memberForm.value.currentSchool === schoolName) {
        memberForm.value.currentSchool = memberForm.value.schools[0]
      }
    }
  } else {
    if (memberForm.value.schools.length >= 2) {
      notify('最多只能選擇 2 個流派！')
      return
    }
    memberForm.value.schools.push(schoolName)
  }
}

const displayRolePref = computed(() => memberForm.value.rolePrefList?.length > 0 ? memberForm.value.rolePrefList.join(', ') : '未設置 (可多選)')
const isRoleSelected = (roleName) => memberForm.value.rolePrefList?.includes(roleName)

const toggleRolePref = (roleName) => {
  if (!memberForm.value.rolePrefList) memberForm.value.rolePrefList = []
  const idx = memberForm.value.rolePrefList.indexOf(roleName)
  if (idx > -1) memberForm.value.rolePrefList.splice(idx, 1)
  else memberForm.value.rolePrefList.push(roleName)
}

const openMemberModal = (member = null) => {
  showRoleDropdown.value = false
  if (member) {
    editingMemberId.value = member.id
    memberForm.value = JSON.parse(JSON.stringify(member))
  } else {
    editingMemberId.value = null
    memberForm.value = {
      name: '', formerNames: [], schools: ['鐵衣'], currentSchool: '鐵衣',
      hasGodlyWeapon: false, guildId: currentGuildId.value || accessibleGuildList.value[0]?.id || '',
      status: '幫眾', contact: '', notes: '', tether: '', rolePrefList: []
    }
  }
  showMemberModal.value = true
}

const saveMember = async () => {
  const cleanName = memberForm.value.name.trim()
  if (!cleanName) return notify('請輸入角色名！')
  if (memberForm.value.schools.length === 0) return notify('請至少選擇一個流派！')

  const isDuplicateInSameGuild = members.value.some(m => 
    m.guildId === memberForm.value.guildId && 
    m.name.trim().toLowerCase() === cleanName.toLowerCase() &&
    m.id !== editingMemberId.value
  )

  if (isDuplicateInSameGuild) {
    return notify(`幫會【${getGuildNameById(memberForm.value.guildId)}】中已存在角色名「${cleanName}」，請勿重複新增！`)
  }

  const targetGuildId = memberForm.value.guildId
  if (!targetGuildId) return notify('請選擇所屬幫會！')
  const cleanFormerNames = (memberForm.value.formerNames || []).map(n => n.trim()).filter(Boolean)

  const { data: { session } } = await supabase.auth.getSession()

  const payload = {
    guild_id: targetGuildId,
    name: cleanName,
    former_names: cleanFormerNames,
    schools: memberForm.value.schools,
    current_school: memberForm.value.currentSchool,
    has_godly_weapon: memberForm.value.hasGodlyWeapon,
    status: memberForm.value.status,
    contact: memberForm.value.contact.trim(),
    notes: memberForm.value.notes.trim(),
    tether: memberForm.value.tether.trim(),
    role_preference: memberForm.value.rolePrefList
  }

  let error
  if (editingMemberId.value) {
    error = getWriteError(await supabase.from('guild_members').update(payload).eq('id', editingMemberId.value).select('id'))
  } else {
    if (session) payload.created_by = session.user.id
    error = getWriteError(await supabase.from('guild_members').insert([payload]))
  }
  if (error) return notify('儲存成員失敗：' + error)

  await fetchCloudData()
  showMemberModal.value = false
}

const deleteMember = (id) => {
  const m = members.value.find(item => item.id === id)
  triggerConfirmModal('刪除成員', `確定要刪除成員【${m?.name || ''}】嗎？`, async () => {
    const error = getWriteError(await supabase.from('guild_members').delete().eq('id', id).select('id'))
    if (error) return notify('刪除成員失敗：' + error)
    await fetchCloudData()
  })
}

// 打開匯入彈窗：預設不填入任何幫會，強制使用者手動點選
const openImportModal = () => {
  isImporting.value = false
  isImportComplete.value = false
  isParsingImage.value = false
  importProgress.value = 0
  ocrPreviewList.value = []
  importTargetGuild.value = '' // 預設空白，強制點選選擇匯入幫會
  showImportModal.value = true
}

const preventCloseDuringImport = () => {
  if (!isImporting.value && !isParsingImage.value) finishImportModal()
}

const finishImportModal = () => {
  if (isImporting.value || isParsingImage.value) return
  showImportModal.value = false
  isImporting.value = false
  isImportComplete.value = false
  isParsingImage.value = false
  importProgress.value = 0
  ocrPreviewList.value = []
}

const triggerFileUpload = () => { fileInput.value.click() }

// Excel 解析套件（SheetJS 0.20.3，修正 0.18.5 的安全漏洞）；用到時才載入
const loadXLSXScript = () => import('xlsx')

const loadTesseractScript = () => {
  return new Promise((resolve) => {
    if (window.Tesseract) return resolve(window.Tesseract)
    const script = document.createElement('script')
    // 鎖定完整版本，避免 CDN 更新時行為突然改變
    script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js'
    script.onload = () => resolve(window.Tesseract)
    script.onerror = () => resolve(null)
    document.head.appendChild(script)
  })
}

const preprocessImageToCanvas = (file) => {
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.onload = (event) => {
      const img = new Image()
      img.onload = () => {
        const canvas = document.createElement('canvas')
        const ctx = canvas.getContext('2d')
        canvas.width = img.width * 2
        canvas.height = img.height * 2
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        resolve(canvas.toDataURL('image/png'))
      }
      img.onerror = () => resolve(null)
      img.src = event.target.result
    }
    reader.onerror = () => resolve(null)
    reader.readAsDataURL(file)
  })
}

const parseOcrTextToMembers = (rawText) => {
  const validSchools = SCHOOL_NAMES
  const globalSchool = validSchools.find(s => rawText.includes(s))

  const lines = rawText.split('\n').map(l => l.trim()).filter(Boolean)
  const results = []

  for (let line of lines) {
    if (line.includes('玩家名字') || line.includes('職位') || line.includes('等級') || line.includes('總戰力') || line.includes('入幫時間') || line.includes('上次在線')) continue

    const lineSchool = validSchools.find(s => line.includes(s)) || globalSchool
    if (!lineSchool) continue

    const status = line.includes('學徒') ? '學徒' : '幫眾'

    let cleanName = line
      .replace(lineSchool, '')
      .replace(/學徒|堂眾|瀾鋐堂眾|棉鋐堂眾|梨鋐堂眾|堂主|幫主|當家|長老|副幫主|團長|成員|在線|\d+/g, '')
      .replace(/[|\s\t:：,，._]/g, '')
      .trim()

    const origMatch = line.match(/[\u4e00-\u9fa5A-Za-z0-9丶.]+/g)
    if (origMatch && origMatch.length > 0) {
      const potentialName = origMatch.find(part => !validSchools.includes(part) && !/^\d+$/.test(part) && !part.includes('堂眾') && !part.includes('學徒') && !part.includes('在線'))
      if (potentialName) cleanName = potentialName
    }

    if (cleanName && cleanName.length >= 1) {
      results.push({
        name: cleanName,
        school: lineSchool,
        status: status,
        schools: [lineSchool]
      })
    }
  }

  return results
}

// 解析 Excel 檔主流派與副流派
const handleFileUpload = async (e) => {
  const file = e.target.files[0]
  if (!file) return

  ocrPreviewList.value = []

  if (file.name.endsWith('.xlsx') || file.name.endsWith('.xls')) {
    try {
      const XLSX = await loadXLSXScript()
      const data = await file.arrayBuffer()
      const workbook = XLSX.read(data, { type: 'array' })
      const worksheet = workbook.Sheets[workbook.SheetNames[0]]
      const jsonData = XLSX.utils.sheet_to_json(worksheet)

      const validSchools = SCHOOL_NAMES
      const parsedMembers = []

      jsonData.forEach(row => {
        const roleName = row['角色名'] || row['角色'] || row['A']
        const primarySchool = row['主流派'] || row['流派'] || row['B']
        const secondarySchool = row['副流派'] || row['C']
        const positionText = row['職位'] || row['幫眾狀態'] || row['身分'] || row['狀態'] || ''

        if (roleName && primarySchool) {
          const sName = String(primarySchool).trim()
          if (validSchools.includes(sName)) {
            const schoolsArr = [sName]
            let subSchoolName = ''

            if (secondarySchool) {
              const subName = String(secondarySchool).trim()
              if (validSchools.includes(subName) && subName !== sName) {
                schoolsArr.push(subName)
                subSchoolName = subName
              }
            }

            const status = ['學徒', '外援', '退幫'].find(s => String(positionText).includes(s)) || '幫眾'
            parsedMembers.push({
              name: String(roleName).trim(),
              school: sName,
              subSchool: subSchoolName,
              status: status,
              schools: schoolsArr
            })
          }
        }
      })

      if (parsedMembers.length === 0) {
        notify('Excel 中未找到包含有效流派名稱的成員資料！')
      } else {
        ocrPreviewList.value = parsedMembers
      }
    } catch (err) {
      notify('解析 Excel 失敗，請確認檔案格式！')
    }
  } else {
    isParsingImage.value = true
    try {
      const processedDataUrl = await preprocessImageToCanvas(file)
      const Tesseract = await loadTesseractScript()
      if (Tesseract) {
        const worker = await Tesseract.createWorker('chi_tra+eng')
        const ret = await worker.recognize(processedDataUrl || file)
        await worker.terminate()

        const parsed = parseOcrTextToMembers(ret.data.text || '')
        if (parsed.length > 0) {
          ocrPreviewList.value = parsed
        } else {
          notify('圖片中未識別到包含合法流派的成員，請上傳清晰的遊戲幫會成員列表截圖！')
        }
      } else {
        notify('網路連線或 OCR 模組載入失敗，請稍後重試或使用 Excel 上傳！')
      }
    } catch (err) {
      console.error('圖片 OCR 識別出錯:', err)
      notify('截圖識別失敗，請確保上傳清晰完整的遊戲成員列表截圖！')
    } finally {
      isParsingImage.value = false
    }
  }

  e.target.value = ''
}

const confirmImport = async () => {
  if (ocrPreviewList.value.length === 0 || isImporting.value) return

  if (!importTargetGuild.value) return notify('請選擇要匯入的幫會！')

  const targetGuildId = importTargetGuild.value
  const targetGuildName = getGuildNameById(targetGuildId)
  if (!targetGuildName) return notify('請選擇有效的所屬幫會！')

  const existingNamesInTargetGuild = new Set(
    members.value
      .filter(m => m.guildId === targetGuildId)
      .map(m => m.name.trim().toLowerCase())
  )

  const toImportList = []
  let skippedCount = 0

  ocrPreviewList.value.forEach(item => {
    const cleanName = item.name ? item.name.trim() : ''
    if (cleanName) {
      if (existingNamesInTargetGuild.has(cleanName.toLowerCase())) {
        skippedCount++
      } else {
        toImportList.push(item)
        existingNamesInTargetGuild.add(cleanName.toLowerCase())
      }
    }
  })

  if (toImportList.length === 0) {
    notify(`名單中的所有成員 (${skippedCount} 人) 已存在於【${targetGuildName}】中，無須重複導入！`)
    return
  }

  isImporting.value = true
  isImportComplete.value = false
  importProgress.value = 0
  importStatusText.value = `準備寫入【${targetGuildName}】(共 ${toImportList.length} 人)...`

  const total = toImportList.length
  const { data: { session } } = await supabase.auth.getSession()

  // 一次寫入全部成員：要嘛全部成功、要嘛全部失敗，不會只匯入一半
  importStatusText.value = `正在寫入 ${total} 人...`
  const importResult = await supabase.from('guild_members').insert(toImportList.map(item => ({
    guild_id: targetGuildId,
    name: item.name,
    schools: item.schools || [item.school],
    current_school: item.school,
    status: item.status || '幫眾',
    notes: '批次截圖/檔案導入',
    created_by: session ? session.user.id : null
  }))).select('id')
  const successCount = countAffected(importResult)
  importProgress.value = 100

  isImporting.value = false
  isImportComplete.value = true
  importSummaryText.value = `導入完成！成功新增 ${successCount} 人至【${targetGuildName}】${skippedCount > 0 ? ` (自動跳過幫會內重複 ${skippedCount} 人)` : ''}。${successCount < total ? ` 另有 ${total - successCount} 人失敗（可能沒有權限）。` : ''}`

  await fetchCloudData()
}

const openBatchModal = () => {
  isBatchProcessing.value = false
  isBatchComplete.value = false
  batchProgress.value = 0
  batchGodlyWeapon.value = 'no_change'
  batchStatus.value = ''
  batchNotes.value = ''
  showBatchModal.value = true
}

const preventCloseDuringBatch = () => {
  if (!isBatchProcessing.value) finishBatchModal()
}

const finishBatchModal = () => {
  if (isBatchProcessing.value) return
  showBatchModal.value = false
  isBatchProcessing.value = false
  isBatchComplete.value = false
  batchProgress.value = 0
}

// 一次送出的批量寫入：回傳實際影響的筆數（被權限擋下的資料列不會計入），失敗時提示原因
const countAffected = ({ data, error }) => {
  if (error) {
    notify('操作失敗：' + error.message)
    return 0
  }
  return data?.length || 0
}

const handleBatchUpdateAttributes = async () => {
  if (selectedMemberIds.value.length === 0 || isBatchProcessing.value) return

  if (batchGodlyWeapon.value === 'no_change' && !batchStatus.value && !batchNotes.value.trim()) {
    return notify('請至少選擇或填寫一項要批量修改的內容！')
  }

  isBatchProcessing.value = true
  isBatchComplete.value = false
  batchProgress.value = 0

  const payload = {}
  if (batchGodlyWeapon.value !== 'no_change') {
    payload.has_godly_weapon = batchGodlyWeapon.value === 'has'
  }
  if (batchStatus.value) {
    payload.status = batchStatus.value
  }
  if (batchNotes.value.trim()) {
    payload.notes = batchNotes.value.trim()
  }

  const total = selectedMemberIds.value.length
  batchStatusText.value = `正在更新 ${total} 名成員資訊...`
  const updatedCount = countAffected(await supabase.from('guild_members').update(payload).in('id', selectedMemberIds.value).select('id'))
  batchProgress.value = 100

  isBatchProcessing.value = false
  isBatchComplete.value = true
  batchSummaryText.value = `批量修改完成！成功更新 ${updatedCount} 名成員資訊。${updatedCount < total ? ` 另有 ${total - updatedCount} 人失敗（可能沒有權限）。` : ''}`

  selectedMemberIds.value = []
  await fetchCloudData()
}

const handleBatchMove = async () => {
  if (selectedMemberIds.value.length === 0 || isBatchProcessing.value) return
  const targetGuildId = batchTargetGuild.value
  if (!targetGuildId) return notify('請選擇要移動到的幫會！')

  isBatchProcessing.value = true
  isBatchComplete.value = false
  batchProgress.value = 0

  const total = selectedMemberIds.value.length
  batchStatusText.value = `正在移動 ${total} 名成員...`
  const moveCount = countAffected(await supabase.from('guild_members').update({ guild_id: targetGuildId }).in('id', selectedMemberIds.value).select('id'))
  batchProgress.value = 100

  isBatchProcessing.value = false
  isBatchComplete.value = true
  batchSummaryText.value = `批量移動完成！成功轉移 ${moveCount} 名成員至【${getGuildNameById(targetGuildId)}】。${moveCount < total ? ` 另有 ${total - moveCount} 人失敗（可能沒有權限）。` : ''}`

  selectedMemberIds.value = []
  await fetchCloudData()
}

const handleBatchDelete = () => {
  if (selectedMemberIds.value.length === 0 || isBatchProcessing.value) return

  triggerConfirmModal('批量刪除成員', `確定要刪除選中的 ${selectedMemberIds.value.length} 名成員嗎？`, async () => {
    isBatchProcessing.value = true
    isBatchComplete.value = false
    batchProgress.value = 0

    const total = selectedMemberIds.value.length
    batchStatusText.value = `正在刪除 ${total} 名成員...`
    const deleteCount = countAffected(await supabase.from('guild_members').delete().in('id', selectedMemberIds.value).select('id'))
    batchProgress.value = 100

    isBatchProcessing.value = false
    isBatchComplete.value = true
    batchSummaryText.value = `批量刪除完成！成功刪除 ${deleteCount} 名成員。${deleteCount < total ? ` 另有 ${total - deleteCount} 人失敗（可能沒有權限）。` : ''}`

    selectedMemberIds.value = []
    await fetchCloudData()
  })
}

onMounted(fetchCloudData)
</script>

<style scoped>
.members-layout { min-height: 100vh; display: flex; flex-direction: column; font-family: var(--font-sans); background-color: var(--c-page); color: var(--c-text); }
.members-main { flex: 1; display: flex; max-width: 1400px; width: 100%; margin: 20px auto; padding: 0 20px; box-sizing: border-box; gap: 20px; }

.guild-sidebar { width: 220px; background: var(--c-surface); border-radius: 8px; padding: 15px; box-shadow: 0 2px 8px rgba(0,0,0,0.04); }
.sidebar-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 15px; }
.sidebar-header h3 { margin: 0; font-size: 15px; color: var(--c-text); }
.btn-add-guild { background: none; border: none; color: #3b82f6; cursor: pointer; font-size: 12px; font-weight: bold; }
.btn-add-guild:disabled { opacity: 0.5; cursor: wait; }
.guild-list { list-style: none; padding: 0; margin: 0; }
.guild-item { padding: 10px 12px; border-radius: 6px; cursor: pointer; font-size: 13px; display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px; transition: background 0.2s; }
.guild-item.active, .guild-item:hover { background: var(--c-primary-soft); color: var(--c-primary-text); font-weight: bold; }
.guild-info { display: flex; justify-content: space-between; width: 100%; align-items: center; }
.guild-count { font-size: 11px; opacity: 0.6; }
.guild-actions { display: none; }
.guild-item:hover .guild-actions { display: block; }
.btn-icon-sm { background: none; border: none; color: var(--c-muted); cursor: pointer; font-size: 14px; padding: 2px; }
.no-guild-hint { font-size: 12px; color: var(--c-faint); line-height: 1.5; padding: 10px 0; }

.content-area { flex: 1; background: var(--c-surface); border-radius: 8px; padding: 20px; box-shadow: 0 2px 8px rgba(0,0,0,0.04); }
.toolbar { display: flex; justify-content: space-between; margin-bottom: 12px; align-items: center; }
.left-actions { display: flex; gap: 10px; align-items: center; }
.search-input { padding: 6px 12px; border: 1px solid var(--c-border-strong); border-radius: 6px; font-size: 13px; outline: none; }
.btn-primary { background: #3b82f6; color: white; border: none; padding: 6px 14px; border-radius: 6px; font-size: 13px; cursor: pointer; font-weight: 500; }
.btn-primary:disabled { opacity: 0.5; cursor: not-allowed; }
.btn-primary.btn-green { background: #10b981; }
.btn-primary.btn-green:hover { background: #059669; }
.btn-primary.btn-red { background: #ef4444; }
.btn-primary.btn-red:hover { background: #dc2626; }
.btn-secondary { background: var(--c-surface-3); color: var(--c-text-2); border: 1px solid var(--c-border-strong); padding: 6px 14px; border-radius: 6px; font-size: 13px; cursor: pointer; }
.btn-secondary:disabled { opacity: 0.5; cursor: not-allowed; }
.btn-danger { background: #ef4444; color: white; border: none; padding: 8px 14px; border-radius: 6px; font-size: 13px; cursor: pointer; }
.btn-icon { background: var(--c-surface-2); border: 1px solid var(--c-border-strong); border-radius: 6px; padding: 6px 10px; cursor: pointer; font-size: 16px; color: var(--c-text-3); }

/* 顯示副職開關樣式 */
.inline-switch-group { display: flex; align-items: center; gap: 6px; }
.switch-label-text { font-size: 12px; color: var(--c-text-3); font-weight: bold; }
.switch-sm { position: relative; display: inline-block; width: 30px; height: 16px; }
.switch-sm input { opacity: 0; width: 0; height: 0; }
.slider-sm { position: absolute; cursor: pointer; top: 0; left: 0; right: 0; bottom: 0; background-color: var(--c-border-strong); transition: .3s; border-radius: 16px; }
.slider-sm:before { position: absolute; content: ""; height: 12px; width: 12px; left: 2px; bottom: 2px; background-color: var(--c-surface); transition: .3s; border-radius: 50%; }
input:checked + .slider-sm { background-color: #3b82f6; }
input:checked + .slider-sm:before { transform: translateX(14px); }

/* 流派快篩列樣式 */
.school-filter-bar { display: flex; align-items: center; gap: 8px; background: var(--c-surface-2); padding: 8px 12px; border-radius: 6px; border: 1px solid var(--c-border); }
.filter-label { font-size: 12px; font-weight: bold; color: var(--c-text-3); white-space: nowrap; }
.filter-badges-container { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.school-filter-pill { border: 1px solid var(--c-border-strong); background: var(--c-surface); padding: 3px 10px; border-radius: 16px; font-size: 12px; cursor: pointer; display: flex; align-items: center; gap: 4px; color: var(--c-text-3); transition: all 0.2s; }
.school-filter-pill.active { border-color: var(--badge-color); background: var(--badge-bg); color: var(--badge-color); font-weight: bold; }
.filter-pill-img { width: 16px; height: 16px; object-fit: contain; }
.btn-link-reset { background: none; border: none; color: #ef4444; font-size: 11px; cursor: pointer; font-weight: bold; margin-left: 6px; }

/* 排序表頭樣式 */
.sortable-th { cursor: pointer; user-select: none; }
.sortable-th:hover { background: var(--c-primary-soft) !important; color: var(--c-primary-text); }
.sort-icon { font-size: 14px; color: var(--c-faint-2); margin-left: 2px; }
.sort-icon.active { color: var(--c-primary-text); font-weight: bold; }

.table-container { overflow-x: auto; }
.data-table { width: 100%; border-collapse: collapse; font-size: 13px; text-align: left; }
.data-table th, .data-table td { padding: 10px 12px; border-bottom: 1px solid var(--c-border-soft); position: relative; }
.data-table th { background: var(--c-surface-2); color: var(--c-muted); font-weight: 600; }

.school-popover-wrapper, .status-popover-wrapper { position: relative; display: inline-block; }
.school-cell.clickable { cursor: pointer; display: flex; align-items: center; gap: 6px; padding: 4px; border-radius: 6px; transition: background 0.2s; }
.school-cell.clickable:hover { background: var(--c-surface-3); }
.school-img-badge { width: 24px; height: 24px; object-fit: contain; }
.school-text-badge { background: #e0f2fe; color: #0284c7; padding: 2px 6px; border-radius: 4px; font-size: 11px; }

.status-badge { padding: 2px 8px; border-radius: 12px; font-size: 11px; display: inline-block; }
.status-badge.clickable { cursor: pointer; }
.status-green { background: var(--c-success-soft); color: var(--c-success-text); }
.status-blue { background: var(--c-primary-soft); color: var(--c-primary-text); }
.status-gray { background: var(--c-surface-3); color: var(--c-muted); }
.status-orange { background: var(--c-warn-soft, rgba(245,158,11,0.15)); color: var(--c-warn-text, #b45309); }

.school-popover-box, .status-popover-box { position: absolute; bottom: 115%; left: 50%; transform: translateX(-50%); background: var(--c-surface); border-radius: 12px; padding: 8px 12px; box-shadow: 0 4px 20px rgba(0,0,0,0.15); display: flex; gap: 8px; z-index: 100; white-space: nowrap; }
.popover-arrow { position: absolute; bottom: -4px; left: 50%; transform: translateX(-50%) rotate(45deg); width: 8px; height: 8px; background: var(--c-surface); }
.popover-school-btn { border: 1px solid var(--c-border-strong); background: var(--c-surface); padding: 4px 12px; border-radius: 20px; font-size: 12px; cursor: pointer; display: flex; align-items: center; gap: 6px; color: var(--c-text-3); }
.popover-school-btn.active { border-color: #3b82f6; background: var(--c-primary-soft); color: var(--c-primary-text); font-weight: bold; }
.popover-btn-img { width: 16px; height: 16px; object-fit: contain; }

.popover-status-btn { border: 1px solid transparent; padding: 4px 12px; border-radius: 12px; font-size: 11px; cursor: pointer; }
.popover-status-btn.active { box-shadow: 0 0 0 2px #3b82f6; font-weight: bold; }

.btn-link { background: none; border: none; color: #3b82f6; cursor: pointer; font-size: 12px; padding: 0; }
.text-red { color: #ef4444; }
.text-blue { color: var(--c-primary-text); }
.text-gray-hint { color: var(--c-faint); font-size: 12px; }
.text-gray-sm { color: var(--c-muted); font-size: 12px; white-space: nowrap; }
.action-btn-stacked { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; }
.empty-cell { text-align: center; color: var(--c-faint); padding: 30px; }
.empty-guide { display: flex; flex-direction: column; align-items: center; gap: 8px; color: var(--c-text-3); }
.empty-guide p { margin: 0; font-size: 14px; font-weight: bold; color: var(--c-text-2); }
.empty-guide span { font-size: 12px; color: var(--c-faint); }
.welcome-card { max-width: 560px; margin: 60px auto; background: var(--c-surface); border-radius: 14px; padding: 32px 28px; text-align: center; box-shadow: 0 1px 3px rgba(0,0,0,0.05); display: flex; flex-direction: column; align-items: center; gap: 10px; }
.welcome-card h2 { margin: 0; font-size: 20px; color: var(--c-text); }
.welcome-card p { margin: 0; font-size: 13px; color: var(--c-text-3); line-height: 1.7; }
.welcome-icon { font-size: 44px; color: #3b82f6; }
.btn-join { display: inline-flex; align-items: center; gap: 6px; min-height: 40px; text-decoration: none; }
.no-guild-hint a { color: var(--c-primary-text); font-weight: bold; }
.welcome-sub { font-size: 12px !important; color: var(--c-faint) !important; }
.btn-primary.btn-large { padding: 10px 22px; font-size: 14px; margin: 6px 0; }

/* 批量彈窗卡片樣式 */
.batch-section-card { background: var(--c-surface-2); border: 1px solid var(--c-border); border-radius: 8px; padding: 14px; }
.batch-section-title { font-size: 13px; font-weight: bold; color: var(--c-text); margin: 0 0 10px 0; border-left: 3px solid #3b82f6; padding-left: 8px; }
.divider-v { border: none; border-top: 1px dashed var(--c-border-strong); margin: 14px 0; }

.modal-overlay { position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; background: rgba(0,0,0,0.3); display: flex; justify-content: center; align-items: center; z-index: 100; }
.modal-card { background: var(--c-surface); border-radius: 12px; padding: 20px; color: var(--c-text); max-height: 85vh; overflow-y: auto; }
.small-card { width: 380px; }
.medium-card { width: 520px; }
.large-card { width: 680px; }
.wide-card { width: 720px; }
.modal-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 15px; }
.close-btn { cursor: pointer; font-size: 20px; color: var(--c-faint); }

.section-title { font-weight: bold; font-size: 14px; border-left: 3px solid #3b82f6; padding-left: 8px; margin-bottom: 15px; color: var(--c-text); }
.form-row { display: flex; align-items: center; margin-bottom: 12px; font-size: 13px; }
.form-row.align-start { align-items: flex-start; }
.form-row label { width: 100px; font-weight: bold; color: var(--c-text-2); }
.form-row input[type="text"], .form-row select { flex: 1; padding: 6px 10px; border: 1px solid var(--c-border-strong); border-radius: 6px; font-size: 13px; outline: none; }
.req { color: #ef4444; }

.school-selector { display: flex; flex-wrap: wrap; gap: 8px; flex: 1; align-items: center; }
.school-btn-card { border: 1px solid var(--c-border-strong); background: var(--c-surface); padding: 4px 12px; border-radius: 20px; font-size: 12px; cursor: pointer; display: flex; align-items: center; gap: 6px; transition: all 0.2s; }
.school-btn-card.active { border-color: var(--badge-color); background: var(--badge-bg); color: var(--badge-color); font-weight: bold; }
.btn-img-icon { width: 18px; height: 18px; object-fit: contain; }

.custom-select-wrapper { position: relative; flex: 1; }
.custom-select-input { display: flex; align-items: center; justify-content: space-between; padding: 6px 10px; border: 1px solid var(--c-border-strong); border-radius: 6px; background: var(--c-surface); cursor: pointer; font-size: 13px; min-height: 20px; }
.placeholder-text { color: var(--c-faint); }
.select-arrow { font-size: 16px; color: var(--c-faint); transition: transform 0.2s; }
.select-arrow.rotate { transform: rotate(180deg); }
.custom-select-dropdown { position: absolute; top: 100%; left: 0; width: 100%; margin-top: 4px; background: var(--c-surface); border: 1px solid var(--c-border-strong); border-radius: 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.1); max-height: 200px; overflow-y: auto; z-index: 120; padding: 4px 0; }
.dropdown-option-item { display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; font-size: 13px; cursor: pointer; color: var(--c-text-2); }
.dropdown-option-item:hover { background: var(--c-surface-3); }
.dropdown-option-item.selected { color: var(--c-primary-text); font-weight: bold; background: var(--c-primary-soft); }
.check-icon { font-size: 16px; color: var(--c-primary-text); }

.modal-footer.space-between { display: flex; justify-content: space-between; align-items: center; margin-top: 20px; }
.btn-template-download { display: inline-flex; align-items: center; color: var(--c-primary-text); background: var(--c-primary-soft); border: 1px solid var(--c-primary-border); padding: 6px 12px; border-radius: 6px; font-size: 12px; font-weight: bold; text-decoration: none; }
.margin-r-xs { margin-right: 4px; }
.right-modal-btns { display: flex; align-items: center; }

.upload-box { border: 2px dashed var(--c-border-strong); border-radius: 8px; padding: 30px; text-align: center; cursor: pointer; background: var(--c-surface-2); margin-top: 10px; }
.upload-icon { font-size: 32px; color: var(--c-faint); }
.ocr-result-box { margin-top: 15px; background: var(--c-surface-3); padding: 12px; border-radius: 6px; font-size: 12px; }
.preview-list { max-height: 120px; overflow-y: auto; padding-left: 20px; margin: 6px 0 0 0; }

.progress-container { margin-top: 15px; background: var(--c-surface-2); border-radius: 8px; padding: 12px; border: 1px solid var(--c-border); }
.progress-bar-bg { background: var(--c-surface-4); border-radius: 6px; height: 12px; overflow: hidden; margin-bottom: 8px; }
.progress-bar-fill { background: #3b82f6; height: 100%; transition: width 0.2s ease; }
.progress-info { font-size: 12px; color: var(--c-text-3); display: flex; justify-content: space-between; font-weight: bold; }
.success-summary { background: var(--c-success-soft); border: 1px solid var(--c-success-border); color: var(--c-success-text); padding: 10px 12px; border-radius: 6px; font-size: 13px; margin-top: 12px; font-weight: bold; display: flex; align-items: center; }

.confirm-modal-card { width: 380px; text-align: center; padding: 24px; }
.confirm-modal-body { display: flex; flex-direction: column; align-items: center; gap: 12px; }
.warning-icon-wrapper { width: 48px; height: 48px; border-radius: 50%; background: var(--c-warn-soft); display: flex; align-items: center; justify-content: center; }
.warning-icon { font-size: 28px; color: var(--c-warn-text); }
.confirm-title { margin: 0; font-size: 16px; color: var(--c-text); }
.confirm-msg { margin: 0; font-size: 13px; color: var(--c-muted); line-height: 1.5; }
.confirm-modal-footer { display: flex; justify-content: center; gap: 12px; margin-top: 20px; }

.modal-footer { display: flex; justify-content: flex-end; gap: 10px; margin-top: 20px; }
.margin-l { margin-left: 10px; }
.margin-t { margin-top: 10px; }
.margin-b { margin-bottom: 15px; }
.margin-v { margin: 10px 0; }
.full-width { width: 100%; }
.font-bold { font-weight: bold; }
.text-gray { color: var(--c-muted); }

.content-area { min-width: 0; }
/* 手機／窄螢幕：幫會清單移到上方、可左右滑動；表格改為左右捲動，不再把字擠成直排 */
@media (max-width: 760px) {
  .members-main { flex-direction: column; margin: 12px auto; padding: 0 10px; gap: 12px; }
  .guild-sidebar { width: auto; padding: 10px 12px; }
  .sidebar-header { margin-bottom: 8px; }
  .guild-list { display: flex; gap: 6px; overflow-x: auto; padding-bottom: 4px; }
  .guild-item { flex-shrink: 0; margin-bottom: 0; white-space: nowrap; border: 1px solid var(--c-border); }
  .guild-info { gap: 8px; }
  .content-area { padding: 12px; }
  .toolbar { flex-wrap: wrap; gap: 8px; }
  .left-actions { flex-wrap: wrap; }
  .search-input { flex: 1; min-width: 140px; }
  .school-filter-bar { align-items: flex-start; }
  .data-table th, .data-table td { white-space: nowrap; }
}
</style>