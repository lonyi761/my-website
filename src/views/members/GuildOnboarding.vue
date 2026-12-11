<template>
  <div class="modal-overlay" @click.self="tryClose">
    <div :class="['onb-card', { wide: step === 'sort' || step === 'data' }]">
      <div class="onb-header">
        <div>
          <h3>{{ title }}</h3>
          <div class="onb-steps">
            <span v-for="(s, i) in STEPS" :key="s.key" :class="['onb-step', { active: stepIndex === i, done: stepIndex > i }]">{{ i + 1 }}. {{ s.label }}</span>
          </div>
        </div>
        <span v-if="!busy" class="close-btn" @click="tryClose">&times;</span>
      </div>

      <!-- 1. 建立幫會 -->
      <div v-if="step === 'create'" class="onb-body">
        <p class="lead">先替你的幫會取個名字。建立後你會自動擁有這個幫會的查看與編輯權限，接著就能加入成員。</p>
        <label class="field">
          <span>幫會名稱</span>
          <input ref="nameInput" v-model="guildName" maxlength="30" placeholder="例如：百錵谷酒池肉林" @keydown.enter="createGuild" />
        </label>
        <p class="sub">幫會名稱可以和別人重複，之後也能在幫會設定中修改。</p>
        <div class="onb-footer">
          <button class="btn-secondary" :disabled="busy" @click="emit('close')">取消</button>
          <button class="btn-primary" :disabled="busy || !guildName.trim()" @click="createGuild">{{ busy ? '建立中...' : '建立幫會' }}</button>
        </div>
      </div>

      <!-- 2. 選擇加入成員的方式 -->
      <div v-else-if="step === 'choose'" class="onb-body">
        <p class="lead">「{{ guild.name }}」{{ justCreated ? '建立好了！' : '' }}接下來把成員加進來，選一種最方便的方式：</p>
        <div class="choices">
          <button class="choice" @click="openData">
            <i class="mdi mdi-file-chart-outline"></i>
            <b>從幫戰數據拉人</b>
            <span>上傳遊戲的戰績 CSV，或選已上傳過的數據，勾選要加入的玩家；職業會自動帶入。</span>
          </button>
          <button class="choice" @click="step = 'names'">
            <i class="mdi mdi-format-list-bulleted"></i>
            <b>只輸入名字</b>
            <span>貼上或打出名單（一行一個），再把名字拖拽到對應的職業。</span>
          </button>
          <button class="choice" @click="emit('open-import', guild.id)">
            <i class="mdi mdi-image-text"></i>
            <b>截圖 / Excel 導入</b>
            <span>上傳遊戲幫會成員列表的截圖，或用 Excel 範本批次匯入。</span>
          </button>
        </div>
        <div class="onb-footer">
          <button class="btn-link" @click="emit('close')">稍後再說</button>
        </div>
      </div>

      <!-- 2a. 從幫戰數據拉人 -->
      <div v-else-if="step === 'data'" class="onb-body">
        <template v-if="!record">
          <div class="src-tabs">
            <button :class="{ active: dataSource === 'csv' }" @click="dataSource = 'csv'"><i class="mdi mdi-upload"></i> 上傳戰績 CSV</button>
            <button :class="{ active: dataSource === 'quick' }" @click="dataSource = 'quick'"><i class="mdi mdi-laptop"></i> 幫戰數據分析紀錄（{{ quickRecords.length }}）</button>
            <button :class="{ active: dataSource === 'league' }" @click="dataSource = 'league'"><i class="mdi mdi-trophy-outline"></i> 已上傳的聯賽數據{{ leagueRecords ? `（${leagueRecords.length}）` : '' }}</button>
          </div>

          <div v-if="dataSource === 'csv'" :class="['drop-zone', { dragging }]" @click="fileInput?.click()" @dragover.prevent="dragging = true" @dragleave.prevent="dragging = false" @drop.prevent="onDropFile">
            <i class="mdi mdi-file-upload-outline"></i>
            <b>選擇或拖曳戰績 CSV</b>
            <span>打完幫戰／聯賽後在遊戲內下載（存在電腦的 AppData\LocalLow\netease\逆水寒 資料夾）。檔案只在這台電腦讀取。</span>
          </div>
          <input ref="fileInput" type="file" accept=".csv" class="hidden-input" @change="onFile($event.target.files?.[0]); $event.target.value = ''" />

          <div v-if="dataSource === 'quick'" class="rec-list">
            <button v-for="r in quickRecords" :key="r.id" class="rec-item" @click="pickRecord(fromRow(r, '幫戰數據分析'))">
              <b>{{ r.my_name }}</b> vs {{ r.opp_name }}<small>{{ formatDate(r.played_at || r.added_at) }} · {{ r.my_players.length }} 對 {{ r.opp_players.length }} 人</small>
            </button>
            <p v-if="!quickRecords.length" class="empty">這台電腦沒有幫戰數據分析的紀錄。</p>
          </div>

          <div v-if="dataSource === 'league'" class="rec-list">
            <p v-if="!leagueRecords" class="empty">讀取中...</p>
            <template v-else>
              <button v-for="r in leagueRecords" :key="r.id" class="rec-item" @click="pickRecord(fromRow(r, guildLabel(r.guild_id)))">
                <b>{{ r.my_name }}</b> vs {{ r.opp_name }}<small>{{ guildLabel(r.guild_id) }} · {{ formatDate(r.played_at) }} · {{ (r.my_players || []).length }} 對 {{ (r.opp_players || []).length }} 人</small>
              </button>
              <p v-if="!leagueRecords.length" class="empty">還沒有你看得到的聯賽數據。可以改用上傳 CSV。</p>
            </template>
          </div>

          <div class="onb-footer">
            <button class="btn-secondary" @click="step = 'choose'">上一步</button>
          </div>
        </template>

        <template v-else>
          <div class="rec-picked">
            <span><i class="mdi mdi-file-check-outline"></i> {{ record.label }}</span>
            <button class="btn-link" @click="record = null">換一份</button>
          </div>
          <p class="field-label">要加入哪一邊的玩家？</p>
          <div class="side-options">
            <label v-for="(s, idx) in record.sides" :key="idx" :class="['side-option', { active: sideIndex === idx }]">
              <input v-model="sideIndex" type="radio" :value="idx" />
              <span class="side-name">{{ s.name || (idx ? '對方' : '我方') }}</span>
              <span class="side-count">{{ s.players.length }} 人</span>
            </label>
          </div>

          <div class="pick-head">
            <label class="pick-all"><input type="checkbox" :checked="allPicked" :indeterminate.prop="pickedNames.length > 0 && !allPicked" @change="togglePickAll" /> 全選（{{ pickable.length }}）</label>
            <span class="sub">已選 {{ pickedNames.length }} 人<template v-if="existingInSide">，{{ existingInSide }} 人已在幫會中</template></span>
          </div>
          <div class="pick-list">
            <label v-for="p in sidePlayers" :key="p.name" :class="['pick-row', { disabled: p.exists }]">
              <input type="checkbox" :disabled="p.exists" :checked="pickedNames.includes(p.name)" @change="togglePick(p.name)" />
              <img v-if="schoolIcon(p.job)" :src="schoolIcon(p.job)" alt="" />
              <span class="pick-name">{{ p.name }}</span>
              <small>{{ p.exists ? '已在幫會' : p.job }}</small>
            </label>
          </div>
          <div class="onb-footer">
            <button class="btn-secondary" @click="record = null">上一步</button>
            <button class="btn-primary" :disabled="!pickedNames.length" @click="goSort(pickedEntries)">下一步：確認職業（{{ pickedNames.length }} 人）</button>
          </div>
        </template>
      </div>

      <!-- 2b. 只輸入名字 -->
      <div v-else-if="step === 'names'" class="onb-body">
        <p class="lead">貼上或輸入成員名字，一行一個（也可以用逗號、頓號或空白分隔）。名字後面接職業（例如「小明 鐵衣」）會自動分好。</p>
        <textarea v-model="namesText" class="names-input" rows="9" placeholder="藏愛艷紫&#10;啵啵魚 血河&#10;寒雪月、花舞寂、傾城貂蟬"></textarea>
        <p class="sub">
          辨識到 <b>{{ parsedNames.length }}</b> 個名字<template v-if="parsedNames.length - newNames.length">，其中 {{ parsedNames.length - newNames.length }} 個已在幫會中，會略過</template>。
        </p>
        <div class="onb-footer">
          <button class="btn-secondary" @click="step = 'choose'">上一步</button>
          <button class="btn-primary" :disabled="!newNames.length" @click="goSort(newNames)">下一步：拖拽分配職業（{{ newNames.length }} 人）</button>
        </div>
      </div>

      <!-- 3. 拖拽到職業 -->
      <div v-else-if="step === 'sort'" class="onb-body">
        <NameJobSorter :entries="sortEntries" :busy="busy" @back="step = sortBack" @confirm="createMembers" />
      </div>

      <!-- 4. 完成 -->
      <div v-else-if="step === 'done'" class="onb-body done">
        <i class="mdi mdi-check-circle done-icon"></i>
        <p class="lead">已建立 <b>{{ createdCount }}</b> 位成員到「{{ guild.name }}」！</p>
        <ul class="tips">
          <li>到 <b>聯賽</b> 頁建立聯賽，就能排表、上傳戰績、看團隊對比。</li>
          <li>成員的副流派、神兵、職能偏好，可以在成員列表點「編輯」補上。</li>
          <li>之後要再加人，按成員頁上方的「快速加入成員」就會回到這個導引。</li>
        </ul>
        <div class="onb-footer">
          <button class="btn-secondary" @click="resetToChoose">再加入其他成員</button>
          <button class="btn-primary" @click="emit('close')">完成</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
