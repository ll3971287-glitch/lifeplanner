import { DAY_MS, startOfDayTs, endOfDayTs, isSameDayTs, fmtDate, startOfWeekTs } from './utils/date.js'
import { daysLeft as foodDaysLeft, NEAR_DAYS as FOOD_NEAR_DAYS } from './foodMeta.js'
import { conditionLabel, shopRate, shopDebtRule } from './rewardMeta.js'
import { allowedOnDay } from './timeMeta.js'

// ---------- 待办 ----------

export function todoOverdue(t, nowTs = Date.now()) {
  if (t.completed) return false
  // 推迟（宽限）期内不算逾期：到 snoozeUntil 仍未完成则恢复逾期判定
  if (t.snoozeUntil != null && nowTs < t.snoozeUntil) return false
  switch (t.timeType) {
    case 'date':
      return t.startAt != null && endOfDayTs(t.startAt) < nowTs
    case 'datetime':
      return t.startAt != null && t.startAt < nowTs
    case 'range':
      // 跨天任务：结束日期当天（含）都算正常，超过结束日才逾期
      return t.endAt != null && endOfDayTs(t.endAt) < nowTs
    default:
      return false
  }
}

export function todoActiveOnDay(t, dayTs) {
  switch (t.timeType) {
    case 'date':
      return t.startAt != null && isSameDayTs(t.startAt, dayTs)
    case 'datetime':
      return t.startAt != null && isSameDayTs(t.startAt, dayTs)
    case 'range':
      return t.startAt != null && t.endAt != null && t.startAt < dayTs + DAY_MS && t.endAt >= dayTs
    default:
      return false
  }
}

// 任务的时间安排与 [fromTs, toTsExclusive) 有交集（用于周/月视图过滤）
export function todoActiveInRange(t, fromTs, toTsExclusive) {
  if (t.startAt == null) return false
  switch (t.timeType) {
    case 'date':
    case 'datetime':
      return t.startAt >= fromTs && t.startAt < toTsExclusive
    case 'range':
      return t.endAt != null && t.startAt < toTsExclusive && t.endAt >= fromTs
    default:
      return false
  }
}

// 归档箱：已完成或已取消的任务
export function isArchived(t) {
  return !!(t.completed || t.canceled)
}

// 随想：只在待办页「随想」分类里展示，其它列表/日历/标签页都不出现
export function isFleeting(t) {
  return !!(t && t.fleeting)
}

export function selectDueTodos(todos, mode, nowTs = Date.now()) {
  const open = todos.filter((t) => !isArchived(t) && !isFleeting(t))
  if (mode === 'overdue') return open.filter((t) => todoOverdue(t, nowTs))
  if (mode === 'today') {
    const d = startOfDayTs(nowTs)
    return open.filter((t) => todoActiveOnDay(t, d))
  }
  if (mode === 'week') {
    const ws = startOfWeekTs(nowTs)
    return open.filter((t) => todoActiveInRange(t, ws, ws + 7 * DAY_MS))
  }
  if (mode === 'month') {
    const d = new Date(nowTs)
    const ms = new Date(d.getFullYear(), d.getMonth(), 1).getTime()
    const me = new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime()
    return open.filter((t) => todoActiveInRange(t, ms, me))
  }
  return open
}

// 归档箱列表：按完成/取消时间倒序
export function archivedTodos(state) {
  return state.todos
    .filter((t) => isArchived(t) && !isFleeting(t))
    .sort((a, b) => (b.completedAt || b.canceledAt || 0) - (a.completedAt || a.canceledAt || 0))
}

export function todoRoots(todos) {
  return todos.filter((t) => !t.parentId).sort((a, b) => (a.order || 0) - (b.order || 0))
}

export const PRIORITY_WEIGHT = { high: 0, medium: 1, low: 2, none: 3 }

// 排序模式：custom(手拖顺序) / time(时间，无时间最后) / priority(高→中→低→无)
export function compareTasksByMode(a, b, mode) {
  if (mode !== 'time' && mode !== 'priority') return (a.order || 0) - (b.order || 0)
  const da = a.completed ? 1 : 0
  const db = b.completed ? 1 : 0
  if (da !== db) return da - db
  const at = a.startAt == null ? Infinity : a.startAt
  const bt = b.startAt == null ? Infinity : b.startAt
  if (mode === 'priority') {
    const diff = PRIORITY_WEIGHT[a.priority || 'none'] - PRIORITY_WEIGHT[b.priority || 'none']
    if (diff) return diff
    if (at !== bt) return at - bt
    return (a.order || 0) - (b.order || 0)
  }
  if (at !== bt) return at - bt
  return (a.order || 0) - (b.order || 0)
}

export function todoChildren(todos, parentId) {
  return todos.filter((t) => t.parentId === parentId).sort((a, b) => (a.order || 0) - (b.order || 0))
}

export function subtreeStats(todos, id) {
  let total = 0
  let done = 0
  const stack = [id]
  while (stack.length) {
    const pid = stack.pop()
    for (const t of todos) {
      if (t.parentId === pid) {
        total += 1
        if (t.completed) done += 1
        stack.push(t.id)
      }
    }
  }
  return { total, done, allDone: total > 0 && done === total }
}

