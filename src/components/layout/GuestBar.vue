<template>
  <!-- 未登入時的頂部列：只有不需登入的工具（幫戰沙盤、傷害計算、幫戰數據分析） -->
  <header class="guest-bar">
    <span class="guest-brand">逆水寒團隊系統<span class="guest-title"> · {{ title }}</span></span>
    <nav class="guest-links">
      <router-link to="/sandbox" class="guest-link" active-class="active">幫戰沙盤</router-link>
      <router-link to="/damage-calc" class="guest-link" active-class="active">傷害計算</router-link>
      <router-link to="/quick-stats" class="guest-link" active-class="active">幫戰數據分析</router-link>
    </nav>
    <div class="guest-actions">
      <button class="btn-icon" :title="theme === 'dark' ? '切換為亮色' : '切換為夜晚版'" @click="toggleTheme">
        <i :class="['mdi', theme === 'dark' ? 'mdi-weather-sunny' : 'mdi-weather-night']"></i>
      </button>
      <router-link :to="{ path: '/login', query: { redirect: $route.fullPath } }" class="btn-login">登入</router-link>
    </div>
  </header>
</template>

<script setup>
import { theme, toggleTheme } from '../../utils/theme'

defineProps({ title: { type: String, default: '' } })
</script>

<style scoped>
.guest-bar { height: 56px; display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 0 20px; background: var(--c-surface); border-bottom: 1px solid var(--c-border); }
.guest-brand { font-weight: bold; color: var(--c-text); white-space: nowrap; }
.guest-links { display: flex; gap: 18px; margin-right: auto; margin-left: 12px; }
.guest-link { text-decoration: none; font-size: 14px; color: var(--c-muted); font-weight: 500; padding: 16px 0; border-bottom: 2px solid transparent; }
.guest-link.active, .guest-link:hover { color: var(--c-primary-text); border-bottom-color: #2563eb; font-weight: bold; }
.guest-actions { display: flex; gap: 10px; align-items: center; }
.btn-icon { width: 32px; height: 32px; border-radius: 50%; border: 1px solid var(--c-border-strong); background: var(--c-surface); color: var(--c-text-3); cursor: pointer; font-size: 17px; display: flex; align-items: center; justify-content: center; }
.btn-login { background: #3b82f6; color: #ffffff; text-decoration: none; padding: 6px 16px; border-radius: 6px; font-size: 13px; font-weight: bold; }

.guest-link, .btn-login { white-space: nowrap; }

@media (max-width: 700px) {
  .guest-bar { padding: 0 12px; }
  .guest-title { display: none; }
  .guest-links { gap: 14px; margin-left: 4px; }
}
@media (max-width: 480px) {
  .guest-brand { display: none; }
  .guest-links { margin-left: 0; }
  .btn-login { padding: 6px 12px; }
}
</style>
