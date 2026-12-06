<template>
  <div class="sb-layout">
    <Navbar v-if="isLoggedIn" activeNav="sandbox" :username="username" />
    <GuestBar v-else title="幫戰沙盤" />

    <div class="sb-main">
      <!-- 左側：我的沙盤（本機） -->
      <aside class="sb-plans">
        <div class="panel-head">
          <span>我的沙盤（{{ plans.length }}）</span>
          <button class="btn-mini primary" @click="addPlan"><i class="mdi mdi-plus"></i> 新沙盤</button>
        </div>
        <div class="plan-list">
          <div
            v-for="p in plans"
            :key="p.id"
            :class="['plan-item', { active: p.id === activeId }]"
            @click="openPlan(p.id)"
          >
            <input
              v-if="renaming.kind === 'plan' && renaming.id === p.id"
              v-focus class="rename-input" maxlength="30" v-model="renaming.text"
              @click.stop @keydown.enter="finishRename" @keydown.esc="cancelRename" @blur="finishRename"
            />
            <template v-else>
              <div class="pi-name" @dblclick.stop="startRename('plan', p)">{{ p.name }}</div>
              <div class="pi-meta">{{ p.steps.length }} 個階段 · {{ formatTime(p.updated_at) }}</div>
              <div class="pi-actions">
                <button title="重新命名" @click.stop="startRename('plan', p)"><i class="mdi mdi-pencil-outline"></i></button>
                <button title="複製一份" @click.stop="copyPlan(p)"><i class="mdi mdi-content-copy"></i></button>
                <button title="刪除" class="danger" @click.stop="deletePlan(p)"><i class="mdi mdi-delete-outline"></i></button>
              </div>
            </template>
          </div>
        </div>
        <div class="plan-io">
          <button class="btn-tool" title="存成檔案，傳給別人匯入" @click="exportPlanFile"><i class="mdi mdi-file-export-outline"></i> 匯出方案檔</button>
          <button class="btn-tool" @click="importInput?.click()"><i class="mdi mdi-file-import-outline"></i> 匯入</button>
          <input ref="importInput" type="file" accept=".json,application/json" class="hidden-input" @change="importPlanFile" />
        </div>
        <p class="side-hint"><i class="mdi mdi-lock-outline"></i> 不用登入；沙盤只存在這台電腦的瀏覽器。要給別人看可以下載圖片，或匯出方案檔讓對方匯入。</p>
      </aside>

      <!-- 中間：工具列、階段、沙盤 -->
      <section v-if="plan && step" class="sb-center">
        <div class="toolbar">
          <div class="tool-group">
            <button
              v-for="t in TOOLS" :key="t.id"
              :class="['tool-btn', { active: tool === t.id }]"
              :title="`${t.name}（${t.key}）`"
              @click="setTool(t.id)"
            >
              <i :class="['mdi', t.icon]"></i><span class="tool-name">{{ t.name }}</span>
            </button>
          </div>
          <div class="tool-group">
            <button class="icon-btn" title="復原（Ctrl+Z）" :disabled="!canUndo" @click="undo"><i class="mdi mdi-undo"></i></button>
            <button class="icon-btn" title="重做（Ctrl+Y）" :disabled="!canRedo" @click="redo"><i class="mdi mdi-redo"></i></button>
            <span class="tool-sep"></span>
            <button class="icon-btn" title="複製圖片（可直接貼到聊天室）" :disabled="exporting" @click="copyImage"><i class="mdi mdi-content-copy"></i></button>
            <button class="btn-export" :disabled="exporting" @click="downloadImage"><i class="mdi mdi-download"></i> 下載圖片</button>
          </div>
        </div>

        <!-- 目前工具的設定 -->
        <div class="tool-options">
          <template v-if="tool === 'squad'">
            <span class="opt-label">陣營</span>
            <div class="seg">
              <button :class="['seg-btn', 'blue', { on: opts.squadSide === 'blue' }]" @click="opts.squadSide = 'blue'">藍方</button>
              <button :class="['seg-btn', 'red', { on: opts.squadSide === 'red' }]" @click="opts.squadSide = 'red'">紅方</button>
            </div>
            <span class="opt-label">預設人數</span>
            <div class="stepper">
              <button @click="opts.squadCount = Math.max(0, opts.squadCount - 1)"><i class="mdi mdi-minus"></i></button>
              <input type="number" min="0" max="999" v-model.number="opts.squadCount" />
              <button @click="opts.squadCount = Math.min(999, opts.squadCount + 1)"><i class="mdi mdi-plus"></i></button>
            </div>
            <div class="quick-counts">
              <button v-for="n in [1, 2, 3, 5, 10]" :key="n" :class="{ on: opts.squadCount === n }" @click="opts.squadCount = n">{{ n }}</button>
            </div>
          </template>

          <template v-if="tool === 'icon'">
            <div class="seg">
              <button v-for="ic in ICONS" :key="ic.value" :class="['seg-btn', { on: opts.icon === ic.value }]" @click="opts.icon = ic.value">
                <i :class="['mdi', ic.icon]"></i> {{ ic.name }}
              </button>
            </div>
          </template>

          <template v-if="tool === 'arrow'">
            <div class="seg">
              <button v-for="s in ARROW_STYLES" :key="s.value" :class="['seg-btn', { on: opts.arrowStyle === s.value }]" :title="s.name" @click="opts.arrowStyle = s.value">
                <i :class="['mdi', s.icon]"></i> {{ s.name }}
              </button>
            </div>
          </template>

          <template v-if="['pen', 'arrow'].includes(tool)">
            <div class="seg">
              <button v-for="w in WIDTHS" :key="w.value" :class="['seg-btn', { on: opts.width === w.value }]" @click="opts.width = w.value">
                <span class="width-dot" :style="{ height: w.value + 'px' }"></span>{{ w.name }}
              </button>
            </div>
          </template>

          <template v-if="tool === 'text'">
            <div class="seg">
              <button v-for="s in TEXT_SIZES" :key="s.value" :class="['seg-btn', { on: opts.textSize === s.value }]" @click="opts.textSize = s.value">{{ s.name }}字</button>
            </div>
          </template>

          <div v-if="['pen', 'arrow', 'area', 'text', 'icon'].includes(tool)" class="swatches">
            <button
              v-for="c in PALETTE" :key="c.value"
              :class="['swatch', { on: opts.color === c.value }]"
              :style="{ background: c.value }" :title="c.name"
              @click="opts.color = c.value"
            ></button>
          </div>

          <span class="opt-hint"><i class="mdi mdi-information-outline"></i> {{ TOOL_HINTS[tool] }}</span>
        </div>

        <!-- 階段：同一個方案可以分成好幾步推演 -->
        <div class="steps-bar">
          <button class="step-nav" title="上一個階段（[）" :disabled="plan.stepIndex === 0" @click="goStep(plan.stepIndex - 1)"><i class="mdi mdi-chevron-left"></i></button>
          <div class="step-tabs">
            <div
              v-for="(s, i) in plan.steps" :key="s.id"
              :class="['step-tab', { active: i === plan.stepIndex }]"
              :title="'雙擊重新命名'"
              @click="goStep(i)" @dblclick="startRename('step', s)"
            >
              <input
                v-if="renaming.kind === 'step' && renaming.id === s.id"
                v-focus class="rename-input step" maxlength="20" v-model="renaming.text"
                @click.stop @keydown.enter="finishRename" @keydown.esc="cancelRename" @blur="finishRename"
              />
              <template v-else>
                <span>{{ s.name }}</span>
                <button v-if="plan.steps.length > 1 && i === plan.stepIndex" class="step-del" title="刪除這個階段" @click.stop="deleteStep(i)"><i class="mdi mdi-close"></i></button>
              </template>
            </div>
          </div>
          <button class="step-nav" title="下一個階段（]）" :disabled="plan.stepIndex >= plan.steps.length - 1" @click="goStep(plan.stepIndex + 1)"><i class="mdi mdi-chevron-right"></i></button>
          <button class="btn-mini" title="以目前畫面為基礎，新增下一個階段" @click="addStep"><i class="mdi mdi-plus"></i> 新階段</button>
        </div>

        <div class="board-holder">
          <SandboxBoard
            ref="boardRef"
            v-model:selectedId="selectedId"
            :items="step.items"
            :map="mapDef"
            :tool="tool"
            :opts="opts"
            @checkpoint="checkpoint"
            @changed="changed"
          />
        </div>
      </section>

      <!-- 右側：兵力、塔況、整理 -->
      <aside v-if="plan && step" class="sb-side">
        <div class="side-card">
          <div class="card-title"><i class="mdi mdi-account-group"></i> 兵力配置</div>
          <div v-for="side in ['blue', 'red']" :key="side" class="force-block">
            <div :class="['force-head', side]">
              <span class="force-name">{{ SIDES[side].name }}</span>
              <span class="force-total">共 <b>{{ totals[side] }}</b> 小隊 · {{ squadsBySide[side].length }} 個標記</span>
            </div>
            <div
              v-for="(s, i) in squadsBySide[side]" :key="s.id"
              :class="['squad-row', { active: s.id === selectedId }]"
              @click="focusSquad(s)"
            >
              <span :class="['squad-dot', side]"></span>
              <input
                class="squad-label" maxlength="20" :placeholder="`標記 ${i + 1}（可命名）`" :value="s.label"
                @click.stop @focus="rowTyping = ''" @input="typeSquadLabel(s, $event.target.value)" @keydown.enter="$event.target.blur()"
              />
              <div class="row-stepper" @click.stop>
                <button @click="changeSquadCount(s, s.count - 1)"><i class="mdi mdi-minus"></i></button>
                <input type="number" min="0" max="999" :value="s.count" @change="changeSquadCount(s, $event.target.value)" @keydown.enter="$event.target.blur()" />
                <button @click="changeSquadCount(s, s.count + 1)"><i class="mdi mdi-plus"></i></button>
              </div>
            </div>
            <button class="btn-add-squad" @click="addSquadFromPanel(side)"><i class="mdi mdi-plus"></i> 新增{{ SIDES[side].name }}標記</button>
          </div>
        </div>

        <div class="side-card">
          <div class="card-title"><i class="mdi mdi-castle"></i> 塔況</div>
          <div v-for="side in ['blue', 'red']" :key="side" class="tower-row">
            <span :class="['squad-dot', side]"></span>
            <span class="tr-name">{{ SIDES[side].name }}</span>
            <span class="tr-val">塔 <b>{{ towerStatus[side].alive }}</b> / {{ towerStatus[side].total }}</span>
            <span :class="['tr-flag', { lost: towerStatus[side].flagLost }]">{{ towerStatus[side].flagLost ? '旗已破' : '旗在' }}</span>
          </div>
          <p class="card-hint">雙擊塔或旗可切換「摧毀」。</p>
          <div class="card-actions">
            <button class="btn-tool" title="塔、旗、主城回到原位並全部恢復" @click="resetLayout"><i class="mdi mdi-restore"></i> 重置塔旗</button>
            <button class="btn-tool" title="我方在右邊時使用：塔、旗、主城藍紅互換" @click="swapSides"><i class="mdi mdi-swap-horizontal"></i> 交換紅藍</button>
          </div>
        </div>

        <div class="side-card">
          <div class="card-title"><i class="mdi mdi-delete-sweep-outline"></i> 整理這個階段</div>
          <div class="card-actions">
            <button class="btn-tool" @click="clearTypes(['stroke', 'arrow', 'area', 'text', 'icon'], '畫線、箭頭、範圍、文字與圖示')">清除畫線</button>
            <button class="btn-tool" @click="clearTypes(['squad'], '所有小隊')">清除小隊</button>
            <button class="btn-tool danger" @click="resetStep">全部重來</button>
          </div>
        </div>

        <details class="side-card help">
          <summary class="card-title"><i class="mdi mdi-keyboard-outline"></i> 操作說明與快捷鍵</summary>
          <ul class="help-list">
            <li><kbd>V</kbd> 選取　<kbd>S</kbd> 人數　<kbd>P</kbd> 畫筆　<kbd>A</kbd> 箭頭</li>
            <li><kbd>C</kbd> 範圍　<kbd>T</kbd> 文字　<kbd>I</kbd> 圖示　<kbd>E</kbd> 橡皮擦</li>
            <li>選取人數標記後：<kbd>+</kbd> <kbd>-</kbd> 加減小隊數，或直接打數字</li>
            <li><kbd>Delete</kbd> 刪除選取、右鍵直接刪除物件</li>
            <li><kbd>Ctrl</kbd>+<kbd>Z</kbd> 復原、<kbd>Ctrl</kbd>+<kbd>Y</kbd> 重做、<kbd>Ctrl</kbd>+<kbd>D</kbd> 複製</li>
            <li>方向鍵微調位置（<kbd>Shift</kbd> 一次移 10）</li>
            <li>滾輪縮放；拖曳空白處、按住空白鍵或滑鼠中鍵拖曳可移動地圖</li>
            <li>手機：兩指縮放與移動</li>
            <li><kbd>[</kbd> <kbd>]</kbd> 切換上一個／下一個階段</li>
          </ul>
        </details>
      </aside>
    </div>
  </div>