export function subtreeIds(todos, id) {
  const out = [id]
  const stack = [id]
  while (stack.length) {
    const pid = stack.pop()
    for (const t of todos) {
      if (t.parentId === pid) {
        out.push(t.id)
        stack.push(t.id)
      }
    }
  }
  return out
}

// 返回树中“自身命中或含命中后代”的节点集合（用于树形过滤渲染）
export function visibleTreeSet(todos, hitIds) {
  const childrenOf = new Map()
  for (const t of todos) {
    if (t.parentId) {
      if (!childrenOf.has(t.parentId)) childrenOf.set(t.parentId, [])
      childrenOf.get(t.parentId).push(t)
    }
  }
  const visible = new Set()
  const containsHit = (id) => {
    let any = hitIds.has(id)
    for (const c of childrenOf.get(id) || []) {
      if (containsHit(c.id)) any = true
    }
    if (any) visible.add(id)
    return any
  }
  for (const t of todos) {
    if (!t.parentId) containsHit(t.id)
  }
  return visible
}

export function todayCompletedCount(state, nowTs = Date.now()) {
  const d = startOfDayTs(nowTs)
  return state.todos.filter((t) => t.completed && t.completedAt != null && t.completedAt >= d && t.completedAt < d + DAY_MS).length
}

export function dueSoonItems(state, nowTs = Date.now(), windowMs = 48 * 3600000) {
  const out = []
  for (const t of state.todos) {
    if (t.completed) continue
    if ((t.timeType === 'datetime' || t.timeType === 'range') && t.startAt != null && t.startAt >= nowTs && t.startAt <= nowTs + windowMs) {
      out.push({ kind: 'todo', at: t.startAt, title: t.title, id: t.id, item: t })
    }
  }
  for (const p of state.projects) {
    if (!p.completed && p.deadline != null && p.deadline >= nowTs && p.deadline <= nowTs + windowMs) {
      out.push({ kind: 'project', at: p.deadline, title: p.name, id: p.id, item: p })
    }
  }
  return out.sort((a, b) => a.at - b.at)
}

// ---------- 项目 ----------

export function projectSubTasks(state, projectId) {
  // 统一模型：项目任务 = 挂在项目下的普通待办（项目内顶层任务）
  return state.todos.filter((t) => t.projectId === projectId && !t.parentId).sort((a, b) => (a.order || 0) - (b.order || 0))
}

export function projectTodos(state, projectId) {
  return state.todos.filter((t) => t.projectId === projectId && !t.canceled)
}

export function projectStats(state, projectId) {
  const proj = projectById(state, projectId)
  const projectTodosList = projectTodos(state, projectId)
  const doneList = projectTodosList.filter((t) => t.completed)
  const done = doneList.length
  const total = projectTodosList.length
  const mode = proj && proj.progressMode === 'hours' ? 'hours' : 'count'
  if (mode === 'hours') {
    const totalWork = Math.max(0, Number(proj.totalWorkload) || 0)
    const doneWork = doneList.reduce((a, t) => a + (Number(t.estimatedHours) || 0), 0)
    const pct =
      totalWork > 0
        ? Math.min(100, Math.round((doneWork / totalWork) * 100))
        : total
          ? Math.min(100, Math.round((done / total) * 100))
          : 0
    const allDone = totalWork > 0 ? doneWork >= totalWork : total > 0 && done === total
    return { total, done, pct, allDone, mode, doneWork, totalWork, unit: proj.workloadUnit || '小时', planTotal: 0, denom: totalWork }
  }
  // 按任务数量统计：分母 = 用户预设的任务总量；未设置时回退为当前已建任务数
  const planTotal = Math.max(0, Number(proj && proj.totalWorkload) || 0)
  const denom = planTotal > 0 ? planTotal : total
  const pct = denom ? Math.min(100, Math.round((done / denom) * 100)) : 0
  const allDone = denom > 0 && done >= denom
  return { total, done, pct, allDone, mode, doneWork: 0, totalWork: 0, unit: '', planTotal, denom }
}

export function fmtWork(n) {
  const v = Number(n) || 0
  return Number.isInteger(v) ? String(v) : v.toFixed(1)
}

export function projectProgressText(state, projectId) {
  const st = projectStats(state, projectId)
  if (st.mode === 'hours') return `${fmtWork(st.doneWork)}/${fmtWork(st.totalWork)} ${st.unit}`
  if (st.planTotal > 0) return `${st.done}/${st.planTotal} 任务`
  return `${st.done}/${st.total} 子任务`
}

export function activeProjects(state) {
  return state.projects.filter((p) => !p.completed).sort((a, b) => (a.order || 0) - (b.order || 0))
}

export function archivedProjects(state) {
  return state.projects.filter((p) => p.completed).sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0))
}

