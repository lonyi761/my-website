<template>
  <div class="dc-layout">
    <Navbar v-if="isLoggedIn" activeNav="damage" :username="username" />
    <GuestBar v-else title="傷害計算" />

    <main class="dc-main" @dragover.prevent @drop.prevent="onDrop">
      <p class="dc-notice">
        <i class="mdi mdi-lock-outline"></i>
        不用登入；面板只存在這台電腦的瀏覽器。適用第三賽年（台服 3.1），目前只算面板屬性，內功特性、周天、特技等戰鬥中才生效的增益沒有算進去，實戰數字通常會再高一些。
      </p>
      <p v-if="saveError" class="dc-error" role="alert">{{ saveError }}</p>

      <div class="dc-toolbar">
        <input
          v-if="renaming" ref="renameInput" v-model="renameText" class="dc-select" maxlength="30" aria-label="面板名稱"
          @keydown.enter="finishRename" @keydown.esc="renaming = false" @blur="finishRename"
        />
        <select v-else v-model="activeId" class="dc-select" aria-label="面板">
          <option v-for="b in builds" :key="b.id" :value="b.id">{{ b.name }}</option>
        </select>
        <button class="dc-btn" :disabled="builds.length >= MAX_DAMAGE_BUILDS" @click="addBuild"><i class="mdi mdi-plus"></i> 新增</button>
        <button class="dc-btn" :disabled="builds.length >= MAX_DAMAGE_BUILDS" @click="copyBuild"><i class="mdi mdi-content-copy"></i> 複製</button>
        <button class="dc-btn" @click="startRename"><i class="mdi mdi-pencil-outline"></i> 改名</button>
        <button class="dc-btn danger" :disabled="builds.length <= 1" @click="deleteBuild">
          <i class="mdi mdi-delete-outline"></i> {{ confirmingDelete ? '再按一次確定刪除' : '刪除' }}
        </button>
        <span class="dc-spacer"></span>
        <button class="dc-btn primary" :disabled="busy" title="遊戲詳細面板的截圖，或本站匯出的圖片" @click="importInput?.click()"><i class="mdi mdi-image-plus-outline"></i> 匯入圖片</button>
        <button class="dc-btn" :disabled="busy" title="把目前的面板存成一張圖片，可以傳給別人匯入" @click="exportBuild"><i class="mdi mdi-image-move"></i> 匯出圖片</button>
        <input ref="importInput" type="file" accept="image/*" class="dc-hidden" @change="onPick" />
      </div>
      <p class="dc-tip">匯入圖片：選遊戲「詳細面板」的截圖會自動讀數字，選本站匯出的圖片會還原成面板。也可以直接貼上（Ctrl+V）或把圖片拖進來。</p>
      <p v-if="message" class="dc-message" role="status">{{ message }}</p>

      <section v-if="scan" class="dc-card dc-scan" aria-label="從截圖讀到的數字">
        <h2>從截圖讀到的數字<small>請核對一下，沒問題再填入；沒讀到的欄位會保留原本的數字</small></h2>
        <p v-if="scan.lowRes" class="dc-scanwarn">這張圖解析度偏低，數字比較容易讀錯或讀不到，建議用原始截圖。</p>
        <div class="dc-scangrid">
          <div v-for="side in scanSides" :key="side.key">
            <h3>{{ side.title }}<small>讀到 {{ side.rows.length }} 項</small></h3>
            <dl class="dc-list">
              <template v-for="row in side.rows" :key="row[0]"><dt>{{ row[0] }}</dt><dd>{{ row[1] }}</dd></template>
            </dl>
            <p v-if="side.missing.length" class="dc-hint">沒讀到：{{ side.missing.join('、') }}（截圖沒截到的話，往上或往下捲再截一張匯入即可）</p>
          </div>
        </div>
        <div class="dc-scanbtns">
          <button class="dc-btn primary" :disabled="!scan.nA || !scan.nD" @click="applyScan('both')">兩邊都填（自己打自己）</button>
          <button class="dc-btn" :disabled="!scan.nA" @click="applyScan('attacker')">只填攻擊方</button>
          <button class="dc-btn" :disabled="!scan.nD" @click="applyScan('defender')">只填受擊方</button>
          <button class="dc-btn" @click="scan = null">取消</button>
        </div>
      </section>

      <div v-if="build" class="dc-grid">
        <section class="dc-card">
          <h2>攻擊方面板<small>自己的面板（詳細面板的「攻擊」欄）</small></h2>
          <div class="dc-fields">
            <template v-for="f in FIELDS.attacker" :key="f[0]">
              <label :for="'atk-' + f[0]">{{ f[1] }}</label>
              <div class="dc-inp">
                <input :id="'atk-' + f[0]" type="number" step="any" min="0" :value="shown(build.attacker[f[0]], f[2])" @input="setField('attacker', f, $event)" />
                <span class="dc-unit">{{ f[2] === 'pct' ? '%' : '' }}</span>
              </div>
            </template>
          </div>
        </section>

        <section class="dc-card">
          <h2>受擊方面板<small>要打的對象（詳細面板的「防禦」欄）</small></h2>
          <div class="dc-row">
            <button class="dc-btn small" @click="fillDefender('sample')">套用範例對手</button>
            <button class="dc-btn small" title="把其他面板的受擊方複製過來" :disabled="builds.length <= 1" @click="fillDefender('other')">從對比面板複製</button>
          </div>
          <div class="dc-fields">
            <template v-for="f in FIELDS.defender" :key="f[0]">
              <label :for="'def-' + f[0]">{{ f[1] }}<em v-if="f[3] === 'note'">只顯示，不計算</em></label>
              <div class="dc-inp">
                <input :id="'def-' + f[0]" type="number" step="any" min="0" :value="shown(build.defender[f[0]], f[2])" @input="setField('defender', f, $event)" />
                <span class="dc-unit">{{ f[2] === 'pct' ? '%' : '' }}</span>
              </div>
            </template>
          </div>
        </section>

        <section class="dc-card">
          <h2>計算結果</h2>
          <div class="dc-big">{{ fmt(result.expected) }}<small>期望傷害</small></div>
          <dl class="dc-list">
            <template v-for="row in resultRows" :key="row[0]"><dt>{{ row[0] }}</dt><dd>{{ row[1] }}</dd></template>
          </dl>
          <div class="dc-cmp">
            <span>和</span>
            <select v-model="compareId" class="dc-select small" aria-label="對比面板">
              <option value="">（選一個面板）</option>
              <option v-for="b in others" :key="b.id" :value="b.id">{{ b.name }}</option>
            </select>
            <span>比較：</span>
            <output v-if="comparison" :class="comparison.diff >= 0 ? 'up' : 'down'">{{ comparison.diff >= 0 ? '高' : '低' }} {{ pct(Math.abs(comparison.diff)) }}</output>
            <output v-else>—</output>
            <span v-if="comparison" class="dc-faint">（對方 {{ fmt(comparison.other) }}）</span>
          </div>
          <p class="dc-hint">數字是技能倍率 100% 時的傷害。計算用平均攻擊，實際每一下會有約 ±6% 的上下。</p>
        </section>
      </div>

      <section v-if="build" class="dc-card dc-block">
        <h2>該優先提升什麼<small>各屬性都加一條內功詞條的量，比誰幫助最大</small></h2>
        <div class="dc-flow">
          <span>建議走</span><span class="dc-badge">{{ advice.flows[0].name }}</span>
          <span class="dc-faint">{{ flowReason }}</span>
        </div>
        <div class="dc-flowbars">
          <template v-for="f in advice.flows" :key="f.name">
            <span>{{ f.name }}</span><div class="dc-bar" :style="{ width: barWidth(f.score, advice.flows[0].score) }"></div>
          </template>
        </div>
        <ol class="dc-prio">
          <li v-for="(x, i) in advice.ranking" :key="x.key" :class="{ top: i < 3 }">
            <span class="rank">{{ i + 1 }}</span>
            <span>{{ x.label }}</span>
            <div class="dc-bar" :style="{ width: barWidth(x.gain, advice.ranking[0].gain) }"></div>
            <span class="tag">{{ gainWord(x.gain, advice.ranking[0].gain) }}</span>
          </li>
        </ol>
        <ul v-if="notes.length" class="dc-notes">
          <li v-for="t in notes" :key="t">{{ t }}</li>
        </ul>
        <details class="dc-details">
          <summary>看詳細數字（每項提升多少期望傷害）</summary>
          <div class="dc-wrap">
            <table>
              <thead><tr><th>屬性</th><th>增加量</th><th class="num">傷害提升</th><th class="barcell"></th></tr></thead>
              <tbody>
                <tr v-for="x in detailRows" :key="x.label">
                  <td>{{ x.label }}</td><td>{{ x.delta }}</td><td class="num">{{ pct(x.gain) }}</td>
                  <td class="barcell"><div class="dc-bar" :style="{ width: barWidth(x.gain, detailRows[0].gain) }"></div></td>
                </tr>
              </tbody>
            </table>
          </div>
          <p class="dc-hint">「一條詞條的量」目前只有破防與元素攻擊是台服數字，其餘是暫定值，排序僅供參考。</p>
        </details>
      </section>

      <section class="dc-card dc-block">
        <h2>面板怎麼看</h2>
        <p class="dc-text">數字都在遊戲角色頁的<b>詳細面板</b>（有「基礎／攻擊／防禦」三欄的那一頁）：攻擊方填「攻擊」欄，受擊方填「防禦」欄，氣血在「基礎」欄。攻擊是範圍，請填最小與最大的平均；匯入截圖時會自動取平均。</p>
        <p class="dc-text">面板一頁放不下：最上面看得到「攻擊」，最下面的「技能增強」要往下捲才看得到。<b>截兩張（最上面一張、捲到最底一張）依序匯入</b>就能填滿，每次匯入只會改寫讀到的欄位。截圖只在你的瀏覽器裡讀取，不會上傳。</p>
      </section>
    </main>
  </div>
