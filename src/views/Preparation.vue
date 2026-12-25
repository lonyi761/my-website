<template>
  <div class="prep-layout light-theme">
    <!-- 全局頂部導航列 -->
    <Navbar
      activeNav="preparation"
      :username="username"
    />

    <!-- 主要內容區 -->
    <div class="prep-main">
      <!-- 左側選單 -->
      <aside class="prep-sidebar">
        <!-- 幫會切換：職能、排表模板、報名問題依幫會分開管理 -->
        <div class="guild-switch">
          <label class="guild-switch-label">目前幫會</label>
          <select :value="selectedGuildId" class="guild-switch-select" @change="switchGuild" :disabled="accessibleGuildList.length === 0">
            <option v-for="g in accessibleGuildList" :key="g.id" :value="g.id">{{ g.name }}</option>
          </select>
          <span v-if="selectedGuildId && !canEditSelectedGuild" class="guild-readonly-tag">僅可查看</span>
        </div>

        <ul class="sidebar-menu">
          <li v-for="t in TABS" :key="t.key" :class="{ active: currentTab === t.key }" @click="switchTab(t.key)">{{ t.label }}</li>
        </ul>
      </aside>

      <!-- 右側子組件切換（切換幫會時重新載入） -->
      <main class="content-area">
        <div v-if="!selectedGuildId" class="empty-guild-hint">
          {{ isLoaded ? '尚未擁有任何幫會權限，請聯繫總管理員指派幫會。' : '載入中...' }}
        </div>
        <template v-else>
          <GuildLinkBar v-if="currentTab !== 'faq'" :guildId="selectedGuildId" :canEdit="canEditSelectedGuild" :guilds="prepGuilds" @changed="loadGuilds" />
          <RoleManagement v-if="currentTab === 'roles'" :key="'roles_' + selectedGuildId" :guildId="selectedGuildId" :canEdit="canEditSelectedGuild" :linkedIds="linkedIds" />
          <SkillManagement v-else-if="currentTab === 'skill'" :key="'skill_' + selectedGuildId" :guildId="selectedGuildId" :canEdit="canEditSelectedGuild" :linkedIds="linkedIds" />
          <LineupTemplate ref="templateEditor" v-else-if="currentTab === 'template'" :key="'tpl_' + selectedGuildId" :guildId="selectedGuildId" :canEdit="canEditSelectedGuild" :linkedGuilds="linkedGuilds" />
          <QuestionConfig v-else-if="currentTab === 'faq'" :key="'faq_' + selectedGuildId" :guildId="selectedGuildId" :canEdit="canEditSelectedGuild" />
        </template>
      </main>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { supabase } from '../utils/supabase'
import { canEditGuild, viewableGuilds } from '../utils/permissions'
import Navbar from '../components/layout/Navbar.vue'
import { linkedGuildsOf } from '../utils/prepStore'
import GuildLinkBar from './preparation/GuildLinkBar.vue'
import RoleManagement from './preparation/RoleManagement.vue'
import SkillManagement from './preparation/SkillManagement.vue'
import LineupTemplate from './preparation/LineupTemplate.vue'
import QuestionConfig from './preparation/QuestionConfig.vue'

const GUILD_STORAGE_KEY = 'prep_selected_guild_id'

const TABS = [
  { key: 'roles', label: '職能管理' },
  { key: 'skill', label: '技能管理' },
  { key: 'template', label: '排表模板' },
  { key: 'faq', label: '報名問題' }
]

const username = ref('')
const currentTab = ref('roles')
const userProfile = ref(null)
const allGuilds = ref([])
const selectedGuildId = ref(null)
const isLoaded = ref(false)

// 與成員頁一致：可查看＋可編輯的幫會（總管理員依管理範圍）
const accessibleGuildList = computed(() => viewableGuilds(userProfile.value, allGuilds.value))

const canEditSelectedGuild = computed(() => canEditGuild(userProfile.value, selectedGuildId.value))
const prepGuilds = computed(() => accessibleGuildList.value.map(g => ({ ...g, canEdit: canEditGuild(userProfile.value, g.id) })))
const linkedGuilds = computed(() => linkedGuildsOf(prepGuilds.value, selectedGuildId.value))
const linkedIds = computed(() => linkedGuilds.value.filter(g => g.canEdit).map(g => g.id))