export function onHomeSubTasks(state) {
  // 兼容保留：项目任务可直接出现在首页；普通任务无 projectId 不计入
  const active = new Set(activeProjects(state).map((p) => p.id))
  return state.todos.filter((t) => t.projectId && t.onHome && !t.completed && active.has(t.projectId)).sort((a, b) => (a.startAt || 0) - (b.startAt || 0))
}

export function subTaskOverdue(s, nowTs = Date.now()) {
  return todoOverdue(s, nowTs)
}

export function projectOverdue(p, nowTs = Date.now()) {
  if (p.completed || p.deadline == null) return false
  return endOfDayTs(p.deadline) < nowTs
}

export function projectById(state, id) {
  return state.projects.find((p) => p.id === id) || null
}

// ---------- 专注 ----------

export function sessionsOnDay(sessions, dayTs) {
  const s = startOfDayTs(dayTs)
  return sessions.filter((x) => x.startAt != null && x.startAt >= s && x.startAt < s + DAY_MS)
}

export function todayFocusStats(sessions, nowTs = Date.now()) {
  const list = sessionsOnDay(sessions, nowTs)
  return {
    count: list.length,
    minutes: list.reduce((a, s) => a + (s.durationMin || 0), 0),
  }
}

export function sessionsOfTarget(sessions, targetType, targetId) {
  return sessions
    .filter((s) => s.targetType === targetType && s.targetId === targetId)
    .sort((a, b) => b.startAt - a.startAt)
}

// ---------- 打卡 ----------

export function checkinActive(c, nowTs = Date.now()) {
  const d = startOfDayTs(nowTs)
  if (c.startDate != null && d < startOfDayTs(c.startDate)) return false
  if (c.endDate != null && d > endOfDayTs(c.endDate)) return false
  return true
}

export function indexCheckinRecords(records, checkinId) {
  const map = {}
  for (const r of records) {
    if (r.checkinId !== checkinId) continue
    const k = fmtDate(r.at)
    if (!map[k]) map[k] = []
    map[k].push(r)
  }
  return map
}

export function dayRecordStats(map, dayTs) {
  const rs = map[fmtDate(dayTs)] || []
  let counts = 0
  let totalDuration = 0
  for (const r of rs) {
    counts += r.count || 0
    totalDuration += r.durationMin || 0
  }
  return { counts, totalDuration, records: rs.length }
}

export function checkinDayMet(c, map, dayTs) {
  const s = dayRecordStats(map, dayTs)
  // 时长型：次数与时长达标（兼容旧数据 rule 缺省）
  if (c.fixedDurationMin != null) {
    if (s.counts < c.dailyTargetCount) return false
    if (s.totalDuration < c.dailyTargetCount * c.fixedDurationMin) return false
    return true
  }
  // 计数模式
  if (c.rule === 'count') {
    if (c.countUnlimited) return s.counts > 0
    return s.counts >= (c.dailyTargetCount || 1)
  }
  return s.counts >= (c.dailyTargetCount || 1)
}

export function checkinTodayProgressText(c, stat) {
  if (c.fixedDurationMin != null) {
    return `${stat.totalDuration}/${c.dailyTargetCount * c.fixedDurationMin} 分钟`
  }
  if (c.rule === 'count' && c.countUnlimited) return `${stat.counts} ${c.unit}`
  return `${stat.counts}/${c.dailyTargetCount} ${c.unit}`
}

export function checkinStreak(c, map, nowTs = Date.now()) {
  let streak = 0
  let day = startOfDayTs(nowTs)
  if (!checkinDayMet(c, map, day)) day -= DAY_MS
  while (checkinDayMet(c, map, day)) {
    streak += 1
    day -= DAY_MS
  }
  return streak
}

// 图表序列：从起始日往后逐天（含起始日与今天），横轴左→右按时间递增
export function chartDailySeries(map, fromDayTs, dayCount) {
  const arr = []
  for (let i = 0; i < dayCount; i += 1) {
    const day = fromDayTs + i * DAY_MS
    const st = dayRecordStats(map, day)
    arr.push({ ts: day, counts: st.counts, duration: st.totalDuration, records: st.records })
  }
  return arr
}

export function checkinStatsRange(c, map, fromTs, toTsExclusive) {
  let totalDays = 0
  let metDays = 0
  let totalCounts = 0
  let totalDuration = 0
  let day = startOfDayTs(fromTs)
  const end = startOfDayTs(toTsExclusive - 1)
  while (day <= end) {
    const st = dayRecordStats(map, day)
    totalDays += 1
    totalCounts += st.counts
    totalDuration += st.totalDuration
    if (checkinDayMet(c, map, day)) metDays += 1
    day += DAY_MS
  }
  return { totalDays, metDays, totalCounts, totalDuration, metRate: totalDays ? Math.round((metDays / totalDays) * 100) : 0 }
}

export function checkinTodayList(state, nowTs = Date.now()) {
  return state.checkins.filter((c) => !c.archived).map((c) => {
    const map = indexCheckinRecords(state.checkinRecords, c.id)
    const day = startOfDayTs(nowTs)
    const met = checkinDayMet(c, map, day)
    const st = dayRecordStats(map, day)
    return {
      checkin: c,
      stat: st,
      met,
      streak: checkinStreak(c, map, nowTs),
      active: checkinActive(c, nowTs),
    }
  })
}

