<template>
  <div class="group-editor">
    <div class="ge-toolbar">
      <div class="ge-tools-left">
        <template v-if="rosterGroups && (rosterGroups.teams.length || rosterGroups.squads.length)">
          <button class="btn-tool" title="以排表的團（每團一組）開始" @click="importRoster('teams')"><i class="mdi mdi-table-arrow-left"></i> 從排表帶入（依團）</button>
          <button v-if="rosterGroups.squads.length" class="btn-tool" title="以排表的小隊（每隊一組）開始" @click="importRoster('squads')"><i class="mdi mdi-table-arrow-left"></i> 從排表帶入（依小隊）</button>
        </template>
        <button v-for="src in copySources" :key="src.label" class="btn-tool" :title="'沿用' + src.label + '的分組（只帶入這場也有上場的玩家）'" @click="copyFrom(src)"><i class="mdi mdi-content-copy"></i> 沿用{{ src.label }}</button>
        <button class="btn-tool" :disabled="!assignedCount" @click="clearAll"><i class="mdi mdi-broom"></i> 全部移回</button>
      </div>
      <div class="ge-tools-right">
        <button class="btn-secondary" :disabled="saving" @click="emit('cancel')">取消</button>
        <button class="btn-primary" :disabled="saving" @click="save">{{ saving ? '保存中...' : canSave ? '保存分組' : '套用（不保存）' }}</button>
      </div>
    </div>
    <p class="ge-hint">
      <i class="mdi mdi-gesture-tap-hold"></i> 把左邊的玩家拖進團隊；手機或要一次搬很多人時，先點選玩家，再按團隊上的「移入」。
      <span class="ge-save-hint">{{ saveHint }}</span>
    </p>

    <div class="ge-body">
      <!-- 未分組 -->
      <section
        :class="['ge-pool', { 'drop-on': dropTarget === POOL }]"
        @dragover.prevent="dropTarget = POOL"
        @dragleave="onDragLeave($event, POOL)"
        @drop.prevent="onDrop(null)"
      >
        <div class="ge-pool-head">
          <b>未分組 <span class="ge-count">{{ unassigned.length }}</span></b>
          <div class="ge-pool-actions">
            <button v-if="selectedInGroups" class="btn-mini" @click="moveNames([...selected], null)">移回已選 {{ selectedInGroups }} 人</button>
            <button v-if="pool.length" class="btn-mini" @click="selectPool">{{ allPoolSelected ? '取消全選' : '全選' }}</button>
          </div>
        </div>
        <div class="ge-jobs">
          <button :class="['ge-job', { active: !jobFilter }]" @click="jobFilter = ''">全部</button>
          <button v-for="j in poolJobs" :key="j.job" :class="['ge-job', { active: jobFilter === j.job }]" :title="j.job" @click="jobFilter = jobFilter === j.job ? '' : j.job">
            <img v-if="schoolIcon(j.job)" :src="schoolIcon(j.job)" alt="" /><span v-else>{{ j.job }}</span>{{ j.count }}
          </button>
        </div>
        <!-- 依職業分段排列；只有名單本身捲動，標題與篩選固定在上方 -->
        <div class="ge-pool-list">
          <div v-for="sec in poolSections" :key="sec.job" class="ge-sec">
            <div class="ge-sec-head">
              <img v-if="schoolIcon(sec.job)" :src="schoolIcon(sec.job)" alt="" />
              <span>{{ sec.job || '未知職業' }}</span>
              <span class="ge-sec-count">{{ sec.list.length }}</span>
            </div>
            <div class="ge-chips">
              <span
                v-for="p in sec.list"
                :key="p.name"
                :class="['ge-chip', { picked: selected.has(p.name) }]"
                draggable="true"
                :title="chipTitle(p)"
                @click="toggle(p.name)"
                @dragstart="onDragStart($event, p.name)"
                @dragend="onDragEnd"
              ><img v-if="schoolIcon(p.job)" :src="schoolIcon(p.job)" alt="" /><span class="ge-chip-name">{{ p.name }}</span></span>
            </div>
          </div>
          <p v-if="!pool.length" class="ge-empty">{{ unassigned.length ? '這個職業的玩家都分好了' : '所有玩家都分好了' }}</p>
        </div>
      </section>

      <!-- 團隊 -->
      <div class="ge-groups-wrap">
        <div class="ge-groups-head">
          <b>團隊 <span class="ge-count">{{ draft.length }}</span></b>
          <span class="ge-groups-sub">已分組 {{ assignedCount }} / {{ players.length }} 人</span>
          <button v-if="draft.length < 12" class="btn-tool ge-add" @click="addGroup"><i class="mdi mdi-plus"></i> 新增團隊</button>
        </div>
        <div class="ge-groups">
          <section
            v-for="g in draft"
            :key="g.id"
            :class="['ge-group', { 'drop-on': dropTarget === g.id }]"
            :style="{ '--g-color': g.color }"
            @dragover.prevent="dropTarget = g.id"
            @dragleave="onDragLeave($event, g.id)"
            @drop.prevent="onDrop(g.id)"
          >
            <div class="ge-group-head">
              <button class="ge-color" title="換顏色" @click="cycleColor(g)"></button>
              <input v-model="g.name" class="ge-name" maxlength="20" placeholder="團隊名稱" />
              <span class="ge-count">{{ g.names.length }}</span>
              <button class="ge-del" title="刪除這個團隊（玩家移回未分組）" @click="removeGroup(g)"><i class="mdi mdi-close"></i></button>
            </div>
            <button v-if="selectedOutside(g)" class="btn-move" @click="moveNames([...selected], g.id)"><i class="mdi mdi-arrow-down"></i> 移入已選 {{ selectedOutside(g) }} 人</button>
            <div :class="['ge-drop', { empty: !g.names.length }]">
              <div v-if="g.names.length" class="ge-chips">
                <span
                  v-for="p in groupPlayers(g)"
                  :key="p.name"
                  :class="['ge-chip', { picked: selected.has(p.name) }]"
                  draggable="true"
                  :title="chipTitle(p)"
                  @click="toggle(p.name)"
                  @dragstart="onDragStart($event, p.name)"
                  @dragend="onDragEnd"
                ><img v-if="schoolIcon(p.job)" :src="schoolIcon(p.job)" alt="" /><span class="ge-chip-name">{{ p.name }}</span></span>
              </div>
              <p v-else class="ge-empty"><i class="mdi mdi-tray-arrow-down"></i><br />拖曳玩家到這裡</p>
            </div>
            <div v-if="g.names.length" class="ge-group-jobs">
              <span v-for="j in jobsOf(g)" :key="j.job" :title="j.job"><img v-if="schoolIcon(j.job)" :src="schoolIcon(j.job)" alt="" /><template v-else>{{ j.job }}</template>{{ j.count }}</span>
            </div>
          </section>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
