<template>
  <!-- 放在職能選單最後：有隱藏的選項時，可暫時展開／收起 -->
  <button
    v-if="count > 0"
    type="button"
    class="hidden-roles-toggle"
    :title="showHiddenRoles ? '收起已隱藏的職能' : '暫時顯示已隱藏的職能（到 戰備 → 職能管理 可調整）'"
    @click.stop="showHiddenRoles = !showHiddenRoles"
  >
    <i :class="['mdi', showHiddenRoles ? 'mdi-eye-off-outline' : 'mdi-eye-outline']"></i>
    {{ showHiddenRoles ? '收起已隱藏' : `顯示已隱藏 (${count})` }}
  </button>
</template>

<script setup>
import { computed } from 'vue'
import { showHiddenRoles, hiddenCountIn } from '../utils/hiddenRoles'

const props = defineProps({
  options: { type: Array, default: () => [] },
  type: { type: String, default: 'personal' }
})

const count = computed(() => hiddenCountIn(props.options, props.type))
</script>

<style scoped>
.hidden-roles-toggle {
  display: inline-flex; align-items: center; gap: 4px;
  background: transparent; border: 1px dashed var(--c-border-strong); color: var(--c-muted);
  padding: 3px 10px; border-radius: 999px; font-size: 11px; cursor: pointer; white-space: nowrap;
}
.hidden-roles-toggle:hover { color: var(--c-text); border-color: var(--c-text-2); }
</style>
