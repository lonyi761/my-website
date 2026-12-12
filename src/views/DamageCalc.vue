<template>
  <div class="dc-layout" :class="'m-' + mode">
    <Navbar v-if="isLoggedIn" activeNav="damage" :username="username" />
    <GuestBar v-else title="傷害計算" />

    <main class="dc-main" @dragover.prevent @drop.prevent="onDrop">
      <p v-if="saveError" class="dc-error" role="alert">{{ saveError }}</p>

      <nav class="dc-modes" role="tablist" aria-label="計算主軸">
        <button
          v-for="m in MODE_LIST" :key="m.key" type="button" role="tab" class="dc-mode" :class="['t-' + m.key, { on: mode === m.key }]"
          :aria-selected="mode === m.key" @click="mode = m.key"
        >
          <span class="ico"><i :class="'mdi ' + m.icon"></i></span>
          <span class="txt"><b>{{ m.title }}</b><small>{{ m.desc }}</small></span>
        </button>
      </nav>

      <div class="dc-toolbar">
        <label class="dc-pick">
          <i class="mdi mdi-account-box-outline"></i>
          <input
            v-if="renaming" ref="renameInput" v-model="renameText" maxlength="30" aria-label="面板名稱"
            @keydown.enter="finishRename" @keydown.esc="renaming = false" @blur="finishRename"
          />
          <select v-else v-model="activeId" aria-label="面板">
            <option v-for="b in builds" :key="b.id" :value="b.id">{{ b.name }}</option>
          </select>
        </label>
        <div class="dc-icons">
          <button class="dc-icon" title="新增面板" aria-label="新增面板" :disabled="builds.length >= MAX_DAMAGE_BUILDS" @click="addBuild"><i class="mdi mdi-plus"></i></button>
          <button class="dc-icon" title="複製這個面板" aria-label="複製這個面板" :disabled="builds.length >= MAX_DAMAGE_BUILDS" @click="copyBuild"><i class="mdi mdi-content-copy"></i></button>
          <button class="dc-icon" title="改名" aria-label="改名" @click="startRename"><i class="mdi mdi-pencil-outline"></i></button>
          <button class="dc-icon danger" :class="{ wide: confirmingDelete }" title="刪除這個面板" aria-label="刪除這個面板" :disabled="builds.length <= 1" @click="deleteBuild">
            <i class="mdi mdi-delete-outline"></i><span v-if="confirmingDelete">再按一次確定刪除</span>
          </button>
        </div>
        <span class="dc-spacer"></span>
        <button class="dc-btn primary" :disabled="busy" title="遊戲詳細面板的截圖，或本站匯出的圖片；也可以直接貼上（Ctrl+V）或把圖片拖進來" @click="importInput?.click()"><i class="mdi mdi-image-plus-outline"></i> 匯入圖片</button>
        <button class="dc-btn" :disabled="busy" title="把目前的面板存成一張圖片，可以傳給別人匯入" @click="exportBuild"><i class="mdi mdi-image-move"></i> 匯出圖片</button>
        <input ref="importInput" type="file" accept="image/*" class="dc-hidden" @change="onPick" />
      </div>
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
          <button class="dc-btn primary" @click="applyScan('me')">填入我的面板</button>
          <button class="dc-btn" title="這張是對手的截圖：填到對手的攻擊與防禦，並把對手改成「自訂」" @click="applyScan('foe')">這是對手的截圖</button>
          <button class="dc-btn" @click="scan = null">取消</button>
        </div>
      </section>

      <div v-if="build" class="dc-grid" :class="{ two: panels.length === 1 }">
        <section v-for="p in panels" :key="p.key" class="dc-card dc-panel">
          <header class="dc-phead">
            <span class="dc-pico" :class="{ foe: p.foe || p.presets }"><i :class="'mdi ' + p.icon"></i></span>
            <div><h2>{{ p.title }}</h2><p>{{ p.sub }}</p></div>
          </header>
          <div v-if="p.foe" class="dc-seg" role="group" aria-label="對手是誰">
            <button type="button" :class="{ on: build.foeSame }" :aria-pressed="build.foeSame" @click="build.foeSame = true">和我一樣</button>
            <button type="button" :class="{ on: !build.foeSame }" :aria-pressed="!build.foeSame" @click="build.foeSame = false">自訂對手</button>
            <button v-if="!build.foeSame" type="button" class="link" title="把我的攻擊與防禦複製到對手，再從那裡改" @click="copyMineToFoe">複製我的數字</button>
          </div>
          <div v-if="p.presets" class="dc-seg" role="group" aria-label="防禦塔預設">
            <button v-for="t in TOWER_PRESETS" :key="t.name" type="button" :class="{ on: isTower(t) }" @click="applyTower(t)">{{ t.name }}</button>
          </div>
          <div class="dc-fields" :class="{ locked: p.locked }">
            <template v-for="f in p.rows" :key="f.id || f.head">
              <h3 v-if="f.head" :title="f.tip">{{ f.head }}<i v-if="f.tip" class="mdi mdi-help-circle-outline"></i></h3>
              <label v-else-if="f.check" class="dc-check" :for="f.id">
                <input :id="f.id" type="checkbox" :checked="f.obj[f.key]" :disabled="p.locked && !f.free" @change="setCheck(f, $event)" />
                <span><span>{{ f.label }}<b v-if="f.tag" class="dc-tag">{{ f.tag }}</b></span><small>{{ f.desc }}</small></span>
              </label>
              <template v-else>
                <label :for="f.id">{{ f.label }}<em v-if="f.note === 'note'">只顯示，不計算</em></label>
                <div class="dc-inp">
                  <input :id="f.id" type="number" :step="f.type === 'int' ? 1 : 'any'" min="0" inputmode="decimal" :disabled="p.locked" :value="shown(f.obj[f.key], f.type)" @input="setField(f, $event)" @focus="$event.target.select()" />
                  <span class="dc-unit">{{ f.unit || (f.type === 'pct' ? '%' : '') }}</span>
                </div>
              </template>
            </template>
          </div>
          <p v-if="p.locked" class="dc-hint">目前直接用你自己的數字（自己打自己）。要換成別人，按上面的「自訂對手」。</p>
          <p v-if="p.hint" class="dc-hint">{{ p.hint }}</p>
        </section>

        <section class="dc-card dc-result" aria-live="polite">
          <div class="dc-hero">
            <span class="lbl">{{ view.label }}</span>
            <span class="val">{{ view.value }}</span>
            <span v-if="view.side" class="side"><b>{{ view.side.value }}</b>{{ view.side.label }}</span>
          </div>
          <div class="dc-tiles">
            <div v-for="t in view.tiles" :key="t[0]"><small>{{ t[0] }}</small><b>{{ t[1] }}</b></div>
          </div>
          <div v-for="bar in view.bars" :key="bar.title" class="dc-split">
            <h3>{{ bar.title }}</h3>
            <div class="track" role="img" :aria-label="bar.segs.map((s) => s[0] + ' ' + pct(s[1], 0)).join('、')">
              <span v-for="s in bar.segs" :key="s[0]" :class="s[2]" :style="{ width: s[1] * 100 + '%' }"></span>
            </div>
            <ul><li v-for="s in bar.segs" :key="s[0]"><i :class="s[2]"></i>{{ s[0] }} <b>{{ pct(s[1], 1) }}</b></li></ul>
          </div>
          <div class="dc-cmp">
            <span>和</span>
            <select v-model="compareId" class="dc-select small" aria-label="對比面板">
              <option value="">（選一個面板）</option>
              <option v-for="b in others" :key="b.id" :value="b.id">{{ b.name }}</option>
            </select>
            <span>比：</span>
            <output v-if="comparison" :class="comparison.diff >= 0 ? 'up' : 'down'">{{ view.cmpWord }}{{ comparison.diff >= 0 ? '高' : '低' }} {{ pct(Math.abs(comparison.diff)) }}</output>
            <output v-else>—</output>
          </div>
          <p class="dc-hint">{{ view.hint }}</p>
        </section>
      </div>

      <section v-if="build" class="dc-card dc-block">
        <h2 class="dc-h2">{{ view.gainTitle }}<small>{{ view.gainSub }}</small></h2>
        <div v-if="mode === 'damage'" class="dc-flow">
          <span>建議走</span><span class="dc-badge">{{ flowList[0].name }}</span>
          <span class="dc-faint">{{ flowReason }}</span>
        </div>
        <ol class="dc-prio">
          <li v-for="(x, i) in gains" :key="x.label" :class="{ top: i < 3 && x.gain > 0, zero: x.gain <= 0 }">
            <span class="rank">{{ i + 1 }}</span>
            <span class="name">{{ x.label }}<small>{{ x.text }}</small></span>
            <div class="dc-bar"><span :style="{ width: barWidth(x.gain, gains[0].gain) }"></span></div>
            <span class="num">{{ x.gain > 0 ? '+' + pct(x.gain) : '沒有幫助' }}</span>
          </li>
        </ol>
        <ul v-if="notes.length" class="dc-notes">
          <li v-for="t in notes" :key="t">{{ t }}</li>
        </ul>
        <div v-if="yice.length" class="dc-yice">
          <h3><i class="mdi mdi-swap-horizontal"></i> 弈策制變提醒</h3>
          <ul><li v-for="t in yice" :key="t">{{ t }}</li></ul>
        </div>
        <p class="dc-hint">{{ view.gainHint }}</p>
      </section>

      <details class="dc-card dc-block dc-help">
        <summary>使用說明與注意事項</summary>
        <p class="dc-text"><b>數字去哪裡看：</b>遊戲角色頁的<b>詳細面板</b>（有「基礎／攻擊／防禦」三欄的那一頁）。「我的攻擊」填攻擊欄，「我的防禦」填防禦欄，氣血在基礎欄。攻擊是範圍，請填最小與最大的平均；匯入截圖時會自動取平均。</p>
        <p class="dc-text"><b>匯入圖片：</b>選詳細面板的截圖會自動讀數字，選本站匯出的圖片會還原成面板；也可以直接貼上（Ctrl+V）或把圖片拖進來。面板一頁放不下，<b>截兩張（最上面一張、捲到最底一張）依序匯入</b>就能填滿，每次匯入只會改寫讀到的欄位。截圖只在你的瀏覽器裡讀取，不會上傳。</p>
        <p class="dc-text"><b>四個主軸：</b>「傷害」是我打對手、「坦度」是對手打我，對手預設和我一樣（自己打自己），也可以改成自訂。「拆塔」的防禦塔數字與「奶量」的係數還沒有台服實測，適合拿來比較「堆哪個屬性比較划算」，絕對數字僅供參考。</p>
        <p class="dc-text"><b>加成來源與聯賽：</b>勾選的內功特性用的是陸服 3.1.1 的數值（覆蓋率不到 100% 的取平均，特效傷害不計），台服可能不同。拆塔可以填士氣等級（每級 5%）與破城、戰鼓、沙傀挑戰；這些加成先相加再乘在最後的傷害上，乘法還沒有實測。傷害分頁的「元素弱點」把元素傷害乘 1.5，也還沒有驗證。</p>
        <p class="dc-text"><b>適用範圍：</b>第三賽年（台服 3.1）。不用登入，面板只存在這台電腦的瀏覽器。目前只算面板屬性，內功特性、周天、特技等戰鬥中才生效的增益沒有算進去（可以自己填在「額外加成」），實戰數字通常會再高一些。</p>
      </details>
    </main>
  </div>
