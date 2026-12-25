<template>
  <article class="req-card">
    <div class="req-head">
      <span class="req-kind"><i :class="['mdi', kindOf(request.kind).icon]"></i> {{ kindOf(request.kind).label }}</span>
      <span :class="['req-status', request.status]">{{ statusLabel(request) }}</span>
    </div>

    <h4 v-if="request.kind === 'guild_access'" class="req-title">「{{ guildText(request) }}」想要{{ levelLabel(request.want_level) }}</h4>
    <h4 v-else-if="request.subject" class="req-title">{{ request.subject }}</h4>
    <p v-if="request.content" class="req-content">{{ request.content }}</p>
    <p v-if="request.contact" class="req-line">聯絡方式：{{ request.contact }}</p>

    <p class="req-meta">
      <template v-if="showApplicant"><b>{{ applicantText(request) }}</b> · </template>{{ formatTime(request.created_at) }}
    </p>
    <div v-if="request.reply || (request.handled_at && request.status !== 'cancelled')" class="req-reply">
      <span>{{ request.handled_by_name || '管理者' }} · {{ formatTime(request.handled_at) }}</span>
      <p v-if="request.reply">{{ request.reply }}</p>
    </div>
    <slot></slot>
  </article>
</template>

<script setup>
// 一筆建議／申請的內容；操作按鈕由使用的頁面放進插槽
import { kindOf, statusLabel, levelLabel, guildText, applicantText, formatTime } from '../../utils/requestStore'

defineProps({
  request: { type: Object, required: true },
  showApplicant: { type: Boolean, default: false }
})
</script>

<style scoped>
.req-card { background: var(--c-surface); border: 1px solid var(--c-border); border-radius: 10px; padding: 14px 16px; display: flex; flex-direction: column; gap: 8px; }
.req-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.req-kind { font-size: 12px; color: var(--c-muted); display: inline-flex; align-items: center; gap: 4px; }
.req-kind .mdi { font-size: 15px; }
.req-status { font-size: 12px; font-weight: bold; padding: 2px 10px; border-radius: 10px; background: var(--c-surface-3); color: var(--c-text-3); white-space: nowrap; }
.req-status.pending { background: var(--c-warn-soft); color: var(--c-warn-text); }
.req-status.processing { background: var(--c-primary-soft); color: var(--c-primary-text); }
.req-status.done { background: var(--c-success-soft); color: var(--c-success-text); }
.req-status.rejected { background: var(--c-danger-soft); color: var(--c-danger-text); }
.req-title { font-size: 14px; color: var(--c-text); overflow-wrap: anywhere; }
.req-content { font-size: 13px; color: var(--c-text-2); line-height: 1.7; white-space: pre-wrap; overflow-wrap: anywhere; }
.req-line { font-size: 13px; color: var(--c-text-2); overflow-wrap: anywhere; }
.req-meta { font-size: 12px; color: var(--c-muted); }
.req-meta b { color: var(--c-text-2); }
.req-reply { background: var(--c-surface-2); border-radius: 6px; padding: 8px 10px; font-size: 13px; color: var(--c-text-2); }
.req-reply span { font-size: 12px; color: var(--c-muted); }
.req-reply p { margin-top: 4px; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.6; }
</style>
