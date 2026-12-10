<template>
  <div class="month-grid">
    <div class="mg-head">
      <button type="button" class="nav-btn" aria-label="上个月" @click="$emit('shift', -1)">
        <Icon name="chevronLeft" :size="15" />
      </button>
      <strong class="mg-title">{{ matrix.year }} 年 {{ matrix.month + 1 }} 月</strong>
      <button type="button" class="nav-btn" aria-label="下个月" @click="$emit('shift', 1)">
        <Icon name="chevronRight" :size="15" />
      </button>
    </div>

    <div class="mg-week">
      <span v-for="w in ['一', '二', '三', '四', '五', '六', '日']" :key="w" class="mg-wd">{{ w }}</span>
    </div>

    <div class="mg-cells">
      <span v-for="i in matrix.firstWeekday" :key="'pad' + i" class="mg-cell pad" />
      <button
        v-for="c in matrix.cells"
        :key="c.day"
        type="button"
        class="mg-cell"
        :class="{ future: c.future, today: c.day === todayTs, sel: props.selectedDay === c.day }"
        :disabled="c.future"
        :title="c.future ? '未来日期不能补记' : '点一下补记这一天的时间'"
        @click="$emit('day-click', c.day)"
      >
        <span
          class="mg-bg non"
          :title="`非娱乐 ${c.nonEntPct == null ? '无要求' : c.nonEntPct + '%'}`"
          :style="{ '--fill': (c.nonEntPct == null ? 0 : c.nonEntPct) + '%' }"
        />
        <span
          class="mg-bg ent"
          :title="`娱乐 ${c.entPct == null ? '无要求' : c.entPct + '%'}`"
          :style="{ '--fill': (c.entPct == null ? 0 : c.entPct) + '%' }"
        />
        <span class="mg-date">{{ c.date }}</span>
        <span v-if="c.status" class="mg-emoji" :title="c.status.name">{{ c.status.emoji }}</span>
        <span class="mg-pct" :class="{ empty: c.pct == null }">{{ c.pct == null ? '—' : c.pct + '%' }}</span>
      </button>
    </div>

    <div class="mg-legend">
      <span class="lg-item"><i class="lg-swatch non" /> 上半：非娱乐</span>
      <span class="lg-item"><i class="lg-swatch ent" /> 下半：娱乐</span>
      <span class="lg-item"><i class="lg-swatch dim" /> 深色＝已完成</span>
    </div>

    <div class="mg-total">
      <span class="mg-total-label">本月总完成度</span>
      <span class="mg-total-num">{{ matrix.totals.pct == null ? '—' : matrix.totals.pct + '%' }}</span>
      <span class="muted mini">
        非娱乐 {{ matrix.totals.nonEntPct == null ? '—' : matrix.totals.nonEntPct + '%' }}
        · 娱乐 {{ matrix.totals.entPct == null ? '—' : matrix.totals.entPct + '%' }}
        · 截至今天
      </span>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import Icon from '../ui/Icon.vue'
import { startOfDayTs } from '../../utils/date.js'

const props = defineProps({
  // timeMonthMatrix 的结果
  matrix: { type: Object, required: true },
  // 当前查看/记录的日期（高亮）
  selectedDay: { type: Number, default: null },
})

defineEmits(['shift', 'day-click'])

const todayTs = computed(() => startOfDayTs(Date.now()))
</script>

<style scoped>
.month-grid {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.mg-head {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
}

.mg-title {
  font-size: 13.5px;
  font-weight: 800;
}

.nav-btn {
  width: 26px;
  height: 26px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--line) 45%, transparent);
  color: var(--text-dim);
  display: grid;
  place-items: center;
}

.mg-week,
.mg-cells {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 3px;
}

.mg-wd {
  text-align: center;
  font-size: 10.5px;
  color: var(--text-dim);
  font-weight: 700;
}

.mg-cell {
  position: relative;
  cursor: pointer;
  font: inherit;
  color: inherit;
  overflow: hidden;
  min-height: 50px;
  border-radius: 8px;
  border: 1px solid var(--line);
  background: var(--card);
  padding: 3px 4px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 2px;
  min-width: 0;
}

.mg-cell.pad {
  border: none;
  background: transparent;
}

.mg-cell.future {
  opacity: 0.45;
  cursor: not-allowed;
}

.mg-cell:not(.future):active {
  transform: scale(0.97);
}

.mg-cell.sel {
  border-color: var(--accent-deep);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 45%, transparent);
}

.mg-cell.today {
  border-color: var(--accent);
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--accent) 35%, transparent) inset;
}

.mg-date {
  position: relative;
  z-index: 1;
  font-size: 10.5px;
  font-weight: 800;
  color: var(--text);
  text-shadow: 0 1px 2px color-mix(in srgb, var(--card) 80%, transparent);
}

/* 颜色铺满整格：上半非娱乐、下半娱乐（一条线分隔），文字浮在上面 */
.mg-bg {
  position: absolute;
  left: 0;
  right: 0;
  height: 50%;
  /* 深色 = 已完成，浅色 = 未完成（与饼图同一套深浅逻辑） */
  background: linear-gradient(
    to right,
    var(--c-deep) 0,
    var(--c-deep) var(--fill),
    var(--c-light) var(--fill),
    var(--c-light) 100%
  );
}

.mg-bg.non {
  top: 0;
  --c-deep: #4c6ef5; /* 靛蓝 */
  --c-light: color-mix(in srgb, #4c6ef5 16%, var(--card));
}

.mg-bg.ent {
  bottom: 0;
  --c-deep: #f59f00; /* 琥珀橙 */
  --c-light: color-mix(in srgb, #f59f00 16%, var(--card));
  border-top: 1px solid color-mix(in srgb, var(--card) 55%, var(--line));
}

.mg-emoji {
  position: absolute;
  top: 1px;
  right: 2px;
  z-index: 2;
  font-size: 12px;
  line-height: 1;
  filter: drop-shadow(0 1px 1px color-mix(in srgb, var(--card) 70%, transparent));
}

.mg-pct {
  position: relative;
  z-index: 1;
  align-self: flex-end;
  font-size: 10.5px;
  font-weight: 800;
  color: var(--text);
  text-align: right;
  background: color-mix(in srgb, var(--card) 78%, transparent);
  border-radius: 5px;
  padding: 0 3px;
}

.mg-pct.empty {
  color: var(--text-dim);
  font-weight: 600;
}

.mg-legend {
  display: flex;
  gap: 10px;
  justify-content: center;
  font-size: 11px;
  color: var(--text-dim);
}

.lg-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.lg-swatch {
  width: 12px;
  height: 6px;
  border-radius: 2px;
  display: inline-block;
}

.lg-swatch.dim {
  background: linear-gradient(to right, var(--text-dim) 0 50%, var(--line) 50% 100%);
}

.lg-swatch.non {
  background: #4c6ef5;
}

.lg-swatch.ent {
  background: #f59f00;
}

.mg-total {
  display: flex;
  align-items: baseline;
  gap: 6px;
  flex-wrap: wrap;
  padding-top: 6px;
  border-top: 1px dashed var(--line);
}

.mg-total-label {
  font-size: 12px;
  font-weight: 700;
  color: var(--text-dim);
}

.mg-total-num {
  font-size: 16px;
  font-weight: 800;
  color: var(--accent-deep);
}
</style>
