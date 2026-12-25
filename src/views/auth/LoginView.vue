<template>
  <div class="auth-container">
    <div class="auth-card">
      <div class="auth-header-box">
        <div class="logo-icon-badge">
          <i class="mdi mdi-shield-account"></i>
        </div>
        <h2 class="auth-title">{{ isRegister ? '註冊帳號 (免費試用 7 天)' : '逆水寒團隊系統登入' }}</h2>
        <p class="auth-subtitle">歡迎使用逆水寒聯賽陣容即時排表系統</p>
      </div>

      <form @submit.prevent="handleSubmit" class="auth-form">
        <div class="form-group">
          <label><i class="mdi mdi-account-outline"></i> 帳號 (ID)</label>
          <input 
            type="text" 
            v-model="username" 
            required 
            :placeholder="isRegister ? '英文字母、數字、底線（_）' : '請輸入帳號 ID'" 
            class="auth-input" 
          />
        </div>

        <div class="form-group">
          <label><i class="mdi mdi-lock-outline"></i> 密碼</label>
          <input 
            type="password" 
            v-model="password" 
            required 
            placeholder="請輸入密碼" 
            class="auth-input" 
          />
        </div>

        <div v-if="errorMessage" class="error-msg">
          <i class="mdi mdi-alert-circle-outline"></i> {{ errorMessage }}
        </div>

        <button type="submit" class="btn-primary full-w margin-t" :disabled="loading">
          <span v-if="loading" class="spinner"></span>
          {{ loading ? '處理中...' : (isRegister ? '註冊並開始 7 天免費試用' : '登入系統') }}
        </button>

        <div class="toggle-mode-row margin-t">
          <button type="button" class="btn-link" @click="toggleMode">
            {{ isRegister ? '已有帳號？點此登入' : '還沒有帳號？點此註冊' }}
          </button>
        </div>
      </form>

      <!-- 不用登入也能用的戰績快速分析 -->
      <div class="quick-entry">
        <span class="quick-divider">或</span>
        <router-link to="/quick-stats" class="btn-quick">
          <i class="mdi mdi-chart-box-outline"></i> 不登入，直接上傳戰績分析
        </router-link>
        <p class="quick-hint">上傳遊戲匯出的戰績 CSV，資料只存在這台電腦</p>
        <router-link to="/sandbox" class="btn-quick">
          <i class="mdi mdi-map-outline"></i> 不登入，直接使用幫戰沙盤
        </router-link>
        <p class="quick-hint">在新賽年幫戰地圖上畫戰術、擺小隊人數</p>
        <router-link to="/damage-calc" class="btn-quick">
          <i class="mdi mdi-calculator-variant-outline"></i> 不登入，直接使用傷害計算
        </router-link>
        <p class="quick-hint">填面板算期望傷害，看該優先提升哪個屬性</p>
        <router-link to="/requests" class="btn-quick">
          <i class="mdi mdi-message-plus-outline"></i> 不登入，直接填建議或申請
        </router-link>
        <p class="quick-hint">修改建議、贊助／開通功能；帳號到期也可以在這裡留言</p>
      </div>
    </div>

    <!-- 客製化彈窗 Modal -->
    <div v-if="showSuccessModal" class="modal-overlay" @click.self="showSuccessModal = false">
      <div class="custom-success-card">
        <div class="success-icon-wrapper">
          <i class="mdi mdi-check-circle success-icon"></i>
        </div>
        <h3 class="success-title">註冊成功！</h3>
        <p class="success-desc">
          已自動為您開通 <strong>7 天免費試用期</strong>，現在即可登入使用。<br />
          <span class="sub-tip">如需與團隊 / 幫會共享資料庫，請聯繫總管理員協助綁定。</span>
        </p>
        <button class="btn-primary full-w margin-t btn-lg" @click="showSuccessModal = false">
          立即登入
        </button>
      </div>
    </div>

  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useRoute } from 'vue-router'
import { supabase } from '../../utils/supabase'
import { getAccountBlockReason, getAccountBlockMessage, ACCOUNT_ID_PATTERN } from '../../utils/accountStatus'

const emit = defineEmits(['login-success'])
const route = useRoute()

const isRegister = ref(false)
const username = ref('')
const password = ref('')
const loading = ref(false)
// 由 App.vue 因停權／到期強制登出時，帶入原因
const errorMessage = ref(route.query.reason ? getAccountBlockMessage(String(route.query.reason)) : '')
const showSuccessModal = ref(false)

const toggleMode = () => {
  isRegister.value = !isRegister.value
  errorMessage.value = ''
}

const getInternalEmail = (accId) => {
  const cleanId = accId.trim().toLowerCase().replace(/[^a-z0-9_]/g, '')
  return `${cleanId}@app.com`
}