</template>

<script setup>
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { supabase } from '../utils/supabase'
import { FIELDS, SAMPLE, GAIN_UNITS, calcDamage, gain, recommend } from '../utils/damageCalc'
import { loadDamageCalc, saveDamageCalc, newBuild, newBuildId, sanitizeBuild, DAMAGE_CALC_STORAGE_KEY, MAX_DAMAGE_BUILDS } from '../utils/damageCalcStore'
import { buildCardPng, extractBuild, readPanelImage, MAX_IMAGE_BYTES } from '../utils/damageCalcImage'
import Navbar from '../components/layout/Navbar.vue'
import GuestBar from '../components/layout/GuestBar.vue'

const isLoggedIn = ref(false)
const username = ref('')

const saved = loadDamageCalc()
const builds = ref(saved.builds)
const activeId = ref(builds.value.some((b) => b.id === saved.activeId) ? saved.activeId : builds.value[0].id)
const compareId = ref('')
const saveError = ref('')
const message = ref('')

const build = computed(() => builds.value.find((b) => b.id === activeId.value) || builds.value[0])
const others = computed(() => builds.value.filter((b) => b.id !== build.value.id))

// 存檔：修改後稍等一下再寫入，避免每打一個字就寫一次
let saveTimer = 0
const saveNow = () => {
  clearTimeout(saveTimer)
  saveError.value = saveDamageCalc({ builds: builds.value, activeId: activeId.value })
}
watch([builds, activeId], () => { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 300) }, { deep: true })
watch(activeId, () => { compareId.value = ''; confirmingDelete.value = false; message.value = ''; scan.value = null })

