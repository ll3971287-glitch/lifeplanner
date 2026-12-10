<template>
  <div class="time-view">
    <!-- 今日总览 -->
    <section class="card ov-card">
      <div class="row-between ov-head">
        <div class="row gap8">
          <span class="ov-icon"><Icon name="timer" :size="18" /></span>
          <div class="ov-num-box">
            <span class="ov-num">{{ fmtMinutes(today.totalMin) }}</span>
            <span class="muted mini">{{ selDayText }}累计</span>
          </div>
        </div>
        <div class="row gap6">
          <button v-if="!isTodaySel" type="button" class="btn btn-outline btn-sm" @click="selectedDay = startOfDayTs(Date.now())">
            回到今天
          </button>
          <button type="button" class="btn btn-primary btn-sm" @click="openLog('', selectedDay)">
            <Icon name="plus" :size="14" /> 记录时间
          </button>
        </div>
      </div>
      <p class="muted mini ov-sub">
        {{ items.length }} 个事项 · 今日达标 {{ okCount }} 项
        <template v-if="needsCount"> · 未达标 {{ needsCount }} 项</template>
      </p>
    </section>

    <!-- 图表 -->
    <section class="card chart-card">
      <div class="row-between gap8 wrap">
        <span class="chart-title"><Icon name="timer" :size="14" /> 时间分配</span>
        <span v-if="selectedStatus" class="ds-badge" :title="`${selDayText}：${selectedStatus.name}`">
          {{ selectedStatus.emoji }} {{ selectedStatus.name }}
        </span>
      </div>
      <div class="row-end">
        <SegControl :model-value="days" :options="dayOptions" @update:model-value="days = $event" />
      </div>
      <TimePieChart :plan="plan" :days="days" />
    </section>

    <!-- 月历图：每天完成度（娱乐/非娱乐）+ 本月总完成度 -->
    <section class="card chart-card">
      <div class="row-between gap8 wrap">
        <span class="chart-title"><Icon name="calendar" :size="14" /> 月历图</span>
        <span class="muted mini">深色 = 非娱乐，橙色 = 娱乐</span>
      </div>
      <TimeMonthGrid :matrix="monthMatrix" :selected-day="selectedDay" @shift="shiftMonth" @day-click="pickDay" />

      <!-- 天状态：点击给选中的这一天打状态，再点一次取消 -->
      <div class="ds-bar">
        <span class="ds-bar-label">{{ selDayText }}状态</span>
        <div class="ds-chips">
          <button
            v-for="st in dayStatuses"
            :key="st.id"
            type="button"
            class="ds-chip"
            :class="{ on: selectedStatus && selectedStatus.id === st.id }"
            @click="toggleStatus(st)"
          >
            <span class="ds-chip-emoji">{{ st.emoji }}</span>
            <span class="ds-chip-name">{{ st.name }}</span>
          </button>
          <span v-if="!dayStatuses.length" class="muted mini">还没有状态，点右侧「设置」添加</span>
        </div>
        <button type="button" class="btn btn-outline btn-sm ds-set" @click="statusOpen = true">设置</button>
      </div>
    </section>

    <!-- 事项列表 -->
    <section class="card list-card">
      <div class="row-between list-head">
        <h3 class="sec-title">时间事项（{{ items.length }}）<span class="muted mini">{{ selDayText }}</span></h3>
        <button type="button" class="btn btn-outline btn-sm" @click="openCreate">
          <Icon name="plus" :size="13" /> 新增事项
        </button>
      </div>

      <!-- 已归档（折叠，可恢复） -->
      <div v-if="archivedItems.length" class="arch-box">
        <button type="button" class="arch-head" @click="archOpen = !archOpen">
          <span>已归档（{{ archivedItems.length }}）</span>
          <Icon :name="archOpen ? 'chevronDown' : 'chevronRight'" :size="14" />
        </button>
        <div v-if="archOpen" class="arch-list">
          <div v-for="it in archivedItems" :key="it.id" class="arch-row">
            <span class="t-icon" :style="{ background: it.color + '22', color: it.color }">{{ it.icon }}</span>
            <span class="t-name">{{ it.name }}</span>
            <button type="button" class="btn btn-outline btn-sm" @click="restoreItem(it)">恢复</button>
          </div>
        </div>
      </div>

      <div v-if="items.length" class="item-list">
        <div v-for="it in items" :key="it.id" class="t-item" :style="itemStyle(it)">
          <div class="t-main" @click="openEdit(it)">
            <span class="t-icon" :style="{ background: it.color + '22', color: it.color }">{{ it.icon }}</span>
            <div class="t-info">
              <div class="row gap6 t-title-line">
                <span class="t-name">{{ it.name }}</span>
                <button
                  type="button"
                  class="t-ent"
                  :class="{ on: it.entertainment }"
                  :title="it.entertainment ? '取消娱乐标记' : '标记为娱乐事项（超时会警示）'"
                  @click.stop="toggleEnt(it)"
                >
                  娱乐
                </button>
                <span class="t-freq muted mini">{{ freqLabel(it.freq) }}</span>
              </div>
              <div class="row gap6 t-meta">
                <span class="t-min" :class="stat(it).state">{{ fmtMinutes(stat(it).min) }}</span>
                <span v-if="stat(it).state === 'low'" class="t-gap warn">还差 {{ fmtMinutes(stat(it).gapLow) }}</span>
                <span v-else-if="stat(it).state === 'rest'" class="t-gap muted">{{ restText(it) }}</span>
                <span v-else class="t-gap ok">达标</span>
                <span v-if="stat(it).extra" class="t-gap" :class="it.entertainment ? 'warn-warn' : 'extra'">
                  {{ it.entertainment ? '已超' : '额外完成' }} {{ fmtMinutes(stat(it).extra) }}
                </span>
                <span v-if="it.minMin" class="muted mini">最低 {{ it.minMin }} 分钟</span>
              </div>
            </div>
          </div>
          <div class="t-acts">
            <button type="button" class="q-btn" title="按右侧分钟数减少" @click="quick(it, -Math.abs(stepMin))">−</button>
            <input
              v-model.number="stepMin"
              class="step-input"
              type="number"
              min="1"
              step="5"
              title="自定义增减的分钟数"
              @change="clampStep"
            />
            <button type="button" class="q-btn" title="按左侧分钟数增加" @click="quick(it, Math.abs(stepMin))">＋</button>
          </div>
        </div>
      </div>
      <EmptyState v-else icon="timer" text="还没有时间事项" hint="先加入健身、学习、弹钢琴等事项，再开始记录时间">
        <button type="button" class="btn btn-primary" style="margin-top: 14px" @click="openCreate">
          <Icon name="plus" :size="15" /> 新增第一个事项
        </button>
      </EmptyState>
    </section>

    <TimeItemFormModal :open="itemFormOpen" :item="editingItem" @close="closeItemForm" />
    <TimeLogModal :open="logOpen" :default-item-id="logItemId" :default-date="logDate" @close="logOpen = false" />
    <DayStatusModal :open="statusOpen" @close="statusOpen = false" />
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import Icon from '../components/ui/Icon.vue'
import SegControl from '../components/ui/SegControl.vue'
import EmptyState from '../components/ui/EmptyState.vue'
import TimePieChart from '../components/time/TimePieChart.vue'
import TimeMonthGrid from '../components/time/TimeMonthGrid.vue'
import TimeItemFormModal from '../components/time/TimeItemFormModal.vue'
import TimeLogModal from '../components/time/TimeLogModal.vue'
import DayStatusModal from '../components/time/DayStatusModal.vue'
import { store } from '../store.js'
import { timeDayTotals, timeRangePlan, timeItemStats, timeMonthMatrix, dayStatusMap } from '../selectors.js'
import { freqLabel, fmtMinutes } from '../timeMeta.js'
import { fmtDate, startOfDayTs } from '../utils/date.js'
import { showToast } from '../ui.js'