// 新幫會導引：建立幫會 → 選擇加入成員的方式（幫戰數據／只輸入名字／截圖 Excel）→ 拖拽分配職業 → 建立成員
import { ref, computed, watch, nextTick, onMounted } from 'vue'
import { supabase } from '../../utils/supabase'
import { notify } from '../../utils/notify'
import { parseMatchCsv } from '../../utils/matchStatsCsv'
import { normalizeName } from '../../utils/matchAttendance'
import { loadQuickRecords, sortRecords } from '../../utils/quickStatsStore'
import { SCHOOLS, SCHOOL_NAMES, getSchoolImg } from '../../constants/schools'
import NameJobSorter from './NameJobSorter.vue'

const props = defineProps({
  // 已建立的幫會 { id, name }；null 時從「建立幫會」開始
  guild: { type: Object, default: null },
  // 成員頁的成員清單（{ name, guildId }），用來略過已在幫會中的名字
  members: { type: Array, default: () => [] },
  guilds: { type: Array, default: () => [] }
})
const emit = defineEmits(['close', 'guild-created', 'open-import', 'members-created'])

const STEPS = [
  { key: 'create', label: '建立幫會' },
  { key: 'add', label: '加入成員' },
  { key: 'sort', label: '分配職業' },
  { key: 'done', label: '完成' }
]