// 另一個分頁改了面板時跟著更新，避免互相蓋掉
const onStorage = (e) => {
  if (e.key !== DAMAGE_CALC_STORAGE_KEY) return
  const fresh = loadDamageCalc()
  builds.value = fresh.builds
  if (!fresh.builds.some((b) => b.id === activeId.value)) activeId.value = fresh.builds[0].id
}

const fmt = (v, d = 0) => Number(v).toLocaleString('zh-Hant', { maximumFractionDigits: d, minimumFractionDigits: d })
const pct = (v, d = 2) => (v * 100).toFixed(d) + '%'
const shown = (v, type) => (type === 'pct' ? +((Number(v) || 0) * 100).toFixed(4) : Number(v) || 0)
const setField = (side, field, event) => {
  const raw = Math.max(Number(event.target.value) || 0, 0)
  build.value[side][field[0]] = field[2] === 'pct' ? raw / 100 : raw
  build.value.updated_at = new Date().toISOString()
}
const barWidth = (v, max) => Math.max(max > 0 ? v / max : 0, 0) * 100 + '%'

const result = computed(() => calcDamage(build.value.attacker, build.value.defender))
const resultRows = computed(() => {
  const r = result.value
  const rows = [
    ['未會心傷害', fmt(r.base)], ['會心傷害', fmt(r.critHit)], ['命中率', pct(r.hitRate)], ['會心率', pct(r.critRate)],
    ['防禦穿透率', pct(1 - r.defReduce)], ['元素抗性穿透率', pct(1 - r.elemReduce)], ['元素傷害占比', pct(r.elemShare)], ['剩餘氣盾', fmt(r.remainShield)]
  ]
  if (r.hitsToKill) rows.push(['打死需要（倍率 100% 的次數）', fmt(r.hitsToKill, 1)])
  return rows
})
const comparison = computed(() => {
  const other = others.value.find((b) => b.id === compareId.value)
  if (!other) return null
  const value = calcDamage(other.attacker, other.defender).expected
  return value > 0 ? { other: value, diff: result.value.expected / value - 1 } : null
})