</template>
<script setup>
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { supabase } from '../utils/supabase'
import { FIELDS, EXTRA_FIELDS, TOWER_ATK_FIELDS, TOWER_FIELDS, TOWER_PRESETS, HEAL_FIELDS, NEIGONG, LEAGUE_BUFFS, MORALE_STEP, leagueBonus, parts, evaluate, score, ranking, flows } from '../utils/damageCalc'
import { loadDamageCalc, saveDamageCalc, newBuild, newBuildId, sanitizeBuild, DAMAGE_CALC_STORAGE_KEY, MAX_DAMAGE_BUILDS } from '../utils/damageCalcStore'
import { buildCardPng, extractBuild, readPanelImage, MAX_IMAGE_BYTES } from '../utils/damageCalcImage'
import Navbar from '../components/layout/Navbar.vue'
import GuestBar from '../components/layout/GuestBar.vue'

const isLoggedIn = ref(false)
const username = ref('')

const saved = loadDamageCalc()
const builds = ref(saved.builds)
const activeId = ref(builds.value.some((b) => b.id === saved.activeId) ? saved.activeId : builds.value[0].id)
const mode = ref(saved.mode)
const compareId = ref('')
const saveError = ref('')
const message = ref('')

const build = computed(() => builds.value.find((b) => b.id === activeId.value) || builds.value[0])
const others = computed(() => builds.value.filter((b) => b.id !== build.value.id))

