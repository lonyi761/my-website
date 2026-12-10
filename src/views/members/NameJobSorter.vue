<template>
  <div class="sorter">
    <p class="sorter-hint">
      <i class="mdi mdi-gesture-tap-hold"></i> 把名字拖到對應的職業；手機或要一次搬很多人時，先點選名字，再按職業上的「移入」。已帶入職業的名字可以再拖去別的職業。
    </p>

    <!-- 未分類 -->
    <section
      :class="['pool', { 'drop-on': dropTarget === POOL }]"
      @dragover.prevent="dropTarget = POOL"
      @dragleave="onDragLeave($event, POOL)"
      @drop.prevent="onDrop('')"
    >
      <div class="pool-head">
        <b>未分類 <span class="count">{{ unsorted.length }}</span></b>
        <div class="pool-actions">
          <button v-if="selectedSorted" class="btn-mini" @click="moveSelected('')">移回已選 {{ selectedSorted }} 人</button>
          <button v-if="unsorted.length" class="btn-mini" @click="toggleSelectPool">{{ allPoolSelected ? '取消全選' : '全選' }}</button>
          <button v-if="selected.size" class="btn-mini danger" title="名字打錯或不用加入的，可以先拿掉" @click="removeSelected">拿掉已選 {{ selected.size }} 人</button>
        </div>
      </div>
      <div class="chips">
        <span
          v-for="it in unsorted"
          :key="it.name"
          :class="['chip', { picked: selected.has(it.name) }]"
          draggable="true"
          @click="toggle(it.name)"
          @dragstart="onDragStart($event, it.name)"
          @dragend="dropTarget = null"
        >{{ it.name }}</span>
        <p v-if="!unsorted.length" class="empty">{{ items.length ? '全部分好了！' : '沒有名字' }}</p>
      </div>
    </section>

    <!-- 職業 -->
    <div class="jobs">
      <section
        v-for="s in SCHOOLS"
        :key="s.name"
        :class="['job', { 'drop-on': dropTarget === s.name }]"
        :style="{ '--job-color': s.color, '--job-bg': s.bg }"
        @dragover.prevent="dropTarget = s.name"
        @dragleave="onDragLeave($event, s.name)"
        @drop.prevent="onDrop(s.name)"
      >
        <div class="job-head">
          <img v-if="getSchoolImg(s.file)" :src="getSchoolImg(s.file)" alt="" />
          <b>{{ s.name }}</b>
          <span class="count">{{ byJob[s.name].length }}</span>
        </div>
        <button v-if="selectedOutside(s.name)" class="btn-move" @click="moveSelected(s.name)"><i class="mdi mdi-arrow-down"></i> 移入 {{ selectedOutside(s.name) }} 人</button>
        <div class="chips">
          <span
            v-for="it in byJob[s.name]"
            :key="it.name"
            :class="['chip', { picked: selected.has(it.name) }]"
            draggable="true"
            @click="toggle(it.name)"
            @dragstart="onDragStart($event, it.name)"
            @dragend="dropTarget = null"
          >{{ it.name }}</span>
        </div>
      </section>
    </div>

    <div class="sorter-footer">
      <span class="summary">
        已分類 <b>{{ sortedCount }}</b> 人<template v-if="unsorted.length">，<span class="warn">還有 {{ unsorted.length }} 人未分類（不會建立，可稍後再加入）</span></template>
      </span>
      <div class="footer-btns">
        <button class="btn-secondary" :disabled="busy" @click="emit('back')">上一步</button>
        <button class="btn-primary" :disabled="busy || !sortedCount" @click="confirm">{{ busy ? '建立中...' : `建立 ${sortedCount} 位成員` }}</button>
      </div>
    </div>
  </div>
</template>

<script setup>
// 把名字拖拽到對應的職業（流派），確認後建立成員
import { ref, computed } from 'vue'
import { SCHOOLS, SCHOOL_NAMES, getSchoolImg } from '../../constants/schools'

const props = defineProps({
  // [{ name, job }]，job 為空字串＝未分類
  entries: { type: Array, required: true },
  busy: { type: Boolean, default: false }
})
const emit = defineEmits(['confirm', 'back'])

const POOL = '__pool__'
const items = ref(props.entries.map(e => ({ name: e.name, job: SCHOOL_NAMES.includes(e.job) ? e.job : '' })))
const selected = ref(new Set())
const dropTarget = ref(null)
let dragNames = []

const unsorted = computed(() => items.value.filter(it => !it.job))
const byJob = computed(() => Object.fromEntries(SCHOOLS.map(s => [s.name, items.value.filter(it => it.job === s.name)])))
const sortedCount = computed(() => items.value.length - unsorted.value.length)
const jobOf = (name) => items.value.find(it => it.name === name)?.job || ''
const selectedSorted = computed(() => [...selected.value].filter(n => jobOf(n)).length)
const selectedOutside = (job) => [...selected.value].filter(n => jobOf(n) !== job).length
const allPoolSelected = computed(() => unsorted.value.length > 0 && unsorted.value.every(it => selected.value.has(it.name)))

