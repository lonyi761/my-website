<template>
  <!-- 幫會授權申請的審核：先選結果，再確認一次對象與幫會 -->
  <div class="rv">
    <div v-if="!decision" class="rv-buttons">
      <button class="rv-btn ok" @click="decision = 'view'">給查看</button>
      <button v-if="canGrantEdit" class="rv-btn ok" @click="decision = 'edit'">給編輯</button>
      <button class="rv-btn no" @click="decision = 'reject'">拒絕</button>
      <span v-if="!canGrantEdit && request.want_level === 'edit'" class="rv-hint">對方想要編輯；你只能給查看，要給編輯請找幫會主。</span>
    </div>
    <div v-else class="rv-confirm">
      <p>
        <template v-if="decision === 'reject'">拒絕【{{ applicantText(request) }}】申請「{{ guildText(request) }}」？</template>
        <template v-else>
          給【{{ applicantText(request) }}】「{{ guildText(request) }}」的<b>{{ levelLabel(decision) }}</b>權限？
          {{ decision === 'edit' ? '對方可以修改成員、聯賽、排表與戰備設定。' : '對方可以看到成員、聯賽與排表，不能修改。' }}
        </template>
      </p>
      <input v-model="note" class="rv-note" maxlength="300" placeholder="給對方的備註（選填，對方看得到）" />
      <div class="rv-buttons">
        <button :class="['rv-btn', 'solid', decision === 'reject' ? 'no' : 'ok']" :disabled="busy" @click="submit">
          {{ busy ? '處理中…' : decision === 'reject' ? '確定拒絕' : `確定給${levelLabel(decision)}` }}
        </button>
        <button class="rv-btn" :disabled="busy" @click="decision = ''">返回</button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { notify } from '../../utils/notify'
import { reviewRequest, applicantText, guildText, levelLabel } from '../../utils/requestStore'

const props = defineProps({
  request: { type: Object, required: true },
  canGrantEdit: { type: Boolean, default: false }
})
const emit = defineEmits(['done'])

const decision = ref('')
const note = ref('')
const busy = ref(false)

const submit = async () => {
  if (busy.value) return
  busy.value = true
  const { error } = await reviewRequest(props.request.id, decision.value, note.value)
  busy.value = false
  if (error) {
    notify('審核失敗：' + error)
  } else {
    notify(decision.value === 'reject' ? '已拒絕這筆申請' : `已給【${props.request.applicant_name}】${levelLabel(decision.value)}權限`, 'success')
  }
  // 失敗多半是別人先處理了，一樣重新讀取
  emit('done')
}
</script>

<style scoped>
.rv { border-top: 1px solid var(--c-border-soft); padding-top: 10px; }
.rv-buttons { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.rv-btn { min-height: 36px; padding: 6px 16px; border-radius: 6px; border: 1px solid var(--c-border-strong); background: var(--c-surface); color: var(--c-text-2); font-size: 13px; font-weight: bold; cursor: pointer; }
.rv-btn.ok { border-color: var(--c-success-border); color: var(--c-success-text); background: var(--c-success-soft-2); }
.rv-btn.no { border-color: var(--c-danger-border); color: var(--c-danger-text); background: var(--c-danger-soft-2); }
.rv-btn.solid.ok { background: #15803d; border-color: #15803d; color: #fff; }
.rv-btn.solid.no { background: #dc2626; border-color: #dc2626; color: #fff; }
.rv-btn:disabled { opacity: 0.6; cursor: default; }
.rv-hint { font-size: 12px; color: var(--c-muted); }
.rv-confirm { display: flex; flex-direction: column; gap: 10px; font-size: 13px; color: var(--c-text-2); line-height: 1.7; }
.rv-note { padding: 9px 12px; border: 1px solid var(--c-border-strong); border-radius: 6px; font-size: 13px; width: 100%; }
@media (max-width: 760px) { .rv-btn { min-height: 42px; } .rv-note { font-size: 16px; } }
</style>
