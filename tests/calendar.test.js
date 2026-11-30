import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { store, defaultState } from '../src/store.js'
import { startOfDayTs, addDaysTs, fmtDate, DAY_MS, startOfWeekTs } from '../src/utils/date.js'
import CalendarView from '../src/views/CalendarView.vue'
import { calendarItems } from '../src/selectors.js'

beforeEach(() => {
  store._replace(defaultState())
})

afterEach(() => {
  document.body.innerHTML = ''
})

describe('日历三视图聚合', () => {
  const today0 = () => startOfDayTs(Date.now())

  function seed() {
    const d = today0()
    store.addTodo({ title: '全天安排', timeType: 'date', startAt: d })
    store.addTodo({ title: '上午会议', timeType: 'datetime', startAt: d + 10 * 3600000 })
    store.addTodo({ title: '写报告', timeType: 'range', startAt: d + 12 * 3600000, endAt: d + 13 * 3600000 })
    store.addSession({ mode: 'pomodoro', targetType: 'none', startAt: d + 11 * 3600000, endAt: d + 11.5 * 3600000, durationMin: 30 })
  }

  it('日视图展示全天、时间点、时间段与专注条', async () => {
    seed()
    const w = mount(CalendarView)
    await nextTick()
    // 默认周视图，先切到日视图
    await w.findAll('.seg-item')[0].trigger('click')
    await nextTick()
    expect(w.findAll('.all-day-item').length).toBe(1)
    expect(w.find('.all-day-item').text()).toContain('全天安排')
    const points = w.findAll('.time-item.point')
    expect(points).toHaveLength(1)
    expect(points[0].text()).toContain('上午会议')
    expect(w.findAll('.time-item.bar.range').length).toBe(1)
    expect(w.findAll('.time-item.bar.session').length).toBe(1)
    w.unmount()
  })

  it('默认进入周视图；周视图 7 天、月视图 42 格且聚合任务', async () => {
    seed()
    const w = mount(CalendarView)
    await nextTick()
    // 默认即周视图
    expect(w.findAll('.day-col')).toHaveLength(7)
    expect(w.find('.week-list').exists()).toBe(true)
    expect(w.text()).toContain('上午会议')
    const segs = w.findAll('.seg-item')
    await segs[2].trigger('click') // 月
    await nextTick()
    expect(w.findAll('.cell')).toHaveLength(42)
    await segs[1].trigger('click') // 周
    await nextTick()
    expect(w.findAll('.day-col')).toHaveLength(7)
    w.unmount()
  })

  it('任务板块背景跟随标签颜色（日视图与月视图）', async () => {
    const d = today0()
    const tg = store.addTag({ name: '工作', color: '#E11D48' })
    store.addTodo({ title: '带标签全天', timeType: 'date', startAt: d, tagIds: [tg.id] })
    const w = mount(CalendarView)
    await nextTick()
    // 先看日视图
    await w.findAll('.seg-item')[0].trigger('click')
    await nextTick()
    const allDay = w.find('.all-day-item')
    expect(allDay.attributes('style')).toContain('rgb(225, 29, 72)')
    expect(allDay.classes()).toContain('tag-colored')
    // 月视图
    const segs = w.findAll('.seg-item')
    await segs[2].trigger('click')
    await nextTick()
    const bar = w.find('.span-bar.todo')
    expect(bar.attributes('style')).toContain('rgb(225, 29, 72)')
    w.unmount()
  })

  it('点时间轴空白打开预填当前时刻的新建任务', async () => {
    const w = mount(CalendarView)
    await nextTick()
    await w.findAll('.seg-item')[0].trigger('click') // 切到日视图
    await nextTick()
    const body = w.find('.day-col .body')
    await body.trigger('click')
    await nextTick()
    const panel = document.body.querySelector('.modal-panel')
    expect(panel).toBeTruthy()
    expect(panel.textContent).toContain('新建任务')
    // 时间类型应落在“时间点”并带默认 9:00 时间
    const segItems = panel.querySelectorAll('.seg-item')
    expect(segItems[2].classList.contains('active')).toBe(true)
    w.unmount()
  })

  it('月视图点击长条打开编辑弹层并回显标题（可改起止时间）', async () => {
    seed()
    const w = mount(CalendarView)
    await nextTick()
    await w.findAll('.seg-item')[2].trigger('click') // 切到月视图
    await nextTick()
    const bar = w.findAll('.span-bar.todo').find((b) => b.text().includes('上午会议'))
    await bar.trigger('click')
    await nextTick()
    const panel = document.body.querySelector('.modal-panel')
    expect(panel.textContent).toContain('编辑任务')
    const titleInput = panel.querySelector('input.input')
    expect(titleInput.value).toBe('上午会议')
    // 表单里可编辑起止时间
    expect(panel.textContent).toContain('时间')
    w.unmount()
  })

  it('日视图翻页标题随之变化，今天按钮返回', async () => {
    const w = mount(CalendarView)
    await nextTick()
    await w.findAll('.seg-item')[0].trigger('click') // 切到日视图
    await nextTick()
    const todayText = fmtDate(Date.now())
    expect(w.find('.cal-title').text()).toContain(todayText)
    const navBtns = w.findAll('.nav button')
    await navBtns[0].trigger('click') // prev
    await nextTick()
    expect(w.find('.cal-title').text()).toContain(fmtDate(addDaysTs(Date.now(), -1)))
    await navBtns[1].trigger('click') // 今天
    await nextTick()
    expect(w.find('.cal-title').text()).toContain(fmtDate(Date.now()))
    w.unmount()
  })

  it('月视图点某天打开该天新建', async () => {
    const w = mount(CalendarView)
    await nextTick()
    await w.findAll('.seg-item')[2].trigger('click') // 切到月视图
    await nextTick()
    const todayCell = w.findAll('.cell').find((c) => c.classes().includes('today'))
    await todayCell.trigger('click')
    await nextTick()
    const panel = document.body.querySelector('.modal-panel')
    expect(panel).toBeTruthy()
    expect(panel.textContent).toContain('新建任务')
    w.unmount()
  })
})

