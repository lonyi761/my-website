<template>
  <div class="team-compare">
    <div class="tc-head">
      <h3 class="tc-title"><i class="mdi mdi-account-multiple-outline"></i> 團隊對比 <small>依{{ hasRosterSource ? '排表或' : '' }}自訂分組，比較我方各團隊的表現</small></h3>
      <div v-if="!editing" class="tc-controls">
        <div v-if="hasRosterSource" class="seg" title="分組來源">
          <button :class="{ active: source === 'roster' }" @click="emit('update:source', 'roster')">排表分組</button>
          <button :class="{ active: source === 'custom' }" @click="emit('update:source', 'custom')">自訂分組</button>
        </div>
        <div v-if="source === 'roster' && rosterGroups.squads.length" class="seg" title="分組單位">
          <button :class="{ active: level === 'teams' }" @click="level = 'teams'">依團</button>
          <button :class="{ active: level === 'squads' }" @click="level = 'squads'">依小隊</button>
        </div>
        <div class="seg" title="數值">
          <button :class="{ active: mode === 'total' }" @click="mode = 'total'">合計</button>
          <button :class="{ active: mode === 'avg' }" @click="mode = 'avg'">每人平均</button>
        </div>
        <button v-if="source === 'custom' && baseGroups.length" class="btn-tool" @click="editing = true"><i class="mdi mdi-pencil-outline"></i> 編輯分組</button>
      </div>
    </div>

    <GroupEditor
      v-if="editing"
      :players="players"
      :groups="customList"
      :roster-groups="hasRosterSource ? rosterGroups : null"
      :copy-sources="copySources"
      :can-save="canSave"
      :saving="saving"
      :save-hint="canSave ? saveHint : '沒有編輯權限：分組只在這次瀏覽有效，重新整理後就會消失。'"
      @save="onSave"
      @cancel="editing = false"
    />

    <div v-else-if="source === 'roster' && !baseGroups.length" class="tc-empty">
      <i class="mdi mdi-table-off"></i>
      <p>這場聯賽的排表沒有分組，或排表上的成員都沒有對應到這場的玩家。</p>
      <button class="btn-primary" @click="emit('update:source', 'custom')">改用自訂分組</button>
    </div>

    <div v-else-if="source === 'custom' && !baseGroups.length" class="tc-empty">
      <i class="mdi mdi-account-group-outline"></i>
      <p>還沒有自訂分組。把這場的玩家拖進團隊（例如進攻一隊、進攻二隊、防守），就能互相比較。</p>
      <button class="btn-primary" @click="editing = true"><i class="mdi mdi-plus"></i> 開始分組</button>
    </div>

    <template v-else>
      <!-- 要比較的團隊 -->
      <div class="tc-chips">
        <span class="tc-chips-label">比較：</span>
        <button
          v-for="g in chips"
          :key="g.key"
          :class="['tc-chip', { active: picked.includes(g.key), ghost: g.key === REST || g.key === OPP }]"
          :style="{ '--g-color': g.color }"
          :disabled="!g.summary.count"
          @click="togglePick(g.key)"
        ><span class="dot"></span>{{ g.name }} <b>{{ g.summary.count }}</b></button>
        <button class="btn-text" @click="picked = defaultPicked()">重設</button>
      </div>

      <p v-if="columns.length < 2" class="tc-note">再選一個團隊就能並排比較。</p>

      <div class="table-scroll">
        <table class="tc-table">
          <thead>
            <tr>
              <th class="left">{{ mode === 'total' ? '合計' : '每人平均' }}</th>
              <th v-for="c in columns" :key="c.key" :style="{ '--g-color': c.color }" class="col-head"><span class="dot"></span>{{ c.name }}</th>
              <th v-if="columns.length === 2" class="diff-head" :title="'「' + columns[0].name + '」比「' + columns[1].name + '」多或少幾 %'">差距</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in tableRows" :key="row.key">
              <td class="left metric">{{ row.label }}</td>
              <td v-for="(cell, i) in row.cells" :key="columns[i].key" :class="['val', { lead: cell.lead }]" :style="{ '--g-color': columns[i].color }">
                <span class="num">{{ cell.text }}</span>
                <span v-if="cell.share" class="share">{{ cell.share }}</span>
                <span v-if="row.bar" class="bar"><span :style="{ width: cell.pct + '%' }"></span></span>
              </td>
              <td v-if="columns.length === 2" :class="['diff', row.diffClass]">{{ row.diff }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="tc-note">
        粗體為該項最好的一方（重傷以少為佳）。{{ mode === 'total' ? '合計下方的 % 為佔我方全體的比例。' : '每人平均＝合計 ÷ 人數，人數不同的團隊也能公平比較。' }}
      </p>

      <!-- 各團隊成員 -->
      <div class="tc-cards">
        <div v-for="c in cardGroups" :key="c.key" class="tc-card" :style="{ '--g-color': c.color }">
          <div class="tc-card-head">
            <span class="dot"></span><b>{{ c.name }}</b><span class="tc-card-count">{{ c.summary.count }} 人</span>
            <span class="tc-card-jobs">
              <span v-for="j in jobList(c.summary.jobs)" :key="j.job" :title="j.job"><img v-if="schoolIcon(j.job)" :src="schoolIcon(j.job)" alt="" /><template v-else>{{ j.job }}</template>{{ j.count }}</span>
            </span>
          </div>
          <table class="tc-members">
            <thead><tr><th class="left">玩家</th><th>擊敗</th><th>玩家傷害</th><th>建築傷害</th><th>治療</th><th>承傷</th></tr></thead>
            <tbody>
              <tr v-for="p in sortedPlayers(c.players)" :key="p.name">
                <td class="left"><img v-if="schoolIcon(p.job)" :src="schoolIcon(p.job)" alt="" />{{ p.name }}</td>
                <td>{{ p.kills || '—' }}</td>
                <td>{{ p.pvp ? formatStat(p.pvp) : '—' }}</td>
                <td>{{ p.bld ? formatStat(p.bld) : '—' }}</td>
                <td>{{ p.heal ? formatStat(p.heal) : '—' }}</td>
                <td>{{ p.tank ? formatStat(p.tank) : '—' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup>
// 團隊對比：我方玩家依排表的團／小隊，或自訂分組，並排比較合計與每人平均
import { ref, computed, watch } from 'vue'
import { formatStat, STAT_FIELDS } from '../../../utils/matchStatsCsv'
import { cleanGroups, summarizePlayers } from '../../../utils/teamGroups'
import { SCHOOLS, getSchoolImg } from '../../../constants/schools'
import GroupEditor from './GroupEditor.vue'

const props = defineProps({
  players: { type: Array, required: true },
  oppPlayers: { type: Array, default: () => [] },
  oppName: { type: String, default: '' },
  // { teams, squads }（rosterGroupsFor 的結果）；沒有排表功能的頁面（快速分析）傳 null
  rosterGroups: { type: Object, default: null },
  customGroups: { type: Array, default: () => [] },
  // roster：排表分組；custom：自訂分組
  source: { type: String, default: 'custom' },
  canSave: { type: Boolean, default: false },
  // 保存自訂分組：async (groups) => 是否成功；沒有編輯權限時不會呼叫
  saveGroups: { type: Function, default: null },
  saveHint: { type: String, default: '' },
  copySources: { type: Array, default: () => [] }
})
const emit = defineEmits(['update:source'])

const REST = '__rest__'
const OPP = '__opp__'
const STAT_COUNT_KEYS = ['kills', 'assists', 'heavy', 'feather', 'bone']

const level = ref('teams')
const mode = ref('total')
const editing = ref(false)
const saving = ref(false)
// 沒有編輯權限時，分組只留在這次瀏覽
const localGroups = ref(null)

const hasRosterSource = computed(() => !!props.rosterGroups)
const playerByName = computed(() => new Map(props.players.map(p => [p.name, p])))
const customList = computed(() => localGroups.value || cleanGroups(props.customGroups, props.players.map(p => p.name)))

const baseGroups = computed(() => {
  const list = props.source === 'roster' && props.rosterGroups
    ? props.rosterGroups[level.value] || []
    : customList.value.filter(g => g.names.length).map(g => ({ key: g.id, name: g.name, color: g.color, names: g.names }))
  return list.map(g => {
    const players = g.names.map(n => playerByName.value.get(n)).filter(Boolean)
    return { ...g, players, summary: summarizePlayers(players) }
  })
})

const chips = computed(() => {
  const grouped = new Set(baseGroups.value.flatMap(g => g.names))
  const rest = props.players.filter(p => !grouped.has(p.name))
  return [
    ...baseGroups.value,
    { key: REST, name: props.source === 'roster' ? '未排表／候補' : '未分組', color: '#94a3b8', players: rest, summary: summarizePlayers(rest) },
    { key: OPP, name: (props.oppName || '對方') + '（全體）', color: '#ef4444', players: props.oppPlayers, summary: summarizePlayers(props.oppPlayers) }
  ]
})

// 預設比較所有團隊；只有一個團隊時加上未分組的玩家
const defaultPicked = () => {
  const keys = baseGroups.value.map(g => g.key)
  const rest = chips.value.find(c => c.key === REST)
  if (keys.length < 2 && rest?.summary.count) keys.push(REST)
  return keys
}
const picked = ref([])
watch(() => baseGroups.value.map(g => g.key).join('|'), () => { picked.value = defaultPicked() }, { immediate: true })

const togglePick = (key) => {
  picked.value = picked.value.includes(key) ? picked.value.filter(k => k !== key) : [...picked.value, key]
}

const columns = computed(() => chips.value.filter(c => picked.value.includes(c.key) && c.summary.count))
const cardGroups = computed(() => columns.value.filter(c => c.key !== OPP))
const myTotals = computed(() => summarizePlayers(props.players).totals)

const valueOf = (c, key) => (key === 'count' ? c.summary.count : mode.value === 'total' ? c.summary.totals[key] : c.summary.avg[key])

const formatValue = (v, key) => {
  const n = Number(v) || 0
  if (key === 'count') return String(n)
  if (!n) return '—'
  if (STAT_COUNT_KEYS.includes(key) || key === 'res') {
    if (Number.isInteger(n)) return n.toLocaleString()
    return n >= 1000 ? formatStat(Math.round(n)) : n.toFixed(1)
  }
  return formatStat(Math.round(n))
}

const pctText = (v) => (!v ? '0' : Math.abs(v) >= 10 ? Math.round(v) : v.toFixed(1)) + '%'

const tableRows = computed(() => {
  const metrics = [{ key: 'count', label: '人數' }, ...STAT_FIELDS]
  return metrics.map(f => {
    const values = columns.value.map(c => Number(valueOf(c, f.key)) || 0)
    const max = Math.max(0, ...values)
    const distinct = new Set(values).size > 1
    const best = f.lowerIsBetter ? Math.min(...values) : max
    const cells = columns.value.map((c, i) => {
      const v = values[i]
      const showShare = mode.value === 'total' && f.key !== 'count' && c.key !== OPP && myTotals.value[f.key] > 0 && v > 0
      return {
        text: formatValue(v, f.key),
        pct: max ? Math.round((v / max) * 100) : 0,
        lead: f.key !== 'count' && columns.value.length > 1 && distinct && v === best,
        share: showShare ? '佔 ' + pctText((v / myTotals.value[f.key]) * 100) : ''
      }
    })
    let diff = ''
    let diffClass = ''
    if (columns.value.length === 2) {
      const [a, b] = values
      if (b) {
        const d = ((a - b) / b) * 100
        diff = (d > 0 ? '+' : '') + pctText(d)
        if (Math.abs(d) >= 0.5 && f.key !== 'count') diffClass = (f.lowerIsBetter ? d < 0 : d > 0) ? 'good' : 'bad'
      } else diff = a ? '—' : '0'
    }
    return { key: f.key, label: f.label, bar: f.key !== 'count', cells, diff, diffClass }
  })
})

const jobOrder = (job) => {
  const i = SCHOOLS.findIndex(s => s.name === job)
  return i < 0 ? 99 : i
}
const schoolIcon = (job) => getSchoolImg(SCHOOLS.find(s => s.name === job)?.file)
const jobList = (jobs) => Object.entries(jobs).map(([job, count]) => ({ job, count })).sort((a, b) => jobOrder(a.job) - jobOrder(b.job))
const sortedPlayers = (list) => [...list].sort((a, b) => (Number(b.pvp) || 0) - (Number(a.pvp) || 0))

const onSave = async (groups) => {
  if (!props.canSave || !props.saveGroups) {
    localGroups.value = groups
    editing.value = false
    return
  }
  saving.value = true
  const ok = await props.saveGroups(groups)
  saving.value = false
  if (ok) {
    localGroups.value = null
    editing.value = false
  }
}
</script>

<style scoped>
.team-compare { display: flex; flex-direction: column; gap: 12px; }
.tc-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; }
.tc-title { margin: 0; font-size: 14px; color: var(--c-text); display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
.tc-title small { font-weight: normal; color: var(--c-faint); font-size: 12px; margin-left: 6px; }
.tc-controls { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.seg { display: inline-flex; border: 1px solid var(--c-border-strong); border-radius: 6px; overflow: hidden; }
.seg button { background: var(--c-surface); border: none; color: var(--c-muted); font-size: 12px; padding: 5px 10px; cursor: pointer; }
.seg button + button { border-left: 1px solid var(--c-border-strong); }
.seg button.active { background: var(--c-primary-soft); color: var(--c-primary-text); font-weight: bold; }

.tc-empty { text-align: center; padding: 30px 16px; color: var(--c-text-3); font-size: 13px; border: 1px dashed var(--c-border-strong); border-radius: 10px; }
.tc-empty .mdi { font-size: 34px; color: var(--c-faint); }
.tc-empty p { margin: 8px 0 14px; }

.tc-chips { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.tc-chips-label { font-size: 12px; color: var(--c-muted); }
.tc-chip { display: inline-flex; align-items: center; gap: 5px; border: 1px solid var(--c-border-strong); background: var(--c-surface); color: var(--c-text-3); border-radius: 14px; padding: 4px 11px; font-size: 12px; cursor: pointer; }
.tc-chip b { font-size: 11px; color: var(--c-faint); }
.tc-chip.active { border-color: var(--g-color); box-shadow: inset 0 0 0 1px var(--g-color); background: var(--c-surface-2); color: var(--c-text); font-weight: bold; }
.tc-chip.active b { color: var(--c-text-3); }
.tc-chip.ghost:not(.active) { border-style: dashed; }
.tc-chip:disabled { opacity: 0.45; cursor: not-allowed; }
.dot { display: inline-block; width: 9px; height: 9px; border-radius: 50%; background: var(--g-color); flex-shrink: 0; }
.tc-note { margin: 0; font-size: 12px; color: var(--c-faint); }

.table-scroll { overflow-x: auto; }
.tc-table { width: 100%; border-collapse: collapse; font-size: 12.5px; white-space: nowrap; }
.tc-table th, .tc-table td { padding: 7px 10px; border-bottom: 1px solid var(--c-border-soft); text-align: right; }
.tc-table th { background: var(--c-surface-2); color: var(--c-muted); font-weight: 600; }
.tc-table .left { text-align: left; }
.col-head { color: var(--c-text) !important; border-bottom: 2px solid var(--g-color) !important; }
.col-head .dot { margin-right: 5px; vertical-align: 0; }
.metric { color: var(--c-text-3); font-weight: 600; }
.val { min-width: 110px; }
.val .num { color: var(--c-text-3); font-variant-numeric: tabular-nums; }
.val.lead .num { color: var(--c-text); font-weight: bold; }
.val .share { display: block; font-size: 10.5px; color: var(--c-faint); }
.val .bar { display: block; height: 4px; margin-top: 3px; background: var(--c-surface-3); border-radius: 2px; overflow: hidden; }
.val .bar span { display: block; height: 100%; margin-left: auto; background: var(--g-color); opacity: 0.75; border-radius: 2px; }
.diff-head { min-width: 64px; }
.diff { color: var(--c-muted); font-variant-numeric: tabular-nums; }
.diff.good { color: var(--c-success-text); font-weight: bold; }
.diff.bad { color: var(--c-danger-text); }

.tc-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 10px; }
.tc-card { border: 1px solid var(--c-border); border-top: 3px solid var(--g-color); border-radius: 8px; padding: 10px; background: var(--c-surface); overflow-x: auto; }
.tc-card-head { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 13px; color: var(--c-text); margin-bottom: 6px; }
.tc-card-count { font-size: 12px; color: var(--c-muted); }
.tc-card-jobs { margin-left: auto; display: flex; gap: 6px; font-size: 11px; color: var(--c-muted); }
.tc-card-jobs span { display: inline-flex; align-items: center; }
.tc-card-jobs img { width: 15px; height: 15px; }
.tc-members { width: 100%; border-collapse: collapse; font-size: 12px; white-space: nowrap; }
.tc-members th, .tc-members td { padding: 4px 6px; text-align: right; border-bottom: 1px solid var(--c-border-soft); }
.tc-members th { color: var(--c-faint); font-weight: 600; font-size: 11px; }
.tc-members .left { text-align: left; color: var(--c-text); }
.tc-members img { width: 15px; height: 15px; vertical-align: -3px; margin-right: 3px; }

.btn-tool { border: 1px solid var(--c-border-strong); background: var(--c-surface); color: var(--c-text-2); border-radius: 6px; padding: 5px 10px; font-size: 12px; cursor: pointer; display: inline-flex; gap: 4px; align-items: center; }
.btn-tool:hover { background: var(--c-surface-3); }
.btn-primary { background: #3b82f6; color: #ffffff; border: none; padding: 7px 16px; border-radius: 6px; font-size: 13px; cursor: pointer; font-weight: 500; }
.btn-text { background: none; border: none; color: var(--c-primary-text); font-size: 12px; cursor: pointer; padding: 0 4px; }
</style>
