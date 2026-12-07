<template>
  <div class="pie-wrap">
    <svg :viewBox="`0 0 ${SIZE} ${SIZE}`" class="pie-svg" role="img" aria-label="时间占比饼图">
      <g v-for="seg in segments" :key="seg.key">
        <path :d="seg.d" :style="{ fill: seg.color }" class="slice">
          <title>{{ seg.title }}</title>
        </path>
      </g>
      <template v-if="!segments.length">
        <circle :cx="SIZE / 2" :cy="SIZE / 2" :r="R" class="empty-ring" />
        <text :x="SIZE / 2" :y="SIZE / 2 + 4" class="axis-label" text-anchor="middle">暂无数据</text>
      </template>
      <template v-else>
        <text :x="SIZE / 2" :y="SIZE / 2 - 2" class="center-num" text-anchor="middle">{{ fmtMinutes(totalMin) }}</text>
        <text :x="SIZE / 2" :y="SIZE / 2 + 14" class="axis-label" text-anchor="middle">共 {{ days }} 天</text>
      </template>
    </svg>

    <ul class="share-list">
      <li v-for="s in share" :key="s.item.id" class="share-row">
        <i class="dot" :style="{ background: s.item.color }" />
        <span class="share-name">{{ s.item.icon }} {{ s.item.name }}</span>
        <span class="share-min muted">{{ fmtMinutes(s.minutes) }}</span>
        <span class="share-pct">{{ s.pct }}%</span>
      </li>
      <li v-if="!share.length" class="muted empty">这段时间还没有记录</li>
    </ul>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { fmtMinutes } from '../../timeMeta.js'

const props = defineProps({
  // timeRangeShare 的结果：[{ item, minutes, pct }]
  share: { type: Array, default: () => [] },
  days: { type: Number, default: 7 },
})

const SIZE = 200
const R = 78
const CX = SIZE / 2
const CY = SIZE / 2

const totalMin = computed(() => (props.share || []).reduce((a, s) => a + (s.minutes || 0), 0))

// 用扇形拼成饼：按占比累加角度，画 path（含内圈形成甜甜圈效果更清晰）
const segments = computed(() => {
  const list = (props.share || []).filter((s) => s.minutes > 0)
  if (!list.length) return []
  const total = list.reduce((a, s) => a + s.minutes, 0)
  let angle = -Math.PI / 2
  const out = []
  list.forEach((s, i) => {
    const sweep = (s.minutes / total) * Math.PI * 2
    const a0 = angle
    const a1 = angle + sweep
    angle = a1
    const large = sweep > Math.PI ? 1 : 0
    const x0 = CX + R * Math.cos(a0)
    const y0 = CY + R * Math.sin(a0)
    const x1 = CX + R * Math.cos(a1)
    const y1 = CY + R * Math.sin(a1)
    // 单一段占满时画整圆
    const d =
      sweep >= Math.PI * 2 - 0.0001
        ? `M ${CX} ${CY - R} A ${R} ${R} 0 1 1 ${CX - 0.01} ${CY - R} Z`
        : `M ${CX} ${CY} L ${x0} ${y0} A ${R} ${R} 0 ${large} 1 ${x1} ${y1} Z`
    out.push({
      key: `${s.item.id}-${i}`,
      d,
      color: s.item.color,
      title: `${s.item.name}：${fmtMinutes(s.minutes)}（${s.pct}%）`,
    })
  })
  return out
})
</script>

<style scoped>
.pie-wrap {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

.pie-svg {
  width: min(72vw, 240px);
  height: auto;
}

.slice {
  opacity: 0.92;
}

.empty-ring {
  fill: none;
  stroke: var(--line);
  stroke-width: 18;
}

.axis-label {
  font-size: 11px;
  fill: var(--text-dim);
}

.center-num {
  font-size: 14px;
  font-weight: 800;
  fill: var(--text);
}

.share-list {
  list-style: none;
  margin: 0;
  padding: 0;
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.share-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  padding: 4px 2px;
  border-bottom: 1px dashed var(--line);
}

.share-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.share-pct {
  font-weight: 800;
  color: var(--accent-deep);
  flex: none;
}

.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex: none;
}

.empty {
  font-size: 12px;
  padding: 4px 2px;
}
</style>