// 自訂分組編輯器：把我方玩家拖進自訂團隊（類似排表的拖拽方式）
import { ref, computed } from 'vue'
import { formatStat } from '../../../utils/matchStatsCsv'
import { GROUP_COLORS, makeGroup, cleanGroups, newGroupId } from '../../../utils/teamGroups'
import { SCHOOLS, getSchoolImg } from '../../../constants/schools'
import { notify } from '../../../utils/notify'

const props = defineProps({
  players: { type: Array, required: true },
  groups: { type: Array, default: () => [] },
  // { teams, squads }：可一鍵帶入排表的分組
  rosterGroups: { type: Object, default: null },
  // [{ label, groups }]：同聯賽其他場次的自訂分組
  copySources: { type: Array, default: () => [] },
  canSave: { type: Boolean, default: false },
  saving: { type: Boolean, default: false },
  saveHint: { type: String, default: '' }
})
const emit = defineEmits(['save', 'cancel'])

const POOL = '__pool__'
const names = computed(() => props.players.map(p => p.name))
const playerByName = computed(() => new Map(props.players.map(p => [p.name, p])))
const jobOrder = (job) => {
  const i = SCHOOLS.findIndex(s => s.name === job)
  return i < 0 ? 99 : i
}
const schoolIcon = (job) => getSchoolImg(SCHOOLS.find(s => s.name === job)?.file)

const startGroups = () => {
  const list = cleanGroups(JSON.parse(JSON.stringify(props.groups || [])), names.value)
  if (list.length) return list
  const first = makeGroup([])
  return [first, makeGroup([first])]
}
const draft = ref(startGroups())
const selected = ref(new Set())
const jobFilter = ref('')
const dropTarget = ref(null)
let dragNames = []

