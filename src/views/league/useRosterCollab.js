// 排表即時連線：Supabase Realtime 私人頻道 roster:<聯賽 id>
// - presence：誰在這張排表（顯示在上方的線上名單）
// - broadcast：patch（排表變更）、full（給剛加入者的整份排表）
// 頻道權限由資料庫把關（supabase/roster-realtime.sql）：可查看者能加入、只有可編輯者能送出變更
import { ref, computed } from 'vue'

const newTabId = () => (globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`)

// 剛連上時會收到「目前已在線上的人」的加入通知，這段時間內的不算新加入者
const INITIAL_JOIN_GRACE_MS = 1500
// 收到某人的變更後，名單上顯示「編輯中」的時間
const EDITING_BADGE_MS = 5000
// 加入頻道失敗後 supabase-js 會自動重試；這段時間內顯示「重新連線中」，超過才算中斷
const RETRY_GRACE_MS = 20000

export function useRosterCollab({ supabase, onPatch, onFull, onPeerJoin }) {
  const tabId = newTabId()
  const status = ref('idle') // idle | connecting | live | retrying | error | offline
  const presenceMetas = ref([])
  const lastEditAtByUid = ref({})
  const lastRemoteEdit = ref(null) // { name, at }
  const now = ref(Date.now())
  let channel = null
  let subscribedAt = 0
  let myMeta = null
  let ticker = null
  let retryTimer = null

  const clearRetryTimer = () => {
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null }
  }

  const startTicker = () => {
    if (ticker) return
    ticker = setInterval(() => {
      now.value = Date.now()
      const anyRecent = Object.values(lastEditAtByUid.value).some(t => now.value - t < EDITING_BADGE_MS)
      if (!anyRecent) { clearInterval(ticker); ticker = null }
    }, 1000)
  }

  const markEdited = (uid, name) => {
    const at = Date.now()
    lastEditAtByUid.value = { ...lastEditAtByUid.value, [uid]: at }
    lastRemoteEdit.value = { name, at }
    now.value = at
    startTicker()
  }

  const readPresence = () => {
    if (!channel) return
    const state = channel.presenceState() || {}
    presenceMetas.value = Object.values(state).flat().filter(m => m && m.tab)
  }

  // 依帳號合併（同一人開兩個分頁只顯示一次）；自己排第一
  const peers = computed(() => {
    const byUid = new Map()
    presenceMetas.value.forEach(m => {
      const key = m.uid || m.tab
      const cur = byUid.get(key)
      const self = m.tab === tabId || (myMeta && m.uid && m.uid === myMeta.uid)
      if (!cur) {
        byUid.set(key, { uid: key, name: m.name || '未命名', canEdit: !!m.canEdit, incognito: m.mode === 'incognito', self, tabs: 1 })
      } else {
        cur.tabs += 1
        cur.canEdit = cur.canEdit || !!m.canEdit
        // 任一分頁在即時模式就算即時編輯
        cur.incognito = cur.incognito && m.mode === 'incognito'
        cur.self = cur.self || self
        if (m.tab === tabId) cur.name = m.name || cur.name
      }
    })
    const list = [...byUid.values()].map(p => ({
      ...p,
      editing: !p.self && now.value - (lastEditAtByUid.value[p.uid] || 0) < EDITING_BADGE_MS
    }))
    return list.sort((a, b) => (b.self - a.self) || (b.editing - a.editing) || a.name.localeCompare(b.name))
  })

  // 新加入者由「線上可編輯者中分頁 id 最小的那位」回傳整份排表
  const isDesignatedResponder = (joinedTab) => {
    const editors = presenceMetas.value.filter(m => m.canEdit && m.tab !== joinedTab).map(m => m.tab).sort()
    return editors.length > 0 && editors[0] === tabId
  }

  const connect = async (topic, meta) => {
    myMeta = { ...meta, tab: tabId }
    status.value = 'connecting'
    try {
      // 私人頻道要帶登入者的權杖
      await supabase.realtime?.setAuth?.()
    } catch (e) { /* 下面 subscribe 失敗時會顯示離線 */ }

    channel = supabase.channel(topic, {
      config: { private: true, broadcast: { self: false }, presence: { key: tabId } }
    })

    channel
      .on('presence', { event: 'sync' }, readPresence)
      .on('presence', { event: 'join' }, ({ newPresences }) => {
        readPresence()
        if (Date.now() - subscribedAt < INITIAL_JOIN_GRACE_MS) return
        ;(newPresences || []).forEach(p => {
          if (!p?.tab || p.tab === tabId) return
          onPeerJoin?.(p, isDesignatedResponder(p.tab))
        })
      })
      .on('presence', { event: 'leave' }, readPresence)
      .on('broadcast', { event: 'patch' }, ({ payload }) => {
        if (!payload || payload.from === tabId) return
        if (payload.uid) markEdited(payload.uid, payload.name)
        onPatch?.(payload)
      })
      .on('broadcast', { event: 'full' }, ({ payload }) => {
        if (!payload || payload.to !== tabId) return
        onFull?.(payload)
      })

    const ch = channel
    ch.subscribe(async (s, err) => {
      if (channel !== ch) return
      if (s === 'SUBSCRIBED') {
        clearRetryTimer()
        subscribedAt = Date.now()
        status.value = 'live'
        await ch.track(myMeta)
      } else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') {
        console.warn('[排表即時同步]', s, err?.message || err || '')
        if (status.value === 'error' || retryTimer) return
        status.value = 'retrying'
        retryTimer = setTimeout(() => {
          retryTimer = null
          if (channel === ch && status.value === 'retrying') status.value = 'error'
        }, RETRY_GRACE_MS)
      } else if (s === 'CLOSED') {
        clearRetryTimer()
        status.value = 'offline'
      }
    })
  }

  const updateMeta = async (patch) => {
    if (!myMeta) return
    myMeta = { ...myMeta, ...patch }
    if (channel && status.value === 'live') await channel.track(myMeta)
  }

  const send = async (event, payload) => {
    if (!channel || status.value !== 'live') return false
    const res = await channel.send({ type: 'broadcast', event, payload: { ...payload, from: tabId, uid: myMeta?.uid, name: myMeta?.name } })
    return res === 'ok'
  }

  const disconnect = async () => {
    if (ticker) { clearInterval(ticker); ticker = null }
    clearRetryTimer()
    if (!channel) return
    const ch = channel
    channel = null
    status.value = 'idle'
    try { await ch.untrack() } catch (e) { /* 離開頁面時連線可能已中斷 */ }
    try { await supabase.removeChannel(ch) } catch (e) { /* 同上 */ }
  }

  return { tabId, status, peers, lastRemoteEdit, connect, updateMeta, send, disconnect }
}