// 进入即定位到「1 天」
const days = ref(1)
// 当前查看/记录的日期（点月历可切换，默认今天）
const selectedDay = ref(startOfDayTs(Date.now()))
const isTodaySel = computed(() => selectedDay.value === startOfDayTs(Date.now()))
const selDayText = computed(() => (isTodaySel.value ? '今天' : fmtDate(selectedDay.value)))
const dayOptions = [
  { label: '1 天', value: 1 },
  { label: '7 天', value: 7 },
  { label: '14 天', value: 14 },
  { label: '30 天', value: 30 },
]

const allItems = computed(() => [...(store.state.timeItems || [])].sort((a, b) => (a.order || 0) - (b.order || 0)))
const items = computed(() => allItems.value.filter((it) => it.status !== 'archived'))
const archivedItems = computed(() => allItems.value.filter((it) => it.status === 'archived'))
const archOpen = ref(false)

function restoreItem(it) {
  store.updateTimeItem(it.id, { status: 'doing' })
  showToast(`已恢复「${it.name}」`)
}

// 「休息」原因：已搁置 / 未到开始时间 / 隔天不要求
function restText(it) {
  const st = stat(it)
  if (st.restReason === 'paused') return '已搁置'
  if (st.restReason === 'notStarted') return `${fmtDate(it.startedAt)} 开始`
  return '今天休息'
}
// 图表与总览都跟随「选中日期」
const today = computed(() => timeDayTotals(store.state, selectedDay.value))
const plan = computed(() => timeRangePlan(store.state, days.value, selectedDay.value))