const advice = computed(() => recommend(build.value.attacker, build.value.defender))
const flowReason = computed(() => {
  const [first, second] = advice.value.flows
  const names = first.stats.map((k) => advice.value.ranking.find((x) => x.key === k).label).join('、')
  const close = second.score > 0 && first.score / second.score < 1.08
  return `目前堆${names}的幫助最大` + (close ? `，但和${second.name}很接近，兩邊都可以` : '')
})
const gainWord = (v, max) => {
  const x = max > 0 ? v / max : 0
  return x >= 0.85 ? '最有幫助' : x >= 0.55 ? '有幫助' : x >= 0.25 ? '普通' : '幫助很小'
}
const notes = computed(() => {
  const r = result.value, a = build.value.attacker, d = build.value.defender, list = []
  if (r.hitRate < 0.95) list.push(`命中率只有 ${pct(r.hitRate, 1)}，被格擋的那幾下傷害減半而且不會會心。`)
  if (r.critRate <= 0.0501) list.push('會心低於對方的會心抗性，只剩保底會心率；堆一點會心幾乎沒有用，要一次堆到超過對方才有感。')
  if (r.critFloored) list.push(`會心傷害被壓在保底 150%：要超過 ${pct(1.5 + d.critDef, 0)}（150% 加對方會心防禦）才開始有用，在那之前再堆沒有效果。`)
  if (r.remainDef === 0) list.push('破防已經超過對方防禦，再堆破防沒有用。')
  if (r.remainShield === 0 && d.shield > 0) list.push('破盾已經打穿對方氣盾，再堆破盾沒有用。')
  if (r.atkPool <= 0) list.push('攻擊加流派克制還抵不過對方的流派抵禦與氣盾，攻擊的部分幾乎打不出傷害，只剩元素傷害。')
  if (a.atk <= 0) list.push('攻擊是 0，請先填攻擊方面板。')
  return list
})
const detailRows = computed(() => {
  const a = build.value.attacker, d = build.value.defender
  const rows = advice.value.ranking.map((x) => ({ label: x.label, delta: '+' + x.unit, gain: x.gain }))
  for (const [key, label, type] of FIELDS.attacker) {
    if (GAIN_UNITS[key]) continue
    const delta = type === 'pct' ? 0.01 : 100
    rows.push({ label, delta: type === 'pct' ? '+1%' : '+100', gain: gain(a, d, key, delta) })
  }
  return rows.sort((x, y) => y.gain - x.gain)
})