// 排表模板還有沒保存的修改時，切換分頁、幫會或離開本頁前先確認
const templateEditor = ref(null)
const canLeaveTemplate = () => templateEditor.value?.confirmLeave() ?? true
const switchTab = (key) => {
  if (key !== currentTab.value && canLeaveTemplate()) currentTab.value = key
}
const switchGuild = (event) => {
  if (canLeaveTemplate()) selectedGuildId.value = event.target.value
  else event.target.value = selectedGuildId.value
}
onBeforeRouteLeave(() => canLeaveTemplate())

const readStoredGuildId = () => {
  try { return localStorage.getItem(GUILD_STORAGE_KEY) } catch { return null }
}

watch(selectedGuildId, (id) => {
  try { if (id) localStorage.setItem(GUILD_STORAGE_KEY, id) } catch { /* 無法使用瀏覽器儲存時略過 */ }
})

const loadGuilds = async () => {
  const { data } = await supabase.from('guilds').select('*').order('created_at', { ascending: true })
  if (data) allGuilds.value = data
}

const loadPage = async () => {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) return // 未登入由路由守衛導向登入頁
  username.value = session.user.email.split('@')[0]

  const { data: profile } = await supabase.from('profiles').select('*').eq('id', session.user.id).maybeSingle()
  userProfile.value = profile

  await loadGuilds()

  // 優先使用上次選擇的幫會，否則選第一個有編輯權的，再不然選第一個可查看的
  const list = accessibleGuildList.value
  const stored = readStoredGuildId()
  const firstEditable = list.find(g => canEditGuild(profile, g.id))
  selectedGuildId.value = list.find(g => g.id === stored)?.id || firstEditable?.id || list[0]?.id || null
  isLoaded.value = true
}

onMounted(loadPage)
</script>

<style scoped>
.prep-layout { min-height: 100vh; display: flex; flex-direction: column; font-family: var(--font-sans); }
.light-theme { background-color: var(--c-page); color: var(--c-text); }

.prep-main { flex: 1; display: flex; max-width: 1400px; width: 100%; margin: 20px auto; padding: 0 20px; box-sizing: border-box; gap: 20px; }
.prep-sidebar { width: 180px; background: var(--c-surface); border-radius: 8px; padding: 10px; box-shadow: 0 2px 8px rgba(0,0,0,0.04); }
.sidebar-menu { list-style: none; padding: 0; margin: 0; }
.sidebar-menu li { padding: 12px 16px; border-radius: 6px; cursor: pointer; font-size: 13px; margin-bottom: 4px; color: var(--c-muted); transition: all 0.2s; }
.sidebar-menu li.active, .sidebar-menu li:hover { background: var(--c-primary-soft); color: var(--c-primary-text); font-weight: bold; }

.guild-switch { padding: 6px 6px 12px; margin-bottom: 8px; border-bottom: 1px solid var(--c-border-soft); }
.guild-switch-label { display: block; font-size: 11px; color: var(--c-faint); margin-bottom: 4px; }
.guild-switch-select { width: 100%; padding: 6px 8px; border: 1px solid var(--c-border); border-radius: 6px; font-size: 13px; color: var(--c-text); background: var(--c-surface); }
.guild-readonly-tag { display: inline-block; margin-top: 6px; font-size: 11px; color: var(--c-warn-text); background: var(--c-warn-soft); padding: 1px 6px; border-radius: 4px; }

.content-area { flex: 1; background: var(--c-surface); border-radius: 8px; padding: 20px; box-shadow: 0 2px 8px rgba(0,0,0,0.04); }
.empty-guild-hint { color: var(--c-faint); font-size: 13px; padding: 40px 0; text-align: center; }

.content-area { min-width: 0; }
/* 手機／窄螢幕：左側選單改成上方的橫向分頁 */
@media (max-width: 760px) {
  .prep-main { flex-direction: column; margin: 12px auto; padding: 0 10px; gap: 12px; }
  .prep-sidebar { width: auto; display: flex; flex-direction: column; gap: 6px; }
  .guild-switch { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 2px 2px 8px; margin-bottom: 0; }
  .guild-switch-label { margin: 0; }
  .guild-switch-select { width: auto; flex: 1; }
  .guild-readonly-tag { margin-top: 0; }
  .sidebar-menu { display: flex; gap: 4px; overflow-x: auto; }
  .sidebar-menu li { flex-shrink: 0; white-space: nowrap; padding: 8px 12px; margin-bottom: 0; }
  .content-area { padding: 12px; }
}
</style>
