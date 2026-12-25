<template>
  <form class="rf" @submit.prevent="submit">
    <div class="rf-kinds" role="group" aria-label="類別">
      <button
        v-for="k in KINDS"
        :key="k.key"
        type="button"
        :class="['rf-kind', { active: form.kind === k.key }]"
        :aria-pressed="form.kind === k.key"
        @click="pickKind(k.key)"
      >
        <i :class="['mdi', k.icon]"></i> {{ k.label }}
      </button>
    </div>

    <!-- 幫會授權要有帳號才能給：沒登入時引導登入或註冊 -->
    <div v-if="form.kind === 'guild_access' && !isLoggedIn" class="rf-login">
      <p>幫會授權是開在帳號上的，請先登入再申請。還沒有帳號可以在登入頁免費註冊，登入後會回到這裡。</p>
      <router-link :to="{ path: '/login', query: { redirect: '/requests?kind=guild_access' } }" class="rf-submit">登入或註冊</router-link>
    </div>

    <template v-else>
      <template v-if="form.kind === 'guild_access'">
        <label class="rf-field">
          <span>幫會名稱（要和系統裡的名稱完全相同）</span>
          <div class="rf-search">
            <input v-model="form.guildName" maxlength="30" placeholder="輸入完整的幫會名稱" @input="resetGuild" @keydown.enter.prevent="search" />
            <button type="button" class="rf-find" :disabled="!form.guildName.trim() || searching" @click="search">{{ searching ? '查詢中…' : '查詢' }}</button>
          </div>
        </label>
        <div v-if="searched" class="rf-results">
          <p v-if="!results.length" class="rf-hint">找不到同名的幫會，請確認名稱。仍可送出，會由總管理員協助確認。</p>
          <template v-else>
            <p v-if="results.length > 1" class="rf-hint">有 {{ results.length }} 個同名的幫會，請用編碼或幫會主確認是哪一個。</p>
            <label v-for="g in results" :key="g.id" :class="['rf-guild', { active: form.guildId === g.id }]">
              <input v-model="form.guildId" type="radio" name="guild" :value="g.id" />
              <span>
                <b>{{ g.name }}（{{ g.code }}）</b>
                <small>{{ g.owner_name ? `幫會主：${g.owner_name}` : g.has_manager ? '由幫會審核人審核' : '尚未指定幫會主，由總管理員審核' }}</small>
              </span>
            </label>
          </template>
        </div>
        <div class="rf-field">
          <span>想要的權限</span>
          <div class="rf-levels">
            <label :class="['rf-guild', { active: form.level === 'view' }]">
              <input v-model="form.level" type="radio" name="level" value="view" />
              <span><b>查看</b><small>看成員、聯賽與排表</small></span>
            </label>
            <label :class="['rf-guild', { active: form.level === 'edit' }]">
              <input v-model="form.level" type="radio" name="level" value="edit" />
              <span><b>編輯</b><small>可以修改成員、聯賽、排表與戰備</small></span>
            </label>
          </div>
        </div>
      </template>

      <label v-else class="rf-field">
        <span>{{ form.kind === 'sponsor' ? '想開通什麼（選填）' : '哪個頁面或功能（選填）' }}</span>
        <input v-model="form.subject" maxlength="60" :placeholder="form.kind === 'sponsor' ? '例如：延長使用期限、開通某個功能' : '例如：聯賽排表'" />
      </label>

      <label class="rf-field">
        <span>{{ form.kind === 'guild_access' ? '說明（選填）' : '內容' }}</span>
        <textarea v-model="form.content" rows="6" maxlength="1000" :placeholder="placeholder"></textarea>
        <small class="rf-count">{{ form.content.length }} / 1000</small>
      </label>
      <p v-if="form.kind === 'sponsor'" class="rf-hint">這裡只登記，不會收款。請勿填寫卡號、帳戶或密碼，後續由管理員與你聯絡並人工開通。</p>

      <template v-if="!isLoggedIn">
        <div class="rf-two">
          <label class="rf-field"><span>怎麼稱呼你（選填）</span><input v-model="form.name" maxlength="30" /></label>
          <label class="rf-field">
            <span>{{ form.kind === 'sponsor' ? '聯絡方式或帳號 ID' : '聯絡方式或帳號 ID（選填）' }}</span>
            <input v-model="form.contact" maxlength="60" placeholder="例如：帳號 ID、Discord 名稱" />
          </label>
        </div>
        <p class="rf-hint">
          沒登入也能送出，但看不到處理進度。想追蹤回覆，請
          <router-link :to="{ path: '/login', query: { redirect: '/requests?kind=' + form.kind } }">先登入</router-link>。
        </p>
      </template>

      <p v-if="errorText" class="rf-error" role="alert">{{ errorText }}</p>
      <button type="submit" class="rf-submit" :disabled="busy">{{ busy ? '送出中…' : '送出' }}</button>
    </template>
  </form>
</template>

<script setup>
import { ref, computed } from 'vue'
import { notify } from '../../utils/notify'
import { KINDS, findGuilds, submitRequest, submitGuestRequest } from '../../utils/requestStore'

const props = defineProps({
  isLoggedIn: { type: Boolean, default: false },
  initialKind: { type: String, default: '' }
})
const emit = defineEmits(['submitted'])

const blank = (kind) => ({ kind, subject: '', content: '', guildName: '', guildId: '', level: 'view', name: '', contact: '' })
const form = ref(blank(KINDS.some(k => k.key === props.initialKind) ? props.initialKind : 'suggestion'))
const busy = ref(false)
const errorText = ref('')

const placeholder = computed(() => ({
  suggestion: '想改什麼、遇到什麼問題，越具體越好',
  guild_access: '例如：我是二團指揮，遊戲角色名是…',
  sponsor: '想開通的功能、天數或其他說明'
})[form.value.kind])