const groupOf = computed(() => {
  const map = new Map()
  draft.value.forEach(g => g.names.forEach(n => map.set(n, g.id)))
  return map
})
const assignedCount = computed(() => groupOf.value.size)

const byJobThenDamage = (a, b) => jobOrder(a.job) - jobOrder(b.job) || (Number(b.pvp) || 0) - (Number(a.pvp) || 0)
const unassigned = computed(() => props.players.filter(p => !groupOf.value.has(p.name)).sort(byJobThenDamage))
const pool = computed(() => unassigned.value.filter(p => !jobFilter.value || p.job === jobFilter.value))
const poolJobs = computed(() => {
  const counts = {}
  unassigned.value.forEach(p => { counts[p.job] = (counts[p.job] || 0) + 1 })
  return Object.entries(counts).map(([job, count]) => ({ job, count })).sort((a, b) => jobOrder(a.job) - jobOrder(b.job))
})
// 未分組依職業分段（pool 已依職業排序）
const poolSections = computed(() => {
  const map = new Map()
  pool.value.forEach(p => {
    if (!map.has(p.job)) map.set(p.job, [])
    map.get(p.job).push(p)
  })
  return [...map.entries()].map(([job, list]) => ({ job, list }))
})
const chipTitle = (p) => `${p.name}（${p.job}）· 玩家傷害 ${formatStat(p.pvp)} · 治療 ${formatStat(p.heal)}`
const allPoolSelected = computed(() => pool.value.length > 0 && pool.value.every(p => selected.value.has(p.name)))
const selectedInGroups = computed(() => [...selected.value].filter(n => groupOf.value.has(n)).length)
const selectedOutside = (g) => [...selected.value].filter(n => groupOf.value.get(n) !== g.id).length

const groupPlayers = (g) => g.names.map(n => playerByName.value.get(n)).filter(Boolean).sort(byJobThenDamage)
const jobsOf = (g) => {
  const counts = {}
  groupPlayers(g).forEach(p => { counts[p.job] = (counts[p.job] || 0) + 1 })
  return Object.entries(counts).map(([job, count]) => ({ job, count })).sort((a, b) => jobOrder(a.job) - jobOrder(b.job))
}

const toggle = (name) => {
  const next = new Set(selected.value)
  if (next.has(name)) next.delete(name)
  else next.add(name)
  selected.value = next
}

const selectPool = () => {
  const next = new Set(selected.value)
  if (allPoolSelected.value) pool.value.forEach(p => next.delete(p.name))
  else pool.value.forEach(p => next.add(p.name))
  selected.value = next
}

// 把玩家移到指定團隊（targetId 為 null 時移回未分組）
const moveNames = (list, targetId) => {
  const moving = new Set(list)
  draft.value.forEach(g => { g.names = g.names.filter(n => !moving.has(n)) })
  if (targetId) {
    const target = draft.value.find(g => g.id === targetId)
    if (target) target.names.push(...list.filter(n => playerByName.value.has(n)))
  }
  selected.value = new Set()
}

// 拖曳已選取的玩家時，一起搬動所有已選取的玩家
const onDragStart = (e, name) => {
  dragNames = selected.value.has(name) ? [...selected.value] : [name]
  e.dataTransfer.effectAllowed = 'move'
  e.dataTransfer.setData('text/plain', name)
}
const onDragEnd = () => { dropTarget.value = null }
const onDragLeave = (e, key) => {
  if (dropTarget.value === key && !e.currentTarget.contains(e.relatedTarget)) dropTarget.value = null
}
const onDrop = (targetId) => {
  dropTarget.value = null
  if (!dragNames.length) return
  moveNames(dragNames, targetId)
  dragNames = []
}

const addGroup = () => { draft.value.push(makeGroup(draft.value)) }
const removeGroup = (g) => {
  if (g.names.length && !confirm(`要刪除「${g.name}」嗎？裡面的 ${g.names.length} 位玩家會移回未分組。`)) return
  draft.value = draft.value.filter(x => x.id !== g.id)
}
const cycleColor = (g) => {
  const i = GROUP_COLORS.indexOf(g.color)
  g.color = GROUP_COLORS[(i + 1) % GROUP_COLORS.length]
}