const handleSubmit = async () => {
  const accountId = username.value.trim()
  if (!accountId) {
    errorMessage.value = '請輸入帳號 ID！'
    return
  }

  // 註冊時嚴格檢查；登入不檢查，以相容過去含其他字元註冊的帳號
  if (isRegister.value && !ACCOUNT_ID_PATTERN.test(accountId)) {
    errorMessage.value = '帳號 ID 只能使用英文字母、數字與底線（_），不分大小寫。'
    return
  }

  loading.value = true
  errorMessage.value = ''
  const internalEmail = getInternalEmail(accountId)

  try {
    if (isRegister.value) {
      const { data: authData, error: authError } = await supabase.auth.signUp({
        email: internalEmail,
        password: password.value,
        options: {
          data: { username: accountId }
        }
      })
      if (authError) throw authError

      showSuccessModal.value = true
      isRegister.value = false
    } else {
      const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
        email: internalEmail,
        password: password.value,
      })
      if (authError) throw authError

      // 帳號資料由註冊時的資料庫觸發器建立；找不到代表已被總管理員刪除，不再自動重建
      const { data: profile } = await supabase
        .from('profiles')
        .select('*, guilds(*)')
        .eq('id', authData.user.id)
        .maybeSingle()

      const blockReason = getAccountBlockReason(profile)
      if (blockReason) {
        await supabase.auth.signOut()
        throw new Error(getAccountBlockMessage(blockReason, profile))
      }

      emit('login-success', { user: authData.user, profile })
    }
  } catch (err) {
    if (err.message.includes('Invalid login credentials')) {
      errorMessage.value = '帳號 ID 或密碼錯誤！'
    } else if (err.message.includes('User already registered')) {
      errorMessage.value = '該帳號 ID 已被註冊，請直接登入！'
    } else {
      errorMessage.value = err.message || '操作失敗，請重試'
    }
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.auth-container {
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 100vh;
  background: linear-gradient(135deg, var(--c-login-from) 0%, var(--c-login-to) 100%);
  font-family: var(--font-sans);
}

.auth-card {
  background: var(--c-surface);
  border-radius: 16px;
  border: 1px solid var(--c-border);
  padding: 36px 32px;
  width: 380px;
  box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.08), 0 8px 10px -6px rgba(0, 0, 0, 0.01);
}

.auth-header-box { text-align: center; margin-bottom: 24px; }
.logo-icon-badge {
  width: 48px;
  height: 48px;
  background: var(--c-primary-soft);
  color: var(--c-primary-text);
  font-size: 26px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0 auto 12px auto;
}
.auth-title { margin: 0 0 6px 0; font-size: 18px; font-weight: bold; color: var(--c-text); }
.auth-subtitle { margin: 0; font-size: 12px; color: var(--c-faint); }

.auth-form { display: flex; flex-direction: column; gap: 16px; }
.form-group { display: flex; flex-direction: column; gap: 6px; font-size: 12px; color: var(--c-text-3); font-weight: 600; }
.auth-input { padding: 10px 14px; border: 1px solid var(--c-border-strong); border-radius: 8px; font-size: 13px; outline: none; transition: all 0.2s; }
.auth-input:focus { border-color: #3b82f6; box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.15); }

.error-msg {
  background: var(--c-danger-soft-2);
  border: 1px solid var(--c-danger-border);
  color: #ef4444;
  padding: 8px 12px;
  border-radius: 6px;
  font-size: 12px;
  display: flex;
  align-items: center;
  gap: 6px;
}

.btn-primary {
  background: #3b82f6;
  color: white;
  border: none;
  padding: 12px;
  border-radius: 8px;
  cursor: pointer;
  font-weight: bold;
  font-size: 14px;
  transition: background 0.2s;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}
.btn-primary:hover { background: #2563eb; }
.btn-primary:disabled { opacity: 0.7; cursor: not-allowed; }

.toggle-mode-row { text-align: center; }
.quick-entry { margin-top: 18px; display: flex; flex-direction: column; align-items: center; gap: 8px; }
.quick-divider { font-size: 12px; color: var(--c-faint); display: flex; align-items: center; gap: 10px; width: 100%; }
.quick-divider::before, .quick-divider::after { content: ''; flex: 1; height: 1px; background: var(--c-border); }
.btn-quick { width: 100%; box-sizing: border-box; text-align: center; border: 1px solid var(--c-primary-border); background: var(--c-primary-soft); color: var(--c-primary-text); padding: 10px; border-radius: 8px; font-size: 14px; font-weight: bold; text-decoration: none; display: flex; justify-content: center; align-items: center; gap: 6px; }
.btn-quick:hover { border-color: #3b82f6; }
.quick-hint { margin: 0; font-size: 11px; color: var(--c-faint); }
.btn-link { background: none; border: none; color: #3b82f6; cursor: pointer; font-size: 13px; font-weight: 500; }
.btn-link:hover { text-decoration: underline; }

.modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  background: rgba(15, 23, 42, 0.5);
  backdrop-filter: blur(4px);
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 200;
}
.custom-success-card {
  background: var(--c-surface);
  border-radius: 16px;
  padding: 28px 24px;
  width: 360px;
  text-align: center;
  box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.2);
  animation: modalPop 0.25s cubic-bezier(0.175, 0.885, 0.32, 1.275);
}
@keyframes modalPop {
  0% { transform: scale(0.85); opacity: 0; }
  100% { transform: scale(1); opacity: 1; }
}

.success-icon-wrapper {
  width: 56px;
  height: 56px;
  background: var(--c-success-soft);
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0 auto 16px auto;
}
.success-icon { font-size: 36px; color: var(--c-success-text); }
.success-title { margin: 0 0 10px 0; font-size: 18px; color: var(--c-text); font-weight: bold; }
.success-desc { margin: 0 0 16px 0; font-size: 13px; color: var(--c-text-3); line-height: 1.6; }
.sub-tip { font-size: 11px; color: var(--c-faint); }
.btn-lg { padding: 10px 0; }

.full-w { width: 100%; }
.margin-t { margin-top: 12px; }
</style>