export function pinnedCheckinCount(state) {
  return (state.checkins || []).filter((c) => c.pinned).length
}

// 已归档的打卡项目（按归档时间倒序）
export function archivedCheckins(state) {
  return state.checkins
    .filter((c) => c.archived)
    .sort((a, b) => (b.archivedAt || 0) - (a.archivedAt || 0))
}

export function todayMetCount(state, nowTs = Date.now()) {
  const day = startOfDayTs(nowTs)
  let met = 0
  for (const c of state.checkins) {
    if (c.archived) continue
    const map = indexCheckinRecords(state.checkinRecords, c.id)
    if (checkinDayMet(c, map, day)) met += 1
  }
  return met
}

// ---------- 日历聚合 ----------

export function calendarItems(state, startTs, endTsExclusive) {
  const items = []
  for (const t of state.todos) {
    if (t.canceled || isFleeting(t)) continue
    if (t.timeType === 'date') {
      if (t.startAt != null && t.startAt >= startTs && t.startAt < endTsExclusive) {
        items.push({ kind: 'allDay', id: t.id, ts: t.startAt, ref: 'todo', todo: t })
      }
    } else if (t.timeType === 'datetime') {
      if (t.startAt != null && t.startAt >= startTs && t.startAt < endTsExclusive) {
        items.push({ kind: 'point', id: t.id, ts: t.startAt, ref: 'todo', todo: t })
      }
    } else if (t.timeType === 'range') {
      if (t.startAt != null && t.endAt != null) {
        let endLimit = t.endAt
        // 循环的时间段任务：只在匹配到的当天展示（不产生跨天/整条时间段任务）
        if (t.recurrence) endLimit = Math.min(endLimit, startOfDayTs(t.startAt) + DAY_MS)
        // 已完成的时间段任务：板块在完成时刻结束，之后的时间不再显示内容
        if (t.completed && t.completedAt != null) endLimit = Math.min(endLimit, t.completedAt)
        const s = Math.max(t.startAt, startTs)
        const e = Math.min(endLimit, endTsExclusive)
        if (s < e) {
          items.push({ kind: 'range', id: t.id, ts: s, startTs: s, endTs: e, ref: 'todo', todo: t })
        }
      }
    }
  }
  for (const se of state.sessions) {
    if (se.startAt != null && se.startAt >= startTs && se.startAt < endTsExclusive) {
      items.push({ kind: 'session', id: se.id, ts: se.startAt, endTs: se.endAt || se.startAt, ref: 'session', session: se })
    }
  }
  // 未来蓝图：默认不在日历显示；开关开启后仅做提示展示（非待办）
  if (state.settings.showBlueprintsOnCalendar) {
    for (const b of state.blueprints) {
      const endTs = b.goalEndTs != null ? b.goalEndTs : b.goalDateTs
      if (endTs == null || b.status === 'paused' || b.status === 'done') continue
      items.push({ kind: 'allDay', ref: 'blueprint', id: b.id, ts: startOfDayTs(endTs), blueprint: b })
    }
  }
  // 附带项目名，便于日历上展示归属
  for (const it of items) {
    if (it.todo && it.todo.projectId) {
      const p = state.projects.find((x) => x.id === it.todo.projectId)
      if (p) it.pName = p.name
    }
  }
  return items.sort((a, b) => a.ts - b.ts)
}

// ---------- 标签 ----------

export function tagCounts(state) {
  const c = {}
  for (const tg of state.tags) c[tg.id] = { todo: 0, project: 0, sub: 0 }
  const bump = (arr, key) => {
    for (const it of arr) {
      for (const id of it.tagIds || []) if (c[id]) c[id][key] += 1
    }
  }
  bump(state.todos.filter((t) => !t.projectId), 'todo')
  bump(state.projects, 'project')
  bump(state.todos.filter((t) => t.projectId), 'sub')
  return c
}

export function tagEntities(state, tagId) {
  const has = (it) => (it.tagIds || []).includes(tagId)
  return {
    todos: state.todos.filter((t) => has(t) && !t.projectId && !isFleeting(t)),
    projects: state.projects.filter(has),
    subTasks: state.todos.filter((t) => has(t) && !!t.projectId && !isFleeting(t)),
  }
}

export function tagOf(state, tagId) {
  return state.tags.find((t) => t.id === tagId) || null
}

export function tagsOf(state, tagIds) {
  const map = {}
  for (const t of state.tags) map[t.id] = t
  return (tagIds || []).map((id) => map[id]).filter(Boolean)
}

// ---------- 复盘 ----------

export function reviewsFor(state, type) {
  return state.reviews
    .filter((r) => r.type === type)
    .sort((a, b) => (b.periodDate || 0) - (a.periodDate || 0))
}

export function reviewExistsForPeriod(state, type, anchorTs) {
  return state.reviews.some((r) => r.type === type && r.periodDate === anchorTs)
}