</template>

<script setup>
// 幫戰沙盤：不需登入，在新賽年幫戰地圖上畫戰術、擺小隊人數、標記塔況；方案存在本機瀏覽器
import { ref, reactive, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { supabase } from '../utils/supabase'
import { notify } from '../utils/notify'
import { loadSandbox, saveSandbox, newPlan, newStep, sanitizePlan, SANDBOX_STORAGE_KEY } from '../utils/sandboxStore'
import { MAPS, DEFAULT_MAP, SIDES, PALETTE, WIDTHS, TEXT_SIZES, ARROW_STYLES, ICONS, createLayout, isLayout, otherSide, uid } from './sandbox/sandboxModel'
import Navbar from '../components/layout/Navbar.vue'
import GuestBar from '../components/layout/GuestBar.vue'
import SandboxBoard from './sandbox/SandboxBoard.vue'

const TOOLS = [
  { id: 'select', name: '選取', icon: 'mdi-cursor-default-outline', key: 'V' },
  { id: 'squad', name: '人數', icon: 'mdi-account-group', key: 'S' },
  { id: 'pen', name: '畫筆', icon: 'mdi-draw', key: 'P' },
  { id: 'arrow', name: '箭頭', icon: 'mdi-arrow-top-right', key: 'A' },
  { id: 'area', name: '範圍', icon: 'mdi-circle-outline', key: 'C' },
  { id: 'text', name: '文字', icon: 'mdi-format-text', key: 'T' },
  { id: 'icon', name: '圖示', icon: 'mdi-flag-variant-outline', key: 'I' },
  { id: 'eraser', name: '橡皮擦', icon: 'mdi-eraser', key: 'E' }
]
const TOOL_KEYS = Object.fromEntries(TOOLS.map(t => [t.key.toLowerCase(), t.id]))
const TOOL_HINTS = {
  select: '點物件可移動、編輯；拖曳空白處移動地圖；雙擊塔／旗切換摧毀；右鍵刪除',
  squad: '點地圖放一個人數標記（數字代表小隊數）；選取後按 + / − 或直接打數字修改，右側可看兩邊共幾小隊',
  pen: '按住拖曳自由畫線',
  arrow: '按住拖曳畫箭頭，按住 Shift 固定角度；選取後可拖兩端調整',
  area: '從中心往外拖曳，圈出範圍',
  text: '點地圖輸入文字，按 Enter 完成',
  icon: '點地圖放置圖示，可加上說明文字（例如王標成「大王」「小王」）',
  eraser: '點或拖過要刪除的線、小隊、文字（塔、旗、主城不會被擦掉）'
}
const DEFAULT_OPTS = { color: '#facc15', width: 5, arrowStyle: 'arrow', textSize: 20, squadSide: 'blue', squadCount: 1, icon: 'gather' }

// 自動聚焦的輸入框（重新命名用）
const vFocus = { mounted: (el) => { el.focus(); el.select() } }

// ---- 資料 ----
const saved = loadSandbox()
const plans = ref(saved.plans)
const activeId = ref(saved.activeId)
const opts = reactive({ ...DEFAULT_OPTS, ...(saved.opts || {}) })
if (!plans.value.length) plans.value.push(newPlan('我的沙盤'))
if (!plans.value.some(p => p.id === activeId.value)) activeId.value = plans.value[0].id

const plan = computed(() => plans.value.find(p => p.id === activeId.value) || null)
const step = computed(() => plan.value?.steps[plan.value.stepIndex] || null)
const mapDef = computed(() => MAPS[plan.value?.map] || MAPS[DEFAULT_MAP])

const tool = ref('select')
const selectedId = ref('')
const boardRef = ref(null)
const importInput = ref(null)
const exporting = ref(false)
const isLoggedIn = ref(false)
const username = ref('')

// ---- 儲存 ----
let saveTimer = null
let lastSaveError = 0
const saveNow = () => {
  clearTimeout(saveTimer)
  saveTimer = null
  const error = saveSandbox({ plans: plans.value, activeId: activeId.value, opts: { ...opts } })
  if (error && Date.now() - lastSaveError > 30000) {
    lastSaveError = Date.now()
    notify(error)
  }
}
const scheduleSave = () => {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(saveNow, 400)
}
const changed = () => {
  if (plan.value) plan.value.updated_at = new Date().toISOString()
  scheduleSave()
}
watch(opts, scheduleSave)

// ---- 復原／重做（每個階段各自一份） ----
const histories = new Map()
const histTick = ref(0)
const history = () => {
  const id = step.value?.id
  if (!histories.has(id)) histories.set(id, { undo: [], redo: [] })
  return histories.get(id)
}
const canUndo = computed(() => histTick.value >= 0 && !!step.value && history().undo.length > 0)
const canRedo = computed(() => histTick.value >= 0 && !!step.value && history().redo.length > 0)
const checkpoint = () => {
  const h = history()
  h.undo.push(JSON.stringify(step.value.items))
  if (h.undo.length > 100) h.undo.shift()
  h.redo = []
  histTick.value++
}
const restore = (from, to) => {
  const h = history()
  if (!h[from].length) return
  h[to].push(JSON.stringify(step.value.items))
  step.value.items = JSON.parse(h[from].pop())
  selectedId.value = ''
  histTick.value++
  changed()
}
const undo = () => restore('undo', 'redo')
const redo = () => restore('redo', 'undo')

// ---- 工具 ----
const setTool = (id) => {
  if (tool.value === id) return
  tool.value = id
  if (id !== 'select') selectedId.value = ''
}

// ---- 方案 ----
const openPlan = (id) => {
  if (id === activeId.value) return
  boardRef.value?.cancelAction()
  activeId.value = id
  selectedId.value = ''
  boardRef.value?.resetView()
  saveNow()
}
const addPlan = () => {
  const p = newPlan(`沙盤 ${plans.value.length + 1}`)
  plans.value.unshift(p)
  openPlan(p.id)
  saveNow()
}
const clonePlan = (p, name) => {
  const copy = JSON.parse(JSON.stringify(p))
  const now = new Date().toISOString()
  return { ...copy, id: uid(), name, created_at: now, updated_at: now, steps: copy.steps.map(s => ({ ...s, id: uid() })) }
}
const copyPlan = (p) => {
  const copy = clonePlan(p, `${p.name}（複本）`.slice(0, 30))
  plans.value.splice(plans.value.indexOf(p) + 1, 0, copy)
  openPlan(copy.id)
  saveNow()
}
const deletePlan = (p) => {
  if (!confirm(`要刪除沙盤「${p.name}」嗎？（${p.steps.length} 個階段都會刪除，無法復原）`)) return
  plans.value = plans.value.filter(x => x.id !== p.id)
  if (!plans.value.length) plans.value.push(newPlan('我的沙盤'))
  if (activeId.value === p.id) {
    activeId.value = ''
    openPlan(plans.value[0].id)
  }
  saveNow()
}

// ---- 重新命名（方案與階段共用） ----
const renaming = reactive({ kind: '', id: '', text: '' })
const startRename = (kind, target) => Object.assign(renaming, { kind, id: target.id, text: target.name })
const cancelRename = () => Object.assign(renaming, { kind: '', id: '', text: '' })
const finishRename = () => {
  if (!renaming.kind) return
  const name = renaming.text.trim()
  const list = renaming.kind === 'plan' ? plans.value : plan.value?.steps || []
  const target = list.find(x => x.id === renaming.id)
  if (target && name && name !== target.name) {
    target.name = name
    changed()
  }
  cancelRename()
}

// ---- 階段 ----
const goStep = (i) => {
  if (!plan.value || i < 0 || i >= plan.value.steps.length || i === plan.value.stepIndex) return
  boardRef.value?.cancelAction()
  plan.value.stepIndex = i
  selectedId.value = ''
  scheduleSave()
}
const addStep = () => {
  const p = plan.value
  const s = newStep(`階段 ${p.steps.length + 1}`, JSON.parse(JSON.stringify(step.value.items)))
  p.steps.splice(p.stepIndex + 1, 0, s)
  goStep(p.stepIndex + 1)
  changed()
  notify('已新增階段（內容沿用上一個階段，可以接著推演）。', 'success')
}
const deleteStep = (i) => {
  const p = plan.value
  if (p.steps.length <= 1 || !confirm(`要刪除「${p.steps[i].name}」嗎？`)) return
  histories.delete(p.steps[i].id)
  p.steps.splice(i, 1)
  p.stepIndex = Math.min(p.stepIndex, p.steps.length - 1)
  selectedId.value = ''
  changed()
}

// ---- 兵力 ----
const squadsBySide = computed(() => {
  const res = { blue: [], red: [] }
  for (const it of step.value?.items || []) if (it.type === 'squad') res[it.side === 'red' ? 'red' : 'blue'].push(it)
  return res
})
const totals = computed(() => ({
  blue: squadsBySide.value.blue.reduce((s, q) => s + (Number(q.count) || 0), 0),
  red: squadsBySide.value.red.reduce((s, q) => s + (Number(q.count) || 0), 0)
}))
const towerStatus = computed(() => {
  const res = {}
  for (const side of ['blue', 'red']) {
    const towers = (step.value?.items || []).filter(i => i.type === 'tower' && i.side === side)
    const flags = (step.value?.items || []).filter(i => i.type === 'flag' && i.side === side)
    res[side] = { total: towers.length, alive: towers.filter(t => !t.destroyed).length, flagLost: flags.length > 0 && flags.every(f => f.destroyed) }
  }
  return res
})

const focusSquad = (s) => {
  if (tool.value !== 'select' && tool.value !== 'squad') tool.value = 'select'
  selectedId.value = s.id
  boardRef.value?.centerOn(s.id)
}
const changeSquadCount = (s, value) => {
  const n = Math.min(999, Math.max(0, Math.round(Number(value) || 0)))
  if (n === s.count) return
  checkpoint()
  s.count = n
  changed()
}
const rowTyping = ref('')
const typeSquadLabel = (s, value) => {
  if (rowTyping.value !== s.id) { checkpoint(); rowTyping.value = s.id }
  s.label = value
  changed()
}
// 從右側新增：放在該方主城旁邊，依序排開
const addSquadFromPanel = (side) => {
  const items = step.value.items
  const base = items.find(i => i.type === 'base' && i.side === side) || { x: mapDef.value.bases[side][0], y: mapDef.value.bases[side][1] }
  const dir = base.x < mapDef.value.width / 2 ? 1 : -1
  const k = squadsBySide.value[side].length
  const squad = {
    id: uid(), type: 'squad', side,
    x: Math.round(base.x + dir * (62 + (k % 3) * 36)),
    y: Math.round(Math.min(mapDef.value.height - 20, Math.max(20, base.y - 70 + Math.floor(k / 3) * 44))),
    count: opts.squadCount, label: ''
  }
  checkpoint()
  items.push(squad)
  changed()
  selectedId.value = squad.id
  if (tool.value !== 'squad') tool.value = 'select'
}

// ---- 塔旗、整理 ----
const isSwapped = () => {
  const bases = step.value.items.filter(i => i.type === 'base')
  const left = bases.sort((a, b) => a.x - b.x)[0]
  return left?.side === 'red'
}
const resetLayout = () => {
  checkpoint()
  const swapped = isSwapped()
  step.value.items = [...createLayout(plan.value.map, swapped), ...step.value.items.filter(i => !isLayout(i))]
  selectedId.value = ''
  changed()
}
const swapSides = () => {
  checkpoint()
  for (const it of step.value.items) if (isLayout(it)) it.side = otherSide(it.side)
  changed()
  notify('塔、旗、主城已藍紅互換（小隊不變）。', 'success')
}
const clearTypes = (types, label) => {
  const left = step.value.items.filter(i => !types.includes(i.type))
  if (left.length === step.value.items.length) return notify('這個階段沒有可清除的' + label + '。', 'warning')
  if (!confirm(`要清除這個階段的${label}嗎？（可以按復原找回）`)) return
  checkpoint()
  step.value.items = left
  selectedId.value = ''
  changed()
}
const resetStep = () => {
  if (!confirm('要把這個階段清空、塔旗回到原位嗎？（可以按復原找回）')) return
  checkpoint()
  step.value.items = createLayout(plan.value.map, isSwapped())
  selectedId.value = ''
  changed()
}

// ---- 圖片與方案檔 ----
const safeName = (s) => String(s).replace(/[\\/:*?"<>|]/g, '_')
const caption = () => `${plan.value.name} · ${step.value.name}`
const downloadBlob = (blob, filename) => {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
const canvasBlob = (canvas) => new Promise((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('圖片產生失敗'))), 'image/png'))

const downloadImage = async () => {
  if (exporting.value) return
  exporting.value = true
  try {
    const canvas = await boardRef.value.toCanvas(caption())
    downloadBlob(await canvasBlob(canvas), `幫戰沙盤_${safeName(plan.value.name)}_${safeName(step.value.name)}.png`)
  } catch (err) {
    notify('下載圖片失敗：' + err.message)
  } finally {
    exporting.value = false
  }
}
const copyImage = async () => {
  if (exporting.value) return
  if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') return notify('這個瀏覽器無法複製圖片，請改用「下載圖片」。', 'warning')
  exporting.value = true
  try {
    const blob = boardRef.value.toCanvas(caption()).then(canvasBlob)
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
    notify('圖片已複製，可以直接貼到聊天室。', 'success')
  } catch (err) {
    notify('複製圖片失敗：' + err.message + '，請改用「下載圖片」。')
  } finally {
    exporting.value = false
  }
}

const exportPlanFile = () => {
  const data = { app: 'nsh-war-sandbox', version: 1, plan: plan.value }
  downloadBlob(new Blob([JSON.stringify(data)], { type: 'application/json' }), `幫戰沙盤_${safeName(plan.value.name)}.json`)
}
const importPlanFile = async (e) => {
  const file = e.target.files?.[0]
  e.target.value = ''
  if (!file) return
  try {
    const raw = JSON.parse(await file.text())
    const p = sanitizePlan(raw?.plan || raw)
    if (!p) throw new Error('不是幫戰沙盤的方案檔')
    const copy = clonePlan(p, p.name)
    plans.value.unshift(copy)
    openPlan(copy.id)
    saveNow()
    notify(`已匯入「${copy.name}」（${copy.steps.length} 個階段）。`, 'success')
  } catch (err) {
    notify('匯入失敗：' + (err instanceof SyntaxError ? '檔案格式不正確' : err.message))
  }
}

// ---- 快捷鍵 ----
const isTyping = (el) => el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)
let numBuffer = ''
let numTimer = null
const onKeyDown = (e) => {
  if (isTyping(e.target) || !step.value) return
  const board = boardRef.value
  const key = e.key.toLowerCase()
  const mod = e.ctrlKey || e.metaKey
  const selItem = step.value.items.find(i => i.id === selectedId.value)

  if (mod) {
    if (key === 'z') { e.preventDefault(); return e.shiftKey ? redo() : undo() }
    if (key === 'y') { e.preventDefault(); return redo() }
    if (key === 'd') { e.preventDefault(); return board?.duplicateSelected() }
    if (key === 's') { e.preventDefault(); saveNow(); return notify('已儲存在這台電腦。', 'success') }
    return
  }
  if (e.altKey) return

  if (selItem && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); return board?.removeSelected() }
  if (e.key === 'Escape') { selectedId.value = ''; return }
  if (selItem && e.key.startsWith('Arrow')) {
    e.preventDefault()
    const d = e.shiftKey ? 10 : 1
    return board?.nudge(e.key === 'ArrowLeft' ? -d : e.key === 'ArrowRight' ? d : 0, e.key === 'ArrowUp' ? -d : e.key === 'ArrowDown' ? d : 0)
  }
  if (selItem?.type === 'squad') {
    if (e.key === '+' || e.key === '=') return board?.bumpCount(1)
    if (e.key === '-' || e.key === '_') return board?.bumpCount(-1)
    if (/^[0-9]$/.test(e.key)) {
      numBuffer = (numBuffer + e.key).replace(/^0+(?=\d)/, '').slice(-3)
      board?.setCount(numBuffer)
      clearTimeout(numTimer)
      numTimer = setTimeout(() => { numBuffer = '' }, 900)
      return
    }
  }
  if (e.key === '[') return goStep(plan.value.stepIndex - 1)
  if (e.key === ']') return goStep(plan.value.stepIndex + 1)
  if (TOOL_KEYS[key]) return setTool(TOOL_KEYS[key])
}

