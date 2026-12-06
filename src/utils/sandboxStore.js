// 幫戰沙盤的本機儲存：方案只存在這台電腦的瀏覽器（不需登入）
import { DEFAULT_MAP, MAPS, createLayout, sanitizeItem, uid } from '../views/sandbox/sandboxModel'

const STORAGE_KEY = 'war_sandbox_v1'
export const SANDBOX_STORAGE_KEY = STORAGE_KEY

export const newStep = (name, items) => ({ id: uid(), name, items: items || createLayout(DEFAULT_MAP) })

export const newPlan = (name = '未命名沙盤') => {
  const now = new Date().toISOString()
  return { id: uid(), name, map: DEFAULT_MAP, created_at: now, updated_at: now, stepIndex: 0, steps: [newStep('階段 1')] }
}

// 匯入或讀取時檢查格式，認不得的資料略過
export const sanitizePlan = (raw) => {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.steps)) return null
  const steps = raw.steps.slice(0, 50).map((s, i) => ({
    id: String(s?.id || uid()).slice(0, 30),
    name: String(s?.name || `階段 ${i + 1}`).slice(0, 20),
    items: (Array.isArray(s?.items) ? s.items : []).slice(0, 3000).map(sanitizeItem).filter(Boolean)
  }))
  if (!steps.length) return null
  const now = new Date().toISOString()
  return {
    id: String(raw.id || uid()).slice(0, 30),
    name: String(raw.name || '未命名沙盤').slice(0, 30),
    map: MAPS[raw.map] ? raw.map : DEFAULT_MAP,
    created_at: raw.created_at || now,
    updated_at: raw.updated_at || now,
    stepIndex: Math.min(Math.max(0, Number(raw.stepIndex) || 0), steps.length - 1),
    steps
  }
}

export const loadSandbox = () => {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')
    if (data && Array.isArray(data.plans)) {
      const opts = data.opts && typeof data.opts === 'object' ? data.opts : {}
      return { plans: data.plans.map(sanitizePlan).filter(Boolean), activeId: data.activeId || '', opts }
    }
  } catch { /* 資料壞掉時從頭開始 */ }
  return { plans: [], activeId: '', opts: {} }
}

export const saveSandbox = (data) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
    return ''
  } catch {
    return '儲存失敗：瀏覽器空間不足，請刪除用不到的沙盤或階段。'
  }
}