// 存檔：修改後稍等一下再寫入，避免每打一個字就寫一次
let saveTimer = 0
const saveNow = () => {
  clearTimeout(saveTimer)
  saveError.value = saveDamageCalc({ builds: builds.value, activeId: activeId.value, mode: mode.value })
}
watch([builds, activeId, mode], () => { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 300) }, { deep: true })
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
const setField = (f, event) => {
  const raw = Math.max(Number(event.target.value) || 0, 0)
  f.obj[f.key] = f.type === 'pct' ? raw / 100 : f.type === 'int' ? Math.min(Math.round(raw), 100) : raw
  build.value.updated_at = new Date().toISOString()
}
const setCheck = (f, event) => {
  f.obj[f.key] = event.target.checked
  build.value.updated_at = new Date().toISOString()
}
const barWidth = (v, max) => Math.max(max > 0 ? v / max : 0, 0) * 100 + '%'

const MODE_LIST = [
  { key: 'damage', title: '傷害', desc: '我打對手有多痛', icon: 'mdi-sword-cross' },
  { key: 'tank', title: '坦度', desc: '對手打我撐多久', icon: 'mdi-shield-half-full' },
  { key: 'tower', title: '拆塔', desc: '打防禦塔的傷害', icon: 'mdi-chess-rook' },
  { key: 'heal', title: '奶量', desc: '一次補多少血', icon: 'mdi-heart-plus' }
]