// 面板管理
const addBuild = () => {
  const b = newBuild(`新面板 ${builds.value.length + 1}`, build.value)
  builds.value.push(b); activeId.value = b.id
}
const copyBuild = () => {
  const b = sanitizeBuild({ ...JSON.parse(JSON.stringify(build.value)), id: newBuildId(), name: (build.value.name + ' 複本').slice(0, 30) })
  builds.value.push(b); activeId.value = b.id
}
const renaming = ref(false)
const renameText = ref('')
const renameInput = ref(null)
const startRename = async () => {
  renameText.value = build.value.name; renaming.value = true
  await nextTick(); renameInput.value?.focus(); renameInput.value?.select()
}
const finishRename = () => {
  if (!renaming.value) return
  build.value.name = renameText.value.trim().slice(0, 30) || build.value.name
  renaming.value = false
}
const confirmingDelete = ref(false)
let deleteTimer = 0
const deleteBuild = () => {
  if (builds.value.length <= 1) return
  if (!confirmingDelete.value) {
    confirmingDelete.value = true
    clearTimeout(deleteTimer); deleteTimer = setTimeout(() => { confirmingDelete.value = false }, 4000)
    return
  }
  const id = build.value.id
  activeId.value = builds.value.find((b) => b.id !== id).id
  builds.value = builds.value.filter((b) => b.id !== id)
}
const fillDefender = (from) => {
  const source = from === 'sample' ? SAMPLE : (others.value.find((b) => b.id === compareId.value) || others.value[0])
  if (!source) return
  build.value.defender = sanitizeBuild({ attacker: {}, defender: source.defender }).defender
  message.value = from === 'sample' ? '已套用範例對手。' : `已複製「${source.name}」的受擊方。`
}