const guild = ref(props.guild)
const justCreated = ref(false)
const step = ref(props.guild ? 'choose' : 'create')
const busy = ref(false)
const createdCount = ref(0)
const stepIndex = computed(() => ({ create: 0, choose: 1, data: 1, names: 1, sort: 2, done: 3 })[step.value])
const title = computed(() => (props.guild ? '快速加入成員' : step.value === 'create' ? '建立幫會' : '新幫會導引'))

// ---- 1. 建立幫會 ----
const guildName = ref('')
const nameInput = ref(null)
onMounted(() => { if (step.value === 'create') nextTick(() => nameInput.value?.focus()) })

const createGuild = async () => {
  const name = guildName.value.trim()
  if (!name || busy.value) return
  if (name.length > 30) return notify('幫會名稱最多 30 個字。')
  busy.value = true
  // 由資料庫函式建立幫會，並把新幫會加入建立者的可查看、可編輯權限
  const { data, error } = await supabase.rpc('create_guild', { guild_name: name })
  busy.value = false
  if (error) return notify('新增幫會失敗：' + error.message)
  const created = Array.isArray(data) ? data[0] : data
  if (!created?.id) return notify('新增幫會失敗：沒有取得幫會資料，請重新整理頁面確認。')
  guild.value = { id: created.id, name: created.name || name }
  justCreated.value = true
  step.value = 'choose'
  emit('guild-created', guild.value)
}

// 這個幫會已有的成員名字（比對時忽略空白、全半形）
const existingKeys = computed(() => new Set(props.members.filter(m => m.guildId === guild.value?.id).map(m => normalizeName(m.name))))