export function completedTodosInRange(state, startTs, endTsExclusive) {
  return state.todos
    .filter((t) => t.completed && t.completedAt != null && t.completedAt >= startTs && t.completedAt < endTsExclusive)
    .sort((a, b) => b.completedAt - a.completedAt)
}

export function archivedProjectsInRange(state, startTs, endTsExclusive) {
  return state.projects
    .filter((p) => p.completed && p.completedAt != null && p.completedAt >= startTs && p.completedAt < endTsExclusive)
    .sort((a, b) => b.completedAt - a.completedAt)
}

// ---------- 目标 ----------

export function goalsOf(state, year, scope, index) {
  return state.goals
    .filter((g) => g.year === year && g.scope === scope && g.index === index)
    .sort((a, b) => (a.order || 0) - (b.order || 0))
}

export function goalProgress(state, year, scope, index) {
  const list = goalsOf(state, year, scope, index)
  return { done: list.filter((g) => g.done).length, total: list.length }
}

// 某一年某周期范围内（月度=当年全部月目标；季度=4 个季度目标）
export function goalsInYear(state, year, scope) {
  return state.goals.filter((g) => g.year === year && g.scope === scope)
}

export function goalNoteOf(state, year, scope, index) {
  return state.goalNotes[`${scope}-${year}-${index}`] || ''
}

// 复盘关联的目标（只读引用；已删除的自动忽略）
export function reviewGoals(state, review) {
  const ids = (review && review.goals) || []
  return ids.map((id) => state.goals.find((g) => g.id === id)).filter(Boolean)
}

// ---------- 书影音 ----------

export function mediaOf(state, category) {
  return state.mediaItems
    .filter((m) => m.category === category)
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
}

export function mediaCounts(state) {
  const out = {}
  for (const m of state.mediaItems) out[m.category] = (out[m.category] || 0) + 1
  return out
}

export function mediaFavorites(state, category) {
  return state.mediaItems
    .filter((m) => m.category === category && m.favorite && m.status === 'todo')
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
}

export function mediaCategoryStats(state, category) {
  const list = state.mediaItems.filter((m) => m.category === category)
  const done = list.filter((m) => m.status === 'done').length
  return {
    total: list.length,
    done,
    doing: list.filter((m) => m.status === 'doing').length,
    todo: list.filter((m) => m.status === 'todo').length,
    paused: list.filter((m) => m.status === 'paused').length,
    rate: list.length ? Math.round((done / list.length) * 100) : 0,
  }
}

// 时间线条目时间戳：完结 → 开始 → 最近更新
export function mediaTimelineTs(m) {
  return m.endDate || m.startDate || m.updatedAt || m.createdAt || 0
}

// 全部记录按时间倒序（时间线视图）
export function mediaTimeline(state) {
  return [...state.mediaItems].sort((a, b) => mediaTimelineTs(b) - mediaTimelineTs(a))
}

// 数据总览：总体与各品类数量 / 完成率
export function mediaOverview(state) {
  const keys = ['book', 'movie', 'series', 'anime', 'game']
  const byCat = keys.map((key) => {
    const list = state.mediaItems.filter((m) => m.category === key)
    const done = list.filter((m) => m.status === 'done').length
    return { key, total: list.length, done, rate: list.length ? Math.round((done / list.length) * 100) : 0 }
  })
  const total = state.mediaItems.length
  const done = state.mediaItems.filter((m) => m.status === 'done').length
  return { total, done, rate: total ? Math.round((done / total) * 100) : 0, byCat }
}

// 年度 TOP 排行（已完成且有评分；year 为 null 时统计全部时间）
export function mediaTopRated(state, year = null) {
  const list = state.mediaItems.filter((m) => {
    if (m.status !== 'done' || !(Number(m.rating) > 0)) return false
    if (year == null) return true
    const ts = m.endDate || m.startDate
    return ts != null && new Date(ts).getFullYear() === year
  })
  return list
    .sort((a, b) => Number(b.rating) - Number(a.rating) || (b.endDate || 0) - (a.endDate || 0))
    .slice(0, 5)
}

// 某时间范围内有起止记录的书影音（复盘联动）
export function mediaInRange(state, fromTs, toTsExclusive) {
  return state.mediaItems
    .filter((m) => {
      const ts = m.endDate || m.startDate
      return ts != null && ts >= fromTs && ts < toTsExclusive
    })
    .sort((a, b) => mediaTimelineTs(b) - mediaTimelineTs(a))
}

// 首页「最近在看」：优先进行中的记录，没有则取最近更新的
export function recentMedia(state, limit = 5) {
  const doing = state.mediaItems
    .filter((m) => m.status === 'doing')
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
  if (doing.length) return doing.slice(0, limit)
  return [...state.mediaItems].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, limit)
}

// ---------- 食物储存 ----------

