<template>
  <div class="stats-page">
    <div class="stats-header">
      <div class="header-left">
        <button class="btn-back" @click="emit('back')">&lt; 返回聯賽列表</button>
        <div>
          <h2 class="page-title">{{ leagueItem.title }} · 戰績數據</h2>
          <div class="sub-text">{{ leagueItem.guild }} · {{ leagueItem.type }} · {{ leagueItem.startTime }}</div>
        </div>
      </div>
    </div>

    <!-- 場次切換 -->
    <div class="match-tabs">
      <button
        v-for="(opp, idx) in opponents"
        :key="'tab_' + idx"
        :class="['match-tab', { active: activeIndex === idx }]"
        @click="activeIndex = idx"
      >
        第{{ idx + 1 }}場 · {{ opp || '未填選' }}
        <span v-if="statsByIndex[idx]" class="tab-dot" title="已上傳戰績"></span>
      </button>
    </div>

    <div v-if="isLoading" class="empty-card">讀取中...</div>

    <!-- 尚未上傳 -->
    <div v-else-if="!current" class="empty-card">
      <i class="mdi mdi-file-chart-outline empty-icon"></i>
      <p>第{{ activeIndex + 1 }}場還沒有戰績數據。</p>
      <template v-if="canEdit">
        <p class="hint">比賽結束後在遊戲內下載戰績 CSV（存在電腦的 <code>AppData\LocalLow\netease\逆水寒</code> 資料夾），再上傳到這裡。</p>
        <button class="btn-primary" @click="pickFile">上傳戰績 CSV</button>
      </template>
      <p v-else class="hint">需要該幫會的編輯權限才能上傳。</p>
    </div>

    <template v-else>
      <div v-if="looksMisparsed(current)" class="reparse-box">
        <i class="mdi mdi-alert-outline"></i>
        <span>這場的擊敗、復活、資源都是 0，應該是遊戲 12 月改版後的新格式，在網站修正前上傳的。{{ canEdit ? '請重新上傳同一份 CSV，就會讀到正確數據（分組與成員對應會保留）。' : '請有編輯權限的人重新上傳同一份 CSV。' }}</span>
        <button v-if="canEdit" class="btn-tool" @click="pickFile"><i class="mdi mdi-upload"></i> 重新上傳</button>
      </div>
      <div v-if="current.share_id" class="share-box">
        <i class="mdi mdi-link-variant"></i>
        <span class="share-label">分享連結</span>
        <input class="share-input" :value="shareUrl(current.share_id)" readonly @focus="$event.target.select()" />
        <button class="btn-tool" @click="copyShare"><i class="mdi mdi-content-copy"></i> 複製</button>
        <template v-if="canEdit">
          <button class="btn-tool" :disabled="isSharing" title="結果或數據有更新時，重新產生連結" @click="createShare"><i class="mdi mdi-refresh"></i> 重新產生</button>
          <button class="btn-text danger" :disabled="isSharing" @click="removeShare">取消分享</button>
        </template>
        <span class="share-hint">任何人打開連結都能看這場戰績（不用登入）；只包含 CSV 的數據，不含成員對應與出勤。</span>
      </div>

      <MatchReport
        :key="activeIndex"
        :record="current"
        :result="myResult"
        :subtitle="leagueItem.title + ' · 第' + (activeIndex + 1) + '場'"
        :fallback-time="leagueItem.startTime"
        :file-label="leagueItem.title + '_第' + (activeIndex + 1) + '場'"
        :team-of="teamOfPlayer"
        :tag-of="memberTagOf"
        :extra-views="[
          { key: 'teams', label: '團隊對比', icon: 'mdi-account-multiple-outline' },
          { key: 'attendance', label: '出勤對照', icon: 'mdi-clipboard-check-outline', badge: attendanceAlerts }
        ]"
      >
        <template v-if="canEdit" #actions>
          <button v-if="!current.share_id" class="btn-tool share" :disabled="isSharing" @click="createShare"><i class="mdi mdi-share-variant"></i> {{ isSharing ? '產生中...' : '分享' }}</button>
          <button class="btn-tool" @click="pickFile"><i class="mdi mdi-upload"></i> 重新上傳</button>
          <button class="btn-tool danger" @click="deleteStats"><i class="mdi mdi-delete-outline"></i> 刪除數據</button>
        </template>

        <template #extra="{ view }">
          <!-- 團隊對比：依排表的團／小隊，或自訂分組 -->
          <div v-if="view === 'teams'" class="card">
            <TeamCompare
              v-model:source="groupSource"
              :players="current.my_players"
              :opp-players="current.opp_players"
              :opp-name="current.opp_name"
              :roster-groups="rosterGroups.teams.length ? rosterGroups : null"
              :custom-groups="current.custom_groups || []"
              :can-save="canEdit"
              :save-groups="saveCustomGroups"
              save-hint="分組會保存在這一場的數據，同幫會的人都看得到；不會改動排表。"
              :copy-sources="groupCopySources"
            />
          </div>

          <!-- 出勤對照（只看我方） -->
          <div v-else class="card">
            <h3 class="card-title">出勤對照（{{ current.my_name }}）</h3>
            <p v-if="!attendance.hasRoster" class="hint left">這場聯賽還沒有排表，只能比對成員；排好表後就會顯示誰沒上場、誰沒排卻上場。</p>

            <div class="att-summary">
              <span v-if="attendance.hasRoster" class="att-chip">排表上場 {{ attendance.seatedPlayed.length + attendance.seatedMissing.length }} 人，有出賽 {{ attendance.seatedPlayed.length }} 人</span>
              <span v-if="attendance.hasRoster" :class="['att-chip', { warn: attendance.seatedMissing.length }]">排了沒上場 {{ attendance.seatedMissing.length }}</span>
              <span v-if="attendance.hasRoster" class="att-chip">候補上場 {{ attendance.subsPlayed.length }}</span>
              <span :class="['att-chip', { warn: attendance.hasRoster && attendance.unplanned.length }]">{{ attendance.hasRoster ? '沒排卻上場' : '已對應成員' }} {{ attendance.hasRoster ? attendance.unplanned.length : linkedCount }}</span>
              <span v-if="attendance.hasRoster" :class="['att-chip', { warn: attendance.absentPlayed.length }]">登記不出席卻上場 {{ attendance.absentPlayed.length }}</span>
              <span v-if="attendance.hasRoster" class="att-chip">不出席（確實沒上） {{ attendance.absentConfirmed }}</span>
              <span :class="['att-chip', { warn: attendance.unlinked.length }]">未對應成員 {{ attendance.unlinked.length }}</span>
            </div>

            <div class="att-groups">
              <div v-if="attendance.seatedMissing.length" class="att-group">
                <div class="att-group-title warn">排了沒上場</div>
                <span v-for="p in attendance.seatedMissing" :key="'miss_' + p.memberId" class="att-name">{{ p.name }}<small v-if="p.place">{{ p.place }}</small></span>
              </div>
              <div v-if="attendance.absentPlayed.length" class="att-group">
                <div class="att-group-title warn">登記不出席卻上場</div>
                <span v-for="p in attendance.absentPlayed" :key="'abs_' + p.memberId" class="att-name">{{ p.name }}<small v-if="p.csvName !== p.name">遊戲內：{{ p.csvName }}</small></span>
              </div>
              <div v-if="attendance.hasRoster && attendance.unplanned.length" class="att-group">
                <div class="att-group-title warn">沒排卻上場</div>
                <span v-for="p in attendance.unplanned" :key="'unp_' + p.memberId" class="att-name">
                  {{ p.name }}<small v-if="p.otherGuild">{{ guildName(p.otherGuild) }}</small><small v-if="p.csvName !== p.name">遊戲內：{{ p.csvName }}</small>
                </span>
              </div>
              <div v-if="attendance.subsPlayed.length" class="att-group">
                <div class="att-group-title">候補上場</div>
                <span v-for="p in attendance.subsPlayed" :key="'sub_' + p.memberId" class="att-name">{{ p.name }}</span>
              </div>
            </div>

            <!-- 對應不到成員的玩家 -->
            <div v-if="attendance.unlinked.length || manualLinkRows.length || pastLinkRows.length" class="link-box">
              <div class="link-head">
                <div class="att-group-title">成員對應</div>
                <label v-if="canEdit" class="link-mode">
                  指定成員後：
                  <select v-model="linkMode" class="link-mode-select">
                    <option value="rename">改用遊戲名稱（原名改為曾用名）</option>
                    <option value="former">加入曾用名（保留原名）</option>
                    <option value="none">只對應這一場</option>
                  </select>
                </label>
              </div>
              <p v-if="attendance.unlinked.length && !canEdit" class="hint left">以下玩家對應不到成員，需要編輯權限才能手動指定。</p>

              <!-- 勾選多位未對應玩家，一次新增為成員或標記為外援 -->
              <div v-if="canEdit && attendance.unlinked.length" class="bulk-bar">
                <label class="bulk-all">
                  <input type="checkbox" :checked="allSelected" :indeterminate.prop="selectedUnlinked.length > 0 && !allSelected" :disabled="isLinking" @change="toggleSelectAll" />
                  全選未對應（{{ attendance.unlinked.length }}）
                </label>
                <span class="bulk-count">已選 {{ selectedUnlinked.length }} 人<small>（按住 Shift 可連續勾選）</small></span>
                <div class="bulk-actions">
                  <button class="btn-tool" :disabled="!selectedUnlinked.length || isLinking" @click="createSelectedMembers"><i class="mdi mdi-account-plus-outline"></i> 新增為{{ guildName(leagueItem.guild_id) }}成員</button>
                  <button class="btn-tool" :disabled="!selectedUnlinked.length || isLinking" @click="markSelectedExternal"><i class="mdi mdi-account-arrow-right-outline"></i> 標記為外援</button>
                </div>
              </div>

              <div v-for="(p, idx) in attendance.unlinked" :key="'ul_' + p.name" :class="['link-row', { picked: canEdit && selectedNames.includes(p.name) }]">
                <label v-if="canEdit" class="link-csv link-pick">
                  <input type="checkbox" :checked="selectedNames.includes(p.name)" :disabled="isLinking" @click="onPick(idx, $event)" />
                  <span>{{ p.name }} <small>{{ p.job }}</small></span>
                </label>
                <span v-else class="link-csv">{{ p.name }} <small>{{ p.job }}</small></span>
                <span v-if="p.how !== 'ambiguous' && otherGuildsByName[p.name]" class="link-reason elsewhere" title="本幫找不到，但其他幫會有同名成員：可能是他幫的人，或戰績傳到了別的幫會的聯賽">{{ otherGuildsByName[p.name].join('、') }}有同名成員</span>
                <span v-else class="link-reason">{{ p.how === 'ambiguous' ? '有多位同名成員' : '找不到成員' }}</span>
                <select v-if="canEdit" class="link-select" :disabled="isLinking" @change="onLinkChoice(p, $event)">
                  <option value="">選擇成員…</option>
                  <option :value="NOT_MEMBER">非幫會成員（外援）</option>
                  <option v-if="p.how !== 'ambiguous'" :value="NEW_MEMBER">＋ 新增為{{ guildName(leagueItem.guild_id) }}成員</option>
                  <optgroup v-for="group in linkOptions(p)" :key="group.label" :label="group.label">
                    <option v-for="m in group.members" :key="m.id" :value="m.id">{{ m.label }}</option>
                  </optgroup>
                </select>
              </div>

              <!-- 沿用其他場次的手動指定；這一場要改可直接另選，只影響這一場 -->
              <div v-for="p in pastLinkRows" :key="'pl_' + p.name" class="link-row done">
                <span class="link-csv">{{ p.name }} <small>{{ p.job }}</small></span>
                <span class="link-reason">{{ p.label }}</span>
                <select v-if="canEdit" class="link-select" :disabled="isLinking" @change="onLinkChoice(p, $event)">
                  <option value="">這一場改為…</option>
                  <option v-if="p.how !== 'pastNotMember'" :value="NOT_MEMBER">非幫會成員（外援）</option>
                  <option :value="NEW_MEMBER">＋ 新增為{{ guildName(leagueItem.guild_id) }}成員</option>
                  <optgroup v-for="group in linkOptions(p)" :key="group.label" :label="group.label">
                    <option v-for="m in group.members" :key="m.id" :value="m.id">{{ m.label }}</option>
                  </optgroup>
                </select>
              </div>

              <div v-for="row in manualLinkRows" :key="'ml_' + row.csvName" class="link-row done">
                <span class="link-csv">{{ row.csvName }}</span>
                <span class="link-reason">{{ row.label }}</span>
                <button v-if="canEdit" class="btn-link" :disabled="isLinking" @click="setLink(row.csvName, '')">取消對應</button>
              </div>
            </div>
          </div>

        </template>
      </MatchReport>
    </template>

    <input ref="fileInput" type="file" accept=".csv" class="hidden-input" @change="onFileChosen" />

    <!-- 指定的成員主、副流派都和這場職業不同時，詢問要不要更新 -->
    <div v-if="jobPrompt" class="modal-overlay" @click.self="resolveJobPrompt(null)">
      <div class="modal-card">
        <div class="modal-header">
          <h3>流派不同</h3>
          <i class="mdi mdi-close close-icon" @click="resolveJobPrompt(null)"></i>
        </div>
        <p class="job-prompt-text">
          「{{ jobPrompt.csvName }}」這場用的是 <b>{{ jobPrompt.job }}</b>，但成員「{{ jobPrompt.member.name }}」目前是
          主流派 <b>{{ jobPrompt.main || '—' }}</b>、副流派 <b>{{ jobPrompt.sub || '—' }}</b>。要更新成員資料嗎？
        </p>
        <div class="job-prompt-actions">
          <button class="btn-primary" :disabled="isLinking" @click="resolveJobPrompt('main')">主流派改為 {{ jobPrompt.job }}</button>
          <button class="btn-primary" :disabled="isLinking" @click="resolveJobPrompt('sub')">{{ jobPrompt.sub ? '副流派改為 ' + jobPrompt.job : '新增副流派 ' + jobPrompt.job }}</button>
          <button class="btn-secondary" :disabled="isLinking" @click="resolveJobPrompt('keep')">不用改，直接對應</button>
          <button class="btn-link" :disabled="isLinking" @click="resolveJobPrompt(null)">取消</button>
        </div>
      </div>
    </div>

    <!-- 上傳確認 -->
    <div v-if="pending" class="modal-overlay" @click.self="pending = null">
      <div class="modal-card">
        <div class="modal-header">
          <h3>確認上傳：第{{ activeIndex + 1 }}場</h3>
          <i class="mdi mdi-close close-icon" @click="pending = null"></i>
        </div>
        <p class="file-line">{{ pending.fileName }}<template v-if="pending.playedAt"> · {{ formatDateTime(pending.playedAt) }}</template></p>

        <p class="field-label">哪一邊是我方？</p>
        <div class="side-options">
          <label v-for="(s, idx) in pending.sides" :key="'side_' + idx" :class="['side-option', { active: pending.myIndex === idx }]">
            <input type="radio" :value="idx" v-model="pending.myIndex" />
            <span class="side-option-name">{{ s.name }}</span>
            <span class="side-option-count">{{ s.players.length }} 人</span>
          </label>
        </div>

        <label v-if="pendingOppName && pendingOppName !== opponents[activeIndex]" class="check-line">
          <input type="checkbox" v-model="pending.updateOpponent" />
          同時把第{{ activeIndex + 1 }}場的對陣幫會設為「{{ pendingOppName }}」（目前：{{ opponents[activeIndex] || '未填選' }}）
        </label>

        <p v-if="current" class="warn-text">這一場已經有戰績數據，確認後會被新檔案取代。</p>

        <div class="modal-footer">
          <button class="btn-secondary" @click="pending = null">取消</button>
          <button class="btn-primary" :disabled="isSaving" @click="savePending">{{ isSaving ? '保存中...' : '確認上傳' }}</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { supabase } from '../../utils/supabase'
