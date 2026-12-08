<template>
  <div class="pie-wrap">
    <svg :viewBox="`0 0 ${SIZE} ${SIZE}`" class="pie-svg" role="img" aria-label="时间目标饼图">
      <template v-if="segments.length">
        <!-- 底：目标板块（淡色） -->
        <path
          v-for="s in segments"
          :key="'base-' + s.key"
          :d="s.d"
          class="slice-base"
          :style="{ fill: s.color }"
        >
          <title>{{ s.title }}</title>
        </path>
        <!-- 上：已完成部分（实色，按完成比例覆盖） -->
        <path
          v-for="s in segments"
          :key="'fill-' + s.key"
          v-show="s.fillD"
          :d="s.fillD"
          class="slice-fill"
          :style="{ fill: s.color }"
        >
          <title>{{ s.title }}</title>
        </path>
      </template>

      <template v-else>
        <circle :cx="SIZE / 2" :cy="SIZE / 2" :r="R" class="empty-ring" />
        <text :x="SIZE / 2" :y="SIZE / 2 + 4" class="axis-label" text-anchor="middle">暂无数据</text>
      </template>

      <text v-if="segments.length" :x="SIZE / 2" :y="SIZE - 6" class="axis-label" text-anchor="middle">
        共 {{ days }} 天 · 最低 {{ fmtMinutes(totalTarget) }} · 已做 {{ fmtMinutes(totalActual) }}
      </text>
    </svg>

    <ul class="share-list">
      <li v-for="s in plan" :key="s.item.id" class="share-row" :style="{ borderLeftColor: s.item.color }">
        <i class="dot" :style="{ background: s.item.color }" />
        <span class="share-name">
          {{ s.item.icon }} {{ s.item.name }}
          <span class="share-target muted">
            {{ s.targetMin ? `最低 ${fmtMinutes(s.targetMin)}` : '无最低要求' }}
          </span>
        </span>
        <span class="share-min muted">{{ fmtMinutes(s.actualMin) }}</span>
        <span class="share-pct" :class="{ full: s.ratio >= 1, over: pctOf(s) > 100 && s.item.entertainment }">
          {{ pctOf(s) }}%
        </span>
        <span v-if="pctOf(s) > 100" class="share-over" :class="{ over: s.item.entertainment }">
          {{ s.item.entertainment ? '已超' : '额外完成' }} {{ fmtMinutes(s.actualMin - s.targetMin) }}
        </span>
      </li>
      <li v-if="!plan.length" class="muted empty">这段时间还没有数据</li>
    </ul>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { fmtMinutes } from '../../timeMeta.js'

const props = defineProps({
  // timeRangePlan 的结果：[{ item, targetMin, actualMin, ratio }]
  plan: { type: Array, default: () => [] },
  days: { type: Number, default: 1 },
})

const SIZE = 200
const R = 80
const CX = SIZE / 2
const CY = SIZE / 2

// 完成度百分比（不封顶，超时可 >100%）
function pctOf(s) {
  if (!s.targetMin) return s.actualMin > 0 ? 100 : 0
  return Math.round((s.actualMin / s.targetMin) * 100)
}

const totalTarget = computed(() => (props.plan || []).reduce((a, s) => a + (s.targetMin || s.actualMin || 0), 0))
const totalActual = computed(() => (props.plan || []).reduce((a, s) => a + (s.actualMin || 0), 0))

function arcPath(from, sweep) {
  if (sweep <= 0) return ''
  const a0 = from
  const a1 = from + sweep
  const large = sweep > Math.PI ? 1 : 0
  // 整圆：用两段弧拼，避免 A 起点终点重合画不出来
  if (sweep >= Math.PI * 2 - 0.0001) {
    return `M ${CX} ${CY - R} A ${R} ${R} 0 1 1 ${CX - 0.01} ${CY - R} Z`
  }
  const x0 = CX + R * Math.cos(a0)
  const y0 = CY + R * Math.sin(a0)
  const x1 = CX + R * Math.cos(a1)
  const y1 = CY + R * Math.sin(a1)
  return `M ${CX} ${CY} L ${x0} ${y0} A ${R} ${R} 0 ${large} 1 ${x1} ${y1} Z`
}

// 每块角度 = 目标时长（无目标时按实际）占比；块内实色 = 目标 × 完成比例
const segments = computed(() => {
  const list = (props.plan || []).filter((s) => (s.targetMin || s.actualMin) > 0)
  if (!list.length) return []
  const total = list.reduce((a, s) => a + (s.targetMin || s.actualMin), 0)
  let angle = -Math.PI / 2
  const out = []
  list.forEach((s, i) => {
    const weight = s.targetMin || s.actualMin
    const sweep = (weight / total) * Math.PI * 2
    const fillSweep = sweep * (s.ratio || 0)
    out.push({
      key: `${s.item.id}-${i}`,
      d: arcPath(angle, sweep),
      fillD: fillSweep > 0.0005 ? arcPath(angle, fillSweep) : '',
      color: s.item.color,
      title: `${s.item.name}：最低 ${fmtMinutes(s.targetMin || 0)}，已完成 ${fmtMinutes(s.actualMin)}（${Math.round((s.ratio || 0) * 100)}%）`,
    })
    angle += sweep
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

/* 目标板块：淡色底 */
.slice-base {
  opacity: 0.22;
}

/* 已完成部分：实色 */
.slice-fill {
  opacity: 0.95;
}

.empty-ring {
  fill: none;
  stroke: var(--line);
  stroke-width: 18;
}

.axis-label {
  font-size: 10px;
  fill: var(--text-dim);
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
  padding: 4px 6px;
  border-left: 3px solid var(--line);
  border-bottom: 1px dashed var(--line);
}

.share-name {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: baseline;
  gap: 6px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.share-target {
  font-size: 11px;
  flex: none;
}

.share-pct {
  font-weight: 800;
  color: var(--warn);
  flex: none;
}

.share-pct.full {
  color: var(--success);
}

.share-pct.over {
  color: #fff;
  background: var(--danger);
  padding: 0 6px;
  border-radius: 999px;
}

.share-over {
  font-size: 11px;
  font-weight: 700;
  color: var(--success);
  flex: none;
}

.share-over.over {
  color: var(--danger);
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