// 天状态：可自定义的 emoji + 名字（≤2 字），每天可标一个
const statusOpen = ref(false)
const dayStatuses = computed(() => [...(store.state.dayStatuses || [])].sort((a, b) => (a.order || 0) - (b.order || 0)))
const statusMap = computed(() => dayStatusMap(store.state))
const selectedStatus = computed(() => statusMap.value[fmtDate(selectedDay.value)] || null)

function toggleStatus(st) {
  const day = fmtDate(selectedDay.value)
  if (selectedStatus.value && selectedStatus.value.id === st.id) {
    store.setDayStatus(day, null)
    showToast(`已清除 ${selDayText.value}的状态`)
    return
  }
  store.setDayStatus(day, st.id)
  showToast(`${selDayText.value}记为「${st.emoji} ${st.name}」`)
}

// 月历图（可切换到上/下个月）
const monthCursor = ref({ year: new Date().getFullYear(), month: new Date().getMonth() })
const monthMatrix = computed(() => timeMonthMatrix(store.state, monthCursor.value.year, monthCursor.value.month, Date.now()))
function shiftMonth(delta) {
  const d = new Date(monthCursor.value.year, monthCursor.value.month + delta, 1)
  monthCursor.value = { year: d.getFullYear(), month: d.getMonth() }
}

const statsList = computed(() => items.value.map((it) => timeItemStats(store.state, it, selectedDay.value)))
const okCount = computed(() => statsList.value.filter((s) => s.state === 'ok').length)
const needsCount = computed(() => statsList.value.filter((s) => s.state === 'low').length)


// 每个事项的区块用各自的颜色区分
function itemStyle(it) {
  return {
    background: `${it.color}14`,
    borderLeft: `3px solid ${it.color}`,
  }
}

function stat(it) {
  return timeItemStats(store.state, it, selectedDay.value)
}

// 自定义增减的分钟数（默认 15）
const stepMin = ref(15)
function clampStep() {
  stepMin.value = Math.max(1, Math.round(Number(stepMin.value) || 1))
}

// 一键切换「娱乐事项」标记（超时会警示）
function toggleEnt(it) {
  store.updateTimeItem(it.id, { entertainment: !it.entertainment })
  showToast(it.entertainment ? '已取消娱乐标记' : '已标记为娱乐事项')
}

function quick(it, delta) {
  clampStep()
  if (delta < 0) {
    const cur = stat(it).min
    const use = Math.min(cur, -delta)
    if (!use) {
      showToast('今天还没有记录，无法减少', 'err')
      return
    }
    store.addTimeLog({ itemId: it.id, minutes: -use, at: selectedDay.value + 12 * 3600000, source: 'manual' })
    showToast(`已减少 ${use} 分钟（${selDayText.value}）`)
    return
  }
  store.addTimeLog({ itemId: it.id, minutes: delta, at: selectedDay.value + 12 * 3600000, source: 'manual' })
  showToast(`已记录 ${delta} 分钟到「${it.name}」（${selDayText.value}）`)
}

const itemFormOpen = ref(false)
const editingItem = ref(null)
function openCreate() {
  editingItem.value = null
  itemFormOpen.value = true
}
function openEdit(it) {
  editingItem.value = it
  itemFormOpen.value = true
}
function closeItemForm() {
  itemFormOpen.value = false
  editingItem.value = null
}

const logOpen = ref(false)
const logItemId = ref('')
const logDate = ref(null)

function openLog(itemId = '', dateTs = null) {
  logItemId.value = itemId || ''
  logDate.value = dateTs
  logOpen.value = true
}

// 点月历图里的某一天 → 下面的增减与显示都切到那一天
function pickDay(dayTs) {
  const day = startOfDayTs(dayTs)
  if (day > startOfDayTs(Date.now())) return
  selectedDay.value = day
  showToast(`已切换到 ${fmtDate(selectedDay.value)}，下面的增减会记到这一天`)
}
</script>

