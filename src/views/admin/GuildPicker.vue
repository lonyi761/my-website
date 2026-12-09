<template>
  <div ref="root" class="guild-picker">
    <div
      :class="['picker-trigger', 'tone-' + tone, { disabled, open }]"
      :title="disabled ? disabledHint : ''"
      @click="toggleOpen"
    >
      <div class="chip-list">
        <span v-for="g in selectedGuilds" :key="g.id" class="chip" :title="g.name + '（' + (g.code || '無編碼') + '）'">
          {{ g.name }}<small v-if="g.code">{{ g.code }}</small>
        </span>
        <span v-if="hiddenCount > 0" class="chip chip-hidden" title="這個帳號另外還有你管理範圍以外的幫會，你看不到也不會改到">
          ＋{{ hiddenCount }} 個範圍外幫會
        </span>
        <span v-if="selectedGuilds.length === 0 && hiddenCount === 0" class="placeholder">{{ placeholder }}</span>
      </div>
      <i v-if="!disabled" :class="['mdi', open ? 'mdi-chevron-up' : 'mdi-chevron-down']"></i>
      <i v-else class="mdi mdi-lock-outline"></i>
    </div>

    <div v-if="open" class="picker-dropdown" @click.stop>
      <input ref="searchInput" v-model="keyword" class="picker-search" placeholder="搜尋幫會名稱或編碼" />
      <div class="picker-actions">
        <button type="button" class="link-btn" :disabled="shownGuilds.length === 0" @click="selectShown(true)">
          {{ keyword.trim() ? '勾選搜尋結果' : '全部勾選' }}
        </button>
        <button type="button" class="link-btn" :disabled="shownGuilds.length === 0" @click="selectShown(false)">
          {{ keyword.trim() ? '取消搜尋結果' : '全部取消' }}
        </button>
        <span class="picked-count">已勾選 {{ selectedGuilds.length }} / {{ guilds.length }}</span>
      </div>
      <div class="picker-list">
        <label v-for="g in shownGuilds" :key="g.id" :class="['picker-item', { checked: selectedSet.has(g.id) }]">
          <input type="checkbox" :checked="selectedSet.has(g.id)" @change="toggleOne(g.id)" />
          <span class="item-name">{{ g.name }}</span>
          <span v-if="sameNameCount(g) > 1" class="dup-tag">重名</span>
          <span class="guild-code">{{ g.code || '—' }}</span>
        </label>
        <div v-if="guilds.length === 0" class="empty-hint">暫無幫會資料</div>
        <div v-else-if="shownGuilds.length === 0" class="empty-hint">找不到符合的幫會</div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, nextTick, onBeforeUnmount } from 'vue'

// 幫會多選：選取結果以 change 事件回傳完整的 id 陣列（保留看不到的範圍外幫會，不會被改到）
const props = defineProps({
  guilds: { type: Array, default: () => [] },
  modelValue: { type: Array, default: () => [] },
  tone: { type: String, default: 'view' }, // view / edit / scope
  disabled: { type: Boolean, default: false },
  disabledHint: { type: String, default: '' },
  hiddenCount: { type: Number, default: 0 },
  placeholder: { type: String, default: '未指派幫會（點擊選擇）' }
})
const emit = defineEmits(['change'])

const root = ref(null)
const searchInput = ref(null)
const open = ref(false)
const keyword = ref('')

const selectedSet = computed(() => new Set(props.modelValue || []))
const selectedGuilds = computed(() => props.guilds.filter(g => selectedSet.value.has(g.id)))

const nameCounts = computed(() => {
  const map = new Map()
  props.guilds.forEach(g => map.set(g.name, (map.get(g.name) || 0) + 1))
  return map
})
const sameNameCount = (g) => nameCounts.value.get(g.name) || 1

const shownGuilds = computed(() => {
  const k = keyword.value.trim().toLowerCase()
  if (!k) return props.guilds
  return props.guilds.filter(g => (g.name || '').toLowerCase().includes(k) || (g.code || '').toLowerCase().includes(k))
})

const onOutside = (e) => {
  if (root.value && !root.value.contains(e.target)) close()
}
const close = () => {
  open.value = false
  document.removeEventListener('mousedown', onOutside)
}
const toggleOpen = async () => {
  if (props.disabled) return
  if (open.value) return close()
  open.value = true
  keyword.value = ''
  document.addEventListener('mousedown', onOutside)
  await nextTick()
  searchInput.value?.focus()
}
onBeforeUnmount(() => document.removeEventListener('mousedown', onOutside))