import { getWriteError } from '../../utils/writeResult'
import { parseMatchCsv, looksMisparsed } from '../../utils/matchStatsCsv'
import { linkPlayers, readRosterPlacement, buildAttendance, collectPastLinks, isNotMemberLink, normalizeName, NOT_MEMBER } from '../../utils/matchAttendance'
import { SCHOOL_NAMES } from '../../constants/schools'
import { notify } from '../../utils/notify'
import MatchReport from './stats/MatchReport.vue'
import TeamCompare from './stats/TeamCompare.vue'
import { rosterGroupsFor, cleanGroups } from '../../utils/teamGroups'

const props = defineProps({
  leagueItem: { type: Object, required: true },
  canEdit: { type: Boolean, default: false }
})
const emit = defineEmits(['back'])

const opponents = ref([...(props.leagueItem.opponents || [])])
const activeIndex = ref(0)
const statsRows = ref([])
const isLoading = ref(true)
const isSaving = ref(false)
const fileInput = ref(null)
const pending = ref(null)

// 成員對應與出勤
const members = ref([])
const guilds = ref([])
const rosterTeams = ref([])
const guildLinkRows = ref([])
// 指定成員後怎麼處理名稱：上傳的戰績通常是最新的，預設把成員改成遊戲名稱
const linkMode = ref('rename')
const jobPrompt = ref(null)
const NEW_MEMBER = '__new__'
const isLinking = ref(false)

