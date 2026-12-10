import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { store, defaultState, normalizeData } from '../src/store.js'
import {
  timeDayTotals,
  timeItemStats,
  timeRangeSeries,
  timeRangeShare,
  timeRangePlan,
  timeDayRatio,
  timeMonthMatrix,
  dayStatusMap,
} from '../src/selectors.js'
import { fmtMinutes, allowedOnDay } from '../src/timeMeta.js'
import TimeView from '../src/views/TimeView.vue'
import TimePieChart from '../src/components/time/TimePieChart.vue'
import TimeItemFormModal from '../src/components/time/TimeItemFormModal.vue'
import TimeLogModal from '../src/components/time/TimeLogModal.vue'
import TaskDrawer from '../src/components/todo/TaskDrawer.vue'
import TodoFormModal from '../src/components/todo/TodoFormModal.vue'
import { startOfDayTs, DAY_MS, fmtDate } from '../src/utils/date.js'

beforeEach(() => {
  store._replace(defaultState())
})

afterEach(() => {
  document.body.innerHTML = ''
})

const today0 = () => startOfDayTs(Date.now())

function addItem(patch = {}) {
  return store.addTimeItem({ name: '健身', icon: '🏋️', color: '#22C55E', minMin: 30, ...patch })
}

describe('时间板块：事项与规则', () => {
  it('新增事项：默认值与最低时长（没有最高时长）', () => {
    const it = addItem()
    expect(it).toMatchObject({ name: '健身', icon: '🏋️', color: '#22C55E', freq: 'daily', minMin: 30, entertainment: false })
    expect(it.maxMin).toBeUndefined()
    // 非法频率回退为每天
    store.updateTimeItem(it.id, { freq: 'oops' })
    expect(store.state.timeItems[0].freq).toBe('daily')
  })

  it('只有最低时长：不足提示还差，达到即达标，超出只提示（不限上限）', () => {
    const it = addItem({ minMin: 30 })
    const d = today0()

    expect(timeItemStats(store.state, it, d)).toMatchObject({ state: 'low', min: 0, gapLow: 30 })
    store.addTimeLog({ itemId: it.id, minutes: 20, at: d + 12 * 3600000 })
    expect(timeItemStats(store.state, it, d)).toMatchObject({ state: 'low', gapLow: 10 })

    store.addTimeLog({ itemId: it.id, minutes: 10, at: d + 13 * 3600000 })
    expect(timeItemStats(store.state, it, d)).toMatchObject({ state: 'ok', min: 30, gapLow: 0, extra: 0, pct: 100 })

    store.addTimeLog({ itemId: it.id, minutes: 40, at: d + 14 * 3600000 })
    expect(timeItemStats(store.state, it, d)).toMatchObject({ state: 'ok', min: 70, extra: 40, pct: 233 })
  })

  it('隔一天：以创建日为第 0 天单双日交替；不限则每天可记且不要求', () => {
    const alt = addItem({ name: '钢琴', freq: 'alternate' })
    const base = startOfDayTs(alt.createdAt)
    expect(allowedOnDay(alt, base)).toBe(true)
    expect(allowedOnDay(alt, base + DAY_MS)).toBe(false)
    expect(allowedOnDay(alt, base + 2 * DAY_MS)).toBe(true)
    expect(timeItemStats(store.state, alt, base + DAY_MS)).toMatchObject({ state: 'rest', allowed: false })

    const free = addItem({ name: '随手记', freq: 'free', minMin: 0 })
    expect(timeItemStats(store.state, free, base)).toMatchObject({ state: 'ok' })
  })

  it('删除事项时级联删除其记录', () => {
    const it = addItem()
    store.addTimeLog({ itemId: it.id, minutes: 30 })
    store.deleteTimeItem(it.id)
    expect(store.state.timeItems).toHaveLength(0)
    expect(store.state.timeLogs).toHaveLength(0)
  })
})