const toggleOne = (id) => {
  const current = [...(props.modelValue || [])]
  const idx = current.indexOf(id)
  if (idx > -1) current.splice(idx, 1)
  else current.push(id)
  emit('change', current)
}

const selectShown = (checked) => {
  const ids = shownGuilds.value.map(g => g.id)
  const current = [...(props.modelValue || [])]
  const next = checked
    ? [...current, ...ids.filter(id => !current.includes(id))]
    : current.filter(id => !ids.includes(id))
  if (next.length !== current.length) emit('change', next)
}
</script>

<style scoped>
.guild-picker { position: relative; width: 100%; min-width: 220px; }
.picker-trigger { display: flex; justify-content: space-between; align-items: center; gap: 6px; padding: 5px 8px; border: 1px solid var(--c-border-strong); border-radius: 6px; background: var(--c-surface); cursor: pointer; min-height: 30px; box-sizing: border-box; }
.picker-trigger:hover:not(.disabled) { border-color: var(--c-primary-border); }
.picker-trigger.open { border-color: var(--c-primary-border); box-shadow: 0 0 0 2px var(--c-primary-soft); }
.picker-trigger.tone-edit { border-color: var(--c-success-border); background: var(--c-success-soft-2); }
.picker-trigger.tone-scope { border-color: var(--c-warn-border); background: var(--c-warn-soft-2); }
.picker-trigger.disabled { cursor: not-allowed; opacity: 0.75; background: var(--c-surface-2); }
.picker-trigger .mdi { color: var(--c-muted); font-size: 16px; }

.chip-list { display: flex; flex-wrap: wrap; gap: 4px; min-width: 0; }
.chip { display: inline-flex; align-items: center; gap: 4px; padding: 1px 7px; border-radius: 10px; font-size: 12px; font-weight: 600; background: var(--c-primary-soft); color: var(--c-primary-text); max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.chip small { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 10px; font-weight: normal; opacity: 0.75; }
.tone-edit .chip { background: var(--c-success-soft); color: var(--c-success-text); }
.tone-scope .chip { background: var(--c-warn-soft); color: var(--c-warn-text); }
.chip.chip-hidden { background: var(--c-surface-3); color: var(--c-muted); font-weight: normal; }
.placeholder { color: var(--c-faint); font-size: 12px; }

.picker-dropdown { position: absolute; top: calc(100% + 4px); left: 0; width: 100%; min-width: 280px; background: var(--c-surface); border: 1px solid var(--c-border-strong); border-radius: 8px; box-shadow: 0 8px 24px rgba(0,0,0,0.16); z-index: 120; padding: 6px 0; }
.picker-search { display: block; box-sizing: border-box; width: calc(100% - 16px); margin: 2px 8px 6px; padding: 6px 8px; border: 1px solid var(--c-border-strong); border-radius: 4px; background: var(--c-surface); color: var(--c-text); font-size: 12px; outline: none; }
.picker-actions { display: flex; align-items: center; gap: 10px; padding: 0 10px 6px; border-bottom: 1px solid var(--c-border-soft); font-size: 12px; }
.link-btn { background: none; border: none; padding: 0; color: var(--c-primary-text); cursor: pointer; font-size: 12px; }
.link-btn:disabled { color: var(--c-faint); cursor: default; }
.picked-count { margin-left: auto; color: var(--c-muted); }
.picker-list { max-height: 260px; overflow-y: auto; padding-top: 4px; }
.picker-item { display: flex; align-items: center; gap: 8px; padding: 6px 12px; cursor: pointer; font-size: 13px; color: var(--c-text); }
.picker-item:hover { background: var(--c-primary-soft); }
.picker-item.checked .item-name { font-weight: 600; }
.item-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.guild-code { margin-left: auto; font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 11px; color: var(--c-muted); background: var(--c-surface-3); padding: 1px 6px; border-radius: 4px; white-space: nowrap; }
.dup-tag { font-size: 10px; font-weight: bold; color: var(--c-warn-text); background: var(--c-warn-soft); padding: 1px 6px; border-radius: 8px; white-space: nowrap; }
.empty-hint { padding: 8px 12px; color: var(--c-faint); font-size: 12px; }
</style>