const pickKind = (kind) => { form.value.kind = kind; errorText.value = '' }

// ---- 查詢幫會 ----
const results = ref([])
const searched = ref(false)
const searching = ref(false)
let seq = 0
const resetGuild = () => { seq++; results.value = []; searched.value = false; searching.value = false; form.value.guildId = '' }
const search = async () => {
  const name = form.value.guildName.trim()
  if (!name) return false
  resetGuild()
  const mine = ++seq
  searching.value = true
  errorText.value = ''
  const { data, error } = await findGuilds(name)
  // 查詢途中又改了名稱：這次的結果不採用
  if (mine !== seq) return false
  searching.value = false
  if (error) { errorText.value = '查詢失敗：' + error; return false }
  results.value = data || []
  searched.value = true
  if (results.value.length === 1) form.value.guildId = results.value[0].id
  return true
}

const submit = async () => {
  if (busy.value) return
  const f = form.value
  errorText.value = ''
  if (f.kind === 'guild_access') {
    if (!f.guildName.trim()) { errorText.value = '請輸入幫會名稱'; return }
    // 先讓使用者看到查詢結果，確認是哪一個幫會再送出
    if (!searched.value) {
      if (await search()) errorText.value = results.value.length ? '請確認上面的幫會，再按一次送出' : '找不到同名的幫會。名稱沒錯的話，再按一次送出由總管理員確認'
      return
    }
    if (results.value.length && !f.guildId) { errorText.value = '請選擇是哪一個幫會'; return }
  } else if (!f.content.trim()) { errorText.value = '請填寫內容'; return }
  if (!props.isLoggedIn && f.kind === 'sponsor' && !f.contact.trim()) { errorText.value = '請留下聯絡方式或帳號 ID，才能通知你'; return }

  busy.value = true
  const { error } = props.isLoggedIn ? await submitRequest(f) : await submitGuestRequest(f)
  busy.value = false
  if (error) { errorText.value = error; return }
  notify(props.isLoggedIn ? '已送出，可以在「我的紀錄」看處理狀態' : '已送出，謝謝你的回饋！', 'success')
  form.value = { ...blank(f.kind), name: f.name, contact: f.contact }
  resetGuild()
  emit('submitted')
}
</script>

<style scoped>
.rf { background: var(--c-surface); border: 1px solid var(--c-border); border-radius: 12px; padding: 20px; display: flex; flex-direction: column; gap: 16px; }
.rf-kinds { display: flex; flex-wrap: wrap; gap: 8px; }
.rf-kind { flex: 1 1 140px; min-height: 44px; padding: 8px 12px; border: 1px solid var(--c-border-strong); border-radius: 8px; background: var(--c-surface); color: var(--c-text-3); font-size: 14px; font-weight: bold; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px; }
.rf-kind.active { border-color: #3b82f6; background: var(--c-primary-soft); color: var(--c-primary-text); }
.rf-field { display: flex; flex-direction: column; gap: 6px; font-size: 13px; color: var(--c-text-2); min-width: 0; }
.rf-field > span { font-weight: bold; }
.rf-field input, .rf-field textarea { padding: 10px 12px; border: 1px solid var(--c-border-strong); border-radius: 8px; font-size: 14px; width: 100%; outline: none; }
.rf-field input:focus, .rf-field textarea:focus { border-color: #3b82f6; }
.rf-field textarea { resize: vertical; line-height: 1.6; }
.rf-count { align-self: flex-end; color: var(--c-faint); font-size: 12px; }
.rf-search { display: flex; gap: 8px; }
.rf-find { min-width: 72px; border: 1px solid var(--c-primary-border); border-radius: 8px; background: var(--c-primary-soft); color: var(--c-primary-text); font-weight: bold; font-size: 13px; cursor: pointer; white-space: nowrap; }
.rf-find:disabled { opacity: 0.6; cursor: default; }
.rf-results, .rf-levels { display: flex; flex-direction: column; gap: 8px; }
.rf-levels { flex-direction: row; }
.rf-guild { flex: 1; min-height: 44px; display: flex; align-items: center; gap: 10px; padding: 8px 12px; border: 1px solid var(--c-border-strong); border-radius: 8px; cursor: pointer; font-size: 13px; color: var(--c-text-2); }
.rf-guild.active { border-color: #3b82f6; background: var(--c-primary-soft); }
.rf-guild input { width: auto; flex-shrink: 0; }
.rf-guild small { display: block; color: var(--c-muted); font-size: 12px; margin-top: 2px; }
.rf-two { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.rf-hint { font-size: 12px; color: var(--c-muted); line-height: 1.7; }
.rf-hint a { color: var(--c-primary-text); font-weight: bold; }
.rf-error { font-size: 13px; color: var(--c-danger-text); background: var(--c-danger-soft-2); border: 1px solid var(--c-danger-border); border-radius: 6px; padding: 8px 12px; }
.rf-login { display: flex; flex-direction: column; gap: 12px; font-size: 14px; color: var(--c-text-2); line-height: 1.7; }
.rf-submit { min-height: 44px; border: none; border-radius: 8px; background: #2563eb; color: #fff; font-size: 14px; font-weight: bold; cursor: pointer; text-decoration: none; display: flex; align-items: center; justify-content: center; }
.rf-submit:disabled { opacity: 0.6; cursor: default; }
@media (max-width: 760px) {
  .rf { padding: 16px 14px; }
  .rf-kind { flex-basis: 100%; }
  .rf-two { grid-template-columns: 1fr; }
  .rf-field input, .rf-field textarea { font-size: 16px; }
}
</style>