const replaceDraft = (list, label) => {
  if (assignedCount.value && !confirm(`要用${label}取代目前的分組嗎？`)) return
  draft.value = list
  selected.value = new Set()
}
const importRoster = (level) => {
  const list = (props.rosterGroups?.[level] || []).map((g, i) => ({ id: newGroupId(), name: g.name.slice(0, 20), color: GROUP_COLORS[i % GROUP_COLORS.length], names: [...g.names] }))
  replaceDraft(cleanGroups(list, names.value), '排表的分組')
}
const copyFrom = (src) => {
  const list = cleanGroups(JSON.parse(JSON.stringify(src.groups)), names.value)
  if (!list.some(g => g.names.length)) return notify(`${src.label}的分組裡沒有這場有上場的玩家。`, 'warning')
  replaceDraft(list, src.label + '的分組')
}
const clearAll = () => {
  draft.value.forEach(g => { g.names = [] })
  selected.value = new Set()
}

const save = () => {
  const list = cleanGroups(draft.value, names.value)
  const dupe = list.find((g, i) => list.findIndex(x => x.name === g.name) !== i)
  if (dupe) return notify(`有兩個團隊都叫「${dupe.name}」，請改成不同名稱。`, 'warning')
  emit('save', list)
}
</script>

<style scoped>
.group-editor { display: flex; flex-direction: column; gap: 12px; }
.ge-toolbar { display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap; align-items: center; }
.ge-tools-left, .ge-tools-right { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
.ge-hint { margin: 0; font-size: 12px; color: var(--c-muted); line-height: 1.6; }
.ge-save-hint { margin-left: 6px; color: var(--c-faint); }
.ge-body { display: grid; grid-template-columns: minmax(260px, 340px) 1fr; gap: 16px; align-items: stretch; }

.ge-pool, .ge-group { background: var(--c-surface-2); border: 1px dashed var(--c-border-strong); border-radius: 10px; padding: 12px; display: flex; flex-direction: column; gap: 10px; transition: border-color 0.15s, background 0.15s; }
/* 未分組：固定高度的長欄，只有名單捲動 */
.ge-pool { position: sticky; top: 8px; height: min(78vh, 760px); min-height: 420px; }
.ge-pool.drop-on, .ge-group.drop-on { border-color: #3b82f6; background: var(--c-primary-soft); }
.ge-pool-head { display: flex; justify-content: space-between; align-items: center; gap: 6px; font-size: 14px; color: var(--c-text); }
.ge-pool-actions { display: flex; gap: 4px; }
.ge-count { display: inline-block; min-width: 20px; padding: 0 6px; border-radius: 9px; background: var(--c-surface-4); color: var(--c-text-3); font-size: 11px; text-align: center; font-weight: bold; }
.ge-jobs { display: flex; flex-wrap: wrap; gap: 5px; padding-bottom: 10px; border-bottom: 1px solid var(--c-border); }
.ge-job { display: inline-flex; align-items: center; gap: 2px; border: 1px solid var(--c-border-strong); background: var(--c-surface); color: var(--c-text-3); border-radius: 12px; padding: 2px 8px 2px 4px; font-size: 11px; cursor: pointer; }
.ge-job:first-child { padding-left: 8px; }
.ge-job img { width: 16px; height: 16px; }
.ge-job.active { border-color: #3b82f6; color: var(--c-primary-text); background: var(--c-primary-soft); }
.ge-pool-list { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 14px; padding-right: 2px; }
.ge-sec { display: flex; flex-direction: column; gap: 6px; }
.ge-sec-head { display: flex; align-items: center; gap: 5px; font-size: 12px; font-weight: bold; color: var(--c-text-2); }
.ge-sec-head img { width: 18px; height: 18px; }
.ge-sec-count { color: var(--c-faint); font-weight: normal; }

/* 名字排成整齊的格子，名字太長時以「…」收尾（滑鼠移上去看完整名字） */
.ge-chips { display: grid; grid-template-columns: repeat(auto-fill, minmax(122px, 1fr)); gap: 6px; }
.ge-chip { display: flex; align-items: center; gap: 5px; min-width: 0; background: var(--c-surface); border: 1px solid var(--c-border); color: var(--c-text); border-radius: 7px; padding: 6px 8px 6px 6px; font-size: 13px; line-height: 1.2; cursor: grab; user-select: none; }
.ge-chip img { width: 18px; height: 18px; flex-shrink: 0; }
.ge-chip-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ge-chip:hover { border-color: var(--c-border-strong); }
.ge-chip.picked { border-color: #3b82f6; background: var(--c-primary-soft-2); color: var(--c-primary-text); font-weight: bold; }
.ge-empty { margin: 6px 0; width: 100%; text-align: center; font-size: 12px; color: var(--c-faint); line-height: 1.6; }
.ge-empty .mdi { font-size: 26px; }

.ge-groups-wrap { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.ge-groups-head { display: flex; align-items: center; gap: 10px; font-size: 14px; color: var(--c-text); min-height: 30px; }
.ge-groups-sub { font-size: 12px; color: var(--c-muted); }
.ge-groups-head .ge-add { margin-left: auto; }
/* 團隊卡片撐滿寬度、同一排等高；只有一排時拉到和未分組一樣長 */
.ge-groups { flex: 1; display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); grid-auto-rows: minmax(340px, 1fr); gap: 14px; align-items: stretch; }
.ge-group { border-style: solid; border-color: var(--c-border); border-top: 4px solid var(--g-color); }
.ge-group.drop-on { border-color: #3b82f6; border-top-color: var(--g-color); }
.ge-drop { flex: 1; display: flex; flex-direction: column; }
.ge-drop.empty { justify-content: center; border: 2px dashed var(--c-border); border-radius: 8px; }
.ge-group.drop-on .ge-drop.empty { border-color: #3b82f6; }
.ge-group-head { display: flex; align-items: center; gap: 6px; }
.ge-color { width: 16px; height: 16px; border-radius: 50%; border: 2px solid var(--c-surface); box-shadow: 0 0 0 1px var(--c-border-strong); background: var(--g-color); cursor: pointer; flex-shrink: 0; padding: 0; }
.ge-name { flex: 1; min-width: 0; border: 1px solid transparent; background: transparent; color: var(--c-text); font-weight: bold; font-size: 14px; padding: 4px 5px; border-radius: 4px; }
.ge-name:hover, .ge-name:focus { border-color: var(--c-border-strong); background: var(--c-surface); outline: none; }
.ge-del { border: none; background: none; color: var(--c-faint); cursor: pointer; font-size: 15px; padding: 0 2px; }
.ge-del:hover { color: var(--c-danger-text); }
.btn-move { border: 1px dashed #3b82f6; background: var(--c-primary-soft); color: var(--c-primary-text); border-radius: 6px; padding: 4px 8px; font-size: 12px; cursor: pointer; }
.ge-group-jobs { display: flex; flex-wrap: wrap; gap: 6px; font-size: 11px; color: var(--c-muted); border-top: 1px dashed var(--c-border); padding-top: 6px; }
.ge-group-jobs span { display: inline-flex; align-items: center; gap: 1px; }
.ge-group-jobs img { width: 14px; height: 14px; }
.btn-tool.ge-add { border-style: dashed; color: var(--c-primary-text); }
.btn-tool.ge-add:hover { border-color: #3b82f6; background: var(--c-primary-soft); }

.btn-tool { border: 1px solid var(--c-border-strong); background: var(--c-surface); color: var(--c-text-2); border-radius: 6px; padding: 6px 10px; font-size: 12px; cursor: pointer; display: inline-flex; gap: 4px; align-items: center; }
.btn-tool:hover { background: var(--c-surface-3); }
.btn-tool:disabled { opacity: 0.5; cursor: not-allowed; }
.btn-mini { border: 1px solid var(--c-border-strong); background: var(--c-surface); color: var(--c-text-3); border-radius: 5px; padding: 2px 7px; font-size: 11px; cursor: pointer; }
.btn-primary { background: #3b82f6; color: #ffffff; border: none; padding: 7px 16px; border-radius: 6px; font-size: 13px; cursor: pointer; font-weight: 500; }
.btn-primary:disabled { opacity: 0.6; cursor: not-allowed; }
.btn-secondary { background: var(--c-surface-3); color: var(--c-text-2); border: 1px solid var(--c-border-strong); padding: 6px 14px; border-radius: 6px; font-size: 13px; cursor: pointer; }

@media (max-width: 720px) {
  .ge-body { grid-template-columns: 1fr; }
  .ge-pool { position: static; height: auto; min-height: 0; max-height: 50vh; }
  .ge-groups { grid-auto-rows: minmax(180px, auto); }
  .ge-chips { grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); }
}
</style>