// 默认按过期时间由近到远（无过期时间的排最后）
export function foodList(state, { place = '', opened = '', status = 'stored' } = {}) {
  return state.foodItems
    .filter((f) => {
      if (status && f.status !== status) return false
      if (place && f.place !== place) return false
      if (opened !== '' && opened !== null && !!f.opened !== !!opened) return false
      return true
    })
    .sort((a, b) => {
      if (a.expireAt == null && b.expireAt == null) return (b.updatedAt || 0) - (a.updatedAt || 0)
      if (a.expireAt == null) return 1
      if (b.expireAt == null) return -1
      return a.expireAt - b.expireAt
    })
}

// 临期 / 过期提醒（仅在库条目）
export function foodAlerts(state, nowTs = Date.now()) {
  const stored = state.foodItems.filter((f) => f.status === 'stored')
  const over = []
  const near = []
  for (const f of stored) {
    const left = foodDaysLeft(f.expireAt, nowTs)
    if (left == null) continue
    if (left < 0) over.push(f)
    else if (left <= FOOD_NEAR_DAYS) near.push(f)
  }
  over.sort((a, b) => a.expireAt - b.expireAt)
  near.sort((a, b) => a.expireAt - b.expireAt)
  return { over, near }
}

// 周期内消耗 / 丢弃数量
export function foodStats(state, fromTs, toTsExclusive) {
  let consumed = 0
  let discarded = 0
  for (const f of state.foodItems) {
    if (f.consumedAt != null && f.consumedAt >= fromTs && f.consumedAt < toTsExclusive) consumed += 1
    if (f.discardedAt != null && f.discardedAt >= fromTs && f.discardedAt < toTsExclusive) discarded += 1
  }
  return { consumed, discarded }
}

// ---------- 兑换商店 ----------

// 历史累计产出：专注分钟 → 金币、已完成任务 → 金币、打卡记录 → 金币、打卡专注时长 → 金币、复盘 → 金币
export function shopIncome(state, nowTs = Date.now()) {
  const focusMin = state.sessions.reduce((a, s) => a + (s.durationMin || 0), 0)
  const todoCount = state.todos.filter((t) => t.completed && !t.canceled).length
  const checkinRecords = state.checkinRecords || []
  const checkinCount = checkinRecords.length
  // 打卡自带的专注时长（时长型打卡，如跑步 30 分钟）；番茄自动生成的记录不重复计
  const checkinFocusMin = checkinRecords.reduce((a, r) => a + (r.fromFocus ? 0 : r.durationMin || 0), 0)
  const reviewCount = (state.reviews || []).length
  const rate = shopRate(state.settings)
  const coins = Math.round(
    (focusMin + checkinFocusMin) * rate.coinPerFocusMin +
      todoCount * rate.coinPerTodo +
      checkinCount * rate.coinPerCheckin +
      reviewCount * rate.coinPerReview
  )
  return { focusMin, todoCount, checkinCount, checkinFocusMin, reviewCount, coins, rate, nowTs }
}

export function shopSpent(state) {
  return (state.rewardRedemptions || []).reduce((a, r) => a + (r.cost || 0), 0)
}

// 预估预算合计：奖励预估预算 + 其他预算，仅作展示记录
export function shopRewardBudgetTotal(state) {
  return (state.rewards || []).reduce((a, r) => a + (Number(r.budget) || 0), 0)
}

export function shopOtherBudgetTotal(state) {
  return (state.otherBudgets || []).reduce((a, o) => a + (Number(o.amount) || 0), 0)
}

export function shopBudgetTotal(state) {
  return shopRewardBudgetTotal(state) + shopOtherBudgetTotal(state)
}

// 当前金币余额 = 累计产出 − 已兑换消耗（允许为负：金币不足即为欠金币）
export function shopBalance(state, nowTs = Date.now()) {
  return shopIncome(state, nowTs).coins - shopSpent(state)
}

// 金币进度：距离兑换还差多少（解锁以金币为准）
export function rewardCoinProgress(state, reward) {
  const balance = shopBalance(state)
  const target = Number(reward && reward.cost) || 0
  return { current: balance, target, met: balance >= target, unit: '金币' }
}

// 额外解锁条件（可选的自定义文字条件，需手动标记达成）
export function rewardConditionMet(reward) {
  if (!reward) return true
  const text = (reward.conditionText || '').trim()
  if (!text) return true
  return !!reward.customMet
}

// 时间窗口（某日之后 / 某日之前），两端可留空表示不限
export function rewardPeriodOk(reward, nowTs = Date.now()) {
  if (!reward) return { ok: true, text: '' }
  const from = reward.unlockFrom == null ? null : startOfDayTs(reward.unlockFrom)
  const until = reward.unlockUntil == null ? null : endOfDayTs(reward.unlockUntil)
  if (from == null && until == null) return { ok: true, text: '' }
  if (from != null && until != null) {
    return { ok: nowTs >= from && nowTs <= until, text: `${fmtDate(from)} ~ ${fmtDate(until)}` }
  }
  if (from != null) return { ok: nowTs >= from, text: `${fmtDate(from)} 起可兑换` }
  return { ok: nowTs <= until, text: `${fmtDate(until)} 前可兑换` }
}

