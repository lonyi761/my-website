<template>
  <section class="rm">
    <p class="rm-hint">
      你可以指定幫會裡的人幫忙審核申請。審核人能給查看或拒絕；打開「可給編輯」後才能給編輯。審核人不能再指定別人。
    </p>
    <select v-if="guilds.length > 1" v-model="guildId" class="rm-select" aria-label="幫會">
      <option v-for="g in guilds" :key="g.id" :value="g.id">{{ g.name }}（{{ g.code }}）</option>
    </select>
    <h4 v-else>{{ guilds[0]?.name }}（{{ guilds[0]?.code }}）</h4>

    <p v-if="loading" class="rm-hint">讀取中…</p>
    <p v-else-if="errorText" class="rm-hint">{{ errorText }} <button class="rm-link" @click="load">重試</button></p>
    <ul v-else class="rm-list">
      <li v-for="a in accounts" :key="a.user_id" class="rm-row">
        <div class="rm-name">
          <b>{{ a.nickname || a.account }}</b>
          <small>帳號 {{ a.account }} · {{ a.can_edit ? '可編輯' : '僅可查看' }}<template v-if="!a.active"> · 帳號已停權、到期或沒有權限</template></small>
        </div>
        <span v-if="a.kind === 'owner'" class="rm-tag">幫會主</span>
        <template v-else>
          <label class="rm-check">
            <input type="checkbox" :checked="a.kind === 'reviewer'" :disabled="busyId === a.user_id || (!a.active && a.kind !== 'reviewer')" @change="save(a, $event.target.checked, false, $event)" />
            審核人
          </label>
          <label :class="['rm-check', { off: a.kind !== 'reviewer' || !a.can_edit }]" :title="a.can_edit ? '' : '對方要先有編輯權'">
            <input type="checkbox" :checked="a.can_grant_edit" :disabled="busyId === a.user_id || a.kind !== 'reviewer' || (!a.can_edit && !a.can_grant_edit)" @change="save(a, true, $event.target.checked, $event)" />
            可給編輯
          </label>
        </template>
      </li>
      <li v-if="accounts.length <= 1" class="rm-hint">幫會裡還沒有其他帳號。有人通過申請後，就可以在這裡指定他當審核人。</li>
    </ul>
  </section>
</template>

<script setup>
// 幫會主指定誰可以幫忙審核自己幫會的申請
import { ref, watch } from 'vue'
import { notify } from '../../utils/notify'
import { loadGuildAccounts, setGuildReviewer } from '../../utils/requestStore'

const props = defineProps({ guilds: { type: Array, required: true } })

const guildId = ref(props.guilds[0]?.id || '')
const accounts = ref([])
const loading = ref(false)
const errorText = ref('')
const busyId = ref('')

const load = async () => {
  const id = guildId.value
  if (!id) return
  loading.value = true
  errorText.value = ''
  const { data, error } = await loadGuildAccounts(id)
  if (id !== guildId.value) return
  loading.value = false
  accounts.value = data || []
  if (error) errorText.value = '讀取失敗：' + error
}
watch(guildId, load, { immediate: true })

const save = async (account, on, allowEdit, event) => {
  const id = guildId.value
  const name = account.nickname || account.account
  busyId.value = account.user_id
  const { error } = await setGuildReviewer(id, account.user_id, on, allowEdit)
  busyId.value = ''
  if (error) {
    // 沒存成功：把勾選還原成原本的狀態
    event.target.checked = !event.target.checked
    return notify('設定失敗：' + error)
  }
  if (id !== guildId.value) return
  account.kind = on ? 'reviewer' : null
  account.can_grant_edit = on && allowEdit
  notify(on ? `【${name}】可以審核申請，${allowEdit ? '可給查看與編輯' : '只能給查看'}` : `已取消【${name}】的審核資格`, 'success')
}
</script>

<style scoped>
.rm { background: var(--c-surface); border: 1px solid var(--c-border); border-radius: 12px; padding: 18px 20px; display: flex; flex-direction: column; gap: 12px; }
.rm-hint { font-size: 13px; color: var(--c-muted); line-height: 1.7; }
.rm-select { padding: 9px 12px; border: 1px solid var(--c-border-strong); border-radius: 8px; font-size: 14px; }
.rm-list { list-style: none; display: flex; flex-direction: column; }
.rm-row { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 16px; padding: 10px 0; border-top: 1px solid var(--c-border-soft); font-size: 13px; }
.rm-name { flex: 1 1 180px; min-width: 0; overflow-wrap: anywhere; color: var(--c-text); }
.rm-name small { display: block; color: var(--c-muted); margin-top: 2px; }
.rm-tag { font-size: 12px; font-weight: bold; color: var(--c-primary-text); background: var(--c-primary-soft); padding: 3px 10px; border-radius: 10px; }
.rm-check { display: inline-flex; align-items: center; gap: 6px; min-height: 40px; cursor: pointer; color: var(--c-text-2); }
.rm-check.off { color: var(--c-faint); }
.rm-check input { width: 18px; height: 18px; }
.rm-link { background: none; border: none; color: var(--c-primary-text); cursor: pointer; font-weight: bold; }
</style>
