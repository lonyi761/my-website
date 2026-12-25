import { createRouter, createWebHistory } from 'vue-router'
import LoginView from './views/auth/LoginView.vue'
import { supabase } from './utils/supabase'

// 各頁面用到時才載入，首次開啟網站下載的程式較少
const routes = [
  { path: '/', redirect: '/members' },
  { path: '/login', name: 'Login', component: LoginView, meta: { public: true } },
  { path: '/members', name: 'Members', component: () => import('./views/Members.vue') },
  { path: '/league', name: 'League', component: () => import('./views/League.vue') },
  { path: '/preparation', name: 'Preparation', component: () => import('./views/Preparation.vue') },
  // 戰績快速分析與分享連結：不需登入
  { path: '/quick-stats', name: 'QuickStats', component: () => import('./views/QuickStats.vue'), meta: { public: true } },
  { path: '/share/:id', name: 'Share', component: () => import('./views/ShareView.vue'), meta: { public: true } },
  // 幫戰沙盤：不需登入，方案存在本機
  { path: '/sandbox', name: 'WarSandbox', component: () => import('./views/WarSandbox.vue'), meta: { public: true } },
  // 傷害計算：不需登入，面板存在本機
  { path: '/damage-calc', name: 'DamageCalc', component: () => import('./views/DamageCalc.vue'), meta: { public: true } },
  // 建議與申請：不需登入也能填建議與贊助；授權申請、紀錄與審核要登入
  { path: '/requests', name: 'Requests', component: () => import('./views/Requests.vue'), meta: { public: true } },
  { path: '/:pathMatch(.*)*', redirect: '/members' }
]

const router = createRouter({
  history: createWebHistory(),
  routes
})

// 統一登入檢查：沒登入時一律先到登入頁（不會先載入、閃過其他頁面），登入後回到原本要去的頁面
// 停權、到期等帳號狀態仍由 App.vue 讀取個人資料後判斷
router.beforeEach(async (to) => {
  if (to.meta.public) return true
  const { data: { session } } = await supabase.auth.getSession()
  if (session) return true
  return to.fullPath === '/members' ? { path: '/login' } : { path: '/login', query: { redirect: to.fullPath } }
})

// 網站更新後，還開著的舊頁面會去抓舊版的頁面檔案而失敗（畫面變成一片空白）。
// 遇到這種情況自動重新整理一次換成新版；1 分鐘內不重複，避免真的斷線時一直重整。
const RELOAD_KEY = 'chunk-reload-at'
const reloadForNewVersion = (targetPath) => {
  const last = Number(sessionStorage.getItem(RELOAD_KEY)) || 0
  if (Date.now() - last < 60000) return false
  sessionStorage.setItem(RELOAD_KEY, String(Date.now()))
  if (targetPath) window.location.assign(targetPath)
  else window.location.reload()
  return true
}
const isChunkLoadError = (err) => /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(err?.message || '')
router.onError((err, to) => {
  if (isChunkLoadError(err)) reloadForNewVersion(to?.fullPath)
})
window.addEventListener('vite:preloadError', (event) => {
  if (reloadForNewVersion()) event.preventDefault()
})

// 只接受站內路徑，避免 ?redirect= 被帶到其他網站
export const safeRedirect = (value) => (typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/login') ? value : '/members')

export default router