// 各主軸要填的面板。每一列是 { obj, key, label, type }，改數字時直接寫回 obj
const rowsOf = (obj, list, prefix) => list.map(([key, label, type, note]) => ({ obj, key, label, type, note, id: prefix + key }))
const EXTRA_TIP = '面板上看不到、戰鬥中才生效的增益，例如金周天的會心率、日月的增傷。不確定就留 0。'
const NEIGONG_TIP = '內功特性在戰鬥中才生效，面板上看不到。數值是陸服 3.1.1 的收益分析，覆蓋率不到 100% 的取平均，特效傷害不計；台服可能不同。'
const checkRow = (obj, key, label, desc, prefix, more = {}) => ({ check: true, obj, key, label, desc, id: prefix + key, ...more })
const panels = computed(() => {
  const b = build.value, same = b.foeSame
  const extras = (obj, prefix) => [{ head: '額外加成（選填）', tip: EXTRA_TIP }, ...rowsOf(obj, EXTRA_FIELDS, prefix)]
  const neigong = (prefix) => [{ head: '加成來源：內功特性（勾選）', tip: NEIGONG_TIP }, ...NEIGONG.map((g) => checkRow(b.neigong, g.key, g.name, g.desc, prefix, { tag: '陸服' }))]
  const myAttack = { key: 'myAtk', icon: 'mdi-sword', title: '我的攻擊', sub: '詳細面板的「攻擊」欄', rows: [...rowsOf(b.attacker, FIELDS.attacker, 'a-'), ...extras(b.extra, 'ax-'), ...neigong('ng-')] }
  if (mode.value === 'damage') {
    const weak = [{ head: '元素弱點（選填）' }, checkRow(b, 'elemWeak', '對手有元素弱點', '元素傷害 ×1.5，未驗證', 'fd-', { free: true })]
    return [myAttack, { key: 'foeDef', icon: 'mdi-shield-outline', title: '對手的防禦', sub: '要打的對象', foe: true, locked: same, rows: [...rowsOf(same ? b.defender : b.foe.defender, FIELDS.defender, 'fd-'), ...weak] }]
  }
  if (mode.value === 'tank') {
    return [
      { key: 'myDef', icon: 'mdi-shield', title: '我的防禦', sub: '詳細面板的「防禦」欄，氣血在「基礎」欄', rows: rowsOf(b.defender, FIELDS.defender, 'd-') },
      { key: 'foeAtk', icon: 'mdi-sword', title: '對手的攻擊', sub: '打我的人', foe: true, locked: same, rows: [...rowsOf(same ? b.attacker : b.foe.attacker, FIELDS.attacker, 'fa-'), ...extras(same ? b.extra : b.foe.extra, 'fx-'), ...(same ? neigong('fng-') : [])] }
    ]
  }
  if (mode.value === 'tower') {
    return [
      { ...myAttack, rows: [{ head: '對建築（面板上沒有，自己填）' }, ...rowsOf(b.extra, TOWER_ATK_FIELDS, 't-'), { head: '詳細面板' }, ...myAttack.rows] },
      {
        key: 'tower', icon: 'mdi-chess-rook', title: '防禦塔', sub: '選一座塔，或自己改數字', presets: true,
        rows: [
          ...rowsOf(b.tower, TOWER_FIELDS, 'tw-'),
          { head: `聯賽加成（目前合計 +${Math.round(leagueBonus(b.league) * 100)}%）`, tip: '各項先相加，再乘在最後的傷害上；乘法還沒有實測。' },
          { obj: b.league, key: 'morale', label: `士氣等級（每級 ${MORALE_STEP * 100}%）`, type: 'int', unit: '級', id: 'lg-morale' },
          ...LEAGUE_BUFFS.map(([key, label, , text]) => checkRow(b.league, key, label, '傷害 +' + text, 'lg-'))
        ],
        hint: '格擋 6691、會心抗性 6494 是台服 3.1.1 初期箭塔的數字（係數用第二賽年年末）；防禦沒有公開數字先放 0；減傷是舊版計算器的參考值。知道實際數字的話可以直接改。'
      }
    ]
  }
  return [{
    key: 'heal', icon: 'mdi-heart-plus', title: '我的治療面板', sub: '攻擊、會心在詳細面板；治療強度請自己填',
    rows: HEAL_FIELDS.map(([key, label, type]) => ({ obj: key in b.extra ? b.extra : b.attacker, key, label, type, id: 'h-' + key }))
  }]
})
const copyMineToFoe = () => {
  const b = build.value
  b.foe = JSON.parse(JSON.stringify({ attacker: b.attacker, defender: b.defender, extra: { extraCrit: b.extra.extraCrit, extraDmg: b.extra.extraDmg, extraElem: b.extra.extraElem } }))
  message.value = '已把我的數字複製到對手，可以從這裡開始改。'
}
const isTower = (t) => Object.keys(t.tower).every((k) => Math.abs((build.value.tower[k] || 0) - t.tower[k]) < 1e-9)
const applyTower = (t) => { build.value.tower = { ...t.tower } }

const scene = computed(() => parts(mode.value, build.value))
const result = computed(() => evaluate(mode.value, scene.value))
const view = computed(() => {
  const r = result.value, m = mode.value
  if (m === 'heal') {
    return {
      label: '期望治療量（技能倍率 100%）', value: fmt(r.expected), cmpWord: '奶量',
      tiles: [['沒會心', fmt(r.base)], ['會心治療', fmt(r.critHit)], ['會心率', pct(r.critRate, 1)]],
      bars: [{ title: '治療量來自', segs: [['沒會心', r.expected > 0 ? r.base * (1 - r.critRate) / r.expected : 0, 'c2'], ['會心', r.expected > 0 ? r.critHit * r.critRate / r.expected : 0, 'c3']] }],
      hint: '算式結構沿用 2.2.1 計算器，係數依第三賽年的比例換算，還沒有用台服實測驗證；會心率是對自己人補血的估算值。',
      gainTitle: '補血該優先提升什麼', gainSub: '每一項各加一點，比誰讓奶量增加最多',
      gainHint: '「加一點」的量：攻擊、會心是一條內功詞條的量，治療強度暫用 300。'
    }
  }
  const bars = [
    { title: m === 'tank' ? '承受的傷害來自' : '傷害來自', segs: [['被格擋', r.shareBlocked, 'c1'], ['命中', Math.max(1 - r.shareBlocked - r.shareCrit, 0), 'c2'], ['會心', r.shareCrit, 'c3']] },
    { title: '傷害類型', segs: [['攻擊', 1 - r.elemShare, 'c2'], ['元素', r.elemShare, 'c4']] }
  ]
  if (m === 'tank') {
    return {
      label: '每一下承受（對手技能倍率 100%）', value: fmt(r.expected), cmpWord: '耐打程度',
      side: r.hitsToKill ? { value: fmt(r.hitsToKill, 1), label: '下會倒' } : null,
      tiles: [['沒被會心', fmt(r.base)], ['被會心', fmt(r.critHit)], ['格擋住', fmt(r.blocked)], ['格擋率', pct(1 - r.hitRate, 1)], ['被會心率', pct(r.critRate, 1)], ['防禦減傷', pct(r.defReduce, 1)], ['元素減傷', pct(r.elemReduce, 1)], ['剩餘氣盾', fmt(r.remainShield)]],
      bars, hint: '「幾下會倒」＝氣血 ÷ 每一下承受的傷害，對手每一下都當成技能倍率 100%。',
      gainTitle: '想更耐打該優先提升什麼', gainSub: '每一項各加一點，比誰讓你多撐最多下',
      gainHint: '「加一點」的量：防禦類屬性沒有台服詞條的數字，先一律用 500 點（氣血 10,000、百分比 1%），排序僅供參考。'
    }
  }
  return {
    label: '期望傷害（技能倍率 100%）', value: fmt(r.expected), cmpWord: '傷害',
    side: m === 'damage' && r.hitsToKill ? { value: fmt(r.hitsToKill, 1), label: '下打死' } : null,
    tiles: [['沒會心', fmt(r.base)], ['會心一擊', fmt(r.critHit)], ['被格擋', fmt(r.blocked)], ['命中率', pct(r.hitRate, 1)], ['會心率', pct(r.critRate, 1)], ['防禦穿透', pct(1 - r.defReduce, 1)], ['元素穿透', pct(1 - r.elemReduce, 1)], ['剩餘氣盾', fmt(r.remainShield)]],
    bars, hint: m === 'tower' ? '防禦塔的數字還沒有台服實測，傷害的絕對值僅供參考，拿來比較「堆哪個屬性比較划算」比較準。' : '計算用平均攻擊，實際每一下會有約 ±6% 的上下。',
    gainTitle: m === 'tower' ? '拆塔該優先提升什麼' : '該優先提升什麼', gainSub: '每一項各加一點，比誰讓傷害增加最多',
    gainHint: '「加一點」的量：一般屬性是一條內功詞條的量（只有破防與元素攻擊是台服數字，其餘暫定），力量／氣海、身法是 100 點，百分比是 1%。'
  }
})
const comparison = computed(() => {
  const other = others.value.find((b) => b.id === compareId.value)
  if (!other) return null
  const mine = score(mode.value, scene.value), theirs = score(mode.value, parts(mode.value, other))
  return theirs > 0 ? { diff: mine / theirs - 1 } : null
})