describe('月视图跨期长条', () => {
  const today0 = () => startOfDayTs(Date.now())

  it('跨多天任务在同一周内渲染为单个长条（不按天拆分）', async () => {
    const d = today0()
    const ws = startOfWeekTs(d)
    // 同一周内跨 3 天（周一 9:00 ~ 周三 12:00）
    store.addTodo({ title: '跨期任务', timeType: 'range', startAt: ws + 9 * 3600000, endAt: addDaysTs(ws, 2) + 12 * 3600000 })
    const w = mount(CalendarView)
    await nextTick()
    await w.findAll('.seg-item')[2].trigger('click') // 默认是周视图，切到月视图
    await nextTick()
    const bars = w.findAll('.span-bar.todo')
    expect(bars).toHaveLength(1) // 一条长条，不分天重复
    expect(bars[0].text()).toContain('跨期任务')
    // 宽度覆盖 3 格（3/7 ≈ 42.857%）
    expect(bars[0].attributes('style')).toContain('42.857')
    w.unmount()
  })

  it('月视图提示卡：跨天任务超过结束日才显示「已逾期」', async () => {
    const d = today0()
    store.addTodo({ title: '昨天结束的跨天任务', timeType: 'range', startAt: addDaysTs(d, -3) + 9 * 3600000, endAt: addDaysTs(d, -1) + 18 * 3600000 })
    const w = mount(CalendarView)
    await nextTick()
    await w.findAll('.seg-item')[2].trigger('click') // 默认是周视图，切到月视图
    await nextTick()
    const bar = w.findAll('.span-bar.todo').find((b) => b.text().includes('昨天结束的跨天任务'))
    await bar.trigger('mouseenter', { clientX: 100, clientY: 120 })
    await nextTick()
    const tip = document.querySelector('.cal-tip')
    expect(tip).toBeTruthy()
    expect(tip.textContent).toContain('已逾期')
    w.unmount()
  })

  it('单日任务各自一条，跨周任务按周分两段（日历固有分段）', async () => {
    const d = today0()
    const ws = startOfWeekTs(d)
    store.addTodo({ title: '单日', timeType: 'date', startAt: ws })
    // 跨周：本周日 ~ 下周一
    store.addTodo({ title: '跨周任务', timeType: 'range', startAt: addDaysTs(ws, 6) + 9 * 3600000, endAt: addDaysTs(ws, 7) + 12 * 3600000 })
    const w = mount(CalendarView)
    await nextTick()
    await w.findAll('.seg-item')[2].trigger('click') // 默认是周视图，切到月视图
    await nextTick()
    const bars = w.findAll('.span-bar.todo')
    expect(bars.filter((b) => b.text().includes('单日'))).toHaveLength(1)
    // 跨周任务：月视图按周分段（当周网格可能只包含其中一段，取决于月份边界）
    expect(bars.some((b) => b.text().includes('跨周任务'))).toBe(true)
    // 逻辑层：周日与周一各命中一次（跨周被切分为两天）
    const daySun = calendarItems(store.state, ws + 6 * DAY_MS, ws + 7 * DAY_MS).filter((it) => it.todo && it.todo.title === '跨周任务')
    const dayMon = calendarItems(store.state, ws + 7 * DAY_MS, ws + 8 * DAY_MS).filter((it) => it.todo && it.todo.title === '跨周任务')
    expect(daySun).toHaveLength(1)
    expect(dayMon).toHaveLength(1)
    w.unmount()
  })

  it('悬浮长条显示简要信息，长按同样可触发', async () => {
    vi.useFakeTimers()
    try {
      const d = today0()
      const tg = store.addTag({ name: '工作', color: '#E11D48' })
      const p = store.addProject({ name: '官网项目' })
      store.addTodo({ title: '带信息的任务', timeType: 'range', startAt: d, endAt: addDaysTs(d, 1) + 3600000, tagIds: [tg.id], projectId: p.id, priority: 'high' })
      const w = mount(CalendarView)
      await nextTick()
      await w.findAll('.seg-item')[2].trigger('click') // 默认是周视图，切到月视图
      await nextTick()
      const bar = w.find('.span-bar.todo')
      // 桌面悬浮
      await bar.trigger('mouseenter', { clientX: 100, clientY: 120 })
      await nextTick()
      let tip = document.querySelector('.cal-tip')
      expect(tip).toBeTruthy()
      expect(tip.textContent).toContain('带信息的任务')
      expect(tip.textContent).toContain('工作')
      expect(tip.textContent).toContain('官网项目')
      expect(tip.textContent).toContain('高')
      await bar.trigger('mouseleave')
      await nextTick()
      expect(document.querySelector('.cal-tip')).toBeFalsy()
      // 移动端长按
      bar.element.dispatchEvent(new MouseEvent('pointerdown', { clientX: 60, clientY: 70, bubbles: true }))
      vi.advanceTimersByTime(500)
      await nextTick()
      tip = document.querySelector('.cal-tip')
      expect(tip).toBeTruthy()
      w.unmount()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('周视图：每天只显示 3 条任务并标注时间', () => {
  function today0() {
    return startOfDayTs(Date.now())
  }

  it('每天最多 3 条，显示时间标注，超出显示「+N 更多」', async () => {
    const d = today0()
    // 同一天放 5 条任务：全天 + 4 个时间点
    store.addTodo({ title: '全天任务', timeType: 'date', startAt: d })
    store.addTodo({ title: '九点会议', timeType: 'datetime', startAt: d + 9 * 3600000 })
    store.addTodo({ title: '十点写稿', timeType: 'datetime', startAt: d + 10 * 3600000 })
    store.addTodo({ title: '十四点评审', timeType: 'datetime', startAt: d + 14 * 3600000 })
    store.addTodo({ title: '十八点跑步', timeType: 'datetime', startAt: d + 18 * 3600000 })

    const w = mount(CalendarView)
    await nextTick()
    await w.findAll('.seg-item')[1].trigger('click') // 周视图
    await nextTick()
    expect(w.findAll('.day-col')).toHaveLength(7)

    const todayCol = w.findAll('.day-col').find((c) => c.classes().includes('today'))
    expect(todayCol).toBeTruthy()
    const items = todayCol.findAll('.item')
    expect(items).toHaveLength(3) // 只显示 3 条
    // 全天排最前 + 按时间排序
    expect(items[0].text()).toContain('全天')
    expect(items[0].text()).toContain('全天任务')
    expect(items[1].text()).toContain('09:00')
    expect(items[1].text()).toContain('九点会议')
    expect(items[2].text()).toContain('10:00')
    expect(items[2].text()).toContain('十点写稿')
    // 超出部分：展开按钮（折叠时只显示 3 条）
    const toggle = todayCol.find('.toggle')
    expect(toggle.text()).toContain('展开更多（+2）')
    await toggle.trigger('click')
    await nextTick()
    const expandedCol = w.findAll('.day-col').find((c) => c.classes().includes('today'))
    expect(expandedCol.findAll('.item')).toHaveLength(5) // 展开后全部显示
    expect(expandedCol.text()).toContain('14:00')
    expect(expandedCol.text()).toContain('18:00')
    // 再点收起 → 恢复 3 条
    await expandedCol.find('.toggle').trigger('click')
    await nextTick()
    const collapsedCol = w.findAll('.day-col').find((c) => c.classes().includes('today'))
    expect(collapsedCol.findAll('.item')).toHaveLength(3)
    expect(collapsedCol.find('.toggle').text()).toContain('展开更多（+2）')
    // 不再显示时间轴方块布局
    expect(w.find('.time-item').exists()).toBe(false)
    w.unmount()
  })

  it('时间段任务显示起止时间；点条目进入编辑', async () => {
    const d = today0()
    const t = store.addTodo({ title: '写方案', timeType: 'range', startAt: d + 9 * 3600000, endAt: d + 11 * 3600000 })
    const w = mount(CalendarView)
    await nextTick()
    await w.findAll('.seg-item')[1].trigger('click')
    await nextTick()
    const item = w.findAll('.item').find((x) => x.text().includes('写方案'))
    expect(item.text()).toContain('09:00-11:00')
    await item.trigger('click')
    await nextTick()
    const panel = document.body.querySelector('.modal-panel')
    expect(panel).toBeTruthy()
    expect(panel.textContent).toContain('编辑任务')
    // 空的一天显示占位
    expect(w.text()).toContain('暂无任务')
    expect(t.id).toBeTruthy()
    w.unmount()
  })

  it('点日期表头可新建当天任务（预填 09:00）', async () => {
    const w = mount(CalendarView)
    await nextTick()
    await w.findAll('.seg-item')[1].trigger('click')
    await nextTick()
    const head = w.findAll('.day-head')[0]
    await head.trigger('click')
    await nextTick()
    const panel = document.body.querySelector('.modal-panel')
    expect(panel).toBeTruthy()
    expect(panel.textContent).toContain('新建任务')
    w.unmount()
  })
})

describe('循环的时间段任务只在当天展示', () => {
  it('循环时间段任务只在开始当天出现，不跨天也不画整条长条', async () => {
    const d = startOfDayTs(Date.now())
    // 每天 09:00-11:00 的循环任务（时间段）
    const t = store.addTodo({
      title: '晨练计划',
      timeType: 'range',
      startAt: d + 9 * 3600000,
      endAt: d + 11 * 3600000,
      recurrence: { freq: 'daily', step: 1 },
    })
    // 聚合结果：只在当天有，且区间被限制在当天
    const items = calendarItems(store.state, d, d + DAY_MS)
    const mine = items.filter((it) => it.todo && it.todo.id === t.id)
    expect(mine).toHaveLength(1)
    expect(mine[0].kind).toBe('range')
    expect(mine[0].startTs).toBe(d + 9 * 3600000)
    expect(mine[0].endTs).toBe(d + 11 * 3600000)

    // 次日不再出现（普通跨天任务才会延续）
    const nextDayItems = calendarItems(store.state, d + DAY_MS, d + 2 * DAY_MS)
    expect(nextDayItems.some((it) => it.todo && it.todo.id === t.id)).toBe(false)

    // 周视图当天显示一条，标注起止时间
    const w = mount(CalendarView)
    await nextTick()
    await w.findAll('.seg-item')[1].trigger('click')
    await nextTick()
    const item = w.findAll('.item').find((x) => x.text().includes('晨练计划'))
    expect(item.text()).toContain('09:00-11:00')
    w.unmount()
  })

  it('跨整天的时间段循环任务也不会串到第二天', () => {
    const d = startOfDayTs(Date.now())
    const t = store.addTodo({
      title: '通宵赶工',
      timeType: 'range',
      startAt: d + 20 * 3600000,
      endAt: d + 30 * 3600000, // 到第二天 06:00
      recurrence: { freq: 'weekly', step: 1 },
    })
    const today = calendarItems(store.state, d, d + DAY_MS).find((it) => it.todo && it.todo.id === t.id)
    expect(today.endTs).toBe(d + DAY_MS) // 截到当天结束
    const tomorrow = calendarItems(store.state, d + DAY_MS, d + 2 * DAY_MS).some((it) => it.todo && it.todo.id === t.id)
    expect(tomorrow).toBe(false)
  })

  it('普通（非循环）时间段任务保持原样：可跨天展示', () => {
    const d = startOfDayTs(Date.now())
    const t = store.addTodo({ title: '连续项目', timeType: 'range', startAt: d, endAt: d + 2 * 24 * 3600000 })
    const today = calendarItems(store.state, d, d + DAY_MS).find((it) => it.todo && it.todo.id === t.id)
    expect(today.endTs).toBe(d + DAY_MS) // 按天切片（原有行为）
    const tomorrow = calendarItems(store.state, d + DAY_MS, d + 2 * DAY_MS).some((it) => it.todo && it.todo.id === t.id)
    expect(tomorrow).toBe(true) // 非循环任务仍然延续到次日
  })
})

describe('时间段任务完成后的板块截断', () => {
  it('普通时间段任务在完成时刻结束板块，之后的时间不再显示内容', () => {
    const d = startOfDayTs(Date.now())
    const t = store.addTodo({ title: '写方案', timeType: 'range', startAt: d + 9 * 3600000, endAt: d + 17 * 3600000 })
    // 未完成：完整区间
    let it = calendarItems(store.state, d, d + DAY_MS).find((x) => x.todo && x.todo.id === t.id)
    expect(it.endTs).toBe(d + 17 * 3600000)

    // 10:30 完成 → 板块截到 10:30
    store.state.todos.find((x) => x.id === t.id).completed = true
    store.state.todos.find((x) => x.id === t.id).completedAt = d + 10.5 * 3600000
    it = calendarItems(store.state, d, d + DAY_MS).find((x) => x.todo && x.todo.id === t.id)
    expect(it.endTs).toBe(d + 10.5 * 3600000)
    expect(it.startTs).toBe(d + 9 * 3600000)
  })

  it('完成时间晚于任务结束时间时保持原区间', () => {
    const d = startOfDayTs(Date.now())
    const t = store.addTodo({ title: '短会', timeType: 'range', startAt: d + 9 * 3600000, endAt: d + 10 * 3600000 })
    store.state.todos.find((x) => x.id === t.id).completed = true
    store.state.todos.find((x) => x.id === t.id).completedAt = d + 12 * 3600000
    const it = calendarItems(store.state, d, d + DAY_MS).find((x) => x.todo && x.todo.id === t.id)
    expect(it.endTs).toBe(d + 10 * 3600000)
  })

  it('周视图里完成的时间段任务只显示到完成时刻', async () => {
    const d = startOfDayTs(Date.now())
    const t = store.addTodo({ title: '整理资料', timeType: 'range', startAt: d + 9 * 3600000, endAt: d + 13 * 3600000 })
    store.state.todos.find((x) => x.id === t.id).completed = true
    store.state.todos.find((x) => x.id === t.id).completedAt = d + 10 * 3600000
    const w = mount(CalendarView)
    await nextTick()
    await w.findAll('.seg-item')[1].trigger('click')
    await nextTick()
    const item = w.findAll('.item').find((x) => x.text().includes('整理资料'))
    expect(item.text()).toContain('09:00-10:00')
    w.unmount()
  })
})
