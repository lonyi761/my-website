<template>
  <!-- 塔：摧毀後變灰並打叉 -->
  <g v-if="item.type === 'tower'" :transform="`translate(${item.x} ${item.y})`">
    <path :d="TOWER_BODY" :fill="towerFill" stroke="#1b2430" stroke-width="1.8" stroke-linejoin="round" />
    <path :d="TOWER_BAND" fill="#f4ead3" stroke="#1b2430" stroke-width="1.5" />
    <path :d="TOWER_ROOF" :fill="towerFill" stroke="#1b2430" stroke-width="1.8" stroke-linejoin="round" />
    <path d="M-4,-18 H4" stroke="#1b2430" stroke-width="1.6" />
    <template v-if="item.destroyed">
      <path d="M-9,0 L9,18 M9,0 L-9,18" stroke="#1b2430" stroke-width="6.5" stroke-linecap="round" />
      <path d="M-9,0 L9,18 M9,0 L-9,18" stroke="#ef4444" stroke-width="3.5" stroke-linecap="round" />
    </template>
  </g>

  <!-- 旗（盾牌） -->
  <g v-else-if="item.type === 'flag'" :transform="`translate(${item.x} ${item.y})`">
    <path :d="FLAG_SHIELD" :fill="towerFill" stroke="#1b2430" stroke-width="1.8" stroke-linejoin="round" />
    <path :d="FLAG_EMBLEM" fill="#f8fafc" :opacity="item.destroyed ? 0.5 : 0.9" />
    <template v-if="item.destroyed">
      <path d="M-9,-8 L9,10 M9,-8 L-9,10" stroke="#1b2430" stroke-width="6.5" stroke-linecap="round" />
      <path d="M-9,-8 L9,10 M9,-8 L-9,10" stroke="#ef4444" stroke-width="3.5" stroke-linecap="round" />
    </template>
  </g>

  <!-- 主城 -->
  <g v-else-if="item.type === 'base'" :transform="`translate(${item.x} ${item.y})`">
    <circle :r="BASE_R" :fill="sideColor.tower" fill-opacity="0.32" :stroke="sideColor.tower" stroke-width="3" />
    <circle :r="BASE_R - 6" fill="none" stroke="#ffffff" stroke-opacity="0.55" stroke-width="1.5" stroke-dasharray="4 4" />
    <text y="1" text-anchor="middle" dominant-baseline="central" :font-family="SVG_FONT" font-size="15" font-weight="700" fill="#ffffff" stroke="#0f172a" stroke-opacity="0.65" stroke-width="3" paint-order="stroke">{{ sideColor.name }}主城</text>
  </g>

  <!-- 小隊（人數） -->
  <g v-else-if="item.type === 'squad'" :transform="`translate(${item.x} ${item.y})`">
    <circle :r="SQUAD_R" :fill="sideColor.squad" stroke="#ffffff" stroke-width="2.5" />
    <text y="1" text-anchor="middle" dominant-baseline="central" :font-family="SVG_FONT" :font-size="item.count >= 100 ? 12 : 15" font-weight="700" fill="#ffffff">{{ item.count }}</text>
    <g v-if="item.label" :transform="`translate(0 ${SQUAD_R + 11})`">
      <rect :x="-labelW / 2" y="-9" :width="labelW" height="18" rx="9" fill="#0f172a" fill-opacity="0.78" />
      <text y="0.5" text-anchor="middle" dominant-baseline="central" :font-family="SVG_FONT" :font-size="LABEL_SIZE" font-weight="500" fill="#ffffff">{{ item.label }}</text>
    </g>
  </g>

  <!-- 戰術圖示 -->
  <g v-else-if="item.type === 'icon'" :transform="`translate(${item.x} ${item.y})`">
    <circle :r="ICON_R" :fill="item.color" stroke="#ffffff" stroke-width="2" />
    <g :fill="glyphColor" :stroke="glyphColor" stroke-linecap="round" stroke-linejoin="round">
      <template v-if="item.icon === 'king'">
        <path d="M-8,4 L-9,-6 L-4,-1.5 L0,-8 L4,-1.5 L9,-6 L8,4 Z" stroke-width="1.2" />
        <path d="M-8,7.5 H8" stroke-width="2.2" fill="none" />
      </template>
      <template v-else-if="item.icon === 'gather'">
        <path d="M-4,8 V-8" stroke-width="2" fill="none" />
        <path d="M-4,-8 L7,-4 L-4,0 Z" stroke-width="1" />
      </template>
      <template v-else-if="item.icon === 'attack'">
        <path d="M-7,-7 L5,5 M7,-7 L-5,5" stroke-width="2.2" fill="none" />
        <path d="M2,7 L7,2 M-2,7 L-7,2" stroke-width="2.2" fill="none" />
      </template>
      <path v-else-if="item.icon === 'defend'" d="M0,-8 L7,-5 V0 Q7,6 0,9 Q-7,6 -7,0 V-5 Z" stroke-width="1" />
      <template v-else-if="item.icon === 'target'">
        <circle r="5.5" fill="none" stroke-width="2" />
        <path d="M0,-9 V-4 M0,4 V9 M-9,0 H-4 M4,0 H9" stroke-width="2" fill="none" />
      </template>
      <template v-else>
        <path d="M0,-7 V2" stroke-width="3" fill="none" />
        <circle cy="6.5" r="1.8" stroke="none" />
      </template>
    </g>
    <g v-if="item.label" :transform="`translate(0 ${ICON_R + 11})`">
      <rect :x="-labelW / 2" y="-9" :width="labelW" height="18" rx="9" fill="#0f172a" fill-opacity="0.78" />
      <text y="0.5" text-anchor="middle" dominant-baseline="central" :font-family="SVG_FONT" :font-size="LABEL_SIZE" font-weight="500" fill="#ffffff">{{ item.label }}</text>
    </g>
  </g>

  <!-- 文字 -->
  <text
    v-else-if="item.type === 'text'"
    :x="item.x" :y="item.y"
    text-anchor="middle" dominant-baseline="central"
    :font-family="SVG_FONT" :font-size="item.size" font-weight="700"
    :fill="item.color" :fill-opacity="item.text ? 1 : 0.5"
    :stroke="outlineFor(item.color)" stroke-opacity="0.7" :stroke-width="item.size / 6" stroke-linejoin="round" paint-order="stroke"
  >{{ item.text || '文字' }}</text>

  <!-- 範圍圈 -->
  <circle
    v-else-if="item.type === 'area'"
    :cx="item.x" :cy="item.y" :r="item.r"
    :fill="item.color" fill-opacity="0.16" :stroke="item.color" stroke-width="2.5" stroke-dasharray="9 6"
  />

  <!-- 箭頭／直線：底下墊一層深色外框，任何背景都看得清楚 -->
  <g v-else-if="item.type === 'arrow'" stroke-linecap="round" stroke-linejoin="round">
    <path :d="arrow.line" fill="none" :stroke="outlineFor(item.color)" stroke-opacity="0.45" :stroke-width="item.width + 3" :stroke-dasharray="dash(item.width + 3)" />
    <path v-if="arrow.heads" :d="arrow.heads" :fill="outlineFor(item.color)" fill-opacity="0.45" :stroke="outlineFor(item.color)" stroke-opacity="0.45" stroke-width="3" />
    <path :d="arrow.line" fill="none" :stroke="item.color" :stroke-width="item.width" :stroke-dasharray="dash(item.width)" />
    <path v-if="arrow.heads" :d="arrow.heads" :fill="item.color" :stroke="item.color" stroke-width="1" />
  </g>

  <!-- 自由畫線 -->
  <g v-else-if="item.type === 'stroke'" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path :d="path" :stroke="outlineFor(item.color)" stroke-opacity="0.45" :stroke-width="item.width + 3" />
    <path :d="path" :stroke="item.color" :stroke-width="item.width" />
  </g>
