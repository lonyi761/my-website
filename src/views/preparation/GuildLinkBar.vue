<template>
  <!-- 每個幫會各有一份戰備設定，排表用的是該場聯賽所屬幫會的那份；連動的幫會一起更新 -->
  <div class="link-bar">
    <span class="link-title" title="連動後，職能與技能的修改會一起更新，排表模板互相通用"><i class="mdi mdi-link-variant"></i> 連動幫會</span>
    <span v-if="linked.length === 0" class="link-none">{{ current?.role_group ? '沒有你看得到的連動幫會，你的修改只會更新' : '未連動：職能、技能、排表模板只用在' }}【{{ current?.name }}】</span>
    <span
      v-for="g in linked"
      :key="g.id"
      :class="['link-chip', { locked: !g.canEdit }]"
      :title="g.canEdit ? '在這裡修改職能、技能會一起更新這個幫會' : '你沒有這個幫會的編輯權，你的修改不會更新到這個幫會'"
    >
      {{ g.name }}<template v-if="!g.canEdit">（無編輯權，不會更新）</template>
      <span v-if="canEdit && g.canEdit" class="link-x" title="解除連動" @click="askUnlink(g)">&times;</span>
    </span>
    <select v-if="canEdit && candidates.length" class="link-select" :disabled="isBusy" value="" @change="onPick">
      <option value="">{{ isBusy ? '處理中…' : '+ 連動其他幫會' }}</option>
      <option v-for="g in candidates" :key="g.id" :value="g.id">{{ g.name }}</option>
    </select>

    <div v-if="dialog" class="link-overlay" @mousedown.self="dialog = null">
      <div class="link-dialog">
        <h3>{{ dialog.title }}</h3>
        <p>{{ dialog.message }}</p>
        <div class="link-dialog-actions">
          <button class="link-btn" @click="dialog = null">取消</button>
          <button class="link-btn primary" @click="runDialog">{{ dialog.label }}</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { notify } from '../../utils/notify'
import { linkedGuildsOf, linkGuilds, unlinkGuild } from '../../utils/prepStore'

const props = defineProps({
  guildId: { type: String, required: true },
  canEdit: { type: Boolean, default: false },
  // 可查看的幫會：{ id, name, role_group, canEdit }
  guilds: { type: Array, default: () => [] }
})
const emit = defineEmits(['changed'])

const current = computed(() => props.guilds.find(g => g.id === props.guildId))
const linked = computed(() => linkedGuildsOf(props.guilds, props.guildId))
const candidates = computed(() => props.guilds.filter(g => g.canEdit && g.id !== props.guildId && !linked.value.includes(g)))

const isBusy = ref(false)
const dialog = ref(null)

const runDialog = async () => {
  const { run } = dialog.value
  dialog.value = null
  isBusy.value = true
  try {
    await run()
  } catch (err) {
    notify('連動設定失敗：' + (err.message || err))
  } finally {
    isBusy.value = false
    emit('changed')
  }
}

const onPick = (e) => {
  const picked = props.guilds.find(g => g.id === e.target.value)
  e.target.value = ''
  if (!picked) return
  // 本幫會還沒連動、對方已經在群組裡：由本幫會加入對方的群組，不把對方拉出來
  const joining = !current.value.role_group && !!picked.role_group
  const from = joining ? picked : current.value
  const target = joining ? current.value : picked
  const others = linkedGuildsOf(props.guilds, target.id)
  dialog.value = {
    title: '連動幫會',
    label: '連動',
    message: (joining ? `【${target.name}】會加入【${[from, ...linkedGuildsOf(props.guilds, from.id)].map(g => g.name).join('、')}】的連動。` : '')
      + `【${target.name}】會補上【${from.name}】有的職能與技能，之後在任一邊新增、改名、刪除、開關、排序都會一起更新，排表模板也可以互相使用。【${target.name}】原本多出的項目不會刪除。`
      + (others.length ? `【${target.name}】會離開原本連動的【${others.map(g => g.name).join('、')}】。` : ''),
    run: async () => {
      const added = await linkGuilds(from, target)
      const parts = [added.roles && `職能 ${added.roles} 項`, added.skills && `技能 ${added.skills} 項`].filter(Boolean)
      notify(`已連動【${picked.name}】${parts.length ? `，【${target.name}】補上${parts.join('、')}` : ''}。`)
    }
  }
}

const askUnlink = (target) => {
  dialog.value = {
    title: '解除連動',
    label: '解除連動',
    message: `解除後，【${target.name}】的職能與技能會維持現在的內容，但不再跟著更新，排表模板也不再互相通用。`,
    run: () => unlinkGuild(target)
  }
}
</script>

<style scoped>
.link-bar { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 15px; padding-bottom: 12px; border-bottom: 1px solid var(--c-border-soft); font-size: 12px; color: var(--c-text-2); }
.link-title { font-weight: bold; }
.link-none { color: var(--c-muted); }
.link-chip { display: inline-flex; align-items: center; gap: 4px; background: var(--c-primary-soft); color: var(--c-primary-text); padding: 3px 10px; border-radius: 999px; }
.link-chip.locked { background: var(--c-surface-3); color: var(--c-muted); }
.link-x { cursor: pointer; font-size: 14px; line-height: 1; }
.link-select { padding: 4px 8px; border: 1px dashed var(--c-border-strong); border-radius: 6px; font-size: 12px; background: var(--c-surface); color: var(--c-text-2); }
.link-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; z-index: 1000; padding: 16px; }
.link-dialog { background: var(--c-surface); color: var(--c-text); border-radius: 10px; padding: 22px; width: 420px; max-width: 100%; box-sizing: border-box; }
.link-dialog h3 { margin: 0 0 10px; font-size: 16px; }
.link-dialog p { margin: 0 0 18px; font-size: 13px; line-height: 1.7; color: var(--c-text-2); }
.link-dialog-actions { display: flex; justify-content: flex-end; gap: 10px; }
.link-btn { padding: 6px 16px; border-radius: 6px; border: 1px solid var(--c-border-strong); background: var(--c-surface); color: var(--c-text-2); font-size: 13px; cursor: pointer; }
.link-btn.primary { background: #3b82f6; border-color: #3b82f6; color: #fff; }
</style>