const gains = computed(() => ranking(mode.value, scene.value))
const flowList = computed(() => flows(gains.value))
const flowReason = computed(() => {
  const [first, second] = flowList.value
  const close = second.score > 0 && first.score / second.score < 1.08
  return `目前堆${first.stats.join('、')}的幫助最大` + (close ? `，但和${second.name}很接近，兩邊都可以` : '')
})
const notes = computed(() => {
  const r = result.value, m = mode.value, a = scene.value.A, d = scene.value.D, list = []
  if (m === 'heal') return list
  if (m === 'tank') {
    if (r.critRate <= 0.0501) list.push('你的會心抗性已經高過對手的會心，對手只剩保底會心率，再堆會心抗性沒有用。')
    if (r.critFloored) list.push('對手的會心傷害已經被壓到保底 150%，再堆會心防禦沒有用。')
    if (r.remainDef === 0) list.push('對手的破防已經超過你的防禦：堆一點防禦沒有感覺，要堆到超過對手的破防才開始有用。')
    if (r.remainShield === 0 && d.shield > 0) list.push('你的氣盾被對手的破盾打穿了：要堆到超過對手的破盾才開始有用。')
    if (!d.hp) list.push('氣血是 0，請先填「我的防禦」的氣血，才算得出撐幾下。')
    return list
  }
  if (r.hitRate < 0.95) list.push(`命中率只有 ${pct(r.hitRate, 1)}，被格擋的那幾下傷害減半而且不會會心。`)
  if (r.critRate <= 0.0501) list.push('會心低於對方的會心抗性，只剩保底會心率；堆一點會心幾乎沒有用，要一次堆到超過對方才有感。')
  if (r.critFloored) list.push(`會心傷害被壓在保底 150%：要超過 ${pct(1.5 + (d.critDef || 0), 0)}（150% 加對方會心防禦）才開始有用，在那之前再堆沒有效果。`)
  if (r.remainDef === 0 && d.def > 0) list.push('破防已經超過對方防禦，再堆破防沒有用。')
  if (r.remainShield === 0 && d.shield > 0) list.push('破盾已經打穿對方氣盾，再堆破盾沒有用。')
  if (r.atkPool <= 0) list.push('攻擊加克制還抵不過對方的抵禦與氣盾，攻擊的部分幾乎打不出傷害，只剩元素傷害。')
  if (!a.atk) list.push('攻擊是 0，請先填「我的攻擊」。')
  return list
})