const statsByIndex = computed(() => Object.fromEntries(statsRows.value.map(r => [r.match_index, r])))
const current = computed(() => statsByIndex.value[activeIndex.value] || null)

// 聯賽結果換成我方勝負（win／loss／未填）
const myResult = computed(() => {
  const res = props.leagueItem.results?.[activeIndex.value]
  return res === '我方贏' ? 'win' : res === '對方贏' ? 'loss' : ''
})

const memberById = computed(() => new Map(members.value.map(m => [m.id, m])))
const guildName = (id) => guilds.value.find(g => g.id === id)?.name || '其他幫會'

const linkedPlayers = computed(() => current.value
  ? linkPlayers(current.value.my_players, members.value, props.leagueItem.guild_id, current.value.member_links || {}, collectPastLinks(guildLinkRows.value, current.value.id))
  : [])
const linkByName = computed(() => Object.fromEntries(linkedPlayers.value.map(p => [p.name, p])))
const linkedCount = computed(() => linkedPlayers.value.filter(p => p.memberId).length)
const attendance = computed(() => buildAttendance(linkedPlayers.value, rosterPlacement.value, memberById.value, props.leagueItem.guild_id))

const manualLinkRows = computed(() => Object.entries(current.value?.member_links || {}).map(([csvName, id]) => ({
  csvName,
  label: id === NOT_MEMBER ? '已標記為外援' : `已指定為 ${memberLabel(id)}`
})))

// 他幫成員附上幫會名，同名時才分得出是哪一位
function memberLabel (id) {
  const m = memberById.value.get(id)
  if (!m) return '（已刪除的成員）'
  return m.guild_id === props.leagueItem.guild_id ? m.name : `${m.name}・${guildName(m.guild_id)}`
}

const pastLinkRows = computed(() => linkedPlayers.value
  .filter(p => p.how === 'past' || p.how === 'pastNotMember')
  .map(p => ({ ...p, label: p.how === 'past' ? `沿用先前指定：${memberLabel(p.memberId)}` : '沿用先前標記：外援' })))