const schoolIcon = (job) => getSchoolImg(SCHOOLS.find(s => s.name === job)?.file)
const guildLabel = (id) => props.guilds.find(g => g.id === id)?.name || '其他幫會'
const formatDate = (value) => {
  const d = new Date(value)
  if (!value || isNaN(d)) return '—'
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

// ---- 2a. 從幫戰數據拉人 ----
const dataSource = ref('csv')
const quickRecords = ref([])
const leagueRecords = ref(null)
const record = ref(null)
const sideIndex = ref(0)
const pickedNames = ref([])
const fileInput = ref(null)
const dragging = ref(false)

const openData = () => {
  step.value = 'data'
  quickRecords.value = sortRecords(loadQuickRecords())
  if (!leagueRecords.value) fetchLeagueRecords()
}

// 看得到的幫會最近上傳的聯賽戰績
const fetchLeagueRecords = async () => {
  const { data, error } = await supabase
    .from('match_stats')
    .select('id, guild_id, my_name, opp_name, played_at, file_name, my_players, opp_players')
    .order('played_at', { ascending: false })
    .limit(30)
  if (error) notify('讀取聯賽數據失敗：' + error.message)
  leagueRecords.value = data || []
}

const fromRow = (r, source) => ({
  label: `${source}：${r.my_name} vs ${r.opp_name}`,
  sides: [{ name: r.my_name, players: r.my_players || [] }, { name: r.opp_name, players: r.opp_players || [] }]
})

const pickRecord = (rec) => {
  record.value = rec
  // 名稱和幫會相同的一邊優先，否則用第一個區塊（下載者自己的幫會）
  const own = rec.sides.findIndex(s => normalizeName(s.name) === normalizeName(guild.value?.name))
  sideIndex.value = own >= 0 ? own : 0
}

const onFile = async (file) => {
  if (!file) return
  if (!file.name.toLowerCase().endsWith('.csv')) return notify('請選擇遊戲匯出的戰績 CSV 檔。', 'warning')
  try {
    const parsed = parseMatchCsv(await file.text(), file.name)
    pickRecord({ label: file.name, sides: parsed.sides.map(s => ({ name: s.name, players: s.players })) })
  } catch (err) {
    notify('無法讀取這個檔案：' + err.message)
  }
}
const onDropFile = (e) => {
  dragging.value = false
  onFile(e.dataTransfer?.files?.[0])
}

// 這一邊的玩家（同名只留一位）；已在幫會的不能勾
const sidePlayers = computed(() => {
  const seen = new Set()
  return (record.value?.sides[sideIndex.value]?.players || []).filter(p => {
    const key = normalizeName(p.name)
    if (!key || seen.has(key)) return false
    seen.add(key)
    return true
  }).map(p => ({ name: p.name, job: p.job, exists: existingKeys.value.has(normalizeName(p.name)) }))
})
const pickable = computed(() => sidePlayers.value.filter(p => !p.exists))
const existingInSide = computed(() => sidePlayers.value.length - pickable.value.length)
const allPicked = computed(() => pickable.value.length > 0 && pickedNames.value.length === pickable.value.length)
watch([record, sideIndex], () => { pickedNames.value = pickable.value.map(p => p.name) })

const togglePick = (name) => {
  pickedNames.value = pickedNames.value.includes(name) ? pickedNames.value.filter(n => n !== name) : [...pickedNames.value, name]
}
const togglePickAll = () => { pickedNames.value = allPicked.value ? [] : pickable.value.map(p => p.name) }
const pickedEntries = computed(() => sidePlayers.value.filter(p => pickedNames.value.includes(p.name)).map(p => ({ name: p.name, job: p.job })))

// ---- 2b. 只輸入名字 ----
const namesText = ref('')
// 一行一個名字；也接受逗號、頓號、分號、空白分隔；名字後面接職業名稱時自動帶入；前面的編號會略過
const parsedNames = computed(() => {
  const out = []
  const seen = new Set()
  namesText.value.split(/\r?\n/).forEach(line => {
    let last = null
    line.split(/[,，、;；\s　]+/).map(s => s.trim()).filter(Boolean).forEach(tok => {
      if (SCHOOL_NAMES.includes(tok)) {
        if (last && !last.job) last.job = tok
        return
      }
      if (/^\d+[.、)）]?$/.test(tok)) return
      const name = tok.slice(0, 30)
      const key = normalizeName(name)
      if (seen.has(key)) return
      seen.add(key)
      last = { name, job: '' }
      out.push(last)
    })
  })
  return out
})
const newNames = computed(() => parsedNames.value.filter(n => !existingKeys.value.has(normalizeName(n.name))))

