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
} from '../src/selectors.js'
import { fmtMinutes, allowedOnDay } from '../src/timeMeta.js'
import TimeView from '../src/views/TimeView.vue'
import TimePieChart from '../src/components/time/TimePieChart.vue'
import TimeItemFormModal from '../src/components/time/TimeItemFormModal.vue'
import TimeLogModal from '../src/components/time/TimeLogModal.vue'
import TodoFormModal from '../src/components/todo/TodoFormModal.vue'
import TaskDrawer from '../src/components/todo/TaskDrawer.vue'
import { startOfDayTs, DAY_MS } from '../src/utils/date.js'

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
  it('新增事项带默认值与规则字段', () => {
    const it = addItem()
    expect(it).toMatchObject({ name: '健身', icon: '🏋️', color: '#22C55E', freq: 'daily', minMin: 30 })
    expect(it.maxMin).toBeUndefined()
    expect(store.state.timeItems).toHaveLength(1)
    // 非法频率回退为每天
    store.updateTimeItem(it.id, { freq: 'oops' })
    expect(store.state.timeItems[0].freq).toBe('daily')
  })

  it('只有最低时长：不足提示还差，达到即达标，超出只是提示（不限上限）', () => {
    const it = addItem({ minMin: 30 })
    const d = today0()

    expect(timeItemStats(store.state, it, d)).toMatchObject({ state: 'low', min: 0, gapLow: 30 })
    store.addTimeLog({ itemId: it.id, minutes: 20, at: d + 12 * 3600000 })
    expect(timeItemStats(store.state, it, d)).toMatchObject({ state: 'low', gapLow: 10 })

    store.addTimeLog({ itemId: it.id, minutes: 10, at: d + 13 * 3600000 })
    expect(timeItemStats(store.state, it, d)).toMatchObject({ state: 'ok', min: 30, gapLow: 0, extra: 0 })

    store.addTimeLog({ itemId: it.id, minutes: 40, at: d + 14 * 3600000 })
    expect(timeItemStats(store.state, it, d)).toMatchObject({ state: 'ok', min: 70, extra: 40 })
  })

  it('隔一天：以创建日为第 0 天单双日交替；不限则每天可记且不要求', () => {
    const alt = addItem({ name: '钢琴', freq: 'alternate' })
    const base = startOfDayTs(alt.createdAt)
    expect(allowedOnDay(alt, base)).toBe(true)
    expect(allowedOnDay(alt, base + DAY_MS)).toBe(false)
    expect(allowedOnDay(alt, base + 2 * DAY_MS)).toBe(true)

    // 不要求的日子：状态为 rest
    const nextDay = base + DAY_MS
    expect(timeItemStats(store.state, alt, nextDay)).toMatchObject({ state: 'rest', allowed: false })

    const free = addItem({ name: '随手记', freq: 'free', minMin: 0 })
    expect(timeItemStats(store.state, free, base)).toMatchObject({ state: 'ok' })
  })

  it('删除事项时级联删除其时间记录', () => {
    const it = addItem()
    store.addTimeLog({ itemId: it.id, minutes: 30 })
    expect(store.state.timeLogs).toHaveLength(1)
    store.deleteTimeItem(it.id)
    expect(store.state.timeItems).toHaveLength(0)
    expect(store.state.timeLogs).toHaveLength(0)
  })
})