<style scoped>
.time-view {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.ov-card {
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.ov-icon {
  width: 38px;
  height: 38px;
  border-radius: 12px;
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, var(--primary-deep), var(--accent));
  color: #fff;
  flex: none;
}

.ov-num-box {
  display: flex;
  flex-direction: column;
  line-height: 1.2;
}

.ov-num {
  font-size: 22px;
  font-weight: 800;
  color: var(--accent-deep);
}

.ov-sub {
  margin: 0;
}

.ds-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--accent) 14%, transparent);
  color: var(--accent-deep);
  font-size: 12px;
  font-weight: 800;
}

.ds-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding-top: 8px;
  border-top: 1px dashed var(--line);
}

.ds-bar-label {
  font-size: 12px;
  font-weight: 700;
  color: var(--text-dim);
  flex: none;
}

.ds-chips {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  flex: 1;
  min-width: 0;
}

.ds-chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 3px 8px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--card);
  font-size: 12px;
  font-weight: 700;
  color: var(--text-dim);
}

.ds-chip.on {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 16%, transparent);
  color: var(--accent-deep);
}

.ds-chip-emoji {
  font-size: 14px;
  line-height: 1;
}

.ds-set {
  flex: none;
}

.chart-title {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 13.5px;
  font-weight: 800;
}

.chart-card {
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.list-card {
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.list-head {
  align-items: center;
}

.sec-title {
  margin: 0;
  font-size: 15px;
}

.arch-box {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 6px;
}

.arch-head {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--text-dim);
  padding: 4px 2px;
}

.arch-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.arch-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border-radius: 10px;
  background: color-mix(in srgb, var(--line) 22%, transparent);
  opacity: 0.85;
}

.item-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.t-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px;
  border-radius: 12px;
  border-left: 3px solid var(--line);
  background: color-mix(in srgb, var(--line) 26%, transparent);
}

.t-main {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  cursor: pointer;
}

.t-icon {
  width: 36px;
  height: 36px;
  border-radius: 11px;
  display: grid;
  place-items: center;
  font-size: 18px;
  flex: none;
}

.t-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.t-name {
  font-size: 14.5px;
  font-weight: 700;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.t-freq {
  flex: none;
}

.t-meta {
  gap: 6px;
  flex-wrap: wrap;
}

.t-min {
  font-size: 13px;
  font-weight: 800;
  color: var(--text);
}

.t-min.low {
  color: var(--warn);
}

.t-min.rest {
  color: var(--text-dim);
}

.t-gap {
  font-size: 11px;
  font-weight: 700;
  padding: 0 6px;
  border-radius: 999px;
}

.t-gap.warn {
  color: var(--warn);
  background: color-mix(in srgb, var(--warn) 14%, transparent);
}

.t-gap.extra {
  color: var(--success);
  background: color-mix(in srgb, var(--success) 12%, transparent);
}

.t-gap.warn-warn {
  color: #fff;
  background: var(--danger);
}

.t-ent {
  font-size: 10px;
  font-weight: 800;
  padding: 1px 7px;
  border-radius: 999px;
  border: 1px dashed var(--line);
  background: transparent;
  color: var(--text-dim);
  flex: none;
}

.t-ent.on {
  border: 1px solid color-mix(in srgb, var(--warn) 45%, transparent);
  background: color-mix(in srgb, var(--warn) 16%, transparent);
  color: var(--warn);
}

.t-gap.ok {
  color: var(--success);
  background: color-mix(in srgb, var(--success) 12%, transparent);
}

.t-gap.muted {
  color: var(--text-dim);
  background: color-mix(in srgb, var(--line) 60%, transparent);
}

.t-acts {
  display: flex;
  gap: 4px;
  flex: none;
}

.step-input {
  width: 46px;
  text-align: center;
  font-size: 12px;
  font-weight: 700;
  padding: 4px 2px;
  border-radius: 8px;
  border: 1px solid var(--line);
  background: var(--card);
  color: var(--text);
}

.q-btn {
  font-size: 11.5px;
  font-weight: 800;
  padding: 5px 7px;
  border-radius: 8px;
  border: 1px solid var(--line);
  background: var(--card);
  color: var(--accent-deep);
}

.q-btn:active {
  transform: scale(0.95);
}
</style>
