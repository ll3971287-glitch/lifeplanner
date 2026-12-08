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
      <div
        v-for="c in matrix.cells"
        :key="c.day"
        class="mg-cell"
        :class="{ future: c.future, today: c.day === todayTs }"
      >
        <span class="mg-date">{{ c.date }}</span>
        <span class="mg-halves">
          <span
            class="mg-fill non"
            :title="`非娱乐 ${c.nonEntPct == null ? '无要求' : c.nonEntPct + '%'}`"
            :style="{ '--fill': (c.nonEntPct == null ? 0 : c.nonEntPct) + '%' }"
          />
          <span
            class="mg-fill ent"
            :title="`娱乐 ${c.entPct == null ? '无要求' : c.entPct + '%'}`"
            :style="{ '--fill': (c.entPct == null ? 0 : c.entPct) + '%' }"
          />
        </span>
        <span class="mg-pct" :class="{ empty: c.pct == null }">{{ c.pct == null ? '—' : c.pct + '%' }}</span>
      </div>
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
})

defineEmits(['shift'])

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
  min-height: 50px;
  border-radius: 8px;
  border: 1px solid var(--line);
  background: var(--card);
  padding: 3px 4px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.mg-cell.pad {
  border: none;
  background: transparent;
}

.mg-cell.future {
  opacity: 0.45;
}

.mg-cell.today {
  border-color: var(--accent);
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--accent) 35%, transparent) inset;
}

.mg-date {
  font-size: 10.5px;
  font-weight: 800;
  color: var(--text-dim);
}

/* 一个格子由一条线分成上下两半：上半非娱乐、下半娱乐 */
.mg-halves {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  border-radius: 4px;
  overflow: hidden;
}

.mg-fill {
  flex: 1;
  min-height: 0;
  /* 深色 = 已完成，浅色 = 未完成（与饼图同一套深浅逻辑） */
  background: linear-gradient(
    to right,
    var(--c-deep) 0,
    var(--c-deep) var(--fill),
    var(--c-light) var(--fill),
    var(--c-light) 100%
  );
}

/* 上下两半之间的分割线 */
.mg-fill.ent {
  border-top: 1px solid color-mix(in srgb, var(--card) 70%, transparent);
}

/* 非娱乐：跟随主题主色 */
.mg-fill.non {
  --c-deep: var(--primary-deep);
  --c-light: color-mix(in srgb, var(--primary-deep) 22%, var(--card));
}

/* 娱乐：跟随主题警示色 */
.mg-fill.ent {
  --c-deep: var(--warn);
  --c-light: color-mix(in srgb, var(--warn) 20%, var(--card));
}

.mg-pct {
  margin-top: auto;
  font-size: 10.5px;
  font-weight: 800;
  color: var(--accent-deep);
  text-align: right;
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
  background: var(--primary-deep);
}

.lg-swatch.ent {
  background: var(--warn);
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