// 匯出／匯入：都用圖片。匯出的圖片裡藏著面板資料；匯入時沒有藏資料的圖就當成遊戲截圖去讀數字
const importInput = ref(null)
const busy = ref(false)
const scan = ref(null)
const exportBuild = async () => {
  busy.value = true
  try {
    const r = result.value
    const blob = await buildCardPng(build.value, {
      headline: fmt(r.expected), flow: advice.value.flows[0].name,
      stats: [['未會心', fmt(r.base)], ['會心一擊', fmt(r.critHit)], ['命中率', pct(r.hitRate, 1)], ['會心率', pct(r.critRate, 1)]]
    })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = `傷害計算-${build.value.name}.png`
    link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 1000)
    message.value = '已匯出圖片。傳給別人時請用「檔案」方式傳送，聊天軟體壓縮過的圖片無法匯入。'
  } catch {
    message.value = '匯出失敗，請再試一次。'
  } finally { busy.value = false }
}
const importImage = async (file) => {
  if (!file || busy.value) return
  if (!file.type.startsWith('image/')) { message.value = '請選圖片檔（遊戲截圖，或本站匯出的圖片）。'; return }
  if (file.size > MAX_IMAGE_BYTES) { message.value = '圖片太大（上限 20 MB）。'; return }
  busy.value = true; scan.value = null; message.value = '讀取圖片中…'
  try {
    // 本站匯出的圖片：直接還原成一個新面板
    const raw = extractBuild(new Uint8Array(await file.arrayBuffer()))
    if (raw?.kind === 'damage_calc_build') {
      if (builds.value.length >= MAX_DAMAGE_BUILDS) { message.value = `最多 ${MAX_DAMAGE_BUILDS} 個面板，請先刪除用不到的。`; return }
      const b = sanitizeBuild({ ...raw, id: newBuildId(), created_at: '', updated_at: '' })
      if (!b) throw new Error('format')
      builds.value.push(b); activeId.value = b.id
      await nextTick(); message.value = `已匯入「${b.name}」。`
      return
    }
    // 其他圖片：當成遊戲詳細面板的截圖，讀出數字讓使用者核對
    const read = await readPanelImage(file)
    const nA = Object.keys(read.attacker).length, nD = Object.keys(read.defender).length
    if (nA + nD < 4) {
      message.value = '讀不到面板數字。請用遊戲「詳細面板」的原始截圖（要看得到攻擊、防禦兩欄）；如果這是本站匯出的圖片，它可能被聊天軟體壓縮過，請對方改用「檔案」方式傳送。'
      return
    }
    scan.value = { ...read, nA, nD }
    message.value = ''
  } catch {
    message.value = '這張圖片讀不出來，請換一張再試。'
  } finally { busy.value = false }
}
const labelOf = (side) => Object.fromEntries(FIELDS[side].map((f) => [f[0], f]))
const scanSides = computed(() => {
  if (!scan.value) return []
  // 百分比和它的數值寫在同一格，缺的時候只列一次
  const names = (side, keys) => keys.filter((k) => k !== 'all').map((k) => labelOf(side)[k]?.[1]).filter(Boolean)
  const rowsOf = (side) => FIELDS[side].filter((f) => scan.value[side][f[0]] !== undefined).map((f) => [f[1], f[2] === 'pct' ? pct(scan.value[side][f[0]], 2).replace(/\.?0+%$/, '%') : fmt(scan.value[side][f[0]])])
  return [
    { key: 'attacker', title: '攻擊方（攻擊欄）', rows: rowsOf('attacker'), missing: names('attacker', scan.value.missingAttacker) },
    { key: 'defender', title: '受擊方（防禦欄＋氣血）', rows: rowsOf('defender'), missing: names('defender', scan.value.missingDefender) }
  ]
})
const applyScan = (target) => {
  if (!scan.value) return
  const sides = target === 'both' ? ['attacker', 'defender'] : [target]
  let count = 0
  for (const side of sides) {
    for (const [key, value] of Object.entries(scan.value[side])) { build.value[side][key] = value; count++ }
  }
  build.value.updated_at = new Date().toISOString()
  const missing = sides.flatMap((side) => scanSides.value.find((x) => x.key === side).missing)
  message.value = `已填入 ${count} 個欄位。` + (missing.length ? `沒讀到的（${missing.join('、')}）維持原本的數字，請自己確認。` : '')
  scan.value = null
}
const onPick = (event) => { const file = event.target.files?.[0]; event.target.value = ''; importImage(file) }
const onDrop = (event) => importImage([...(event.dataTransfer?.files || [])].find((f) => f.type.startsWith('image/')))
const onPaste = (event) => {
  const file = [...(event.clipboardData?.files || [])].find((f) => f.type.startsWith('image/'))
  if (file) { event.preventDefault(); importImage(file) }
}

const onHide = () => { if (saveTimer) saveNow() }
onMounted(async () => {
  window.addEventListener('storage', onStorage)
  window.addEventListener('pagehide', onHide)
  window.addEventListener('paste', onPaste)
  const { data: { session } } = await supabase.auth.getSession()
  isLoggedIn.value = !!session
  username.value = session?.user?.email?.split('@')[0] || ''
})
onBeforeUnmount(() => {
  onHide()
  clearTimeout(deleteTimer)
  window.removeEventListener('storage', onStorage)
  window.removeEventListener('pagehide', onHide)
  window.removeEventListener('paste', onPaste)
})
</script>