const toggle = (name) => {
  const next = new Set(selected.value)
  if (next.has(name)) next.delete(name)
  else next.add(name)
  selected.value = next
}
const toggleSelectPool = () => {
  const next = new Set(selected.value)
  if (allPoolSelected.value) unsorted.value.forEach(it => next.delete(it.name))
  else unsorted.value.forEach(it => next.add(it.name))
  selected.value = next
}

const setJob = (names, job) => {
  const set = new Set(names)
  items.value.forEach(it => { if (set.has(it.name)) it.job = job })
  selected.value = new Set()
}
const moveSelected = (job) => setJob([...selected.value], job)
const removeSelected = () => {
  const set = selected.value
  items.value = items.value.filter(it => !set.has(it.name))
  selected.value = new Set()
}

// 拖曳已選取的名字時，一起搬動所有已選取的名字
const onDragStart = (e, name) => {
  dragNames = selected.value.has(name) ? [...selected.value] : [name]
  e.dataTransfer.effectAllowed = 'move'
  e.dataTransfer.setData('text/plain', name)
}
const onDragLeave = (e, key) => {
  if (dropTarget.value === key && !e.currentTarget.contains(e.relatedTarget)) dropTarget.value = null
}
const onDrop = (job) => {
  dropTarget.value = null
  if (!dragNames.length) return
  setJob(dragNames, job)
  dragNames = []
}

const confirm = () => emit('confirm', items.value.filter(it => it.job).map(it => ({ name: it.name, job: it.job })))
</script>

<style scoped>
.sorter { display: flex; flex-direction: column; gap: 10px; }
.sorter-hint { margin: 0; font-size: 12px; color: var(--c-muted); }
.pool, .job { border: 1px dashed var(--c-border-strong); border-radius: 10px; padding: 8px 10px; background: var(--c-surface-2); display: flex; flex-direction: column; gap: 6px; transition: border-color 0.15s, background 0.15s; }
.pool { min-height: 70px; max-height: 26vh; overflow-y: auto; }
.pool.drop-on, .job.drop-on { border-color: #3b82f6; background: var(--c-primary-soft); }
.pool-head { display: flex; justify-content: space-between; align-items: center; gap: 6px; font-size: 13px; color: var(--c-text); flex-wrap: wrap; }
.pool-actions { display: flex; gap: 4px; flex-wrap: wrap; }
.count { display: inline-block; min-width: 18px; padding: 0 6px; border-radius: 9px; background: var(--c-surface-4); color: var(--c-text-3); font-size: 11px; text-align: center; font-weight: bold; }
.chips { display: flex; flex-wrap: wrap; gap: 4px; align-content: flex-start; }
.chip { background: var(--c-surface); border: 1px solid var(--c-border); color: var(--c-text); border-radius: 6px; padding: 2px 8px; font-size: 12px; cursor: grab; user-select: none; }
.chip:hover { border-color: var(--c-border-strong); }
.chip.picked { border-color: #3b82f6; background: var(--c-primary-soft-2); color: var(--c-primary-text); font-weight: bold; }
.empty { margin: 4px 0; width: 100%; text-align: center; font-size: 12px; color: var(--c-faint); }

.jobs { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; }
.job { border-style: solid; border-color: var(--c-border); border-top: 3px solid var(--job-color); min-height: 92px; padding: 6px 8px; }
.job.drop-on { border-color: #3b82f6; border-top-color: var(--job-color); }
.job-head { display: flex; align-items: center; gap: 4px; font-size: 13px; color: var(--c-text); background: var(--job-bg); margin: -6px -8px 0; padding: 5px 8px; border-radius: 7px 7px 0 0; }
.job-head img { width: 20px; height: 20px; }
.job-head .count { margin-left: auto; }
.btn-move { border: 1px dashed #3b82f6; background: var(--c-primary-soft); color: var(--c-primary-text); border-radius: 6px; padding: 3px 6px; font-size: 11px; cursor: pointer; }
.btn-mini { border: 1px solid var(--c-border-strong); background: var(--c-surface); color: var(--c-text-3); border-radius: 5px; padding: 2px 7px; font-size: 11px; cursor: pointer; }
.btn-mini.danger { color: var(--c-danger-text); }

.sorter-footer { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; padding-top: 4px; }
.summary { font-size: 13px; color: var(--c-text-2); }
.summary .warn { color: var(--c-warn-text); }
.footer-btns { display: flex; gap: 8px; margin-left: auto; }
.btn-primary { background: #3b82f6; color: #ffffff; border: none; padding: 7px 16px; border-radius: 6px; font-size: 13px; cursor: pointer; font-weight: 500; }
.btn-primary:disabled { opacity: 0.5; cursor: not-allowed; }
.btn-secondary { background: var(--c-surface-3); color: var(--c-text-2); border: 1px solid var(--c-border-strong); padding: 6px 14px; border-radius: 6px; font-size: 13px; cursor: pointer; }
.btn-secondary:disabled { opacity: 0.5; cursor: not-allowed; }

@media (max-width: 760px) {
  .jobs { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
