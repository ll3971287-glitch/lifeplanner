<template>
  <div class="bar-chart">
    <svg :viewBox="`0 0 ${W} ${H}`" class="chart-svg" role="img" aria-label="时间条状图">
      <g v-for="g in gridLines" :key="'g' + g.value">
        <line :x1="PAD_L" :y1="g.y" :x2="W - PAD_R" :y2="g.y" class="grid-line" />
        <text :x="PAD_L - 6" :y="g.y + 3" class="axis-label" text-anchor="end">{{ g.label }}</text>
      </g>

      <rect
        v-for="b in bars"
        :key="b.key"
        :x="b.x"
        :y="b.y"
        :width="barW"
        :height="b.h"
        rx="3"
        class="bar"
        :style="{ fill: b.color }"
      >
        <title>{{ b.title }}</title>
      </rect>

      <text v-for="l in labels" :key="l.key" :x="l.cx" :y="H - 6" class="axis-label" text-anchor="middle">
        {{ l.label }}
      </text>

      <text v-if="!hasAny" :x="W / 2" :y="H / 2" class="axis-label" text-anchor="middle">这段时间还没有记录</text>
    </svg>

    <div class="legend">
      <button
        v-for="it in items"
        :key="it.id"
        type="button"
        class="legend-item"
        :class="{ off: hidden.has(it.id) }"
        @click="toggle(it.id)"
      >
        <i class="dot" :style="{ background: it.color }" />
        {{ it.icon }} {{ it.name }}
      </button>
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { fmtMinutes } from '../../timeMeta.js'
import { fmtDate } from '../../utils/date.js'

const props = defineProps({
  // timeRangeSeries 的结果：[{ day, totalMin, byItem }]
  series: { type: Array, required: true },
  // 事项列表（颜色 / 图标 / 名称）
  items: { type: Array, default: () => [] },
})

const W = 700
const H = 220
const PAD_L = 46
const PAD_R = 10
const PAD_T = 12
const PAD_B = 24
const BAR_MAX = 26

const hidden = ref(new Set())

function toggle(id) {
  const next = new Set(hidden.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  hidden.value = next
}

const top = computed(() => {
  let m = 0
  for (const d of props.series || []) {
    let sum = 0
    for (const [id, v] of Object.entries(d.byItem || {})) {
      if (hidden.value.has(id)) continue
      sum += Number(v) || 0
    }
    m = Math.max(m, sum)
  }
  return Math.max(60, m)
})

const gridLines = computed(() => {
  const t = top.value
  const step = t <= 120 ? 30 : t <= 240 ? 60 : t <= 600 ? 120 : 240
  const out = []
  for (let v = 0; v <= t; v += step) {
    out.push({ value: v, y: PAD_T + (H - PAD_T - PAD_B) * (1 - v / t), label: v >= 60 ? `${Math.round(v / 60)}h` : `${v}m` })
  }
  return out
})

const slotW = computed(() => {
  const n = (props.series || []).length || 1
  return (W - PAD_L - PAD_R) / n
})

const barW = computed(() => Math.max(10, Math.min(BAR_MAX, slotW.value * 0.6)))

const bars = computed(() => {
  const out = []
  const itemById = new Map((props.items || []).map((i) => [i.id, i]))
  const plotH = H - PAD_T - PAD_B
  ;(props.series || []).forEach((d, idx) => {
    const cx = PAD_L + slotW.value * idx + slotW.value / 2
    let acc = 0
    const entries = Object.entries(d.byItem || {})
      .filter(([id, v]) => Number(v) > 0 && !hidden.value.has(id))
      .sort((a, b) => (itemById.get(a[0])?.order || 0) - (itemById.get(b[0])?.order || 0))
    for (const [id, v] of entries) {
      const h = (Number(v) / top.value) * plotH
      const it = itemById.get(id)
      out.push({
        key: `${idx}-${id}`,
        x: cx - barW.value / 2,
        y: PAD_T + plotH - acc - h,
        h,
        color: it ? it.color : '#94a3b8',
        title: `${fmtDate(d.day)} · ${it ? it.name : '已删除事项'}：${fmtMinutes(v)}`,
      })
      acc += h
    }
  })
  return out
})

const labels = computed(() =>
  (props.series || []).map((d, idx) => {
    const date = new Date(d.day)
    return {
      key: `lbl-${idx}`,
      cx: PAD_L + slotW.value * idx + slotW.value / 2,
      label: (props.series || []).length > 10 ? `${date.getDate()}` : `${date.getMonth() + 1}/${date.getDate()}`,
    }
  })
)

const hasAny = computed(() => bars.value.length > 0)
</script>

<style scoped>
.bar-chart {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.chart-svg {
  width: 100%;
  height: auto;
  min-height: 180px;
}

.grid-line {
  stroke: var(--line);
  stroke-width: 1;
}

.axis-label {
  font-size: 10px;
  fill: var(--text-dim);
}

.legend {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.legend-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  font-weight: 600;
  padding: 3px 9px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--panel);
  color: var(--text-dim);
}

.legend-item.off {
  opacity: 0.45;
  text-decoration: line-through;
}

.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex: none;
}
</style>