// 手動指定的選單：同名候選、本幫同職業、本幫其他、其他幫會；已對應的成員不再列出
const linkOptions = (player) => {
  const ownGuild = props.leagueItem.guild_id
  const taken = new Set(linkedPlayers.value.filter(p => p.memberId).map(p => p.memberId))
  const withLabel = (m) => ({
    ...m,
    label: m.guild_id === ownGuild ? `${m.name}${m.current_school ? '（' + m.current_school + '）' : ''}` : `${m.name}・${guildName(m.guild_id)}`
  })
  const free = members.value.filter(m => !taken.has(m.id)).sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant'))
  const own = free.filter(m => m.guild_id === ownGuild)
  const sameJob = own.filter(m => m.current_school === player.job || (m.schools || []).includes(player.job))
  return [
    { label: '可能是', members: (player.candidates || []).map(id => memberById.value.get(id)).filter(Boolean) },
    { label: `本幫・${player.job}`, members: sameJob },
    { label: '本幫其他成員', members: own.filter(m => !sameJob.includes(m)) },
    { label: '其他幫會', members: free.filter(m => m.guild_id !== ownGuild) }
  ].filter(g => g.members.length).map(g => ({ ...g, members: g.members.map(withLabel) }))
}

// 出勤分頁的提醒數：排了沒上、登記不出席卻上場、沒排卻上場、未對應
const attendanceAlerts = computed(() => {
  const a = attendance.value
  return a.seatedMissing.length + a.absentPlayed.length + (a.hasRoster ? a.unplanned.length : 0) + a.unlinked.length
})

// 我方玩家 → 排表團隊（候補、未排表另外標示）
const rosterPlacement = computed(() => readRosterPlacement(rosterTeams.value))
const rosterTeamOf = (name) => {
  const id = linkByName.value[name]?.memberId
  if (!id) return ''
  const seat = rosterPlacement.value.seated.get(id)
  if (seat) return seat.team || '已排表'
  if (rosterPlacement.value.substitutes.has(id)) return '候補'
  return ''
}

// ---- 團隊對比：排表分組或自訂分組 ----
// 排表上的成員 → 這場的玩家（依成員對應）所在的團、小隊
const rosterGroups = computed(() => rosterGroupsFor(
  rosterTeams.value,
  Object.fromEntries(linkedPlayers.value.filter(p => p.memberId).map(p => [p.name, p.memberId]))
))
// 使用者選的分組來源；沒選過時，有排表分組就用排表，否則用自訂分組
const groupSourceChoice = ref(null)
const groupSource = computed({
  get: () => groupSourceChoice.value || (rosterGroups.value.teams.length ? 'roster' : 'custom'),
  set: (v) => { groupSourceChoice.value = v }
})
watch(activeIndex, () => { groupSourceChoice.value = null })

const customGroupsNow = computed(() => cleanGroups(current.value?.custom_groups, (current.value?.my_players || []).map(p => p.name)).filter(g => g.names.length))

// 同聯賽其他場次的自訂分組，可在編輯時沿用
const groupCopySources = computed(() => statsRows.value
  .filter(r => r.id !== current.value?.id && Array.isArray(r.custom_groups) && r.custom_groups.some(g => g?.names?.length))
  .sort((a, b) => a.match_index - b.match_index)
  .map(r => ({ label: `第${r.match_index + 1}場`, groups: r.custom_groups })))

// 明細表的「團隊」欄：用自訂分組時顯示自訂團隊，否則顯示排表的團
const teamOfPlayer = (name) => {
  if (groupSource.value === 'custom' && customGroupsNow.value.length) {
    return customGroupsNow.value.find(g => g.names.includes(name))?.name || '未分組'
  }
  return rosterTeamOf(name)
}

// 保存自訂分組到這一場（不會改動排表）
const saveCustomGroups = async (groups) => {
  const row = current.value
  if (!row) return false
  const error = getWriteError(await supabase.from('match_stats').update({ custom_groups: groups }).eq('id', row.id).select('id'))
  if (error) {
    notify('保存分組失敗：' + error)
    return false
  }
  row.custom_groups = groups
  notify(groups.some(g => g.names.length) ? '分組已保存。' : '已清空這場的自訂分組。', 'success')
  return true
}

// 未對應玩家 → 其他幫會有同名（或曾用名）成員的幫會名稱；沒有的不列出
const otherGuildsByName = computed(() => {
  const ownGuild = props.leagueItem.guild_id
  const index = new Map()
  members.value.filter(m => m.guild_id !== ownGuild).forEach(m => {
    ;[m.name, ...(m.former_names || [])].forEach(n => {
      const key = normalizeName(n)
      if (!key) return
      const set = index.get(key) || new Set()
      set.add(m.guild_id)
      index.set(key, set)
    })
  })
  const result = {}
  attendance.value.unlinked.forEach(p => {
    const ids = index.get(normalizeName(p.name))
    if (ids) result[p.name] = [...ids].map(guildName)
  })
  return result
})

// 成員對應的批次勾選（只限未對應的玩家）
const selectedNames = ref([])
const selectedUnlinked = computed(() => attendance.value.unlinked.filter(p => selectedNames.value.includes(p.name)))
const allSelected = computed(() => attendance.value.unlinked.length > 0 && selectedUnlinked.value.length === attendance.value.unlinked.length)
let lastPickIndex = -1

const toggleSelectAll = () => {
  selectedNames.value = allSelected.value ? [] : attendance.value.unlinked.map(p => p.name)
  lastPickIndex = -1
}

// 按住 Shift 點選時，把上一次點的到這一次之間全部設成同樣狀態
const onPick = (idx, event) => {
  const list = attendance.value.unlinked
  const checked = event.target.checked
  const range = event.shiftKey && lastPickIndex >= 0 && lastPickIndex < list.length
    ? list.slice(Math.min(lastPickIndex, idx), Math.max(lastPickIndex, idx) + 1)
    : [list[idx]]
  const names = new Set(selectedNames.value)
  range.forEach(p => (checked ? names.add(p.name) : names.delete(p.name)))
  selectedNames.value = list.map(p => p.name).filter(n => names.has(n))
  lastPickIndex = idx
}

// 換場次時清空；已對應（不在清單中）的玩家自動取消勾選
watch(activeIndex, () => {
  selectedNames.value = []
  lastPickIndex = -1
})
watch(() => attendance.value.unlinked.map(p => p.name).join('\n'), () => {
  const names = new Set(attendance.value.unlinked.map(p => p.name))
  if (selectedNames.value.some(n => !names.has(n))) selectedNames.value = selectedNames.value.filter(n => names.has(n))
  lastPickIndex = -1
})

// 我方玩家名稱旁的對應標籤
const memberTagOf = (name) => {
  const link = linkByName.value[name]
  if (isNotMemberLink(link?.how)) return { text: '外援' }
  if (!link?.memberId) return { text: '未對應', warn: true }
  const memberName = memberById.value.get(link.memberId)?.name
  return memberName && memberName !== name ? { text: '成員：' + memberName } : null
}