// 卡片汇总状态：期限内 + 额外条件达成即可兑换；金币不够可欠款（受欠款上限约束）
export function rewardStatus(state, reward, nowTs = Date.now()) {
  const period = rewardPeriodOk(reward, nowTs)
  const progress = rewardCoinProgress(state, reward)
  const condMet = rewardConditionMet(reward)
  const balance = shopBalance(state, nowTs)
  const redeemed = !!reward.redeemed
  const affordable = balance >= (reward.cost || 0)
  const debt = Math.max(0, (reward.cost || 0) - balance)
  const { allowDebt, maxDebt } = shopDebtRule(state.settings)
  // 超出欠款规则：不允许欠（debt>0）或超过自定义上限
  const overDebtLimit = debt > 0 && (!allowDebt || (maxDebt > 0 && debt > maxDebt))
  const unlocked = period.ok && condMet && !redeemed
  let reason = ''
  if (redeemed) reason = '已兑换'
  else if (!period.ok) reason = period.text
  else if (!condMet) reason = '额外条件未达成'
  else if (overDebtLimit) reason = allowDebt ? `超出欠款上限（最多可欠 ${maxDebt} 金币）` : '金币不足'
  else if (debt > 0) reason = `金币不足，将欠 ${debt} 金币`
  return {
    unlocked,
    canRedeem: unlocked && !overDebtLimit,
    period,
    condMet,
    progress,
    affordable,
    debt,
    overDebtLimit,
    allowDebt,
    maxDebt,
    balance,
    redeemed,
    conditionText: conditionLabel(reward),
    reason,
  }
}

// ---------- 时间板块 ----------

// 某天的时间记录（按事项汇总）：{ totalMin, byItem: { itemId: minutes } }
export function timeDayTotals(state, dayTs) {
  const s = startOfDayTs(dayTs)
  const byItem = {}
  let totalMin = 0
  for (const log of state.timeLogs || []) {
    if (log.at == null || log.at < s || log.at >= s + DAY_MS) continue
    const m = Number(log.minutes) || 0
    byItem[log.itemId] = (byItem[log.itemId] || 0) + m
    totalMin += m
  }
  return { totalMin, byItem }
}

// 单事项在某天的状态：{ min, allowed, gapLow, extra, state }
// 只有「最低时长」，没有上限（可以超时）；超出只作为提示信息，状态仍为达标
export function timeItemStats(state, item, dayTs) {
  const { byItem } = timeDayTotals(state, dayTs)
  const min = byItem[item.id] || 0
  const day = startOfDayTs(dayTs)
  // 归档 / 搁置 / 未到开始时间 → 当天不要求
  let restReason = ''
  if (item.status === 'archived') restReason = 'archived'
  else if (item.status === 'paused') restReason = 'paused'
  else if (item.startedAt != null && day < startOfDayTs(item.startedAt)) restReason = 'notStarted'
  const allowed = !restReason && allowedOnDay(item, day)
  const low = Number(item.minMin) || 0
  const gapLow = allowed && low > 0 ? Math.max(0, low - min) : 0
  const extra = allowed && low > 0 ? Math.max(0, min - low) : 0
  let st = 'ok'
  if (!allowed) st = 'rest'
  else if (gapLow > 0) st = 'low'
  // pct：相对最低时长的完成度（不封顶，超时可 >100）
  const pct = low > 0 ? Math.round((min / low) * 100) : min > 0 ? 100 : 0
  return { min, allowed, gapLow, extra, pct, restReason, state: st }
}

// 最近 days 天（含今天）的逐日序列：[{ day, totalMin, byItem }]
export function timeRangeSeries(state, days = 7, nowTs = Date.now()) {
  const today = startOfDayTs(nowTs)
  const out = []
  for (let i = days - 1; i >= 0; i -= 1) {
    const day = today - i * DAY_MS
    const { totalMin, byItem } = timeDayTotals(state, day)
    out.push({ day, totalMin, byItem })
  }
  return out
}

// 最近 days 天的「目标 vs 实际」：按设定目标分块（无目标的事项按实际时长）
// [{ item, targetMin, actualMin, ratio }]  ratio 为完成比例（0~1）
export function timeRangePlan(state, days = 1, nowTs = Date.now()) {
  const series = timeRangeSeries(state, days, nowTs)
  const actual = {}
  for (const d of series) {
    for (const [id, m] of Object.entries(d.byItem)) actual[id] = (actual[id] || 0) + m
  }
  const out = []
  for (const item of state.timeItems || []) {
    if (item.status === 'archived') continue
    const actualMin = actual[item.id] || 0
    // 周期内「要求的日子」天数（隔一天只算一半）
    let needDays = 0
    for (const d of series) {
      if (allowedOnDay(item, d.day)) needDays += 1
    }
    const targetMin = item.minMin > 0 ? item.minMin * needDays : 0
    if (!targetMin && !actualMin) continue
    out.push({
      item,
      targetMin,
      actualMin,
      ratio: targetMin ? Math.min(1, actualMin / targetMin) : 1,
    })
  }
  // 有目标的排前面（按目标大小），再按实际
  return out.sort((a, b) => (b.targetMin || b.actualMin) - (a.targetMin || a.actualMin))
}

