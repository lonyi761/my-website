<template>
  <div class="job-compare">
    <div class="jc-head">
      <h3 class="jc-title"><i class="mdi mdi-account-group"></i> 職業對比 <small>每格為「<span class="my">我方</span> ｜ <span class="opp">對方</span>」的{{ mode === 'avg' ? '每人平均' : '職業合計' }}，較好的一方加粗</small></h3>
      <div class="seg">
        <button :class="{ active: mode === 'total' }" title="該職業所有人加總" @click="mode = 'total'">職業合計</button>
        <button :class="{ active: mode === 'avg' }" title="該職業的合計 ÷ 人數" @click="mode = 'avg'">職業平均</button>
      </div>
    </div>

    <!-- 篩選要比較的職業 -->
    <div class="jc-filter">
      <button :class="['jc-job', 'all', { active: !picked.length }]" @click="picked = []">全部職業</button>
      <button
        v-for="r in allRows"
        :key="r.job"
        :class="['jc-job', { active: picked.includes(r.job) }]"
        :title="r.job + '：我方 ' + (r.my?.count || 0) + ' 人、對方 ' + (r.opp?.count || 0) + ' 人'"
        @click="toggleJob(r.job)"
      >
        <img v-if="schoolIcon(r.job)" :src="schoolIcon(r.job)" alt="" />{{ r.job }}
        <span class="cnt"><span class="my">{{ r.my?.count || 0 }}</span>:<span class="opp">{{ r.opp?.count || 0 }}</span></span>
      </button>
      <label class="jc-both"><input v-model="bothOnly" type="checkbox" /> 只看雙方都有的職業</label>
    </div>

    <div class="table-scroll">
      <table class="jc-table">
        <thead>
          <tr>
            <th class="left">職業</th>
            <th>人數</th>
            <th v-for="c in COLUMNS" :key="c.key">{{ c.label }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in rows" :key="r.job">
            <td class="left job-cell"><img v-if="schoolIcon(r.job)" :src="schoolIcon(r.job)" alt="" />{{ r.job }}</td>
            <td class="pair"><span class="my">{{ r.my?.count || 0 }}</span><span class="sep">｜</span><span class="opp">{{ r.opp?.count || 0 }}</span></td>
            <td v-for="c in COLUMNS" :key="c.key" class="pair">
              <span :class="['my', { lead: better(r, c) === 'my' }]">{{ fmt(val(r.my, c.key), c) }}</span><span class="sep">｜</span><span :class="['opp', { lead: better(r, c) === 'opp' }]">{{ fmt(val(r.opp, c.key), c) }}</span>
            </td>
          </tr>
          <tr v-if="!rows.length"><td :colspan="2 + COLUMNS.length" class="empty-cell">沒有符合條件的職業</td></tr>
        </tbody>
        <tfoot v-if="rows.length > 1">
          <tr>
            <td class="left">{{ picked.length || bothOnly ? '所選職業' : '全體' }}{{ mode === 'avg' ? '平均' : '合計' }}</td>
            <td class="pair"><span class="my">{{ footer.my.count }}</span><span class="sep">｜</span><span class="opp">{{ footer.opp.count }}</span></td>
            <td v-for="c in COLUMNS" :key="c.key" class="pair">
              <span :class="['my', { lead: better(footer, c) === 'my' }]">{{ fmt(val(footer.my, c.key), c) }}</span><span class="sep">｜</span><span :class="['opp', { lead: better(footer, c) === 'opp' }]">{{ fmt(val(footer.opp, c.key), c) }}</span>
            </td>
          </tr>
        </tfoot>
      </table>
    </div>

    <!-- 單項敵我長條圖 -->
    <div v-if="rows.length" class="jc-chart">
      <div class="jc-chart-head">
        <span class="jc-chart-title">敵我比較：</span>
        <div class="seg small">
          <button v-for="c in COLUMNS" :key="c.key" :class="{ active: chartKey === c.key }" @click="chartKey = c.key">{{ c.label }}</button>
        </div>
        <span class="legend"><span class="sw my"></span>{{ myName || '我方' }}<span class="sw opp"></span>{{ oppName || '對方' }}</span>
      </div>
      <div v-for="r in rows" :key="'bar_' + r.job" class="jc-bar-row">
        <span class="jc-bar-job"><img v-if="schoolIcon(r.job)" :src="schoolIcon(r.job)" alt="" />{{ r.job }}</span>
        <div class="jc-bars">
          <div class="jc-bar my"><div class="track"><span :style="{ width: barPct(val(r.my, chartKey)) + '%' }"></span></div><em :class="{ lead: better(r, chartCol) === 'my' }">{{ fmt(val(r.my, chartKey), chartCol) }}</em></div>
          <div class="jc-bar opp"><div class="track"><span :style="{ width: barPct(val(r.opp, chartKey)) + '%' }"></span></div><em :class="{ lead: better(r, chartCol) === 'opp' }">{{ fmt(val(r.opp, chartKey), chartCol) }}</em></div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
// 職業對比：敵我雙方各職業的每人平均或合計，可篩選要比較的職業
import { ref, computed } from 'vue'
import { formatStat, STAT_FIELDS } from '../../../utils/matchStatsCsv'
import { jobSummary } from '../../../utils/matchMetrics'
import { SCHOOLS, getSchoolImg } from '../../../constants/schools'

const props = defineProps({
  my: { type: Array, required: true },
  opp: { type: Array, required: true },
  myName: { type: String, default: '' },
  oppName: { type: String, default: '' }
})

const COLUMNS = [
  { key: 'kills', label: '擊敗', dec: true }, { key: 'qq', label: '清泉(殺)', dec: true }, { key: 'assists', label: '助攻', dec: true },
  { key: 'pvp', label: '玩家傷害' }, { key: 'bld', label: '建築傷害' },
  { key: 'heal', label: '治療' }, { key: 'tank', label: '承傷' },
  { key: 'heavy', label: '重傷', dec: true, lowerIsBetter: true }
]

// total：職業合計（預設，優先看）；avg：每人平均
const mode = ref('total')
// 選取要比較的職業；空陣列＝全部
const picked = ref([])
const bothOnly = ref(false)
const chartKey = ref('pvp')
const chartCol = computed(() => COLUMNS.find(c => c.key === chartKey.value))

const schoolIcon = (job) => getSchoolImg(SCHOOLS.find(s => s.name === job)?.file)
const jobOrder = (job) => {
  const i = SCHOOLS.findIndex(s => s.name === job)
  return i < 0 ? 99 : i
}

const allRows = computed(() => {
  const my = Object.fromEntries(jobSummary(props.my).map(r => [r.job, r]))
  const opp = Object.fromEntries(jobSummary(props.opp).map(r => [r.job, r]))
  return [...new Set([...Object.keys(my), ...Object.keys(opp)])]
    .sort((a, b) => jobOrder(a) - jobOrder(b))
    .map(job => ({ job, my: my[job], opp: opp[job] }))
})

const rows = computed(() => allRows.value
  .filter(r => !picked.value.length || picked.value.includes(r.job))
  .filter(r => !bothOnly.value || (r.my && r.opp)))

const toggleJob = (job) => {
  picked.value = picked.value.includes(job) ? picked.value.filter(j => j !== job) : [...picked.value, job]
}

// 所選職業的加總（平均＝加總 ÷ 人數）
const sumSide = (side) => {
  const list = rows.value.map(r => r[side]).filter(Boolean)
  const count = list.reduce((s, r) => s + r.count, 0)
  const totals = Object.fromEntries(STAT_FIELDS.map(f => [f.key, list.reduce((s, r) => s + r.totals[f.key], 0)]))
  const avg = Object.fromEntries(STAT_FIELDS.map(f => [f.key, count ? totals[f.key] / count : 0]))
  return { count, totals, avg }
}
const footer = computed(() => ({ my: sumSide('my'), opp: sumSide('opp') }))

const val = (side, key) => (side ? (mode.value === 'avg' ? side.avg[key] : side.totals[key]) : undefined)

const better = (r, c) => {
  if (!r.my || !r.opp || !r.my.count || !r.opp.count) return ''
  const a = val(r.my, c.key)
  const b = val(r.opp, c.key)
  if (a === b) return ''
  return (c.lowerIsBetter ? a < b : a > b) ? 'my' : 'opp'
}

const fmt = (v, c) => {
  if (v === undefined) return '—'
  const n = Number(v) || 0
  if (!n) return '0'
  if (c.dec) return Number.isInteger(n) ? n.toLocaleString() : n.toFixed(1)
  return formatStat(Math.round(n))
}

// 長條圖以目前顯示的職業中最大值為 100%
const chartMax = computed(() => Math.max(0, ...rows.value.flatMap(r => [val(r.my, chartKey.value) || 0, val(r.opp, chartKey.value) || 0])))
const barPct = (v) => (chartMax.value ? Math.round(((Number(v) || 0) / chartMax.value) * 100) : 0)
</script>

<style scoped>
.job-compare { display: flex; flex-direction: column; gap: 10px; }
.jc-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
.jc-title { margin: 0; font-size: 14px; color: var(--c-text); display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
.jc-title small { font-weight: normal; color: var(--c-faint); font-size: 12px; margin-left: 6px; }
.my { color: #3b82f6; }
.opp { color: #ef4444; }
.seg { display: inline-flex; border: 1px solid var(--c-border-strong); border-radius: 6px; overflow: hidden; flex-wrap: wrap; }
.seg button { background: var(--c-surface); border: none; color: var(--c-muted); font-size: 12px; padding: 5px 12px; cursor: pointer; }
.seg button + button { border-left: 1px solid var(--c-border-strong); }
.seg button.active { background: var(--c-primary-soft); color: var(--c-primary-text); font-weight: bold; }
.seg.small button { padding: 3px 9px; }

.jc-filter { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.jc-job { display: inline-flex; align-items: center; gap: 4px; border: 1px solid var(--c-border-strong); background: var(--c-surface); color: var(--c-text-3); border-radius: 14px; padding: 2px 9px 2px 4px; font-size: 12px; cursor: pointer; }
.jc-job.all { padding-left: 10px; }
.jc-job img { width: 18px; height: 18px; }
.jc-job .cnt { font-size: 11px; font-weight: bold; }
.jc-job.active { border-color: #3b82f6; background: var(--c-primary-soft); color: var(--c-primary-text); font-weight: bold; }
.jc-both { font-size: 12px; color: var(--c-muted); display: inline-flex; align-items: center; gap: 4px; margin-left: 4px; cursor: pointer; }

.table-scroll { overflow-x: auto; }
.jc-table { width: 100%; border-collapse: collapse; font-size: 12.5px; white-space: nowrap; }
.jc-table th, .jc-table td { padding: 7px 10px; border-bottom: 1px solid var(--c-border-soft); text-align: center; }
.jc-table th { background: var(--c-surface-2); color: var(--c-muted); font-weight: 600; }
.jc-table .left { text-align: left; }
.jc-table tfoot td { background: var(--c-surface-2); font-weight: bold; color: var(--c-text); }
.job-cell { font-weight: bold; color: var(--c-text); }
.job-cell img { width: 20px; height: 20px; vertical-align: -5px; margin-right: 6px; }
.pair .sep { color: var(--c-faint-2); margin: 0 4px; }
.pair span:not(.lead):not(.sep) { opacity: 0.7; }
.pair .lead { font-weight: bold; opacity: 1; }
.empty-cell { color: var(--c-faint); padding: 20px; }

.jc-chart { display: flex; flex-direction: column; gap: 6px; border-top: 1px dashed var(--c-border); padding-top: 10px; }
.jc-chart-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 4px; }
.jc-chart-title { font-size: 12px; color: var(--c-muted); font-weight: bold; }
.legend { margin-left: auto; font-size: 12px; color: var(--c-muted); display: inline-flex; align-items: center; gap: 4px; }
.sw { display: inline-block; width: 10px; height: 10px; border-radius: 2px; margin-left: 6px; }
.sw.my { background: #3b82f6; }
.sw.opp { background: #ef4444; }
.jc-bar-row { display: grid; grid-template-columns: 76px 1fr; gap: 8px; align-items: center; }
.jc-bar-job { font-size: 12px; color: var(--c-text-2); display: inline-flex; align-items: center; gap: 3px; white-space: nowrap; }
.jc-bar-job img { width: 16px; height: 16px; }
.jc-bars { display: flex; flex-direction: column; gap: 2px; }
.jc-bar { display: grid; grid-template-columns: 1fr 64px; align-items: center; gap: 6px; height: 12px; }
.jc-bar .track { height: 100%; }
.jc-bar span { display: block; height: 100%; border-radius: 0 3px 3px 0; min-width: 1px; }
.jc-bar.my span { background: #3b82f6; }
.jc-bar.opp span { background: #ef4444; }
.jc-bar em { font-style: normal; font-size: 11px; color: var(--c-faint); white-space: nowrap; font-variant-numeric: tabular-nums; }
.jc-bar em.lead { color: var(--c-text); font-weight: bold; }
</style>