// ---- 3. 拖拽分配職業 ----
const sortEntries = ref([])
const sortBack = ref('names')
const goSort = (entries) => {
  sortEntries.value = entries.map(e => ({ ...e }))
  sortBack.value = step.value
  step.value = 'sort'
}

// 一次寫入全部成員（要嘛全部成功、要嘛全部失敗）
const createMembers = async (list) => {
  if (busy.value || !guild.value) return
  const keys = new Set(existingKeys.value)
  const toAdd = list.filter(it => {
    const key = normalizeName(it.name)
    if (!key || keys.has(key)) return false
    keys.add(key)
    return true
  })
  if (!toAdd.length) return notify('這些名字都已在幫會中了。', 'warning')
  busy.value = true
  const { data: { session } } = await supabase.auth.getSession()
  const { data, error } = await supabase.from('guild_members').insert(toAdd.map(it => ({
    guild_id: guild.value.id,
    name: it.name,
    former_names: [],
    schools: [it.job],
    current_school: it.job,
    status: '幫眾',
    notes: '新幫會導引建立',
    created_by: session ? session.user.id : null
  }))).select('id')
  busy.value = false
  if (error) return notify('建立成員失敗：' + error.message)
  createdCount.value = data?.length || toAdd.length
  step.value = 'done'
  emit('members-created', createdCount.value)
}

const resetToChoose = () => {
  record.value = null
  namesText.value = ''
  step.value = 'choose'
}

const tryClose = () => {
  if (busy.value) return
  if ((step.value === 'sort' || (step.value === 'names' && namesText.value.trim())) && !confirm('名單還沒建立，確定要關閉嗎？')) return
  emit('close')
}
</script>