watch(selectedId, () => { numBuffer = '' })

// 別的分頁改了沙盤時同步
const onStorage = (e) => {
  if (e.key !== SANDBOX_STORAGE_KEY || saveTimer) return
  const data = loadSandbox()
  if (!data.plans.length) return
  plans.value = data.plans
  if (!plans.value.some(p => p.id === activeId.value)) activeId.value = plans.value[0].id
  selectedId.value = ''
}
const onHide = () => { if (saveTimer) saveNow() }

const formatTime = (value) => {
  const d = new Date(value)
  if (!value || isNaN(d)) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

onMounted(async () => {
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('storage', onStorage)
  window.addEventListener('pagehide', onHide)
  document.addEventListener('visibilitychange', onHide)
  if (!saved.plans.length) saveNow()
  const { data: { session } } = await supabase.auth.getSession()
  isLoggedIn.value = !!session
  username.value = session?.user?.email?.split('@')[0] || ''
})
onBeforeUnmount(() => {
  onHide()
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('storage', onStorage)
  window.removeEventListener('pagehide', onHide)
  document.removeEventListener('visibilitychange', onHide)
})
</script>

<style scoped>
.sb-layout { min-height: 100vh; display: flex; flex-direction: column; background: var(--c-page); font-family: var(--font-sans); }
.sb-main { flex: 1; display: grid; grid-template-columns: 220px minmax(0, 1fr) 270px; gap: 14px; padding: 14px 16px; width: 100%; max-width: 1920px; margin: 0 auto; box-sizing: border-box; align-items: start; }

/* 左側方案 */
.sb-plans { display: flex; flex-direction: column; gap: 10px; }
.panel-head { display: flex; justify-content: space-between; align-items: center; font-size: 13px; font-weight: bold; color: var(--c-text-2); }
.plan-list { display: flex; flex-direction: column; gap: 6px; max-height: calc(100vh - 290px); overflow-y: auto; }
.plan-item { position: relative; background: var(--c-surface); border: 1px solid var(--c-border); border-radius: 8px; padding: 8px 10px; cursor: pointer; }
.plan-item:hover { border-color: var(--c-border-strong); }
.plan-item.active { border-color: #3b82f6; background: var(--c-primary-soft); }
.pi-name { font-size: 13px; font-weight: 600; color: var(--c-text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding-right: 60px; }
.pi-meta { font-size: 11px; color: var(--c-faint); margin-top: 2px; }
.pi-actions { position: absolute; top: 6px; right: 6px; display: none; gap: 2px; }
.plan-item:hover .pi-actions, .plan-item.active .pi-actions { display: flex; }
.pi-actions button { background: none; border: none; color: var(--c-muted); cursor: pointer; padding: 2px 3px; font-size: 14px; border-radius: 4px; }
.pi-actions button:hover { background: var(--c-surface-3); color: var(--c-primary-text); }
.pi-actions button.danger:hover { color: var(--c-danger-text); }
.rename-input { width: 100%; border: 1px solid #3b82f6; border-radius: 5px; padding: 3px 6px; font-size: 13px; outline: none; }
.rename-input.step { width: 110px; padding: 2px 5px; font-size: 12px; }
.plan-io { display: flex; gap: 6px; flex-wrap: wrap; }
.side-hint { font-size: 11px; color: var(--c-muted); margin: 0; line-height: 1.6; }
.hidden-input { display: none; }

/* 中間 */
.sb-center { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.toolbar { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; background: var(--c-surface); border-radius: 10px; padding: 6px 8px; }
.tool-group { display: flex; align-items: center; gap: 3px; flex-wrap: wrap; }
.tool-btn { display: inline-flex; align-items: center; gap: 4px; height: 34px; padding: 0 10px; border: 1px solid transparent; border-radius: 8px; background: transparent; color: var(--c-text-2); cursor: pointer; font-size: 13px; font-weight: 500; }
.tool-btn .mdi { font-size: 18px; }
.tool-btn:hover { background: var(--c-surface-3); }
.tool-btn.active { background: #2563eb; color: #ffffff; font-weight: bold; }
.icon-btn { width: 32px; height: 32px; border: none; border-radius: 8px; background: transparent; color: var(--c-text-2); cursor: pointer; font-size: 18px; display: inline-flex; align-items: center; justify-content: center; }
.icon-btn:hover:not(:disabled) { background: var(--c-surface-3); }
.icon-btn:disabled { opacity: 0.35; cursor: default; }
.tool-sep { width: 1px; height: 22px; background: var(--c-border); margin: 0 4px; }
.btn-export { display: inline-flex; align-items: center; gap: 4px; height: 32px; padding: 0 12px; border: none; border-radius: 8px; background: #3b82f6; color: #ffffff; font-size: 13px; font-weight: bold; cursor: pointer; margin-left: 2px; }
.btn-export:disabled { opacity: 0.6; cursor: wait; }

.tool-options { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; min-height: 40px; background: var(--c-surface); border-radius: 10px; padding: 5px 10px; font-size: 12px; color: var(--c-text-3); }
.opt-label { font-weight: 600; color: var(--c-text-2); }
.opt-hint { color: var(--c-muted); display: inline-flex; align-items: center; gap: 4px; }
.seg { display: inline-flex; background: var(--c-surface-3); border-radius: 8px; padding: 2px; gap: 2px; }
.seg-btn { border: none; background: transparent; border-radius: 6px; padding: 4px 10px; font-size: 12px; color: var(--c-text-3); cursor: pointer; display: inline-flex; align-items: center; gap: 4px; }
.seg-btn:hover { color: var(--c-text); }
.seg-btn.on { background: var(--c-surface); color: var(--c-primary-text); font-weight: bold; box-shadow: 0 1px 2px rgba(0, 0, 0, 0.12); }
.seg-btn.blue.on { background: #2f6fe4; color: #ffffff; }
.seg-btn.red.on { background: #e03a3a; color: #ffffff; }
.width-dot { display: inline-block; width: 16px; border-radius: 4px; background: currentColor; }
.stepper { display: inline-flex; align-items: center; border: 1px solid var(--c-border-strong); border-radius: 8px; overflow: hidden; }
.stepper button { width: 28px; height: 28px; border: none; background: var(--c-surface-3); color: var(--c-text-2); cursor: pointer; font-size: 15px; }
.stepper input { width: 44px; height: 28px; border: none; text-align: center; font-size: 14px; font-weight: bold; -moz-appearance: textfield; }
.stepper input::-webkit-outer-spin-button, .stepper input::-webkit-inner-spin-button, .row-stepper input::-webkit-outer-spin-button, .row-stepper input::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
.quick-counts { display: inline-flex; gap: 3px; }
.quick-counts button { border: 1px solid var(--c-border-strong); background: var(--c-surface); color: var(--c-text-3); border-radius: 6px; padding: 3px 8px; font-size: 12px; cursor: pointer; }
.quick-counts button.on { border-color: #2563eb; color: var(--c-primary-text); font-weight: bold; }
.swatches { display: inline-flex; gap: 5px; }
.swatch { width: 22px; height: 22px; border-radius: 50%; border: 2px solid var(--c-surface); box-shadow: 0 0 0 1px var(--c-border-strong); cursor: pointer; padding: 0; }
.swatch.on { box-shadow: 0 0 0 2px #2563eb; transform: scale(1.1); }

.steps-bar { display: flex; align-items: center; gap: 6px; }
.step-tabs { display: flex; gap: 4px; overflow-x: auto; flex: 0 1 auto; min-width: 0; scrollbar-width: thin; }
.step-tab { display: inline-flex; align-items: center; gap: 4px; flex-shrink: 0; height: 30px; padding: 0 12px; background: var(--c-surface); border: 1px solid var(--c-border); border-radius: 8px; font-size: 12px; color: var(--c-text-3); cursor: pointer; white-space: nowrap; }
.step-tab:hover { border-color: var(--c-border-strong); }
.step-tab.active { border-color: #3b82f6; background: var(--c-primary-soft); color: var(--c-primary-text); font-weight: bold; }
.step-del { background: none; border: none; color: inherit; cursor: pointer; padding: 0; font-size: 13px; opacity: 0.6; }
.step-del:hover { opacity: 1; color: var(--c-danger-text); }
.step-nav { width: 30px; height: 30px; border: 1px solid var(--c-border); border-radius: 8px; background: var(--c-surface); color: var(--c-text-2); cursor: pointer; font-size: 18px; flex-shrink: 0; }
.step-nav:disabled { opacity: 0.35; cursor: default; }
.btn-mini { display: inline-flex; align-items: center; gap: 3px; flex-shrink: 0; height: 30px; padding: 0 10px; border: 1px dashed var(--c-border-strong); border-radius: 8px; background: var(--c-surface); color: var(--c-text-2); font-size: 12px; cursor: pointer; white-space: nowrap; }
.btn-mini:hover { border-color: #3b82f6; color: var(--c-primary-text); }
.btn-mini.primary { height: 28px; border-style: solid; border-color: #3b82f6; color: var(--c-primary-text); background: var(--c-primary-soft); }

/* 沙盤大小：寬度不超過「可用高度 × 地圖比例」，整張地圖一次看得到 */
.board-holder { width: min(100%, calc((100vh - 232px) * 1.692)); min-width: 280px; margin: 0 auto; }

/* 右側 */
.sb-side { display: flex; flex-direction: column; gap: 10px; }
.side-card { background: var(--c-surface); border-radius: 10px; padding: 10px 12px; }
.card-title { font-size: 13px; font-weight: bold; color: var(--c-text); display: flex; align-items: center; gap: 5px; margin-bottom: 8px; }
.help .card-title { margin-bottom: 0; cursor: pointer; list-style: none; }
.help[open] .card-title { margin-bottom: 8px; }
.force-block + .force-block { margin-top: 10px; }
.force-head { display: flex; justify-content: space-between; align-items: center; padding: 5px 8px; border-radius: 6px; font-size: 12px; color: #ffffff; }
.force-head.blue { background: #2f6fe4; }
.force-head.red { background: #e03a3a; }
.force-name { font-weight: bold; }
.force-total b { font-size: 15px; }
.squad-row { display: flex; align-items: center; gap: 6px; padding: 4px 4px; border-radius: 6px; cursor: pointer; }
.squad-row:hover { background: var(--c-surface-3); }
.squad-row.active { background: var(--c-primary-soft); }
.squad-dot { width: 10px; height: 10px; border-radius: 50%; flex-shrink: 0; }
.squad-dot.blue { background: #2f6fe4; }
.squad-dot.red { background: #e03a3a; }
.squad-label { flex: 1; min-width: 0; height: 26px; border: 1px solid transparent; border-radius: 5px; padding: 0 6px; font-size: 12px; background: transparent !important; }
.squad-label:hover, .squad-label:focus { border-color: var(--c-border-strong); outline: none; background: var(--c-surface) !important; }
.row-stepper { display: inline-flex; align-items: center; border: 1px solid var(--c-border); border-radius: 6px; overflow: hidden; flex-shrink: 0; }
.row-stepper button { width: 22px; height: 24px; border: none; background: var(--c-surface-3); color: var(--c-text-3); cursor: pointer; font-size: 13px; padding: 0; }
.row-stepper input { width: 34px; height: 24px; border: none; text-align: center; font-size: 13px; font-weight: bold; -moz-appearance: textfield; }
.btn-add-squad { width: 100%; margin-top: 4px; border: 1px dashed var(--c-border-strong); background: transparent; color: var(--c-muted); border-radius: 6px; padding: 4px; font-size: 12px; cursor: pointer; }
.btn-add-squad:hover { border-color: #3b82f6; color: var(--c-primary-text); }
.tower-row { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--c-text-3); padding: 3px 0; }
.tr-name { font-weight: 600; color: var(--c-text-2); }
.tr-val { margin-left: auto; }
.tr-val b { font-size: 14px; color: var(--c-text); }
.tr-flag { font-size: 11px; padding: 1px 6px; border-radius: 4px; background: var(--c-success-soft); color: var(--c-success-text); }
.tr-flag.lost { background: var(--c-danger-soft); color: var(--c-danger-text); }
.card-hint { font-size: 11px; color: var(--c-faint); margin: 4px 0 8px; }
.card-actions { display: flex; gap: 6px; flex-wrap: wrap; }
.btn-tool { border: 1px solid var(--c-border-strong); background: var(--c-surface); color: var(--c-text-2); border-radius: 6px; padding: 5px 10px; font-size: 12px; cursor: pointer; display: inline-flex; gap: 4px; align-items: center; }
.btn-tool:hover { background: var(--c-surface-3); }
.btn-tool.danger { color: var(--c-danger-text); }
.help-list { margin: 0; padding-left: 16px; font-size: 12px; color: var(--c-text-3); line-height: 2; }
kbd { display: inline-block; min-width: 18px; padding: 0 4px; border: 1px solid var(--c-border-strong); border-bottom-width: 2px; border-radius: 4px; background: var(--c-surface-2); font-family: inherit; font-size: 11px; line-height: 16px; text-align: center; color: var(--c-text-2); }

@media (max-width: 1280px) {
  .sb-main { grid-template-columns: 200px minmax(0, 1fr); }
  .sb-side { grid-column: 2; display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); align-items: start; }
}
@media (max-width: 900px) {
  .sb-main { grid-template-columns: 1fr; padding: 10px; }
  .board-holder { width: 100%; min-width: 0; }
  .sb-center { order: 1; }
  .sb-side { order: 2; grid-column: auto; }
  .sb-plans { order: 3; }
  .plan-list { max-height: 260px; }
  .tool-name { display: none; }
  .tool-btn { padding: 0 8px; }
}
</style>