const formatDateTime = (value) => {
  const d = new Date(value)
  if (isNaN(d)) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const fetchStats = async () => {
  isLoading.value = true
  const { data, error } = await supabase.from('match_stats').select('*').eq('league_id', props.leagueItem.id)
  if (error) notify('讀取戰績數據失敗：' + error.message)
  statsRows.value = data || []
  isLoading.value = false
}

// 成員（所有看得到的幫會，供跨幫對應）與本聯賽排表
const MEMBER_COLUMNS = 'id, name, former_names, guild_id, current_school, schools, status'
const fetchContext = async () => {
  const [membersRes, guildsRes, rosterRes] = await Promise.all([
    supabase.from('guild_members').select(MEMBER_COLUMNS),
    supabase.from('guilds').select('id, name'),
    supabase.from('guild_rosters').select('matrix_teams').eq('id', props.leagueItem.id).maybeSingle()
  ])
  if (membersRes.error) notify('讀取成員失敗：' + membersRes.error.message)
  members.value = membersRes.data || []
  guilds.value = guildsRes.data || []
  rosterTeams.value = rosterRes.data?.matrix_teams || []
  await fetchGuildLinks()
}

// 同幫會所有場次的手動指定（含本聯賽其他場），用來沿用先前的選擇
const fetchGuildLinks = async () => {
  const { data } = await supabase.from('match_stats').select('id, member_links, updated_at').eq('guild_id', props.leagueItem.guild_id)
  guildLinkRows.value = data || []
}

// 一次寫入這場的多筆手動對應；changes：{ CSV 玩家名: 成員 id、NOT_MEMBER，或空字串（取消手動對應） }
const saveLinks = async (changes) => {
  const row = current.value
  if (!row) return false
  const links = { ...(row.member_links || {}) }
  Object.entries(changes).forEach(([csvName, value]) => {
    if (value) links[csvName] = value
    else delete links[csvName]
  })

  const updatedAt = new Date().toISOString()
  const error = getWriteError(await supabase.from('match_stats').update({ member_links: links, updated_at: updatedAt }).eq('id', row.id).select('id'))
  if (error) {
    notify('保存對應失敗：' + error)
    return false
  }
  row.member_links = links
  row.updated_at = updatedAt
  await fetchGuildLinks()
  return true
}

// value：成員 id、NOT_MEMBER，或空字串（取消手動對應）
const setLink = async (csvName, value) => {
  if (!current.value || isLinking.value) return
  isLinking.value = true
  if (await saveLinks({ [csvName]: value })) {
    const member = value && value !== NOT_MEMBER ? memberById.value.get(value) : null
    if (member && member.name !== csvName) await applyNameMode(member, csvName)
  }
  isLinking.value = false
}

// rename：成員改用遊戲名稱、原名進曾用名；former：遊戲名稱進曾用名；none：不改成員資料
const applyNameMode = async (member, csvName) => {
  let mode = linkMode.value
  if (mode === 'none') return
  // 同一幫會已有人叫這個名字時不改名，避免出現兩位同名成員
  if (mode === 'rename' && members.value.some(m => m.id !== member.id && m.guild_id === member.guild_id && m.name === csvName)) {
    notify(`幫會內已有成員叫「${csvName}」，改為加入曾用名。`, 'warning')
    mode = 'former'
  }
  const oldName = member.name
  const former = member.former_names || []
  const payload = mode === 'rename'
    ? { name: csvName, former_names: [...former.filter(n => n !== csvName && n !== oldName), oldName] }
    : (former.includes(csvName) ? null : { former_names: [...former, csvName] })
  if (!payload) return
  const error = getWriteError(await supabase.from('guild_members').update(payload).eq('id', member.id).select('id'))
  if (error) return notify((mode === 'rename' ? '對應已保存，但改名失敗：' : '對應已保存，但加入曾用名失敗：') + error)
  Object.assign(member, payload)
  if (mode === 'rename') notify(`已將成員「${oldName}」改名為「${csvName}」，原名列為曾用名。`, 'success')
}

// 成員的主流派、副流派
const memberSchools = (member) => {
  const main = member.current_school || member.schools?.[0] || ''
  const sub = (member.schools || []).find(s => s && s !== main) || ''
  return { main, sub }
}

// 下拉選單的選擇：新增成員、外援、或指定成員（流派不同時先詢問）
const onLinkChoice = async (player, event) => {
  const value = event.target.value
  event.target.value = ''
  if (!value || isLinking.value) return
  if (value === NEW_MEMBER) return createMemberFromPlayer(player)
  if (value === NOT_MEMBER) {
    await addExternalMembers([player])
    return setLink(player.name, value)
  }

  const member = memberById.value.get(value)
  const job = player.job
  const { main, sub } = member ? memberSchools(member) : {}
  if (member && SCHOOL_NAMES.includes(job) && job !== main && job !== sub) {
    jobPrompt.value = { csvName: player.name, job, member, main, sub, value }
    return
  }
  await setLink(player.name, value)
}

// choice：main／sub 更新流派後對應；keep 直接對應；null 取消
const resolveJobPrompt = async (choice) => {
  const prompt = jobPrompt.value
  if (!prompt || isLinking.value) return
  if (!choice) {
    jobPrompt.value = null
    return
  }
  if (choice === 'main' || choice === 'sub') {
    const { member, job, main, sub } = prompt
    const payload = choice === 'main'
      ? { current_school: job, schools: [job, sub].filter(Boolean) }
      : { current_school: main || job, schools: [main, job].filter(Boolean) }
    isLinking.value = true
    const error = getWriteError(await supabase.from('guild_members').update(payload).eq('id', member.id).select('id'))
    isLinking.value = false
    if (error) return notify('更新流派失敗：' + error)
    Object.assign(member, payload)
    notify(`已將「${member.name}」的${choice === 'main' ? '主' : '副'}流派改為${job}。`, 'success')
  }
  jobPrompt.value = null
  await setLink(prompt.csvName, prompt.value)
}

// 以 CSV 玩家建立本聯賽所屬幫會（或俱樂部）的新成員，建立後依名字自動對應；成功回傳 true
const insertMembersFromPlayers = async (players) => {
  const guildId = props.leagueItem.guild_id
  isLinking.value = true
  const { data: { session } } = await supabase.auth.getSession()
  const payloads = players.map(player => {
    const school = SCHOOL_NAMES.includes(player.job) ? player.job : ''
    return {
      guild_id: guildId,
      name: player.name,
      former_names: [],
      schools: school ? [school] : [],
      current_school: school,
      status: '幫眾',
      notes: '由戰績 CSV 新增',
      created_by: session ? session.user.id : null
    }
  })
  const writeError = getWriteError(await supabase.from('guild_members').insert(payloads).select('id'))
  if (writeError) {
    isLinking.value = false
    notify('新增成員失敗：' + writeError)
    return false
  }
  // 重新讀取成員名單，新成員會依名字自動對應
  const { data, error } = await supabase.from('guild_members').select(MEMBER_COLUMNS)
  if (error) notify('成員已新增，但重新讀取成員失敗，請重新整理頁面：' + error.message)
  else members.value = data || []
  // 這場若曾手動標成外援或指定別人，取消手動指定，改由名字自動對應
  const stale = players.filter(p => current.value?.member_links?.[p.name])
  if (stale.length) await saveLinks(Object.fromEntries(stale.map(p => [p.name, ''])))
  isLinking.value = false
  return true
}

const createMemberFromPlayer = async (player) => {
  const guildId = props.leagueItem.guild_id
  if (members.value.some(m => m.guild_id === guildId && m.name === player.name)) return notify(`${guildName(guildId)}已有成員叫「${player.name}」。`, 'warning')
  if (!confirm(`要把「${player.name}」新增為${guildName(guildId)}的成員嗎？`)) return
  if (await insertMembersFromPlayers([player])) notify(`已新增成員「${player.name}」到${guildName(guildId)}。`, 'success')
}

// 勾選的玩家一次新增為成員；有多位同名成員、或幫會內已有同名成員的會略過
const createSelectedMembers = async () => {
  const guildId = props.leagueItem.guild_id
  const picked = selectedUnlinked.value
  if (!picked.length || isLinking.value) return
  const usedNames = new Set(members.value.filter(m => m.guild_id === guildId).map(m => normalizeName(m.name)))
  const toAdd = picked.filter(p => {
    const key = normalizeName(p.name)
    if (p.how === 'ambiguous' || usedNames.has(key)) return false
    usedNames.add(key)
    return true
  })
  const skipped = picked.length - toAdd.length
  if (!toAdd.length) return notify(`勾選的玩家在${guildName(guildId)}都已有同名成員，請用右側選單個別指定。`, 'warning')
  const preview = toAdd.slice(0, 10).map(p => p.name).join('、') + (toAdd.length > 10 ? ` 等 ${toAdd.length} 人` : '')
  const skipNote = skipped ? `\n\n已有同名成員的 ${skipped} 位會略過，請用右側選單個別指定。` : ''
  // 他幫已有同名成員：多半是戰績傳到別的幫會的聯賽，新增會變成重複的成員
  const elsewhere = toAdd.filter(p => otherGuildsByName.value[p.name])
  const elsewhereGuilds = [...new Set(elsewhere.flatMap(p => otherGuildsByName.value[p.name]))].join('、')
  const elsewhereNote = elsewhere.length
    ? `\n\n⚠ 其中 ${elsewhere.length} 位在${elsewhereGuilds}已有同名成員，可能不是${guildName(guildId)}的人（例如戰績上傳到了別的幫會的聯賽）。若是他幫的人，請取消，改用右側選單指定或標記外援。`
    : ''
  if (!confirm(`要把 ${toAdd.length} 位玩家新增為${guildName(guildId)}的成員嗎？\n\n${preview}${skipNote}${elsewhereNote}`)) return
  if (!(await insertMembersFromPlayers(toAdd))) return
  notify(`已新增 ${toAdd.length} 位成員到${guildName(guildId)}${skipped ? `，略過 ${skipped} 位同名玩家` : ''}。`, 'success')
}

// 標記為外援的玩家，同時以「外援」身分加進本聯賽幫會的成員名單，之後排表可以直接選用；
// 幫會內已有同名成員的略過。外援不計入本幫出勤與統計。
const addExternalMembers = async (players) => {
  const guildId = props.leagueItem.guild_id
  const used = new Set(members.value.filter(m => m.guild_id === guildId).map(m => normalizeName(m.name)))
  const toAdd = players.filter(p => {
    const key = normalizeName(p.name)
    if (!key || used.has(key)) return false
    used.add(key)
    return true
  })
  if (!toAdd.length) return 0
  const { data: { session } } = await supabase.auth.getSession()
  const payloads = toAdd.map(player => {
    const school = SCHOOL_NAMES.includes(player.job) ? player.job : ''
    return {
      guild_id: guildId,
      name: player.name,
      former_names: [],
      schools: school ? [school] : [],
      current_school: school,
      status: '外援',
      notes: '由戰績 CSV 標記為外援',
      created_by: session ? session.user.id : null
    }
  })
  const error = getWriteError(await supabase.from('guild_members').insert(payloads).select('id'))
  if (error) {
    notify('已標記為外援，但加入成員名單失敗：' + error, 'warning')
    return 0
  }
  const { data } = await supabase.from('guild_members').select(MEMBER_COLUMNS)
  if (data) members.value = data
  return toAdd.length
}

// 勾選的玩家一次標記為外援（之後在「取消對應」可個別復原）
const markSelectedExternal = async () => {
  const names = selectedUnlinked.value.map(p => p.name)
  if (!names.length || isLinking.value) return
  isLinking.value = true
  const added = await addExternalMembers(selectedUnlinked.value)
  const ok = await saveLinks(Object.fromEntries(names.map(n => [n, NOT_MEMBER])))
  isLinking.value = false
  if (ok) notify(`已將 ${names.length} 位玩家標記為外援${added ? `，並加入${guildName(props.leagueItem.guild_id)}成員名單（身分：外援）` : ''}。`, 'success')
}

// ---- 分享連結（沿用快速分析的 shared_reports，任何人不用登入即可查看） ----
const isSharing = ref(false)
const shareUrl = (id) => `${location.origin}/share/${id}`

const copyShare = async () => {
  if (!current.value?.share_id) return
  try {
    await navigator.clipboard.writeText(shareUrl(current.value.share_id))
    notify('分享連結已複製，貼給別人就能直接查看（不用登入）。', 'success')
  } catch {
    notify('請手動複製上方的分享連結。', 'warning')
  }
}

// 產生（或重新產生）這一場的分享連結；重新產生時舊連結會失效
const createShare = async () => {
  const row = current.value
  if (!row || isSharing.value) return
  isSharing.value = true
  try {
    const { data, error } = await supabase.from('shared_reports').insert([{
      file_name: row.file_name || '',
      played_at: row.played_at,
      my_name: row.my_name,
      opp_name: row.opp_name,
      result: myResult.value,
      my_players: row.my_players,
      opp_players: row.opp_players
    }]).select('id')
    if (error || !data?.[0]) throw new Error(error?.message || '沒有權限建立分享')
    const newId = data[0].id
    const oldId = row.share_id
    const linkError = getWriteError(await supabase.from('match_stats').update({ share_id: newId }).eq('id', row.id).select('id'))
    if (linkError) {
      await supabase.from('shared_reports').delete().eq('id', newId)
      throw new Error(linkError)
    }
    row.share_id = newId
    if (oldId) await supabase.from('shared_reports').delete().eq('id', oldId)
    await copyShare()
  } catch (err) {
    notify('產生分享連結失敗：' + err.message)
  } finally {
    isSharing.value = false
  }
}

const removeShare = async () => {
  const row = current.value
  if (!row?.share_id || !confirm('取消分享後，原本的連結就打不開了。確定嗎？')) return
  isSharing.value = true
  // 刪除分享後，match_stats.share_id 會由資料庫自動清空
  const { data, error } = await supabase.from('shared_reports').delete().eq('id', row.share_id).select('id')
  isSharing.value = false
  if (error) return notify('取消分享失敗：' + error.message)
  if (!data?.length) {
    // 分享已不存在（或沒有權限）：把這場的連結欄位清掉
    await supabase.from('match_stats').update({ share_id: null }).eq('id', row.id)
  }
  row.share_id = null
  notify('已取消分享。', 'success')
}

const pickFile = () => {
  if (fileInput.value) {
    fileInput.value.value = ''
    fileInput.value.click()
  }
}

const onFileChosen = async (e) => {
  const file = e.target.files?.[0]
  if (!file) return
  try {
    const parsed = parseMatchCsv(await file.text(), file.name)
    // 預設以名稱等於本聯賽幫會的一邊為我方，否則用第一個區塊（下載者自己的幫會）
    const ownIndex = parsed.sides.findIndex(s => s.name === props.leagueItem.guild)
    const myIndex = ownIndex >= 0 ? ownIndex : 0
    const currentOpp = opponents.value[activeIndex.value]
    pending.value = { ...parsed, myIndex, updateOpponent: !currentOpp || currentOpp === '未填選' }
  } catch (err) {
    notify('無法讀取這個檔案：' + err.message)
  }
}

const pendingOppName = computed(() => pending.value ? pending.value.sides[1 - pending.value.myIndex].name : '')

const savePending = async () => {
  if (!pending.value || isSaving.value) return
  isSaving.value = true
  const p = pending.value
  const my = p.sides[p.myIndex]
  const opp = p.sides[1 - p.myIndex]
  const idx = activeIndex.value
  const payload = {
    league_id: props.leagueItem.id,
    guild_id: props.leagueItem.guild_id,
    match_index: idx,
    file_name: p.fileName,
    played_at: p.playedAt ? p.playedAt.toISOString() : null,
    my_name: my.name,
    opp_name: opp.name,
    my_players: my.players,
    opp_players: opp.players,
    raw_csv: p.rawText || null,
    updated_at: new Date().toISOString()
  }

  const existing = statsByIndex.value[idx]
  const error = getWriteError(existing
    ? await supabase.from('match_stats').update(payload).eq('id', existing.id).select('id')
    : await supabase.from('match_stats').insert([payload]).select('id'))
  if (error) {
    isSaving.value = false
    return notify('保存戰績數據失敗：' + error)
  }

  if (p.updateOpponent && opp.name && opp.name !== opponents.value[idx]) {
    const nextOpponents = [...opponents.value]
    nextOpponents[idx] = opp.name
    const oppError = getWriteError(await supabase.from('guild_rosters').update({ opponents: nextOpponents }).eq('id', props.leagueItem.id).select('id'))
    if (oppError) notify('戰績已保存，但更新對陣幫會失敗：' + oppError)
    else opponents.value = nextOpponents
  }

  pending.value = null
  isSaving.value = false
  await fetchStats()
  await fetchGuildLinks()
}

const deleteStats = async () => {
  if (!current.value) return
  if (!confirm(`確定要刪除第${activeIndex.value + 1}場的戰績數據嗎？${current.value.share_id ? '\n（這場的分享連結也會一併失效）' : ''}`)) return
  const shareId = current.value.share_id
  const error = getWriteError(await supabase.from('match_stats').delete().eq('id', current.value.id).select('id'))
  if (error) return notify('刪除失敗：' + error)
  if (shareId) await supabase.from('shared_reports').delete().eq('id', shareId)
  await fetchStats()
  await fetchGuildLinks()
}

onMounted(() => {
  fetchStats()
  fetchContext()
})
</script>

<style scoped>
.stats-page { display: flex; flex-direction: column; gap: 14px; }
.stats-header { display: flex; justify-content: space-between; align-items: center; }
.header-left { display: flex; align-items: center; gap: 14px; }
.page-title { margin: 0; font-size: 18px; font-weight: bold; color: var(--c-text); }
.sub-text { font-size: 12px; color: var(--c-muted); margin-top: 2px; }

.match-tabs { display: flex; gap: 8px; flex-wrap: wrap; }
.match-tab { position: relative; background: var(--c-surface); border: 1px solid var(--c-border-strong); color: var(--c-text-3); padding: 7px 14px; border-radius: 8px; font-size: 13px; cursor: pointer; }
.match-tab.active { background: #3b82f6; border-color: #3b82f6; color: #ffffff; font-weight: bold; }
.tab-dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: #22c55e; margin-left: 6px; vertical-align: middle; }

.card, .empty-card, .info-bar { background: var(--c-surface); border-radius: 8px; box-shadow: 0 1px 3px rgba(0,0,0,0.04); }
.card { padding: 16px; }
.card-title { margin: 0 0 12px; font-size: 14px; color: var(--c-text); }
.empty-card { padding: 40px 20px; text-align: center; color: var(--c-text-3); font-size: 14px; }
.empty-icon { font-size: 40px; color: var(--c-faint); }
.hint { font-size: 12px; color: var(--c-muted); margin: 6px 0 14px; }
.hint code { background: var(--c-surface-3); padding: 1px 5px; border-radius: 4px; }


.side-name.my { color: var(--c-primary-text); }
.side-name.opp { color: var(--c-danger-text); }


.hint.left { text-align: left; margin: 0 0 10px; }
.att-summary { display: flex; flex-wrap: wrap; gap: 6px; }
.att-chip { background: var(--c-surface-3); color: var(--c-text-2); padding: 4px 10px; border-radius: 12px; font-size: 12px; }
.att-chip.warn { background: var(--c-warn-soft); color: var(--c-warn-text); font-weight: bold; }
.att-groups { display: flex; flex-direction: column; gap: 10px; margin-top: 12px; }
.att-group { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.att-group-title { font-size: 12px; font-weight: bold; color: var(--c-text-3); width: 100%; }
.att-group-title.warn { color: var(--c-warn-text); }
.att-name { background: var(--c-surface); border: 1px solid var(--c-border); border-radius: 6px; padding: 3px 8px; font-size: 12px; color: var(--c-text); display: inline-flex; gap: 6px; align-items: baseline; }
.att-name small { color: var(--c-faint); font-size: 11px; }
.link-box { margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--c-border-soft); display: flex; flex-direction: column; gap: 8px; }
.link-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; }
.link-head .att-group-title { width: auto; }
.check-line.small { margin-top: 0; font-size: 12px; color: var(--c-muted); }
.link-mode { font-size: 12px; color: var(--c-muted); display: inline-flex; align-items: center; gap: 6px; }
.link-mode-select { border: 1px solid var(--c-border-strong); border-radius: 6px; padding: 4px 6px; font-size: 12px; }
.job-prompt-text { font-size: 13px; color: var(--c-text-2); line-height: 1.7; margin: 12px 0; }
.job-prompt-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.link-row { display: grid; grid-template-columns: minmax(120px, 1fr) 110px minmax(160px, 1.4fr); gap: 10px; align-items: center; font-size: 13px; }
.link-row.done { color: var(--c-muted); }
.link-csv { font-weight: bold; color: var(--c-text); }
.link-csv small { color: var(--c-faint); font-weight: normal; }
.link-reason { font-size: 12px; color: var(--c-warn-text); }
.link-row.done .link-reason { color: var(--c-muted); }
.link-reason.elsewhere { color: var(--c-danger-text); cursor: help; }
.link-row .btn-link { justify-self: start; color: var(--c-primary-text); }
.link-select { border: 1px solid var(--c-border-strong); border-radius: 6px; padding: 5px 8px; font-size: 13px; max-width: 100%; }
.link-pick { display: inline-flex; align-items: center; gap: 8px; cursor: pointer; user-select: none; }
.link-pick input { width: 15px; height: 15px; margin: 0; cursor: pointer; flex-shrink: 0; }
.link-row.picked .link-csv { color: var(--c-primary-text); }
.bulk-bar { position: sticky; top: 0; z-index: 2; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 8px 10px; background: var(--c-surface-2); border: 1px solid var(--c-border); border-radius: 8px; font-size: 12px; color: var(--c-text-2); }
.bulk-all { display: inline-flex; align-items: center; gap: 8px; cursor: pointer; font-weight: bold; user-select: none; }
.bulk-all input { width: 15px; height: 15px; margin: 0; cursor: pointer; }
.bulk-count { color: var(--c-muted); }
.bulk-count small { margin-left: 4px; color: var(--c-faint); font-size: 11px; }
.bulk-actions { margin-left: auto; display: flex; gap: 8px; flex-wrap: wrap; }




.hidden-input { display: none; }
.btn-back { background: var(--c-surface); border: 1px solid var(--c-border-strong); padding: 6px 12px; border-radius: 6px; cursor: pointer; font-size: 12px; color: var(--c-text-3); }
.btn-primary { background: #3b82f6; color: white; border: none; padding: 7px 16px; border-radius: 6px; font-size: 13px; cursor: pointer; font-weight: 500; }
.btn-primary:disabled { opacity: 0.6; cursor: not-allowed; }
.btn-secondary { background: var(--c-surface-3); color: var(--c-text-2); border: 1px solid var(--c-border-strong); padding: 6px 14px; border-radius: 6px; font-size: 13px; cursor: pointer; }
.btn-link { background: none; border: none; cursor: pointer; font-size: 13px; padding: 0; }

.modal-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.3); display: flex; justify-content: center; align-items: center; z-index: 100; padding: 16px; }
.modal-card { background: var(--c-surface); border-radius: 12px; padding: 20px; color: var(--c-text); width: 460px; max-width: 100%; max-height: 85vh; overflow-y: auto; }
.modal-header { display: flex; justify-content: space-between; align-items: center; }
.modal-header h3 { margin: 0; font-size: 16px; }
.close-icon { cursor: pointer; font-size: 20px; color: var(--c-faint); }
.file-line { font-size: 12px; color: var(--c-muted); word-break: break-all; }
.field-label { font-size: 13px; font-weight: bold; margin: 14px 0 8px; }
.side-options { display: flex; flex-direction: column; gap: 8px; }
.side-option { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border: 1px solid var(--c-border); border-radius: 8px; cursor: pointer; font-size: 13px; }
.side-option.active { border-color: #3b82f6; background: var(--c-primary-soft); }
.side-option-name { font-weight: bold; flex: 1; }
.side-option-count { color: var(--c-muted); }
.check-line { display: flex; gap: 8px; align-items: flex-start; font-size: 13px; margin-top: 14px; color: var(--c-text-2); }
.warn-text { font-size: 12px; color: var(--c-warn-text); background: var(--c-warn-soft-2); padding: 8px 10px; border-radius: 6px; margin-top: 14px; }
.modal-footer { margin-top: 20px; display: flex; justify-content: flex-end; gap: 10px; }

@media (max-width: 640px) {
  .header-left { flex-direction: column; align-items: flex-start; gap: 8px; }
  .link-row { grid-template-columns: 1fr; gap: 4px; padding-bottom: 8px; border-bottom: 1px solid var(--c-border-soft); }
  .bulk-actions { margin-left: 0; width: 100%; }
  .bulk-count small { display: none; }
}

.btn-tool { border: 1px solid var(--c-border-strong); background: var(--c-surface); color: var(--c-text-2); border-radius: 6px; padding: 6px 12px; font-size: 12px; cursor: pointer; display: inline-flex; gap: 4px; align-items: center; }
.btn-tool:hover { background: var(--c-surface-3); }
.btn-tool:disabled { opacity: 0.6; cursor: not-allowed; }
.btn-tool.danger { color: var(--c-danger-text); }
.btn-tool.share { border-color: #3b82f6; color: var(--c-primary-text); }
.share-box { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; background: var(--c-primary-soft); border: 1px solid var(--c-primary-border); border-radius: 10px; padding: 8px 12px; color: var(--c-primary-text); }
.reparse-box { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; background: var(--c-warn-soft); border: 1px solid var(--c-warn-border); border-radius: 10px; padding: 8px 12px; color: var(--c-warn-text); font-size: 13px; }
.reparse-box span { flex: 1; min-width: 240px; }
.share-label { font-size: 13px; font-weight: bold; }
.share-input { flex: 1; min-width: 220px; border: 1px solid var(--c-primary-border); border-radius: 6px; padding: 6px 10px; font-size: 12px; }
.share-hint { width: 100%; font-size: 11px; color: var(--c-muted); }
.btn-text { background: none; border: none; font-size: 12px; cursor: pointer; padding: 0; }
.btn-text.danger { color: var(--c-danger-text); }
.card-title { display: flex; align-items: center; gap: 4px; }

</style>