describe('时间板块：记录与统计', () => {
  it('按天汇总：同一天的记录累加，不同天分开', () => {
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
    const yesterday = new Date(Date.now() - DAY_MS)
    const ymd = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`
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
    expect(series[6].byItem[a.id]).toBe(90)

    const share = timeRangeShare(store.state, 7, d + 12 * 3600000)
    expect(share).toHaveLength(2)
    expect(share[0].item.id).toBe(a.id) // 90 分钟在前
    expect(share[0].pct + share[1].pct).toBe(100)
    expect(fmtMinutes(120)).toBe('2 小时')
  })
})

describe('时间板块：专注联动', () => {
  it('专注结束自动把时长累加到所选时间事项，并记录来源', () => {
    const it = addItem({ name: '学习' })
    store.focusState.phase = 'idle'
    store.setFocusTimeItem(it.id)
    store.startFocusRun({ mode: 'pomodoro' })
    store.endFocusRun({ auto: true }, Date.now() + 25 * 60000)

    expect(store.state.timeLogs).toHaveLength(1)
    const log = store.state.timeLogs[0]
    expect(log.itemId).toBe(it.id)
    expect(log.minutes).toBe(25)
    expect(log.source).toBe('focus')
    // 会话上也带上事项 id，便于记录列表展示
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
  it('页面展示今日总时长、事项状态与快捷加时', async () => {
    const it = addItem({ name: '健身', minMin: 30 })
    const w = mount(TimeView)
    await nextTick()
    expect(w.text()).toContain('时间事项')
    expect(w.text()).toContain('健身')
    expect(w.text()).toContain('还差 30 分钟')

    // 自定义增减：把分钟改成 40，再点「＋」
    const step = w.find('.step-input')
    await step.setValue(40)
    await w.findAll('.q-btn').find((b) => b.text() === '＋').trigger('click')
    await nextTick()
    expect(store.state.timeLogs).toHaveLength(1)
    expect(store.state.timeLogs[0].itemId).toBe(it.id)
    expect(store.state.timeLogs[0].minutes).toBe(40)

    // 达标后提示达标
    expect(w.text()).toContain('达标')
    w.unmount()
  })

  it('默认进入即定位到「1 天」的数据；只保留饼状图（条状图已移除）', async () => {
    const a = addItem({ name: '学习', minMin: 0 })
    store.addTimeLog({ itemId: a.id, minutes: 60 })
    const w = mount(TimeView)
    await nextTick()
    // 只有饼图，没有条状图
    expect(w.findComponent(TimePieChart).exists()).toBe(true)
    expect(w.findAll('.slice-base').length).toBe(1)
    expect(w.text()).not.toContain('条状图')
    // 默认 1 天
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

  it('事项表单可设置频率与最低/最高时长', async () => {
    const w = mount(TimeItemFormModal, { props: { open: true } })
    await nextTick()
    const panel = document.body.querySelector('.modal-panel')
    const nameInput = panel.querySelector('input')
    nameInput.value = '弹钢琴'
    nameInput.dispatchEvent(new Event('input'))
    // 频率选「隔一天」
    const freqSeg = [...panel.querySelectorAll('.seg-item')].find((s) => s.textContent === '隔一天')
    freqSeg.click()
    await nextTick()
    // 只有最低时长（没有最高）
    expect(panel.textContent).not.toContain('最高时长')
    const nums = [...panel.querySelectorAll('input[type="number"]')]
    expect(nums).toHaveLength(1)
    nums[0].value = '20'
    nums[0].dispatchEvent(new Event('input'))
    await nextTick()
    ;[...panel.querySelectorAll('button')].find((b) => b.textContent.includes('保存')).click()
    await nextTick()
    const saved = store.state.timeItems[0]
    expect(saved).toMatchObject({ name: '弹钢琴', freq: 'alternate', minMin: 20 })
    w.unmount()
  })
})

describe('时间板块：持久化', () => {
  it('normalizeData 保留 timeItems / timeLogs（刷新不丢）', () => {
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

describe('时间板块：饼图按目标分块', () => {
  it('设定 60 分钟目标：板块按目标占比，已完成部分实色、未完成部分淡色', async () => {
    const it = addItem({ name: '学习', color: '#0EA5E9', minMin: 60 })
    store.addTimeLog({ itemId: it.id, minutes: 30 })

    const w = mount(TimeView)
    await nextTick()
    const pie = w.findComponent(TimePieChart)
    expect(pie.exists()).toBe(true)
    // 目标块 + 已完成实色块
    expect(pie.findAll('.slice-base')).toHaveLength(1)
    expect(pie.findAll('.slice-fill')).toHaveLength(1)
    // 图例：目标 1 小时、完成 30 分钟、完成度 50%
    const legend = pie.find('.share-list').text()
    expect(legend).toContain('最低 1 小时')
    expect(legend).toContain('30 分钟')
    expect(legend).toContain('50%')
    w.unmount()
  })

  it('timeRangePlan：多天按「要求天数×最低时长」计算目标，隔天只算一半', () => {
    const daily = addItem({ name: '每天学', minMin: 60 })
    const alt = addItem({ name: '隔天钢琴', minMin: 30, freq: 'alternate' })
    const d = today0()
    store.addTimeLog({ itemId: daily.id, minutes: 120, at: d + 9 * 3600000 })

    const plan = timeRangePlan(store.state, 7, d + 12 * 3600000)
    const today = plan.find((x) => x.item.id === daily.id)
    expect(today.targetMin).toBe(60 * 7)
    expect(today.actualMin).toBe(120)
    expect(today.ratio).toBeLessThan(1)

    const altPlan = plan.find((x) => x.item.id === alt.id)
    // 7 天内隔天要求 4 天（含今天）
    expect(altPlan.targetMin).toBe(30 * 4)
    expect(altPlan.actualMin).toBe(0)
    expect(altPlan.ratio).toBe(0)
  })

  it('没有目标的事项按实际时长占一块（整块实色）', async () => {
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
  it('列表行上的「娱乐」按钮可一键标记/取消；娱乐超时给出警示', async () => {
    const fun = store.addTimeItem({ name: '刷剧', icon: '📺', color: '#F97316', minMin: 60 })
    store.addTimeLog({ itemId: fun.id, minutes: 90 })

    const st = timeItemStats(store.state, fun, today0())
    expect(st).toMatchObject({ state: 'ok', extra: 30, pct: 150 })

    const w = mount(TimeView)
    await nextTick()
    // 未标记时也显示「娱乐」按钮（虚线、置灰），但还没有警示
    let row = w.findAll('.t-item').find((r) => r.text().includes('刷剧'))
    const entBtn = row.find('.t-ent')
    expect(entBtn.text()).toBe('娱乐')
    expect(entBtn.classes()).not.toContain('on')
    expect(row.text()).not.toContain('娱乐超时')

    // 点一下标记为娱乐 → 出现 ⚠ 娱乐超时
    await entBtn.trigger('click')
    await nextTick()
    expect(store.state.timeItems[0].entertainment).toBe(true)
    row = w.findAll('.t-item').find((r) => r.text().includes('刷剧'))
    expect(row.find('.t-ent').classes()).toContain('on')
    expect(row.text()).toContain('⚠ 娱乐超时')
    expect(row.text()).toContain('已超 30 分钟')

    // 饼图下方图例：150% + 已超
    const pie = w.findComponent(TimePieChart)
    const legend = pie.find('.share-list').text()
    expect(legend).toContain('150%')
    expect(legend).toContain('已超 30 分钟')
    w.unmount()
  })

  it('非娱乐事项超时不出现警示，但仍显示已超与 >100%', async () => {
    const it = store.addTimeItem({ name: '学习', icon: '📚', color: '#0EA5E9', minMin: 60 })
    store.addTimeLog({ itemId: it.id, minutes: 75 })
    const w = mount(TimeView)
    await nextTick()
    const row = w.findAll('.t-item').find((r) => r.text().includes('学习'))
    expect(row.text()).not.toContain('娱乐超时')
    // 未标记时按钮仍在，只是未点亮
    expect(row.find('.t-ent').classes()).not.toContain('on')
    expect(row.text()).toContain('已超 15 分钟')
    expect(w.findComponent(TimePieChart).find('.share-list').text()).toContain('125%')
    w.unmount()
  })
})

describe('任务完成后自动记时间', () => {
  it('完成后把自定义分钟数记入所选时间事项；取消完成会撤销', () => {
    const it = store.addTimeItem({ name: '学习', minMin: 0 })
    const t = store.addTodo({ title: '背单词', timeItemId: it.id, timeMinutes: 20 })

    store.toggleTodo(t.id, true)
    expect(store.state.timeLogs).toHaveLength(1)
    expect(store.state.timeLogs[0]).toMatchObject({ itemId: it.id, minutes: 20 })
    expect(timeDayTotals(store.state, Date.now()).totalMin).toBe(20)

    // 取消完成 → 撤销这笔记录
    store.toggleTodo(t.id, false)
    expect(store.state.timeLogs).toHaveLength(0)
    expect(timeDayTotals(store.state, Date.now()).totalMin).toBe(0)

    // 再次完成 → 重新记一笔
    store.toggleTodo(t.id, true)
    expect(store.state.timeLogs).toHaveLength(1)
  })

  it('没配置时间事项或分钟数时不记时间', () => {
    const it = store.addTimeItem({ name: '学习' })
    const a = store.addTodo({ title: '无配置任务' })
    const b = store.addTodo({ title: '分钟为0', timeItemId: it.id, timeMinutes: 0 })
    store.toggleTodo(a.id, true)
    store.toggleTodo(b.id, true)
    expect(store.state.timeLogs).toHaveLength(0)
  })

  it('删除时间事项会清掉任务上的配置', () => {
    const it = store.addTimeItem({ name: '学习' })
    const t = store.addTodo({ title: '任务', timeItemId: it.id, timeMinutes: 30 })
    store.deleteTimeItem(it.id)
    const saved = store.state.todos.find((x) => x.id === t.id)
    expect(saved.timeItemId).toBeNull()
    expect(saved.timeMinutes).toBe(0)
    store.toggleTodo(t.id, true)
    expect(store.state.timeLogs).toHaveLength(0)
  })

  it('任务表单可设置「完成后记录时间」并回显', async () => {
    const it = store.addTimeItem({ name: '学习', icon: '📚' })
    const w = mount(TodoFormModal)
    await nextTick()
    expect(w.text()).toContain('完成后记录时间')
    await w.find('input.input').setValue('阅读')
    const timeSel = w.findAll('select').find((el) => el.text().includes('不记录'))
    await timeSel.setValue(it.id)
    const minutesInput = w.findAll('input[type="number"]').find((i) => (i.attributes('placeholder') || '').includes('分钟'))
    await minutesInput.setValue(45)
    await nextTick()
    await w.find('.btn-primary').trigger('click')
    const saved = store.state.todos.find((x) => x.title === '阅读')
    expect(saved.timeItemId).toBe(it.id)
    expect(saved.timeMinutes).toBe(45)
    w.unmount()
  })
})

describe('任务抽屉：快捷加时间按钮', () => {
  it('配置了时间事项的任务，抽屉里可直接把分钟数加到该事项', async () => {
    const it = store.addTimeItem({ name: '学习', minMin: 0 })
    const t = store.addTodo({ title: '读论文', timeItemId: it.id, timeMinutes: 25 })
    const w = mount(TaskDrawer, { props: { open: true, todoId: t.id } })
    await nextTick()
    const panel = document.querySelector('.drawer-panel')
    const btn = [...panel.querySelectorAll('button')].find((b) => b.textContent.includes('+25 分钟'))
    expect(btn).toBeTruthy()
    btn.click()
    await nextTick()
    expect(store.state.timeLogs).toHaveLength(1)
    expect(store.state.timeLogs[0]).toMatchObject({ itemId: it.id, minutes: 25 })
    expect(timeDayTotals(store.state, Date.now()).totalMin).toBe(25)
    // 任务本身没被完成
    expect(store.state.todos.find((x) => x.id === t.id).completed).toBe(false)
    w.unmount()
  })

  it('没配置时间事项时不显示快捷按钮', async () => {
    const t = store.addTodo({ title: '普通任务' })
    const w = mount(TaskDrawer, { props: { open: true, todoId: t.id } })
    await nextTick()
    const panel = document.querySelector('.drawer-panel')
    expect(panel.textContent).not.toContain('分钟 →')
    w.unmount()
  })
})