// 弈策制變：會心率超過 65% 的部分轉成攻擊或元素攻擊（本頁沒有算轉換）；命中溢出、會心太低時提醒
const yice = computed(() => {
  const r = result.value, m = mode.value, list = []
  if (m !== 'damage' && m !== 'tower') return list
  if (r.hitOverflow > 0) list.push(`命中已溢出約 ${fmt(r.hitOverflow)} 點：命中率已經 100%，多的命中不會再增加傷害，可以考慮換成其他屬性。`)
  if (r.critRate < 0.65) list.push(`會心率只有 ${pct(r.critRate, 1)}，還不到弈策制變的 65%：會心沒有溢出，不會轉成攻擊或元素攻擊，堆會心仍然有用。`)
  return list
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
// 匯出／匯入：都用圖片。匯出的圖片裡藏著面板資料；匯入時沒有藏資料的圖就當成遊戲截圖去讀數字
const importInput = ref(null)
const busy = ref(false)
const scan = ref(null)
const exportBuild = async () => {
  busy.value = true
  try {
    const blob = await buildCardPng(build.value, {
      label: view.value.label, headline: view.value.value, flow: mode.value === 'damage' ? flowList.value[0].name : '',
      stats: view.value.tiles.slice(0, 4)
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
    { key: 'attacker', title: '攻擊欄', rows: rowsOf('attacker'), missing: names('attacker', scan.value.missingAttacker) },
    { key: 'defender', title: '防禦欄＋氣血', rows: rowsOf('defender'), missing: names('defender', scan.value.missingDefender) }
  ]
})
const applyScan = (target) => {
  if (!scan.value) return
  const b = build.value
  if (target === 'foe') b.foeSame = false
  const into = target === 'foe' ? b.foe : b
  let count = 0
  for (const side of ['attacker', 'defender']) {
    for (const [key, value] of Object.entries(scan.value[side])) { into[side][key] = value; count++ }
  }
  b.updated_at = new Date().toISOString()
  const missing = scanSides.value.flatMap((x) => x.missing)
  message.value = `已填入${target === 'foe' ? '對手的' : '我的'} ${count} 個欄位。` + (missing.length ? `沒讀到的（${missing.join('、')}）維持原本的數字，請自己確認。` : '')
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
.dc-layout { min-height: 100vh; display: flex; flex-direction: column; background: var(--c-page); font-family: var(--font-sans); color: var(--c-text); --dc-a: #e11d48; --dc-b: #9f1239; }
.dc-layout.m-tank { --dc-a: #2563eb; --dc-b: #1e3a8a; }
.dc-layout.m-tower { --dc-a: #b45309; --dc-b: #78350f; }
.dc-layout.m-heal { --dc-a: #047857; --dc-b: #064e3b; }
.dc-main { width: 100%; max-width: 1400px; margin: 0 auto; padding: 16px 16px 40px; box-sizing: border-box; font-size: 14px; }
.dc-error { margin: 0 0 12px; padding: 10px 14px; border-radius: 8px; border: 1px solid var(--c-danger-border); background: var(--c-danger-soft-2); color: var(--c-danger-text); }
.dc-message { margin: 0 0 12px; padding: 8px 12px; border-radius: 8px; background: var(--c-primary-soft); border: 1px solid var(--c-primary-border); color: var(--c-primary-text); }
.dc-hidden { display: none; }
.dc-spacer { flex: 1; }

/* 主軸分頁 */
.dc-modes { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; margin-bottom: 14px; }
.dc-mode { --t: #e11d48; font: inherit; text-align: left; display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: 12px; border: 1px solid var(--c-border); background: var(--c-surface); color: var(--c-text-2); cursor: pointer; transition: border-color .15s, box-shadow .15s, background .15s; min-width: 0; }
.dc-mode.t-tank { --t: #2563eb; } .dc-mode.t-tower { --t: #d97706; } .dc-mode.t-heal { --t: #059669; }
.dc-mode .ico { flex: none; width: 40px; height: 40px; border-radius: 10px; display: grid; place-items: center; font-size: 22px; color: var(--t); background: color-mix(in srgb, var(--t) 14%, transparent); transition: background .15s, color .15s; }
.dc-mode .txt { display: grid; min-width: 0; }
.dc-mode b { font-size: 16px; color: var(--c-text); }
.dc-mode small { font-size: 12.5px; color: var(--c-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dc-mode:hover { border-color: var(--t); }
.dc-mode.on { border-color: var(--t); box-shadow: 0 0 0 1px var(--t), 0 6px 16px -8px var(--t); background: color-mix(in srgb, var(--t) 7%, var(--c-surface)); }
.dc-mode.on .ico { background: var(--t); color: #fff; }

/* 工具列 */
.dc-toolbar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 12px; }
.dc-pick { display: flex; align-items: center; gap: 6px; padding: 0 10px; height: 36px; border: 1px solid var(--c-border-strong); border-radius: 8px; background: var(--c-surface); color: var(--c-muted); min-width: 220px; max-width: 100%; box-sizing: border-box; }
.dc-pick i { font-size: 18px; }
.dc-pick select, .dc-pick input { font: inherit; font-weight: 600; flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; color: var(--c-text); height: 100%; }
.dc-pick select option { background: var(--c-surface); color: var(--c-text); }
.dc-pick:focus-within { border-color: #3b82f6; box-shadow: 0 0 0 2px color-mix(in srgb, #3b82f6 30%, transparent); }
.dc-icons { display: flex; gap: 4px; }
.dc-icon { font: inherit; height: 36px; min-width: 36px; padding: 0 8px; display: inline-flex; align-items: center; justify-content: center; gap: 4px; border-radius: 8px; border: 1px solid transparent; background: transparent; color: var(--c-text-3); cursor: pointer; white-space: nowrap; }
.dc-icon i { font-size: 18px; }
.dc-icon:hover:not(:disabled) { background: var(--c-surface-3); color: var(--c-text); }
.dc-icon.danger:hover:not(:disabled), .dc-icon.wide { color: var(--c-danger-text); background: var(--c-danger-soft-2); }
.dc-icon:disabled { opacity: .4; cursor: not-allowed; }
.dc-select { font: inherit; color: var(--c-text); background: var(--c-surface); border: 1px solid var(--c-border-strong); border-radius: 6px; padding: 6px 10px; max-width: 100%; }
.dc-select.small { min-width: 140px; padding: 4px 8px; }
.dc-btn { font: inherit; height: 36px; color: var(--c-text-2); background: var(--c-surface); border: 1px solid var(--c-border-strong); border-radius: 8px; padding: 0 14px; cursor: pointer; white-space: nowrap; display: inline-flex; align-items: center; gap: 6px; }
.dc-btn:hover:not(:disabled) { border-color: #3b82f6; color: var(--c-primary-text); }
.dc-btn:disabled { opacity: .5; cursor: not-allowed; }
.dc-btn.primary { background: #2563eb; border-color: #2563eb; color: #fff; }
.dc-btn.primary:hover:not(:disabled) { background: #1d4ed8; border-color: #1d4ed8; color: #fff; }
.dc-select:focus-visible, .dc-btn:focus-visible, .dc-icon:focus-visible, .dc-mode:focus-visible, .dc-seg button:focus-visible, .dc-inp input:focus-visible, .dc-help summary:focus-visible { outline: 2px solid #3b82f6; outline-offset: 1px; }

/* 卡片與面板 */
.dc-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1.15fr); gap: 14px; align-items: start; }
.dc-grid.two { grid-template-columns: minmax(0, 1fr) minmax(0, 1.6fr); }
.dc-card { background: var(--c-surface); border: 1px solid var(--c-border); border-radius: 14px; padding: 16px; min-width: 0; box-shadow: 0 1px 2px rgba(15, 23, 42, .04); }
.dc-block { margin-top: 14px; }
.dc-card h2 { margin: 0; font-size: 15px; }
.dc-h2 { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; margin-bottom: 12px !important; }
.dc-h2 small, .dc-scan h2 small { font-weight: normal; font-size: 12.5px; color: var(--c-muted); }
.dc-phead { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; }
.dc-phead p { margin: 2px 0 0; font-size: 12.5px; color: var(--c-muted); }
.dc-pico { flex: none; width: 34px; height: 34px; border-radius: 9px; display: grid; place-items: center; font-size: 19px; color: var(--dc-a); background: color-mix(in srgb, var(--dc-a) 13%, transparent); }
.dc-pico.foe { color: var(--c-text-3); background: var(--c-surface-3); }
.dc-seg { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; margin-bottom: 12px; padding: 3px; border-radius: 9px; background: var(--c-surface-3); width: fit-content; max-width: 100%; }
.dc-seg button { font: inherit; font-size: 13px; padding: 5px 12px; border: 0; border-radius: 7px; background: transparent; color: var(--c-text-3); cursor: pointer; white-space: nowrap; }
.dc-seg button.on { background: var(--c-surface); color: var(--c-text); font-weight: 600; box-shadow: 0 1px 2px rgba(15, 23, 42, .15); }
.dc-seg button.link { color: var(--c-primary-text); }
.dc-fields { display: grid; grid-template-columns: minmax(0, 1fr) 124px; gap: 5px 10px; align-items: center; }
.dc-fields label { color: var(--c-text-3); }
.dc-fields label em { display: block; font-style: normal; font-size: 11px; color: var(--c-faint); }
.dc-fields h3 { grid-column: 1 / -1; margin: 10px 0 2px; padding-top: 10px; border-top: 1px dashed var(--c-border); font-size: 12.5px; font-weight: 600; color: var(--c-muted); display: flex; align-items: center; gap: 4px; }
.dc-fields h3:first-child { margin-top: 0; padding-top: 0; border-top: 0; }
.dc-inp { display: flex; align-items: center; gap: 4px; }
.dc-inp input { font: inherit; width: 100%; min-width: 0; height: 30px; box-sizing: border-box; text-align: right; color: var(--c-text); background: var(--c-surface-2); border: 1px solid var(--c-border); border-radius: 7px; padding: 0 8px; font-variant-numeric: tabular-nums; -moz-appearance: textfield; appearance: textfield; }
.dc-inp input::-webkit-outer-spin-button, .dc-inp input::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
.dc-inp input:hover:not(:disabled) { border-color: var(--c-border-strong); }
.dc-inp input:focus { background: var(--c-surface); border-color: #3b82f6; }
.dc-fields.locked input { background: transparent; border-style: dashed; color: var(--c-muted); cursor: not-allowed; }
.dc-unit { width: 12px; color: var(--c-muted); font-size: 12.5px; }
.dc-hint { margin: 10px 0 0; font-size: 12.5px; color: var(--c-muted); line-height: 1.6; }
.dc-text { margin: 10px 0 0; line-height: 1.75; color: var(--c-text-2); }
.dc-faint { color: var(--c-muted); }

/* 結果 */
.dc-result { position: sticky; top: 12px; }
.dc-hero { display: grid; grid-template-columns: 1fr auto; align-items: end; gap: 2px 12px; padding: 16px 18px; border-radius: 12px; color: #fff; background: linear-gradient(135deg, var(--dc-b), var(--dc-a)); }
.dc-hero .lbl { grid-column: 1 / -1; font-size: 12.5px; opacity: .9; }
.dc-hero .val { font-size: 40px; font-weight: 800; line-height: 1.1; font-variant-numeric: tabular-nums; letter-spacing: -.5px; }
.dc-hero .side { text-align: right; font-size: 12.5px; opacity: .95; padding-bottom: 4px; }
.dc-hero .side b { display: block; font-size: 22px; font-variant-numeric: tabular-nums; }
.dc-tiles { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin-top: 12px; }
.dc-tiles div { padding: 8px 10px; border-radius: 9px; background: var(--c-surface-2); border: 1px solid var(--c-border-soft); min-width: 0; }
.dc-tiles small { display: block; font-size: 12px; color: var(--c-muted); }
.dc-tiles b { font-size: 15px; font-variant-numeric: tabular-nums; }
.dc-split { margin-top: 14px; }
.dc-split h3 { margin: 0 0 6px; font-size: 12.5px; font-weight: 600; color: var(--c-muted); }
.dc-split .track { display: flex; gap: 2px; height: 10px; border-radius: 5px; overflow: hidden; background: var(--c-surface-3); }
.dc-split .track span { min-width: 0; transition: width .2s; }
.dc-split ul { list-style: none; display: flex; flex-wrap: wrap; gap: 4px 14px; margin: 6px 0 0; padding: 0; font-size: 12.5px; color: var(--c-text-3); }
.dc-split li i { display: inline-block; width: 8px; height: 8px; border-radius: 2px; margin-right: 5px; }
.dc-split b { font-variant-numeric: tabular-nums; color: var(--c-text); }
.c1 { background: #94a3b8; } .c2 { background: #3b82f6; } .c3 { background: #f59e0b; } .c4 { background: #8b5cf6; }
.dc-cmp { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--c-border); }
.dc-cmp .up { color: var(--c-success-text); font-weight: 700; }
.dc-cmp .down { color: var(--c-danger-text); font-weight: 700; }

/* 優先順序 */
.dc-flow { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px 12px; margin-bottom: 14px; }
.dc-badge { background: var(--dc-a); color: #fff; border-radius: 999px; padding: 4px 14px; font-weight: 700; font-size: 15px; }
.dc-prio { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 28px; }
.dc-prio li { display: grid; grid-template-columns: 26px minmax(120px, 190px) 1fr 68px; gap: 10px; align-items: center; padding: 4px 0; }
.dc-prio .rank { width: 24px; height: 24px; border-radius: 50%; background: var(--c-surface-3); display: grid; place-items: center; font-size: 12px; color: var(--c-muted); }
.dc-prio li.top .rank { background: var(--dc-a); color: #fff; }
.dc-prio .name small { margin-left: 6px; font-size: 12px; color: var(--c-muted); font-variant-numeric: tabular-nums; }
.dc-prio .num { text-align: right; font-variant-numeric: tabular-nums; font-weight: 600; }
.dc-prio li.zero { color: var(--c-muted); }
.dc-prio li.zero .num { font-weight: normal; font-size: 12.5px; }
.dc-bar { height: 8px; border-radius: 4px; background: var(--c-surface-3); overflow: hidden; }
.dc-bar span { display: block; height: 100%; border-radius: 4px; background: var(--dc-a); opacity: .55; transition: width .2s; }
.dc-prio li.top .dc-bar span { opacity: 1; }
.dc-notes { margin: 14px 0 0; padding: 10px 14px 10px 30px; border-radius: 9px; background: var(--c-warn-soft-2); border: 1px solid var(--c-warn-border); color: var(--c-warn-text); line-height: 1.7; }
.dc-help summary { cursor: pointer; font-weight: 600; color: var(--c-text-2); }
.dc-yice { margin-top: 10px; padding: 10px 14px; border-radius: 9px; background: var(--c-primary-soft); border: 1px solid var(--c-primary-border); color: var(--c-primary-text); line-height: 1.7; }
.dc-yice h3 { margin: 0; font-size: 13px; display: flex; align-items: center; gap: 4px; }
.dc-yice ul { margin: 4px 0 0; padding-left: 18px; }
.dc-check { grid-column: 1 / -1; display: flex; align-items: flex-start; gap: 8px; padding: 3px 0; color: var(--c-text-2); cursor: pointer; }
.dc-check input { margin: 3px 0 0; flex: none; width: 15px; height: 15px; accent-color: var(--dc-a); cursor: pointer; }
.dc-check input:disabled { cursor: not-allowed; }
.dc-check > span { display: grid; min-width: 0; }
.dc-check small { font-size: 12px; color: var(--c-muted); }
.dc-tag { display: inline-block; margin-left: 6px; padding: 0 6px; border-radius: 4px; font-size: 11px; font-weight: 600; line-height: 18px; vertical-align: 1px; background: var(--c-warn-soft-2); color: var(--c-warn-text); border: 1px solid var(--c-warn-border); }

/* 截圖核對 */
.dc-scan { margin-bottom: 14px; border-color: #3b82f6; }
.dc-scan h2 { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; margin-bottom: 12px; }
.dc-scan h3 { margin: 0 0 6px; font-size: 14px; display: flex; align-items: baseline; gap: 8px; }
.dc-scan h3 small { font-weight: normal; font-size: 12px; color: var(--c-muted); }
.dc-list { display: grid; grid-template-columns: 1fr auto; gap: 4px 12px; margin: 0; }
.dc-list dt { color: var(--c-text-3); }
.dc-list dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; }
.dc-scangrid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px 32px; max-width: 760px; }
.dc-scanwarn { margin: 0 0 10px; color: var(--c-warn-text); }
.dc-scanbtns { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }

@media (max-width: 1100px) {
  .dc-grid, .dc-grid.two { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
  .dc-grid > .dc-result { grid-column: 1 / -1; position: static; order: -1; }
  .dc-grid.two > .dc-panel { grid-column: 1 / -1; }
}
@media (max-width: 700px) {
  .dc-main { padding: 10px 10px 32px; }
  .dc-modes { gap: 6px; }
  .dc-mode { flex-direction: column; gap: 4px; padding: 8px 4px; text-align: center; }
  .dc-mode .ico { width: 32px; height: 32px; font-size: 18px; }
  .dc-mode .txt { justify-items: center; }
  .dc-mode b { font-size: 14px; }
  .dc-mode small { display: none; }
  .dc-grid, .dc-grid.two { grid-template-columns: minmax(0, 1fr); }
  .dc-pick { flex: 1 1 100%; }
  .dc-spacer { display: none; }
  .dc-toolbar .dc-btn { flex: 1; justify-content: center; }
  .dc-scangrid { grid-template-columns: minmax(0, 1fr); }
  .dc-tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .dc-hero .val { font-size: 32px; }
  .dc-prio { grid-template-columns: minmax(0, 1fr); }
  .dc-prio li { grid-template-columns: 26px 1fr 68px; }
  .dc-prio li .dc-bar { display: none; }
}
</style>