<style scoped>
.dc-layout { min-height: 100vh; display: flex; flex-direction: column; background: var(--c-page); font-family: var(--font-sans); color: var(--c-text); }
.dc-main { width: 100%; max-width: 1400px; margin: 0 auto; padding: 14px 16px 40px; box-sizing: border-box; font-size: 14px; }
.dc-notice { margin: 0 0 12px; padding: 10px 14px; border-radius: 8px; border: 1px solid var(--c-warn-border); background: var(--c-warn-soft-2); color: var(--c-warn-text); line-height: 1.6; }
.dc-error { margin: 0 0 12px; padding: 10px 14px; border-radius: 8px; border: 1px solid var(--c-danger-border); background: var(--c-danger-soft-2); color: var(--c-danger-text); }
.dc-message { margin: 0 0 10px; color: var(--c-primary-text); }
.dc-toolbar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 12px; }
.dc-spacer { flex: 1; }
.dc-hidden { display: none; }
.dc-select { font: inherit; color: var(--c-text); background: var(--c-surface); border: 1px solid var(--c-border-strong); border-radius: 6px; padding: 6px 10px; min-width: 200px; max-width: 100%; }
.dc-select.small { min-width: 140px; padding: 4px 8px; }
.dc-btn { font: inherit; color: var(--c-text-2); background: var(--c-surface); border: 1px solid var(--c-border-strong); border-radius: 6px; padding: 6px 12px; cursor: pointer; white-space: nowrap; }
.dc-btn.small { padding: 4px 10px; font-size: 13px; }
.dc-btn:hover:not(:disabled) { border-color: #3b82f6; color: var(--c-primary-text); }
.dc-btn:disabled { opacity: .5; cursor: not-allowed; }
.dc-btn.primary { background: #2563eb; border-color: #2563eb; color: #fff; }
.dc-btn.primary:hover:not(:disabled) { background: #1d4ed8; border-color: #1d4ed8; color: #fff; }
.dc-btn.danger { color: var(--c-danger-text); }
.dc-btn.danger:hover:not(:disabled) { border-color: var(--c-danger-text); color: var(--c-danger-text); }
.dc-select:focus-visible, .dc-btn:focus-visible, .dc-inp input:focus-visible, .dc-details summary:focus-visible { outline: 2px solid #3b82f6; outline-offset: 1px; }

.dc-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr); gap: 12px; align-items: start; }
.dc-card { background: var(--c-surface); border: 1px solid var(--c-border); border-radius: 10px; padding: 14px 16px; min-width: 0; }
.dc-block { margin-top: 12px; }
.dc-card h2 { margin: 0 0 12px; font-size: 15px; display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px; }
.dc-card h2 small { font-weight: normal; font-size: 12px; color: var(--c-muted); }
.dc-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 10px; color: var(--c-muted); }
.dc-tip { margin: -4px 0 12px; font-size: 12.5px; color: var(--c-muted); line-height: 1.6; }
.dc-scan { margin-bottom: 12px; border-color: #3b82f6; }
.dc-scan h3 { margin: 0 0 6px; font-size: 14px; display: flex; align-items: baseline; gap: 8px; }
.dc-scan h3 small { font-weight: normal; font-size: 12px; color: var(--c-muted); }
.dc-scan .dc-list { margin-top: 0; gap: 4px 12px; }
.dc-scangrid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px 32px; max-width: 760px; }
.dc-scanwarn { margin: 0 0 10px; color: var(--c-warn-text); }
.dc-scanbtns { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }

.dc-fields { display: grid; grid-template-columns: minmax(0, 1fr) 132px; gap: 6px 10px; align-items: center; }
.dc-fields label { color: var(--c-text-3); }
.dc-fields label em { display: block; font-style: normal; font-size: 11px; color: var(--c-faint); }
.dc-inp { display: flex; align-items: center; gap: 4px; }
.dc-inp input { font: inherit; width: 100%; min-width: 0; text-align: right; color: var(--c-text); background: var(--c-surface); border: 1px solid var(--c-border-strong); border-radius: 6px; padding: 4px 8px; font-variant-numeric: tabular-nums; }
.dc-unit { width: 14px; color: var(--c-muted); }
.dc-hint { margin: 10px 0 0; font-size: 12.5px; color: var(--c-muted); line-height: 1.6; }
.dc-text { margin: 0; line-height: 1.7; color: var(--c-text-2); }
.dc-text + .dc-text { margin-top: 8px; }
.dc-faint { color: var(--c-muted); }

.dc-big { font-size: 34px; font-weight: 700; font-variant-numeric: tabular-nums; line-height: 1.2; }
.dc-big small { font-size: 13px; font-weight: normal; color: var(--c-muted); margin-left: 8px; }
.dc-list { display: grid; grid-template-columns: 1fr auto; gap: 6px 12px; margin: 12px 0 0; }
.dc-list dt { color: var(--c-text-3); }
.dc-list dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; }
.dc-cmp { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--c-border); }
.dc-cmp .up { color: var(--c-success-text); font-weight: 700; }
.dc-cmp .down { color: var(--c-danger-text); font-weight: 700; }