// 最近 days 天各事项占比：[{ item, minutes, pct }]，按分钟倒序
export function timeRangeShare(state, days = 7, nowTs = Date.now()) {
  const series = timeRangeSeries(state, days, nowTs)
  const total = {}
  let sum = 0
  for (const d of series) {
    for (const [id, m] of Object.entries(d.byItem)) {
      total[id] = (total[id] || 0) + m
      sum += m
    }
  }
  return (state.timeItems || [])
    .map((item) => {
      const minutes = total[item.id] || 0
      return { item, minutes, pct: sum ? Math.round((minutes / sum) * 100) : 0 }
    })
    .filter((x) => x.minutes > 0)
    .sort((a, b) => b.minutes - a.minutes)
}

// 某天的完成度（娱乐 / 非娱乐分开统计，单日封顶 100%）
export function timeDayRatio(state, dayTs, nowTs = Date.now()) {
  const day = startOfDayTs(dayTs)
  const { byItem } = timeDayTotals(state, day)
  const acc = {
    nonEnt: { reqMin: 0, doneMin: 0 },
    ent: { reqMin: 0, doneMin: 0 },
  }
  for (const item of state.timeItems || []) {
    if (item.status === 'archived') continue
    const min = Number(item.minMin) || 0
    if (!min) continue
    // 当天不要求的（搁置 / 未开始 / 隔天不要求）不计入分母
    if (item.status === 'paused') continue
    if (item.startedAt != null && day < startOfDayTs(item.startedAt)) continue
    if (!allowedOnDay(item, day)) continue
    const bucket = item.entertainment ? acc.ent : acc.nonEnt
    const actual = byItem[item.id] || 0
    bucket.reqMin += min
    bucket.doneMin += Math.min(actual, min)
  }
  const pct = (b) => (b.reqMin > 0 ? Math.round((b.doneMin / b.reqMin) * 100) : null)
  const totalReq = acc.nonEnt.reqMin + acc.ent.reqMin
  const totalDone = acc.nonEnt.doneMin + acc.ent.doneMin
  return {
    day,
    nonEntPct: pct(acc.nonEnt),
    entPct: pct(acc.ent),
    pct: totalReq > 0 ? Math.round((totalDone / totalReq) * 100) : null,
    reqMin: totalReq,
  }
}

// 月历矩阵：每天（含娱乐/非娱乐完成度）+ 该月总计（截至今天）
export function timeMonthMatrix(state, year, month, nowTs = Date.now()) {
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  // 周一为一周第一天
  const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7
  const today = startOfDayTs(nowTs)
  const statusMap = dayStatusMap(state)
  const cells = []
  let sumReq = 0
  let sumDoneNon = 0
  let sumDoneEnt = 0
  let sumReqNon = 0
  let sumReqEnt = 0

  for (let d = 1; d <= daysInMonth; d += 1) {
    const day = new Date(year, month, d).getTime()
    const ratio = timeDayRatio(state, day, nowTs)
    cells.push({
      day,
      date: d,
      future: day > today,
      pct: ratio.pct,
      nonEntPct: ratio.nonEntPct,
      entPct: ratio.entPct,
      status: statusMap[fmtDate(day)] || null,
    })
    // 月总计：只统计已经过去的天（含今天）
    if (day > today) continue
    sumReq += ratio.reqMin
    const { byItem } = timeDayTotals(state, day)
    for (const item of state.timeItems || []) {
      if (item.status === 'archived' || item.status === 'paused') continue
      const min = Number(item.minMin) || 0
      if (!min) continue
      if (item.startedAt != null && startOfDayTs(item.startedAt) > day) continue
      if (!allowedOnDay(item, day)) continue
      const done = Math.min(byItem[item.id] || 0, min)
      if (item.entertainment) {
        sumReqEnt += min
        sumDoneEnt += done
      } else {
        sumReqNon += min
        sumDoneNon += done
      }
    }
  }

  const pctOf = (done, req) => (req > 0 ? Math.round((done / req) * 100) : null)
  return {
    year,
    month,
    firstWeekday,
    cells,
    totals: {
      pct: sumReq > 0 ? Math.round(((sumDoneNon + sumDoneEnt) / sumReq) * 100) : null,
      nonEntPct: pctOf(sumDoneNon, sumReqNon),
      entPct: pctOf(sumDoneEnt, sumReqEnt),
      reqMin: sumReq,
    },
  }
}

// ---------- 天状态 ----------
// 日期（YYYY-MM-DD）→ 该天的状态 { id, emoji, name }
export function dayStatusMap(state) {
  const byId = new Map((state.dayStatuses || []).map((s) => [s.id, s]))
  const map = {}
  for (const rec of state.dayStatusRecords || []) {
    const st = byId.get(rec.statusId)
    if (st) map[rec.date] = { id: st.id, emoji: st.emoji, name: st.name }
  }
  return map
}

// 某一天的状态（无则 null）
export function dayStatusOf(state, dayTs) {
  return dayStatusMap(state)[fmtDate(dayTs)] || null
}