</template>

<script setup>
// 沙盤上的單一物件（SVG），畫面與導出圖片共用同一份外觀
import { computed } from 'vue'
import {
  SIDES, SVG_FONT, BASE_R, SQUAD_R, ICON_R, LABEL_SIZE,
  TOWER_ROOF, TOWER_BAND, TOWER_BODY, FLAG_SHIELD, FLAG_EMBLEM,
  textWidth, strokePath, arrowGeometry
} from './sandboxModel'

const props = defineProps({ item: { type: Object, required: true } })

const sideColor = computed(() => SIDES[props.item.side] || SIDES.blue)
const towerFill = computed(() => (props.item.destroyed ? '#8a8f99' : sideColor.value.tower))
const labelW = computed(() => textWidth(props.item.label, LABEL_SIZE) + 12)
const path = computed(() => (props.item.type === 'stroke' ? strokePath(props.item.points) : ''))
const arrow = computed(() => (props.item.type === 'arrow' ? arrowGeometry(props.item) : { line: '', heads: '' }))

// 淺色線條用深色外框，深色線條用淺色外框
const luminance = (hex) => {
  const n = parseInt(String(hex).slice(1), 16)
  return ((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114
}
const outlineFor = (hex) => (luminance(hex) > 110 ? '#0f172a' : '#ffffff')
const glyphColor = computed(() => (props.item.type === 'icon' && luminance(props.item.color) > 170 ? '#0f172a' : '#ffffff'))
const dash = (w) => (props.item.style === 'dashed' ? `${w * 2.2} ${w * 1.8}` : null)
</script>