.dc-flow { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px 12px; }
.dc-badge { background: #2563eb; color: #fff; border-radius: 999px; padding: 4px 14px; font-weight: 700; font-size: 16px; }
.dc-flowbars { display: grid; grid-template-columns: auto 1fr; gap: 6px 10px; align-items: center; max-width: 420px; margin: 12px 0 16px; }
.dc-bar { height: 8px; border-radius: 4px; background: #60a5fa; min-width: 2px; }
.dc-prio { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.dc-prio li { display: grid; grid-template-columns: 28px 130px 1fr auto; gap: 10px; align-items: center; }
.dc-prio .rank { width: 24px; height: 24px; border-radius: 50%; background: var(--c-surface-3); border: 1px solid var(--c-border-strong); display: grid; place-items: center; font-size: 12px; color: var(--c-muted); }
.dc-prio li.top .rank { background: #2563eb; border-color: #2563eb; color: #fff; }
.dc-prio .tag { font-size: 12px; color: var(--c-muted); white-space: nowrap; }
.dc-notes { margin: 14px 0 0; padding-left: 18px; color: var(--c-warn-text); line-height: 1.7; }
.dc-details { margin-top: 14px; border-top: 1px solid var(--c-border); padding-top: 10px; }
.dc-details summary { cursor: pointer; color: var(--c-primary-text); }
.dc-wrap { overflow-x: auto; margin-top: 8px; }
.dc-wrap table { width: 100%; border-collapse: collapse; }
.dc-wrap th, .dc-wrap td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--c-border-soft); white-space: nowrap; }
.dc-wrap th { color: var(--c-muted); font-weight: 500; font-size: 12.5px; }
.dc-wrap .num { text-align: right; font-variant-numeric: tabular-nums; }
.dc-wrap .barcell { width: 40%; min-width: 80px; }

@media (max-width: 1100px) {
  .dc-grid { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
  .dc-grid > :last-child { grid-column: 1 / -1; }
}
@media (max-width: 700px) {
  .dc-main { padding: 10px 10px 32px; }
  .dc-grid { grid-template-columns: minmax(0, 1fr); }
  .dc-scangrid { grid-template-columns: minmax(0, 1fr); }
  .dc-select { min-width: 0; flex: 1 1 100%; }
  .dc-spacer { display: none; }
  .dc-prio li { grid-template-columns: 28px 1fr auto; }
  .dc-prio li .dc-bar { display: none; }
  .dc-big { font-size: 28px; }
}
</style>