describe('时间板块：记录与统计', () => {
  it('按天汇总：同一天累加，不同天分开', () => {
    const it = addItem()
    const d = today0()
    store.addTimeLog({ itemId: it.id, minutes: 30, at: d + 9 * 3600000 })
    store.addTimeLog({ itemId: it.id, minutes: 15, at: d + 20 * 3600000 })
    store.addTimeLog({ itemId: it.id, minutes: 60, at: d - DAY_MS + 9 * 3600000 })

    expect(timeDayTotals(store.state, d).totalMin).toBe(45)
    expect(timeDayTotals(store.state, d).byItem[it.id]).toBe(45)
    expect(timeDayTotals(store.state, d - DAY_MS).totalMin).toBe(60)
  })

  it('可补记过去的日期（记录算在所选那天）', async () => {
    const it = addItem()
    const w = mount(TimeLogModal, { props: { open: true, defaultItemId: it.id } })
    await nextTick()
    const panel = document.body.querySelector('.modal-panel')
    const dateInput = panel.querySelector('input[type="date"]')
    const y = new Date(Date.now() - DAY_MS)
    const ymd = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`
    dateInput.value = ymd
    dateInput.dispatchEvent(new Event('change'))
    await nextTick()
    ;[...panel.querySelectorAll('button')].find((b) => b.textContent.includes('保存')).click()
    await nextTick()
    expect(store.state.timeLogs).toHaveLength(1)
    expect(startOfDayTs(store.state.timeLogs[0].at)).toBe(startOfDayTs(Date.now() - DAY_MS))
    w.unmount()
  })

  it('最近 N 天序列与占比：条数与总时长正确，占比合计 100', () => {
    const a = addItem({ name: '学习', minMin: 0 })
    const b = addItem({ name: '健身', minMin: 0 })
    const d = today0()
    store.addTimeLog({ itemId: a.id, minutes: 90, at: d + 9 * 3600000 })
    store.addTimeLog({ itemId: b.id, minutes: 30, at: d + 18 * 3600000 })

    const series = timeRangeSeries(store.state, 7, d + 12 * 3600000)
    expect(series).toHaveLength(7)
    expect(series[6].totalMin).toBe(120)

    const share = timeRangeShare(store.state, 7, d + 12 * 3600000)
    expect(share).toHaveLength(2)
    expect(share[0].item.id).toBe(a.id)
    expect(share[0].pct + share[1].pct).toBe(100)
    expect(fmtMinutes(120)).toBe('2 小时')
  })
})

describe('时间板块：专注联动', () => {
  it('专注结束自动累加到所选时间事项，并标记来源', () => {
    const it = addItem({ name: '学习' })
    store.focusState.phase = 'idle'
    store.setFocusTimeItem(it.id)
    store.startFocusRun({ mode: 'pomodoro' })
    store.endFocusRun({ auto: true }, Date.now() + 25 * 60000)

    expect(store.state.timeLogs).toHaveLength(1)
    expect(store.state.timeLogs[0]).toMatchObject({ itemId: it.id, minutes: 25, source: 'focus' })
    expect(store.state.sessions[0].timeItemId).toBe(it.id)
  })

  it('未选时间事项时，专注结束不写时间记录', () => {
    store.setFocusTimeItem(null)
    store.startFocusRun({ mode: 'pomodoro' })
    store.endFocusRun({ auto: true }, Date.now() + 25 * 60000)
    expect(store.state.timeLogs).toHaveLength(0)
  })
})

describe('时间板块：页面与图表', () => {
  it('默认进入即定位到「1 天」的数据；只保留饼状图', async () => {
    const a = addItem({ name: '学习', minMin: 0 })
    store.addTimeLog({ itemId: a.id, minutes: 60 })
    const w = mount(TimeView)
    await nextTick()
    expect(w.findComponent(TimePieChart).exists()).toBe(true)
    expect(w.findAll('.slice-base').length).toBe(1)
    expect(w.text()).not.toContain('条状图')
    const labels = w.findAll('.seg-item').map((x) => x.text())
    expect(labels).toEqual(['1 天', '7 天', '14 天', '30 天'])
    expect(w.findComponent(TimePieChart).props('days')).toBe(1)
    w.unmount()
  })

  it('每个事项区块用各自颜色区分', async () => {
    addItem({ name: '健身', color: '#22C55E' })
    addItem({ name: '学习', color: '#0EA5E9' })
    const w = mount(TimeView)
    await nextTick()
    const rows = w.findAll('.t-item')
    expect(rows).toHaveLength(2)
    expect(rows[0].attributes('style')).toContain('rgb(34, 197, 94)')
    expect(rows[1].attributes('style')).toContain('rgb(14, 165, 233)')
    w.unmount()
  })

  it('自定义增减：输入分钟数后点「＋」写入，点「−」减少', async () => {
    const it = addItem({ name: '健身', minMin: 30 })
    const w = mount(TimeView)
    await nextTick()
    expect(w.text()).toContain('还差 30 分钟')

    const step = w.find('.step-input')
    await step.setValue(40)
    await w.findAll('.q-btn').find((b) => b.text() === '＋').trigger('click')
    await nextTick()
    expect(store.state.timeLogs).toHaveLength(1)
    expect(store.state.timeLogs[0]).toMatchObject({ itemId: it.id, minutes: 40 })
    // 非娱乐事项超额 → 显示「额外完成」
    expect(w.text()).toContain('额外完成 10 分钟')
    expect(w.text()).not.toContain('已超 10 分钟')

    await w.findAll('.q-btn').find((b) => b.text() === '−').trigger('click')
    await nextTick()
    expect(store.state.timeLogs).toHaveLength(2)
    expect(store.state.timeLogs[1].minutes).toBe(-40)
    expect(timeDayTotals(store.state, Date.now()).totalMin).toBe(0)
    w.unmount()
  })

  it('事项表单：只设最低时长（无最高）、可标记娱乐', async () => {
    const w = mount(TimeItemFormModal, { props: { open: true } })
    await nextTick()
    const panel = document.body.querySelector('.modal-panel')
    expect(panel.textContent).not.toContain('最高时长')
    const nameInput = panel.querySelector('input')
    nameInput.value = '刷剧'
    nameInput.dispatchEvent(new Event('input'))
    const nums = [...panel.querySelectorAll('input[type="number"]')]
    expect(nums).toHaveLength(1)
    nums[0].value = '60'
    nums[0].dispatchEvent(new Event('input'))
    // 切到娱乐
    panel.querySelector('.opt-row .switch').click()
    await nextTick()
    ;[...panel.querySelectorAll('button')].find((b) => b.textContent.includes('保存')).click()
    await nextTick()
    expect(store.state.timeItems[0]).toMatchObject({ name: '刷剧', minMin: 60, entertainment: true })
    w.unmount()
  })
})

describe('时间板块：饼图按最低时长分块与超时显示', () => {
  it('设定 60 分钟：板块按最低时长占比，已完成实色、未完成淡色', async () => {
    const it = addItem({ name: '学习', color: '#0EA5E9', minMin: 60 })
    store.addTimeLog({ itemId: it.id, minutes: 30 })
    const w = mount(TimeView)
    await nextTick()
    const pie = w.findComponent(TimePieChart)
    expect(pie.findAll('.slice-base')).toHaveLength(1)
    expect(pie.findAll('.slice-fill')).toHaveLength(1)
    const legend = pie.find('.share-list').text()
    expect(legend).toContain('最低 1 小时')
    expect(legend).toContain('30 分钟')
    expect(legend).toContain('50%')
    w.unmount()
  })

  it('timeRangePlan：多天按「要求天数×最低」算，隔天只算一半', () => {
    const daily = addItem({ name: '每天学', minMin: 60 })
    const alt = addItem({ name: '隔天钢琴', minMin: 30, freq: 'alternate' })
    const d = today0()
    store.addTimeLog({ itemId: daily.id, minutes: 120, at: d + 9 * 3600000 })

    const plan = timeRangePlan(store.state, 7, d + 12 * 3600000)
    const today = plan.find((x) => x.item.id === daily.id)
    expect(today.targetMin).toBe(60 * 7)
    expect(today.ratio).toBeLessThan(1)

    const altPlan = plan.find((x) => x.item.id === alt.id)
    expect(altPlan.targetMin).toBe(30 * 4) // 7 天内隔天要求 4 天
    expect(altPlan.ratio).toBe(0)
  })

  it('没有最低要求的事项按实际时长占一块', async () => {
    const it = addItem({ name: '随手记', minMin: 0 })
    store.addTimeLog({ itemId: it.id, minutes: 45 })
    const w = mount(TimeView)
    await nextTick()
    const pie = w.findComponent(TimePieChart)
    expect(pie.findAll('.slice-base')).toHaveLength(1)
    expect(pie.find('.share-list').text()).toContain('无最低要求')
    w.unmount()
  })
})

describe('时间板块：娱乐事项与超时显示', () => {
  it('行上「娱乐」按钮可一键标记/取消；娱乐超时给出警示', async () => {
    const fun = store.addTimeItem({ name: '刷剧', icon: '📺', color: '#F97316', minMin: 60 })
    store.addTimeLog({ itemId: fun.id, minutes: 90 })
    const w = mount(TimeView)
    await nextTick()

    let row = w.findAll('.t-item').find((r) => r.text().includes('刷剧'))
    const entBtn = row.find('.t-ent')
    expect(entBtn.text()).toBe('娱乐')
    expect(entBtn.classes()).not.toContain('on')
    expect(row.text()).not.toContain('娱乐超时')

    await entBtn.trigger('click')
    await nextTick()
    expect(store.state.timeItems[0].entertainment).toBe(true)
    row = w.findAll('.t-item').find((r) => r.text().includes('刷剧'))
    expect(row.find('.t-ent').classes()).toContain('on')
    expect(row.text()).toContain('已超 30 分钟')
    expect(row.text()).not.toContain('额外完成')

    // 饼图图例：>100% 与「已超」
    const legend = w.findComponent(TimePieChart).find('.share-list').text()
    expect(legend).toContain('150%')
    expect(legend).toContain('已超 30 分钟')
    w.unmount()
  })

  it('非娱乐事项超额显示「额外完成」，不出娱乐警示，但仍 >100%', async () => {
    const it = store.addTimeItem({ name: '学习', icon: '📚', color: '#0EA5E9', minMin: 60 })
    store.addTimeLog({ itemId: it.id, minutes: 75 })
    const w = mount(TimeView)
    await nextTick()
    const row = w.findAll('.t-item').find((r) => r.text().includes('学习'))
    expect(row.text()).toContain('额外完成 15 分钟')
    expect(row.text()).not.toContain('已超')
    expect(row.text()).not.toContain('娱乐超时')
    expect(row.find('.t-ent').classes()).not.toContain('on')
    const legend = w.findComponent(TimePieChart).find('.share-list').text()
    expect(legend).toContain('125%')
    expect(legend).toContain('额外完成 15 分钟')
    expect(legend).not.toContain('已超')
    w.unmount()
  })
})

describe('任务抽屉：便捷填写时间（与专注并存）', () => {
  it('抽屉内选事项 + 填分钟 → 点「记录」即写入，无需完成任务', async () => {
    const it = addItem({ name: '学习', minMin: 0 })
    const t = store.addTodo({ title: '读论文' })
    const w = mount(TaskDrawer, { props: { open: true, todoId: t.id } })
    await nextTick()
    const panel = document.querySelector('.drawer-panel')
    expect(panel.textContent).toContain('记录时间')

    const sel = panel.querySelector('.qt-select')
    sel.value = it.id
    sel.dispatchEvent(new Event('change'))
    const mins = panel.querySelector('.qt-input')
    mins.value = '45'
    mins.dispatchEvent(new Event('input'))
    await nextTick()
    ;[...panel.querySelectorAll('button')].find((b) => b.textContent.trim() === '记录').click()
    await nextTick()

    expect(store.state.timeLogs).toHaveLength(1)
    expect(store.state.timeLogs[0]).toMatchObject({ itemId: it.id, minutes: 45 })
    expect(timeDayTotals(store.state, Date.now()).totalMin).toBe(45)
    expect(store.state.todos.find((x) => x.id === t.id).completed).toBe(false)
    w.unmount()
  })

  it('任务表单不再有「完成后记录时间」字段', async () => {
    store.addTimeItem({ name: '学习' })
    const w = mount(TodoFormModal)
    await nextTick()
    expect(w.text()).not.toContain('完成后记录时间')
    w.unmount()
  })
})

describe('时间板块：持久化', () => {
  it('normalizeData 保留 timeItems / timeLogs', () => {
    const out = normalizeData({
      todos: [],
      timeItems: [{ id: 't1', name: '健身', minMin: 30 }],
      timeLogs: [{ id: 'l1', itemId: 't1', minutes: 30, at: 1 }],
    })
    expect(out.timeItems).toHaveLength(1)
    expect(out.timeLogs).toHaveLength(1)
  })

  it('导出导入往返不丢时间数据', async () => {
    const it = addItem()
    store.addTimeLog({ itemId: it.id, minutes: 45 })
    const exported = store.exportData()
    store._replace(defaultState())
    const missing = await store.importData(exported)
    expect(missing).toEqual([])
    expect(store.state.timeItems).toHaveLength(1)
    expect(store.state.timeLogs).toHaveLength(1)
  })
})

describe('时间事项：开始时间与三种状态', () => {
  it('开始时间在未来时不算要求；到日期后才开始要求', () => {
    const d = today0()
    const it = store.addTimeItem({ name: '晨跑', minMin: 30, startedAt: d + 3 * DAY_MS })
    expect(timeItemStats(store.state, it, d)).toMatchObject({ state: 'rest', restReason: 'notStarted' })
    expect(timeItemStats(store.state, it, d + 3 * DAY_MS)).toMatchObject({ state: 'low', restReason: '' })
  })

  it('搁置：显示为已搁置、不算要求；归档：不进列表与饼图，可恢复', async () => {
    const d = today0()
    const paused = store.addTimeItem({ name: '弹琴', minMin: 30, status: 'paused' })
    expect(timeItemStats(store.state, paused, d)).toMatchObject({ state: 'rest', restReason: 'paused' })

    const archived = store.addTimeItem({ name: '已停的事', minMin: 30, status: 'archived' })
    store.addTimeLog({ itemId: archived.id, minutes: 30 })

    const w = mount(TimeView)
    await nextTick()
    // 搁置的显示「已搁置」，归档的不在主列表
    const pausedRow = w.findAll('.t-item').find((r) => r.text().includes('弹琴'))
    expect(pausedRow.text()).toContain('已搁置')
    expect(w.findAll('.t-item').some((r) => r.text().includes('已停的事'))).toBe(false)
    // 归档桶里能恢复
    expect(w.text()).toContain('已归档（1）')
    await w.find('.arch-head').trigger('click')
    await nextTick()
    await w.find('.arch-row .btn-outline').trigger('click')
    await nextTick()
    expect(store.state.timeItems.find((x) => x.id === archived.id).status).toBe('doing')
    expect(w.findAll('.t-item').some((r) => r.text().includes('已停的事'))).toBe(true)
    w.unmount()

    // 归档事项不进饼图统计
    store.updateTimeItem(archived.id, { status: 'archived' })
    const plan = timeRangePlan(store.state, 1, d + 12 * 3600000)
    expect(plan.some((x) => x.item.id === archived.id)).toBe(false)
  })

  it('表单里可设置开始时间与状态', async () => {
    const w = mount(TimeItemFormModal, { props: { open: true } })
    await nextTick()
    const panel = document.body.querySelector('.modal-panel')
    const nameInput = panel.querySelector('input')
    nameInput.value = '读书'
    nameInput.dispatchEvent(new Event('input'))
    // 状态切到「暂时搁置」
    ;[...panel.querySelectorAll('.seg-item')].find((s) => s.textContent === '暂时搁置').click()
    await nextTick()
    // 开始时间
    const dateInput = panel.querySelector('input[type="date"]')
    dateInput.value = '2026-12-01'
    dateInput.dispatchEvent(new Event('change'))
    await nextTick()
    ;[...panel.querySelectorAll('button')].find((b) => b.textContent.includes('保存')).click()
    await nextTick()
    const saved = store.state.timeItems[0]
    expect(saved.status).toBe('paused')
    expect(startOfDayTs(saved.startedAt)).toBe(new Date(2026, 11, 1).getTime())
    w.unmount()
  })
})

describe('时间板块：月历图', () => {
  it('每天按娱乐/非娱乐分别统计完成度（单日封顶 100%）', () => {
    const d = today0()
    const study = store.addTimeItem({ name: '学习', minMin: 60 }) // 非娱乐
    const game = store.addTimeItem({ name: '游戏', minMin: 60, entertainment: true }) // 娱乐
    store.addTimeLog({ itemId: study.id, minutes: 60, at: d + 9 * 3600000 })
    store.addTimeLog({ itemId: game.id, minutes: 30, at: d + 20 * 3600000 })

    const r = timeDayRatio(store.state, d)
    expect(r.nonEntPct).toBe(100)
    expect(r.entPct).toBe(50)
    expect(r.pct).toBe(75) // (60 + 30) / 120

    // 超额不超 100%（分母封顶）
    store.addTimeLog({ itemId: game.id, minutes: 90, at: d + 21 * 3600000 })
    expect(timeDayRatio(store.state, d).entPct).toBe(100)
  })

  it('月历矩阵：格子数 = 当月天数，未来日期标记，月总计截至今天', () => {
    const now = new Date()
    const d = today0()
    const study = store.addTimeItem({ name: '学习', minMin: 60 })
    store.addTimeLog({ itemId: study.id, minutes: 30, at: d + 9 * 3600000 })

    const m = timeMonthMatrix(store.state, now.getFullYear(), now.getMonth(), Date.now())
    expect(m.cells).toHaveLength(new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate())
    expect(m.cells[0].date).toBe(1)
    expect(m.firstWeekday).toBeGreaterThanOrEqual(0)
    expect(m.firstWeekday).toBeLessThan(7)
    // 今天之后的日期标为未来
    const future = m.cells.filter((c) => c.future)
    future.forEach((c) => expect(c.day).toBeGreaterThan(d))
    // 今天的完成度：30/60 = 50%
    const todayCell = m.cells.find((c) => c.day === d)
    expect(todayCell.nonEntPct).toBe(50)
    expect(todayCell.pct).toBe(50)
    // 月总计不含未来日期：分母只算到今天
    expect(m.totals.pct).toBeGreaterThanOrEqual(0)
    expect(m.totals.pct).toBeLessThanOrEqual(100)
  })

  it('页面上渲染月历图与本月总完成度', async () => {
    const d = today0()
    const study = store.addTimeItem({ name: '学习', minMin: 60 })
    store.addTimeLog({ itemId: study.id, minutes: 60, at: d + 9 * 3600000 })
    const w = mount(TimeView)
    await nextTick()
    expect(w.text()).toContain('月历图')
    expect(w.text()).toContain('本月总完成度')
    expect(w.text()).toContain('非娱乐')
    expect(w.text()).toContain('娱乐')
    // 有格子与进度条
    expect(w.findAll('.mg-cell').length).toBeGreaterThanOrEqual(28)
    // 每格颜色铺满：上半非娱乐、下半娱乐（背景层）
    expect(w.findAll('.mg-bg.non').length).toBeGreaterThanOrEqual(28)
    expect(w.findAll('.mg-bg.ent').length).toBeGreaterThanOrEqual(28)
    // 今天那格：非娱乐 100% → --fill 100%
    const todayCell = w.findAll('.mg-cell').find((c) => c.classes().includes('today'))
    expect(todayCell.find('.mg-bg.non').attributes('style')).toContain('--fill: 100%')
    // 切到上个月
    await w.find('.nav-btn').trigger('click')
    await nextTick()
    expect(w.text()).toContain('月历图')
    w.unmount()
  })
})

describe('月历图：点日期切换记录日期', () => {
  it('点过去日期后，下面的增减直接记到那一天，并显示那天的完成情况', async () => {
    const it = store.addTimeItem({ name: '学习', minMin: 60 })
    const w = mount(TimeView)
    await nextTick()

    const cells = w.findAll('.mg-cell').filter((c) => !c.classes().includes('pad'))
    const past = cells.find((c) => !c.classes().includes('future') && !c.classes().includes('today'))
    expect(past).toBeTruthy()
    const dayText = past.attributes('title') !== '未来日期不能补记'
    expect(dayText).toBe(true)
    await past.trigger('click')
    await nextTick()

    // 不再弹窗，而是切换了记录日期
    expect(document.body.querySelector('.modal-panel')).toBeNull()
    expect(w.text()).toContain('回到今天')
    expect(w.findAll('.mg-cell.sel').length).toBe(1)

    // 快捷 ＋60 → 记到选中的那一天（不是今天）
    await w.find('.step-input').setValue(60)
    await w.findAll('.q-btn').find((b) => b.text() === '＋').trigger('click')
    await nextTick()
    expect(store.state.timeLogs).toHaveLength(1)
    const log = store.state.timeLogs[0]
    expect(log.minutes).toBe(60)
    expect(startOfDayTs(log.at)).toBeLessThan(startOfDayTs(Date.now()))
    // 列表显示那天的进度（60/60 达标）
    const row = w.findAll('.t-item').find((r) => r.text().includes('学习'))
    expect(row.text()).toContain('达标')

    // 回到今天
    await w.findAll('button').find((b) => b.text().includes('回到今天')).trigger('click')
    await nextTick()
    expect(w.text()).not.toContain('回到今天')
    w.unmount()
  })

  it('未来日期不可点击', async () => {
    const w = mount(TimeView)
    await nextTick()
    const cells = w.findAll('.mg-cell').filter((c) => !c.classes().includes('pad'))
    const future = cells.filter((c) => c.classes().includes('future'))
    if (future.length) {
      expect(future[0].attributes('disabled')).toBeDefined()
      await future[0].trigger('click')
      await nextTick()
      // 选中日期不变，仍是今天
      const selCells = w.findAll('.mg-cell.sel')
      expect(selCells).toHaveLength(1)
      expect(selCells[0].classes()).toContain('today')
      expect(w.text()).not.toContain('回到今天')
    }
    w.unmount()
  })
})

describe('天状态：自定义 emoji + 名字（≤2 字）', () => {
  it('默认带三个状态，名字最多两个字', () => {
    expect(store.state.dayStatuses.length).toBe(3)
    const st = store.addDayStatus({ emoji: '🔥', name: '超棒棒' })
    expect(st.name).toBe('超棒')
    expect(st.emoji).toBe('🔥')
    // 空名字不创建
    expect(store.addDayStatus({ emoji: '😐', name: '  ' })).toBeNull()
  })

  it('改名字/emoji、删除状态会连带清掉对应日期的记录', () => {
    const st = store.addDayStatus({ emoji: '🔥', name: '超棒' })
    store.updateDayStatus(st.id, { name: '很棒', emoji: '✨' })
    expect(store.state.dayStatuses.find((x) => x.id === st.id)).toMatchObject({ name: '很棒', emoji: '✨' })
    // 超过两个字会被截断
    store.updateDayStatus(st.id, { name: '一二三四' })
    expect(store.state.dayStatuses.find((x) => x.id === st.id).name).toBe('一二')

    const d = fmtDate(today0())
    store.setDayStatus(d, st.id)
    expect(dayStatusMap(store.state)[d]).toMatchObject({ emoji: '✨', name: '一二' })

    store.deleteDayStatus(st.id)
    expect(store.state.dayStatusRecords).toHaveLength(0)
    expect(dayStatusMap(store.state)[d]).toBeUndefined()
  })

  it('一天只有一个状态：重填覆盖，传 null 清除', () => {
    const [a, b] = store.state.dayStatuses
    const d = fmtDate(today0())
    store.setDayStatus(d, a.id)
    store.setDayStatus(d, b.id)
    expect(store.state.dayStatusRecords).toHaveLength(1)
    expect(dayStatusMap(store.state)[d].id).toBe(b.id)
    store.setDayStatus(d, null)
    expect(store.state.dayStatusRecords).toHaveLength(0)
  })

  it('月历矩阵的每一天带上状态；页面上 emoji 显示在格子右上角，饼图右上角显示 emoji + 名字', async () => {
    const d = today0()
    const st = store.addDayStatus({ emoji: '🌤', name: '晴天' })
    store.setDayStatus(fmtDate(d), st.id)

    const m = timeMonthMatrix(store.state, new Date().getFullYear(), new Date().getMonth(), Date.now())
    const cell = m.cells.find((c) => c.day === d)
    expect(cell.status).toMatchObject({ emoji: '🌤', name: '晴天' })

    const w = mount(TimeView)
    await nextTick()
    const todayCell = w.findAll('.mg-cell').find((c) => c.classes().includes('today'))
    expect(todayCell.find('.mg-emoji').text()).toBe('🌤')
    // 饼图卡片右上角：完整显示 emoji + 名字
    const badge = w.find('.ds-badge')
    expect(badge.exists()).toBe(true)
    expect(badge.text()).toBe('🌤 晴天')
    w.unmount()
  })

  it('点状态小标签给选中的日期打状态，再点一次取消；可新增自定义状态', async () => {
    const w = mount(TimeView)
    await nextTick()
    const chips = () => w.findAll('.ds-chip')
    expect(chips().length).toBe(3)

    await chips()[0].trigger('click')
    await nextTick()
    expect(store.state.dayStatusRecords).toHaveLength(1)
    expect(chips()[0].classes()).toContain('on')
    expect(w.find('.ds-badge').exists()).toBe(true)

    await chips()[0].trigger('click')
    await nextTick()
    expect(store.state.dayStatusRecords).toHaveLength(0)
    expect(w.find('.ds-badge').exists()).toBe(false)

    // 打开设置，新增一个状态
    await w.findAll('button').find((b) => b.text() === '设置').trigger('click')
    await nextTick()
    const panel = document.body.querySelector('.modal-panel')
    expect(panel).toBeTruthy()
    const inputs = panel.querySelectorAll('input')
    const addInputs = [...inputs].slice(-2)
    addInputs[0].value = '🎯'
    addInputs[0].dispatchEvent(new Event('input'))
    addInputs[1].value = '专注'
    addInputs[1].dispatchEvent(new Event('input'))
    await nextTick()
    ;[...panel.querySelectorAll('button')].find((b) => b.textContent.includes('添加')).click()
    await nextTick()
    expect(store.state.dayStatuses.some((x) => x.name === '专注' && x.emoji === '🎯')).toBe(true)
    expect(chips().length).toBe(4)
    w.unmount()
  })

  it('名字输入框最多两个字', async () => {
    const w = mount(TimeView)
    await nextTick()
    await w.findAll('button').find((b) => b.text() === '设置').trigger('click')
    await nextTick()
    const panel = document.body.querySelector('.modal-panel')
    const nameInputs = [...panel.querySelectorAll('input.dsm-name')]
    expect(nameInputs.length).toBeGreaterThan(0)
    nameInputs.forEach((i) => expect(i.getAttribute('maxlength')).toBe('2'))
    w.unmount()
  })
})