<style scoped>
.modal-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.35); display: flex; justify-content: center; align-items: center; z-index: 120; padding: 16px; }
.onb-card { background: var(--c-surface); color: var(--c-text); border-radius: 12px; padding: 20px; width: 640px; max-width: 100%; max-height: 90vh; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; box-shadow: 0 12px 40px rgba(0,0,0,0.2); }
.onb-card.wide { width: 980px; }
.onb-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
.onb-header h3 { margin: 0 0 6px; font-size: 17px; }
.close-btn { cursor: pointer; font-size: 22px; color: var(--c-faint); line-height: 1; }
.onb-steps { display: flex; gap: 6px; flex-wrap: wrap; }
.onb-step { font-size: 11px; color: var(--c-faint); background: var(--c-surface-3); padding: 2px 9px; border-radius: 10px; }
.onb-step.active { background: #3b82f6; color: #ffffff; font-weight: bold; }
.onb-step.done { background: var(--c-success-soft); color: var(--c-success-text); }
.onb-body { display: flex; flex-direction: column; gap: 10px; }
.lead { margin: 0; font-size: 14px; color: var(--c-text-2); line-height: 1.6; }
.sub { margin: 0; font-size: 12px; color: var(--c-muted); }
.field { display: flex; flex-direction: column; gap: 6px; font-size: 13px; font-weight: bold; color: var(--c-text-2); }
.field input { border: 1px solid var(--c-border-strong); border-radius: 8px; padding: 9px 12px; font-size: 14px; background: var(--c-surface); color: var(--c-text); }
.onb-footer { display: flex; justify-content: flex-end; gap: 8px; align-items: center; margin-top: 4px; }

.choices { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
.choice { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; text-align: left; border: 1px solid var(--c-border-strong); background: var(--c-surface-2); color: var(--c-text); border-radius: 10px; padding: 14px; cursor: pointer; transition: border-color 0.15s, background 0.15s; }
.choice:hover { border-color: #3b82f6; background: var(--c-primary-soft); }
.choice .mdi { font-size: 26px; color: #3b82f6; }
.choice b { font-size: 14px; }
.choice span { font-size: 12px; color: var(--c-muted); line-height: 1.5; }

.src-tabs { display: flex; gap: 4px; flex-wrap: wrap; border-bottom: 1px solid var(--c-border); padding-bottom: 8px; }
.src-tabs button { border: 1px solid transparent; background: none; color: var(--c-text-3); padding: 5px 12px; border-radius: 8px; font-size: 13px; cursor: pointer; }
.src-tabs button.active { background: var(--c-primary-soft); border-color: var(--c-primary-border); color: var(--c-primary-text); font-weight: bold; }
.drop-zone { border: 2px dashed var(--c-border-strong); border-radius: 12px; padding: 26px 16px; display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center; cursor: pointer; color: var(--c-text-3); }
.drop-zone .mdi { font-size: 34px; color: #3b82f6; }
.drop-zone span { font-size: 12px; color: var(--c-muted); max-width: 460px; }
.drop-zone.dragging, .drop-zone:hover { border-color: #3b82f6; background: var(--c-primary-soft); }
.hidden-input { display: none; }
.rec-list { display: flex; flex-direction: column; gap: 6px; max-height: 46vh; overflow-y: auto; }
.rec-item { text-align: left; border: 1px solid var(--c-border); background: var(--c-surface-2); color: var(--c-text); border-radius: 8px; padding: 8px 12px; font-size: 13px; cursor: pointer; display: flex; flex-direction: column; gap: 2px; }
.rec-item:hover { border-color: #3b82f6; }
.rec-item small { color: var(--c-muted); font-size: 11px; }
.empty { color: var(--c-faint); font-size: 13px; text-align: center; margin: 16px 0; }
.rec-picked { display: flex; justify-content: space-between; align-items: center; gap: 8px; background: var(--c-primary-soft); border: 1px solid var(--c-primary-border); color: var(--c-primary-text); border-radius: 8px; padding: 7px 12px; font-size: 13px; }
.field-label { margin: 2px 0 0; font-size: 13px; font-weight: bold; }
.side-options { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.side-option { display: flex; align-items: center; gap: 8px; padding: 9px 12px; border: 1px solid var(--c-border); border-radius: 8px; cursor: pointer; font-size: 13px; }
.side-option.active { border-color: #3b82f6; background: var(--c-primary-soft); }
.side-name { font-weight: bold; flex: 1; }
.side-count { color: var(--c-muted); }
.pick-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
.pick-all { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; font-weight: bold; cursor: pointer; }
.pick-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 4px 10px; max-height: 40vh; overflow-y: auto; border: 1px solid var(--c-border); border-radius: 8px; padding: 8px; }
.pick-row { display: flex; align-items: center; gap: 6px; font-size: 13px; cursor: pointer; padding: 2px 0; min-width: 0; }
.pick-row img { width: 18px; height: 18px; }
.pick-row .pick-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pick-row small { color: var(--c-faint); font-size: 11px; margin-left: auto; flex-shrink: 0; }
.pick-row.disabled { opacity: 0.5; cursor: default; }
.names-input { border: 1px solid var(--c-border-strong); border-radius: 8px; padding: 10px 12px; font-size: 14px; line-height: 1.6; resize: vertical; background: var(--c-surface); color: var(--c-text); font-family: inherit; }

.done { align-items: center; text-align: center; }
.done-icon { font-size: 48px; color: #10b981; }
.tips { text-align: left; font-size: 13px; color: var(--c-text-3); line-height: 1.8; margin: 0; padding-left: 20px; }
.done .onb-footer { justify-content: center; }

.btn-primary { background: #3b82f6; color: #ffffff; border: none; padding: 8px 16px; border-radius: 6px; font-size: 13px; cursor: pointer; font-weight: 500; }
.btn-primary:disabled { opacity: 0.5; cursor: not-allowed; }
.btn-secondary { background: var(--c-surface-3); color: var(--c-text-2); border: 1px solid var(--c-border-strong); padding: 7px 14px; border-radius: 6px; font-size: 13px; cursor: pointer; }
.btn-secondary:disabled { opacity: 0.5; cursor: not-allowed; }
.btn-link { background: none; border: none; color: var(--c-primary-text); cursor: pointer; font-size: 13px; padding: 0; }

@media (max-width: 640px) {
  .choices { grid-template-columns: 1fr; }
  .side-options { grid-template-columns: 1fr; }
}
</style>
