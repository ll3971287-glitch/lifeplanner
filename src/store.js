import { reactive } from 'vue'
import { db } from './db.js'
import { applyTheme } from './theme.js'
import { nextRecurrenceTs, startOfDayTs } from './utils/date.js'
import { RARITIES, TIME_HINTS } from './rewardMeta.js'
import { rewardStatus, shopBalance } from './selectors.js'

const RARITIES_KEYS = RARITIES.map((r) => r.key)
const TIME_HINT_KEYS = TIME_HINTS.map((t) => t.key)

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10)
}

export function defaultState() {
  return {
    version: 1,
    settings: {
      theme: 'ink',
      mode: 'light',
      style: 'glass',
      pomodoroFocusMin: 25,
      pomodoroBreakMin: 5,
      dailyFocusGoalMin: 120,
      navOrder: ['home', 'todos', 'time', 'projects', 'calendar'],
      homeOrder: ['todayTodos', 'weekCalendar', 'timeBoard', 'blueprints', 'projects', 'focus', 'checkins', 'dueSoon', 'reviews'],
      showProjectsOnHome: true,
      showTodayTodosOnHome: true,
      // 首页「项目进度」板块显示内容（可自定义）
      homeProjectDisplay: { progress: true, deadline: true, tags: false, category: false, count: 3 },
      showBlueprintsOnCalendar: false,
      soundOn: true,
      focusChain: {
        triggers: ['深呼吸三次，把手机放到一边', '喝一口水，戴上耳机', '把手机静音并放到看不见的地方'],
        marks: ['打开要做的文件，写下今天最重要的一件事', '开一个 5 分钟计时，先做最难的那一步', '列好这一轮的三个小目标'],
        triggerIndex: 0,
        markIndex: 0,
        reserveMin: 10,
      },
      blueprintDims: [],
      shop: { coinPerFocusMin: 1, coinPerTodo: 5 },
    },
    tags: [],
    todos: [],
    projects: [],
    projectSubTasks: [],
    checkins: [],
    checkinRecords: [],
    sessions: [],
    reviews: [],
    blueprints: [],
    relations: [],
    goals: [],
    goalNotes: {},
    mediaItems: [],
    foodItems: [],
    rewards: [],
    rewardRedemptions: [],
    otherBudgets: [],
    timeItems: [],
    timeLogs: [],
    // 天状态：可自定义的「emoji + 名字（≤2 字）」列表，以及每天选中的状态
    dayStatuses: [
      { id: uid(), emoji: '😄', name: '很好', order: 0, createdAt: 0 },
      { id: uid(), emoji: '🙂', name: '还行', order: 1, createdAt: 0 },
      { id: uid(), emoji: '😔', name: '不好', order: 2, createdAt: 0 },
    ],
    dayStatusRecords: [],
  }
}

const TODO_PATCH_KEYS = ['title', 'note', 'timeType', 'startAt', 'endAt', 'tagIds', 'parentId', 'recurrence', 'priority', 'projectId', 'estimatedHours', 'onHome', 'snoozeUntil', 'canceled', 'canceledAt', 'fleeting', 'projectLinks']
const PROJECT_PATCH_KEYS = ['name', 'desc', 'totalWorkload', 'workloadUnit', 'deadline', 'tagIds', 'completed', 'completedAt', 'progressMode', 'category', 'onHome']
const CHECKIN_PATCH_KEYS = ['name', 'unit', 'dailyTargetCount', 'fixedDurationMin', 'startDate', 'endDate', 'rule', 'countUnlimited', 'archived', 'archivedAt']
// 最多可置顶的打卡数量
export const MAX_PINNED_CHECKINS = 3
const REVIEW_PATCH_KEYS = ['type', 'periodDate', 'fields', 'goals']
const TAG_PATCH_KEYS = ['name', 'color']
const SETTINGS_KEYS = ['theme', 'mode', 'style', 'pomodoroFocusMin', 'pomodoroBreakMin', 'dailyFocusGoalMin', 'navOrder', 'homeOrder', 'showProjectsOnHome', 'showTodayTodosOnHome', 'homeProjectDisplay', 'showBlueprintsOnCalendar', 'blueprintDims', 'focusChain', 'soundOn', 'shop']
const BLUEPRINT_PATCH_KEYS = ['title', 'goalDateTs', 'goalStartTs', 'goalEndTs', 'goalText', 'dimension', 'desc', 'status', 'notes', 'noteEntries', 'level']
const RELATION_PATCH_KEYS = ['name', 'gender', 'age', 'birthYear', 'birthMonth', 'birthDay', 'place', 'affinity', 'note']
const GOAL_PATCH_KEYS = ['name', 'desc', 'done', 'year', 'scope', 'index', 'order']
const FOOD_PATCH_KEYS = ['name', 'category', 'place', 'opened', 'storedAt', 'expireAt', 'imageUrl', 'note', 'status', 'consumedAt', 'discardedAt', 'percent']
const REWARD_PATCH_KEYS = [
  'name', 'icon', 'desc', 'cost', 'budget', 'rarity', 'priceTier', 'timeHint', 'previewImage', 'previewNote',
  'conditionText', 'unlockFrom', 'unlockUntil', 'order',
]
const OTHER_BUDGET_PATCH_KEYS = ['name', 'amount', 'note', 'timeHint', 'order']
const TIME_ITEM_PATCH_KEYS = ['name', 'icon', 'color', 'freq', 'minMin', 'entertainment', 'status', 'startedAt', 'order']
const TIME_ITEM_STATUS = ['doing', 'paused', 'archived']
const TIME_FREQS = ['daily', 'alternate', 'free']
const MEDIA_PATCH_KEYS = [
  'category', 'status', 'title', 'creator', 'coverUrl', 'startDate', 'endDate', 'rating', 'tags',
  'oneLine', 'review', 'memo', 'favorite', 'progress', 'reviewNotes',
  'totalPages', 'currentPage', 'totalEpisodes', 'watchedEpisodes', 'episodeNotes',
  'playHours', 'levels', 'achievements',
]

function clampAffinity(v) {
  const n = Number(v)
  if (!Number.isFinite(n)) return 3
  return Math.max(1, Math.min(5, n))
}

function patch(obj, patchObj, keys) {
  for (const k of keys) {
    if (k in patchObj) obj[k] = patchObj[k]
  }
}

export function normalizeData(raw) {
  const def = defaultState()
  const out = { ...def }
  if (raw && typeof raw === 'object') {
    if (typeof raw.version === 'number') out.version = raw.version
    for (const arr of ['tags', 'todos', 'projects', 'projectSubTasks', 'checkins', 'checkinRecords', 'sessions', 'reviews', 'blueprints', 'relations', 'goals', 'mediaItems', 'foodItems', 'rewards', 'rewardRedemptions', 'otherBudgets', 'timeItems', 'timeLogs', 'dayStatuses', 'dayStatusRecords']) {
      if (Array.isArray(raw[arr])) out[arr] = raw[arr]
    }
    // 专注链预设：旧版单条文案自动迁移为预设列表
    const fc = out.settings && out.settings.focusChain
    if (fc && !Array.isArray(fc.triggers)) {
      out.settings.focusChain = {
        triggers: fc.triggerText ? [fc.triggerText] : [],
        marks: fc.markText ? [fc.markText] : [],
        triggerIndex: 0,
        markIndex: 0,
        reserveMin: fc.reserveMin || 10,
      }
    }
    // 未来蓝图：旧的笔记区（单段文本）迁移为「带日期的条目」
    if (Array.isArray(out.blueprints)) {
      out.blueprints = out.blueprints.map((b) => {
        if (!b || typeof b !== 'object') return b
        const entries = Array.isArray(b.noteEntries) ? b.noteEntries : []
        if (!entries.length && b.notes && String(b.notes).trim()) {
          return { ...b, noteEntries: [{ id: uid(), at: b.createdAt || Date.now(), text: String(b.notes) }] }
        }
        return Array.isArray(b.noteEntries) ? b : { ...b, noteEntries: entries }
      })
    }
    // 书影音：旧的长篇观后感（单段文本）迁移为「带日期的条目」
    if (Array.isArray(out.mediaItems)) {
      out.mediaItems = out.mediaItems.map((m) => {
        if (!m || typeof m !== 'object') return m
        const notes = Array.isArray(m.reviewNotes) ? m.reviewNotes : []
        if (!notes.length && m.review && String(m.review).trim()) {
          return {
            ...m,
            reviewNotes: [{ id: uid(), at: m.updatedAt || m.createdAt || Date.now(), text: String(m.review) }],
          }
        }
        return Array.isArray(m.reviewNotes) ? m : { ...m, reviewNotes: notes }
      })
    }
    if (raw.goalNotes && typeof raw.goalNotes === 'object' && !Array.isArray(raw.goalNotes)) {
      out.goalNotes = { ...raw.goalNotes }
    }
    if (raw.settings && typeof raw.settings === 'object') {
      out.settings = { ...def.settings, ...raw.settings }
    }
    // 首页新增「本周日历」卡片：老数据的顺序里补进去（紧跟今日计划）
    if (Array.isArray(out.settings.homeOrder) && !out.settings.homeOrder.includes('weekCalendar')) {
      const arr = [...out.settings.homeOrder]
      const idx = arr.indexOf('todayTodos')
      arr.splice(idx === -1 ? 0 : idx + 1, 0, 'weekCalendar')
      out.settings.homeOrder = arr
    }
    // 首页新增「时间」卡片：老数据顺序里补进去（放在本周日历之后）
    if (Array.isArray(out.settings.homeOrder) && !out.settings.homeOrder.includes('timeBoard')) {
      const arr = [...out.settings.homeOrder]
      const anchor = arr.indexOf('weekCalendar')
      const at = anchor === -1 ? (arr.indexOf('todayTodos') === -1 ? 0 : arr.indexOf('todayTodos') + 1) : anchor + 1
      arr.splice(at, 0, 'timeBoard')
      out.settings.homeOrder = arr
    }
    // 默认导航顺序调整：时间放到待办后面（仅当仍是旧的默认顺序时迁移，用户自定义过的不动）
    const LEGACY_NAV = [
      ['home', 'todos', 'projects', 'calendar', 'checkins'],
      ['home', 'todos', 'checkins', 'projects', 'calendar'],
    ]
    if (Array.isArray(out.settings.navOrder) && LEGACY_NAV.some((k) => k.join(',') === out.settings.navOrder.join(','))) {
      out.settings.navOrder = [...def.settings.navOrder]
    }
  }
  return out
}

export function createStore({ dbImpl = db, now = () => Date.now() } = {}) {
  const state = reactive(defaultState())
  const focusState = reactive({
    mode: 'pomodoro',
    phase: 'idle', // idle | run | pause | break
    targetType: 'none', // none | todo | projectSub | checkin | time
    targetId: null,
    timeItemId: null, // 时间板块：本次专注计入的时间事项
    runStartTs: 0,
    accumMs: 0,
    breakStartTs: 0,
  })

  let saveTimer = null
  let saveSeq = Promise.resolve()

  function persistNow() {
    saveSeq = saveSeq.then(() => dbImpl.save(state)).catch((e) => console.error('[store] 保存失败', e))
    return saveSeq
  }

  function scheduleSave() {
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => persistNow(), 500)
  }

  // ---------- 待办 ----------
  function addTodo({ title, note = '', timeType = 'none', startAt = null, endAt = null, tagIds = [], parentId = null, recurrence = null, priority = null, projectId = null, estimatedHours = 0, onHome = false, fleeting = false, projectLinks = [] } = {}) {
    const todo = {
      id: uid(),
      title,
      note,
      timeType,
      startAt,
      endAt,
      tagIds: tagIds || [],
      parentId,
      recurrence: recurrence || null,
      priority: priority || null,
      projectId: projectId || null,
      estimatedHours: Number(estimatedHours) || 0,
      onHome: !!onHome,
      completed: false,
      completedAt: null,
      canceled: false,
      canceledAt: null,
      snoozeUntil: null,
      fleeting: !!fleeting,
      projectLinks: Array.isArray(projectLinks) ? [...projectLinks] : [],
      order: state.todos.length,
      createdAt: now(),
    }
    state.todos.push(todo)
    scheduleSave()
    return todo
  }

  function updateTodo(id, p) {
    const t = state.todos.find((x) => x.id === id)
    if (!t) return null
    patch(t, p, TODO_PATCH_KEYS)
    if ('timeType' in p) {
      if (p.timeType === 'none') {
        t.startAt = null
        t.endAt = null
      } else if (p.timeType === 'date') {
        t.startAt = t.startAt != null ? new Date(new Date(t.startAt).getFullYear(), new Date(t.startAt).getMonth(), new Date(t.startAt).getDate()).getTime() : null
        t.endAt = null
      } else if (p.timeType === 'datetime') {
        t.endAt = null
      }
    }
    scheduleSave()
    return t
  }

  function subtreeIds(id) {
    const out = [id]
    const stack = [id]
    while (stack.length) {
      const pid = stack.pop()
      for (const t of state.todos) {
        if (t.parentId === pid) {
          out.push(t.id)
          stack.push(t.id)
        }
      }
    }
    return out
  }

  function deleteTodo(id) {
    const ids = new Set(subtreeIds(id))
    state.todos = state.todos.filter((t) => !ids.has(t.id))
    scheduleSave()
  }

  // 取消任务（连同子树）：标记为已取消并移入归档箱
  function cancelTodo(id) {
    const ids = subtreeIds(id)
    const at = now()
    for (const cid of ids) {
      const t = state.todos.find((x) => x.id === cid)
      if (!t) continue
      t.canceled = true
      t.canceledAt = at
    }
    scheduleSave()
  }

  // 从归档箱恢复为待办
  function restoreTodo(id) {
    const t = state.todos.find((x) => x.id === id)
    if (!t) return
    t.canceled = false
    t.canceledAt = null
    t.completed = false
    t.completedAt = null
    scheduleSave()
  }

  // 拖拽排序/调整层级：把任务移动到某父级下的某兄弟之前（beforeId 为空则追加到末尾）
  function moveTodo(draggedId, { parentId = null, beforeId = null } = {}) {
    const t = state.todos.find((x) => x.id === draggedId)
    if (!t) return
    if (parentId && subtreeIds(draggedId).includes(parentId)) return // 不能移动到自己的子树内
    const targetParent = parentId || null
    const siblings = state.todos
      .filter((x) => x.parentId === targetParent && x.id !== draggedId)
      .sort((a, b) => (a.order || 0) - (b.order || 0))
    let idx = beforeId ? siblings.findIndex((s) => s.id === beforeId) : siblings.length
    if (idx < 0) idx = siblings.length
    siblings.splice(idx, 0, t)
    siblings.forEach((s, i) => {
      s.order = i
    })
    t.parentId = targetParent
    scheduleSave()
  }

  function spawnRecurring(t) {
    const rec = t.recurrence
    if (!rec || t.startAt == null) return
    const nextStart = nextRecurrenceTs(t.startAt, rec.freq, rec.step || 1)
    if (nextStart <= t.startAt) return
    const delta = nextStart - t.startAt
    const sameParent = t.parentId ? state.todos.filter((x) => x.parentId === t.parentId) : state.todos.filter((x) => !x.parentId)
    const nextOrder = sameParent.length ? Math.max(...sameParent.map((x) => x.order || 0)) + 1 : 0
    const copy = {
      id: uid(),
      title: t.title,
      note: t.note,
      timeType: t.timeType,
      startAt: nextStart,
      endAt: t.endAt != null ? t.endAt + delta : null,
      tagIds: [...(t.tagIds || [])],
      parentId: t.parentId,
      recurrence: rec,
      priority: t.priority || null,
      projectId: t.projectId || null,
      estimatedHours: Number(t.estimatedHours) || 0,
      onHome: !!t.onHome,
      completed: false,
      completedAt: null,
      order: nextOrder,
      createdAt: now(),
    }
    state.todos.push(copy)
  }

  function toggleTodo(id, done) {
    const t = state.todos.find((x) => x.id === id)
    if (!t || t.canceled) return
    const target = done != null ? done : !t.completed
    const wasCompleted = t.completed
    t.completed = target
    t.completedAt = target ? now() : null
    if (target) {
      spawnRecurring(t)
      // 任务设了「完成后记时间」→ 自动写入时间板块
      if (!wasCompleted && t.timeItemId && t.timeMinutes > 0 && state.timeItems.some((i) => i.id === t.timeItemId)) {
        const log = addTimeLog({ itemId: t.timeItemId, minutes: t.timeMinutes, at: t.completedAt, source: 'manual' })
        t.lastTimeLogId = log ? log.id : null
      }
    } else if (t.lastTimeLogId) {
      // 取消完成 → 撤销刚才自动记的那笔时间
      deleteTimeLog(t.lastTimeLogId)
      t.lastTimeLogId = null
    }
    scheduleSave()
  }

  // 补完成：把逾期任务标记为已完成，并把完成时间记到「前一天」（按昨天统计）
  function completeTodoBackdated(id) {
    const t = state.todos.find((x) => x.id === id)
    if (!t || t.canceled) return null
    const yesterday = startOfDayTs(now()) - 24 * 3600000
    t.completed = true
    t.completedAt = yesterday + 12 * 3600000
    scheduleSave()
    return { todo: t, at: t.completedAt }
  }

  // 复制一份待办任务：内容一致、始终未完成；子任务/项目任务保持归属
  function duplicateTodo(id) {
    const t = state.todos.find((x) => x.id === id)
    if (!t) return null
    const copy = addTodo({
      title: t.title,
      note: t.note,
      timeType: t.timeType,
      startAt: t.startAt,
      endAt: t.endAt,
      tagIds: [...(t.tagIds || [])],
      parentId: t.parentId,
      recurrence: t.recurrence ? { ...t.recurrence } : null,
      priority: t.priority || null,
      projectId: t.projectId || null,
      estimatedHours: t.estimatedHours || 0,
      onHome: !!t.onHome,
      projectLinks: [...(t.projectLinks || [])],
    })
    scheduleSave()
    return copy
  }

  // 随想集：每月自动清理一次（删除上个月及更早创建的随想，普通任务不受影响）
  function purgeFleetingTodos(nowTs = now()) {
    const d = new Date(nowTs)
    const monthStart = new Date(d.getFullYear(), d.getMonth(), 1).getTime()
    const before = state.todos.length
    state.todos = state.todos.filter((t) => !t.fleeting || (t.createdAt || 0) >= monthStart)
    const removed = before - state.todos.length
    if (removed) scheduleSave()
    return removed
  }

  // ---------- 项目 ----------
  function addProject({ name, desc = '', totalWorkload = 0, workloadUnit = '小时', deadline = null, tagIds = [], progressMode = 'count', category = null, onHome = true } = {}) {
    const p = {
      id: uid(),
      name,
      onHome: onHome !== false,
      category: category || 'project',
      desc,
      totalWorkload,
      workloadUnit,
      deadline,
      tagIds: tagIds || [],
      completed: false,
      completedAt: null,
      order: state.projects.length,
      createdAt: now(),
      progressMode,
    }
    state.projects.push(p)
    scheduleSave()
    return p
  }

  function updateProject(id, p) {
    const proj = state.projects.find((x) => x.id === id)
    if (!proj) return null
    patch(proj, p, PROJECT_PATCH_KEYS)
    scheduleSave()
    return proj
  }

  function deleteProject(id) {
    state.projects = state.projects.filter((p) => p.id !== id)
    // 级联删除该项目全部任务（含其 todo 子任务树）
    const projectRoots = state.todos.filter((t) => t.projectId === id)
    const ids = new Set()
    for (const r of projectRoots) for (const sid of subtreeIds(r.id)) ids.add(sid)
    state.todos = state.todos.filter((t) => !ids.has(t.id))
    // 同步清理其它任务对该项目的「关联」
    for (const t of state.todos) {
      if (Array.isArray(t.projectLinks) && t.projectLinks.includes(id)) {
        t.projectLinks = t.projectLinks.filter((x) => x !== id)
      }
    }
    scheduleSave()
  }

  function archiveProject(id) {
    const proj = state.projects.find((x) => x.id === id)
    if (!proj) return
    proj.completed = true
    proj.completedAt = now()
    scheduleSave()
  }

  // ---------- 项目任务 = 带 projectId 的普通待办（模型统一）----------
  // 旧版 projectSubTasks 集合一次性迁移进 todos（幂等：只有残留数据时才生效）
  function migrateLegacySubTasks() {
    if (!state.projectSubTasks.length) return false
    for (const s of state.projectSubTasks) {
      const done = s.status === 'done'
      state.todos.push({
        id: s.id,
        title: s.name || '未命名任务',
        note: '',
        timeType: s.dueAt != null ? 'datetime' : 'none',
        startAt: s.dueAt || null,
        endAt: null,
        tagIds: s.tagIds || [],
        parentId: null,
        recurrence: null,
        priority: null,
        projectId: s.projectId || null,
        estimatedHours: Number(s.estimatedHours) || 0,
        onHome: !!s.onHome,
        completed: done,
        completedAt: done ? s.completedAt || now() : null,
        order: state.todos.length,
        createdAt: s.createdAt || now(),
      })
    }
    state.projectSubTasks = []
    return true
  }

  // 兼容旧调用：创建/更新“项目任务”即操作普通 todo
  function addSubTask({ projectId, name, dueAt = null, onHome = false, tagIds = [], estimatedHours = 0, note = '' } = {}) {
    return addTodo({ title: name, note, timeType: dueAt != null ? 'datetime' : 'none', startAt: dueAt, endAt: null, tagIds, projectId, estimatedHours, onHome })
  }

  function updateSubTask(id, p) {
    const t = state.todos.find((x) => x.id === id)
    if (!t) return null
    const mapped = {}
    if ('name' in p) mapped.title = p.name
    if ('note' in p) mapped.note = p.note
    if ('dueAt' in p) {
      if (p.dueAt != null) {
        mapped.timeType = 'datetime'
        mapped.startAt = p.dueAt
      } else {
        mapped.timeType = 'none'
      }
      mapped.endAt = null
    }
    if ('onHome' in p) mapped.onHome = !!p.onHome
    if ('tagIds' in p) mapped.tagIds = p.tagIds
    if ('estimatedHours' in p) mapped.estimatedHours = p.estimatedHours
    if ('status' in p) {
      const done = p.status === 'done'
      t.completed = done
      t.completedAt = done ? now() : null
    }
    patch(t, mapped, TODO_PATCH_KEYS)
    scheduleSave()
    return t
  }

  function deleteSubTask(id) {
    deleteTodo(id)
  }

  function cycleSubTaskStatus(id) {
    toggleTodo(id)
  }

  function setSubTaskOnHome(id, onHome) {
    const t = state.todos.find((x) => x.id === id)
    if (!t) return
    t.onHome = !!onHome
    scheduleSave()
  }

  // ---------- 打卡 ----------
  function addCheckin({ name, unit = '次', dailyTargetCount = 1, fixedDurationMin = null, startDate = null, endDate = null, rule = 'fixed', countUnlimited = false } = {}) {
    const c = {
      id: uid(),
      name,
      unit,
      dailyTargetCount,
      fixedDurationMin: fixedDurationMin == null ? null : Number(fixedDurationMin),
      startDate: startDate == null ? null : new Date(new Date(startDate).getFullYear(), new Date(startDate).getMonth(), new Date(startDate).getDate()).getTime(),
      endDate: endDate == null ? null : new Date(new Date(endDate).getFullYear(), new Date(endDate).getMonth(), new Date(endDate).getDate()).getTime(),
      rule: rule || 'fixed',
      countUnlimited: !!countUnlimited,
      archived: false,
      archivedAt: null,
      pinned: false,
      pinnedAt: null,
      createdAt: now(),
    }
    state.checkins.push(c)
    scheduleSave()
    return c
  }

  function updateCheckin(id, p) {
    const c = state.checkins.find((x) => x.id === id)
    if (!c) return null
    patch(c, p, CHECKIN_PATCH_KEYS)
    if ('fixedDurationMin' in p) c.fixedDurationMin = p.fixedDurationMin == null ? null : Number(p.fixedDurationMin)
    if ('rule' in p) c.rule = p.rule === 'count' ? 'count' : 'fixed'
    if ('countUnlimited' in p) c.countUnlimited = !!p.countUnlimited
    scheduleSave()
    return c
  }

  // 置顶打卡（最多 MAX_PINNED_CHECKINS 项，置顶的排在列表最前）
  function toggleCheckinPin(id) {
    const c = state.checkins.find((x) => x.id === id)
    if (!c) return { ok: false, reason: 'not-found' }
    if (c.pinned) {
      c.pinned = false
      c.pinnedAt = null
      scheduleSave()
      return { ok: true, pinned: false }
    }
    const pinnedCount = state.checkins.filter((x) => x.pinned).length
    if (pinnedCount >= MAX_PINNED_CHECKINS) {
      return { ok: false, reason: 'limit', text: `最多置顶 ${MAX_PINNED_CHECKINS} 项打卡` }
    }
    c.pinned = true
    c.pinnedAt = now()
    scheduleSave()
    return { ok: true, pinned: true }
  }

  // 归档打卡：从打卡列表移入归档箱，记录与统计保留
  function archiveCheckin(id) {
    const c = state.checkins.find((x) => x.id === id)
    if (!c) return null
    c.archived = true
    c.archivedAt = now()
    scheduleSave()
    return c
  }

  function restoreCheckin(id) {
    const c = state.checkins.find((x) => x.id === id)
    if (!c) return null
    c.archived = false
    c.archivedAt = null
    scheduleSave()
    return c
  }

  function deleteCheckin(id) {
    state.checkins = state.checkins.filter((c) => c.id !== id)
    state.checkinRecords = state.checkinRecords.filter((r) => r.checkinId !== id)
    scheduleSave()
  }

  function addCheckinRecord(checkinId, { count = 1, durationMin = 0, at = null, note = '', fromFocus = false } = {}) {
    const r = {
      id: uid(),
      checkinId,
      count: Number(count) || 1,
      durationMin: Number(durationMin) || 0,
      at: at == null ? now() : at,
      note: String(note || '').trim(),
      // 由番茄专注自动生成的记录：时长已计入 sessions，不再重复计金币
      fromFocus: !!fromFocus,
    }
    state.checkinRecords.push(r)
    scheduleSave()
    return r
  }

  function deleteCheckinRecord(id) {
    state.checkinRecords = state.checkinRecords.filter((r) => r.id !== id)
    scheduleSave()
  }

  // ---------- 标签 ----------
  function addTag({ name, color }) {
    const tag = { id: uid(), name, color: color || '#64748B' }
    state.tags.push(tag)
    scheduleSave()
    return tag
  }

  function updateTag(id, p) {
    const tag = state.tags.find((x) => x.id === id)
    if (!tag) return null
    patch(tag, p, TAG_PATCH_KEYS)
    scheduleSave()
    return tag
  }

  // 自定义标签顺序（拖拽排序）
  function reorderTags(ids) {
    const map = new Map(state.tags.map((t) => [t.id, t]))
    const out = []
    for (const id of ids) {
      const t = map.get(id)
      if (t) {
        out.push(t)
        map.delete(id)
      }
    }
    for (const t of map.values()) out.push(t)
    state.tags = out
    scheduleSave()
  }

  function deleteTag(id) {
    state.tags = state.tags.filter((t) => t.id !== id)
    const drop = (arr) => {
      for (const item of arr) {
        if (Array.isArray(item.tagIds)) item.tagIds = item.tagIds.filter((x) => x !== id)
      }
    }
    drop(state.todos)
    drop(state.projects)
    drop(state.projectSubTasks)
    scheduleSave()
  }

  // ---------- 专注 ----------
  // 准备一次专注：设置模式与目标（专注入口直接跳转专注主页面，不再有中间浮层）
  function prepareFocus({ mode = null, targetType = 'none', targetId = null, timeItemId = undefined } = {}) {
    if (focusState.phase === 'idle' || focusState.phase === 'break') {
      if (mode) focusState.mode = mode
      focusState.targetType = targetType || 'none'
      focusState.targetId = targetId || null
      if (timeItemId !== undefined) focusState.timeItemId = timeItemId || null
    }
  }

  // 时间板块：本次专注计入哪个事项（可空）
  function setFocusTimeItem(id) {
    if (focusState.phase !== 'idle' && focusState.phase !== 'break') return
    focusState.timeItemId = id || null
  }

  function setFocusTarget(targetType, targetId) {
    if (focusState.phase !== 'idle' && focusState.phase !== 'break') return
    focusState.targetType = targetType || 'none'
    focusState.targetId = targetId || null
  }

  function setFocusMode(mode) {
    if (focusState.phase !== 'idle' && focusState.phase !== 'break') return
    if (mode === 'pomodoro' || mode === 'free') focusState.mode = mode
  }

  function focusPlanMs() {
    return state.settings.pomodoroFocusMin * 60000
  }

  function focusBreakMs() {
    return state.settings.pomodoroBreakMin * 60000
  }

  function focusElapsedMs(nowTs) {
    let e = focusState.accumMs
    if (focusState.phase === 'run') e += nowTs - focusState.runStartTs
    return e
  }

  function startFocusRun({ mode = null, targetType = null, targetId = null } = {}) {
    if (focusState.phase === 'run' || focusState.phase === 'pause') return
    if (mode) focusState.mode = mode
    if (targetType) focusState.targetType = targetType
    if (targetId !== undefined && targetId !== null) focusState.targetId = targetId
    focusState.runStartTs = now()
    focusState.accumMs = 0
    focusState.phase = 'run'
  }

  function pauseFocusRun() {
    if (focusState.phase !== 'run') return
    focusState.accumMs += now() - focusState.runStartTs
    focusState.phase = 'pause'
  }

  function resumeFocusRun() {
    if (focusState.phase !== 'pause') return
    focusState.runStartTs = now()
    focusState.phase = 'run'
  }

  function addSession({ mode, targetType = 'none', targetId = null, timeItemId = null, startAt, endAt, durationMin = 0, plannedMinutes = null, status = 'completed' } = {}) {
    const s = {
      id: uid(),
      mode,
      targetType: targetType || 'none',
      targetId: targetId || null,
      timeItemId: timeItemId || null,
      startAt,
      endAt,
      durationMin,
      plannedMinutes,
      status,
    }
    state.sessions.push(s)
    scheduleSave()
    return s
  }

  // 补记打卡：按「向前 N 分钟」补一条专注历史记录（参与金币计算）
  function addManualSession({ minutes, endAt = null, targetType = 'none', targetId = null } = {}) {
    const mins = Math.min(1440, Math.round(Number(minutes) || 0))
    if (mins <= 0) return null
    const e = endAt == null ? now() : Number(endAt)
    const s = {
      id: uid(),
      mode: 'manual',
      targetType: targetType || 'none',
      targetId: targetId || null,
      startAt: Math.max(0, e - mins * 60000),
      endAt: e,
      durationMin: mins,
      plannedMinutes: null,
      status: 'completed',
      manual: true,
    }
    state.sessions.push(s)
    scheduleSave()
    return s
  }

  function endFocusRun({ auto = false } = {}, at = null) {
    const t = at == null ? now() : at
    const mode = focusState.mode
    const targetType = focusState.targetType
    const targetId = focusState.targetId
    const netMs = focusElapsedMs(t)
    if (netMs >= 60000) {
      const startAt = focusState.runStartTs || t
      const durationMin = auto ? state.settings.pomodoroFocusMin : Math.max(1, Math.round(netMs / 60000))
      const session = addSession({
        mode,
        targetType,
        targetId,
        timeItemId: focusState.timeItemId,
        startAt,
        endAt: t,
        durationMin,
        plannedMinutes: mode === 'pomodoro' ? state.settings.pomodoroFocusMin : null,
      })
      // 时间板块联动：专注结束自动把时长累加到所选的「时间事项」
      if (focusState.timeItemId && state.timeItems.some((i) => i.id === focusState.timeItemId)) {
        addTimeLog({ itemId: focusState.timeItemId, minutes: durationMin, at: t, source: 'focus', sessionId: session.id })
      }
      // 打卡项目专注：完成一轮番茄自动记为一次打卡（时长型计入 minutes）
      if (auto && targetType === 'checkin' && targetId && state.checkins.some((c) => c.id === targetId)) {
        addCheckinRecord(targetId, { count: 1, durationMin, at: t, note: '专注完成', fromFocus: true })
      }
    }
    focusState.accumMs = 0
    focusState.runStartTs = 0
    if (auto) {
      focusState.phase = 'break'
      focusState.breakStartTs = t
    } else {
      focusState.phase = 'idle'
    }
  }

  function focusTick(at = null) {
    const t = at == null ? now() : at
    if (focusState.phase === 'run' && focusState.mode === 'pomodoro' && focusElapsedMs(t) >= focusPlanMs()) {
      endFocusRun({ auto: true }, t)
    }
    if (focusState.phase === 'break' && t - focusState.breakStartTs >= focusBreakMs()) {
      focusState.phase = 'idle'
    }
  }

  function breakRemainMs(at = null) {
    const t = at == null ? now() : at
    if (focusState.phase !== 'break') return 0
    return Math.max(0, focusBreakMs() - (t - focusState.breakStartTs))
  }

  function skipBreak() {
    if (focusState.phase === 'break') focusState.phase = 'idle'
  }

  // ---------- 未来蓝图 ----------
  // 双向引用重建：蓝图的 related 与 todo/project 的 blueprintIds 保持一致
  function rebuildBlueprintRefs() {
    for (const t of state.todos) {
      if (Array.isArray(t.blueprintIds)) t.blueprintIds = []
    }
    for (const p of state.projects) {
      if (Array.isArray(p.blueprintIds)) p.blueprintIds = []
    }
    for (const b of state.blueprints) {
      for (const r of b.related || []) {
        const pool = r.type === 'project' ? state.projects : state.todos
        const obj = pool.find((x) => x.id === r.id)
        if (obj) {
          if (!Array.isArray(obj.blueprintIds)) obj.blueprintIds = []
          if (!obj.blueprintIds.includes(b.id)) obj.blueprintIds.push(b.id)
        }
      }
    }
  }

  function addBlueprint({ title, goalDateTs = null, goalStartTs = null, goalEndTs = null, goalText = '', dimension = '', desc = '', status = 'idea', notes = '', noteEntries = [], level = 'small' } = {}) {
    const b = {
      id: uid(),
      title,
      goalDateTs: null,
      goalStartTs: goalStartTs || null,
      goalEndTs: goalEndTs != null ? goalEndTs : goalDateTs != null ? goalDateTs : null,
      goalText: goalText || '',
      dimension: dimension || '',
      desc: desc || '',
      status: status || 'idea',
      notes: notes || '',
      noteEntries: Array.isArray(noteEntries)
        ? noteEntries.map((n) => ({ id: n.id || uid(), at: n.at || now(), text: n.text || '' }))
        : [],
      level: level || 'small',
      related: [],
      createdAt: now(),
    }
    state.blueprints.push(b)
    scheduleSave()
    return b
  }

  function updateBlueprint(id, p) {
    const b = state.blueprints.find((x) => x.id === id)
    if (!b) return null
    patch(b, p, BLUEPRINT_PATCH_KEYS)
    if ('noteEntries' in p && Array.isArray(p.noteEntries)) {
      b.noteEntries = p.noteEntries.map((n) => ({ id: n.id || uid(), at: n.at || now(), text: n.text || '' }))
    }
    scheduleSave()
    return b
  }

  function deleteBlueprint(id) {
    state.blueprints = state.blueprints.filter((b) => b.id !== id)
    rebuildBlueprintRefs()
    scheduleSave()
  }

  // 设置关联（全量替换 + 双向同步）；同一条目可被多个蓝图引用
  function syncRelated(blueprintId, related) {
    const b = state.blueprints.find((x) => x.id === blueprintId)
    if (!b) return
    b.related = (related || []).map((r) => ({ type: r.type, id: r.id }))
    rebuildBlueprintRefs()
    scheduleSave()
  }

  function addBlueprintDimension(name) {
    const dims = state.settings.blueprintDims || []
    if (!name.trim()) return null
    if (dims.some((d) => d.name === name.trim())) return null
    const d = { id: uid(), name: name.trim() }
    state.settings.blueprintDims = [...dims, d]
    scheduleSave()
    return d
  }

  function removeBlueprintDimension(dimId) {
    const affected = state.blueprints.filter((b) => b.dimension === dimId)
    for (const b of affected) b.dimension = ''
    state.settings.blueprintDims = (state.settings.blueprintDims || []).filter((d) => d.id !== dimId)
    scheduleSave()
  }

  function breakdownProject(bpId) {
    const b = state.blueprints.find((x) => x.id === bpId)
    if (!b) return null
    const p = addProject({ name: b.title || '未命名蓝图', desc: b.desc || '', category: 'plan' })
    b.related = [...(b.related || []), { type: 'project', id: p.id }]
    rebuildBlueprintRefs()
    scheduleSave()
    return p
  }

  function breakdownTodo(bpId) {
    const b = state.blueprints.find((x) => x.id === bpId)
    if (!b) return null
    const t = addTodo({ title: b.title || '未命名蓝图', note: b.desc || '', timeType: 'none' })
    b.related = [...(b.related || []), { type: 'todo', id: t.id }]
    rebuildBlueprintRefs()
    scheduleSave()
    return t
  }

  // ---------- 关系 ----------
  function addRelation({ name, gender = 'other', age = null, birthYear = null, birthMonth = null, birthDay = null, place = '', affinity = 3, note = '' } = {}) {
    const r = {
      id: uid(),
      name,
      gender,
      age: age != null && age !== '' ? Number(age) : null,
      birthYear: birthYear ? Number(birthYear) : null,
      birthMonth: birthMonth ? Number(birthMonth) : null,
      birthDay: birthDay ? Number(birthDay) : null,
      place: place || '',
      affinity: clampAffinity(affinity),
      note: note || '',
      createdAt: now(),
    }
    state.relations.push(r)
    scheduleSave()
    return r
  }

  function updateRelation(id, p) {
    const r = state.relations.find((x) => x.id === id)
    if (!r) return null
    patch(r, p, RELATION_PATCH_KEYS)
    if ('affinity' in p) r.affinity = clampAffinity(p.affinity)
    scheduleSave()
    return r
  }

  function deleteRelation(id) {
    state.relations = state.relations.filter((r) => r.id !== id)
    scheduleSave()
  }

  // ---------- 食物储存 ----------
  function addFood({
    name,
    category = '其他',
    place = 'fridge',
    opened = false,
    storedAt = null,
    expireAt = null,
    imageUrl = '',
    note = '',
  } = {}) {
    const f = {
      id: uid(),
      name,
      category,
      place,
      opened: !!opened,
      storedAt: storedAt == null ? now() : storedAt,
      expireAt,
      imageUrl,
      note: note || '',
      percent: 100,
      status: 'stored',
      consumedAt: null,
      discardedAt: null,
      createdAt: now(),
      updatedAt: now(),
    }
    state.foodItems.push(f)
    scheduleSave()
    return f
  }

  function updateFood(id, p) {
    const f = state.foodItems.find((x) => x.id === id)
    if (!f) return null
    patch(f, p, FOOD_PATCH_KEYS)
    if ('percent' in p) {
      f.percent = Math.max(0, Math.min(100, Math.round(Number(f.percent) || 0)))
      // 剩余百分比为 0 → 等同已消耗
      if (f.percent === 0 && f.status === 'stored') {
        f.status = 'consumed'
        if (f.consumedAt == null) f.consumedAt = now()
      }
    }
    f.updatedAt = now()
    scheduleSave()
    return f
  }

  // 直接设定/扣减剩余百分比（0 等同已消耗）
  function setFoodPercent(id, percent) {
    const f = state.foodItems.find((x) => x.id === id)
    if (!f) return null
    const v = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)))
    f.percent = v
    if (v === 0) {
      if (f.status === 'stored') {
        f.status = 'consumed'
        f.consumedAt = f.consumedAt == null ? now() : f.consumedAt
      }
    }
    f.updatedAt = now()
    scheduleSave()
    return f
  }

  function deleteFood(id) {
    state.foodItems = state.foodItems.filter((f) => f.id !== id)
    scheduleSave()
  }

  function markFoodConsumed(id) {
    const f = state.foodItems.find((x) => x.id === id)
    if (!f) return null
    f.status = 'consumed'
    f.consumedAt = now()
    f.percent = 0
    f.updatedAt = now()
    scheduleSave()
    return f
  }

  function markFoodDiscarded(id) {
    const f = state.foodItems.find((x) => x.id === id)
    if (!f) return null
    f.status = 'discarded'
    f.discardedAt = now()
    f.updatedAt = now()
    scheduleSave()
    return f
  }

  function restoreFood(id) {
    const f = state.foodItems.find((x) => x.id === id)
    if (!f) return null
    f.status = 'stored'
    f.consumedAt = null
    f.discardedAt = null
    f.percent = 100
    f.updatedAt = now()
    scheduleSave()
    return f
  }

  // ---------- 书影音 ----------
  function addMedia({
    category = 'book',
    status = 'todo',
    title,
    creator = '',
    coverUrl = '',
    startDate = null,
    endDate = null,
    rating = 0,
    tags = [],
    oneLine = '',
    review = '',
    memo = '',
    favorite = false,
    progress = null,
    reviewNotes = [],
    totalPages = 0,
    currentPage = 0,
    totalEpisodes = 0,
    watchedEpisodes = 0,
    episodeNotes = [],
    playHours = 0,
    levels = '',
    achievements = [],
  } = {}) {
    const m = {
      id: uid(),
      category,
      status,
      title,
      creator,
      coverUrl,
      startDate,
      endDate,
      rating: Math.max(0, Math.min(5, Number(rating) || 0)),
      tags: Array.isArray(tags) ? [...tags] : [],
      oneLine,
      review,
      memo,
      favorite: !!favorite,
      progress: progress == null || progress === '' ? null : Math.max(0, Math.min(100, Math.round(Number(progress) || 0))),
      reviewNotes: Array.isArray(reviewNotes) ? reviewNotes.map((n) => ({ id: n.id || uid(), at: n.at || now(), text: n.text || '' })) : [],
      totalPages: Number(totalPages) || 0,
      currentPage: Number(currentPage) || 0,
      totalEpisodes: Number(totalEpisodes) || 0,
      watchedEpisodes: Number(watchedEpisodes) || 0,
      episodeNotes: Array.isArray(episodeNotes) ? episodeNotes.map((n) => ({ ...n })) : [],
      playHours: Number(playHours) || 0,
      levels: levels || '',
      achievements: Array.isArray(achievements) ? [...achievements] : [],
      createdAt: now(),
      updatedAt: now(),
    }
    state.mediaItems.push(m)
    scheduleSave()
    return m
  }

  function updateMedia(id, p) {
    const m = state.mediaItems.find((x) => x.id === id)
    if (!m) return null
    patch(m, p, MEDIA_PATCH_KEYS)
    if ('rating' in p) m.rating = Math.max(0, Math.min(5, Number(p.rating) || 0))
    if ('progress' in p) {
      m.progress = p.progress == null || p.progress === '' ? null : Math.max(0, Math.min(100, Math.round(Number(p.progress) || 0)))
    }
    if ('reviewNotes' in p && Array.isArray(p.reviewNotes)) {
      m.reviewNotes = p.reviewNotes.map((n) => ({ id: n.id || uid(), at: n.at || now(), text: n.text || '' }))
    }
    m.updatedAt = now()
    scheduleSave()
    return m
  }

  function deleteMedia(id) {
    state.mediaItems = state.mediaItems.filter((m) => m.id !== id)
    scheduleSave()
  }

  function setMediaStatus(id, status) {
    const m = state.mediaItems.find((x) => x.id === id)
    if (!m) return null
    m.status = status
    if (status === 'doing' && m.startDate == null) m.startDate = now()
    if (status === 'done' && m.endDate == null) m.endDate = now()
    m.updatedAt = now()
    scheduleSave()
    return m
  }

  function toggleFavorite(id) {
    const m = state.mediaItems.find((x) => x.id === id)
    if (!m) return null
    m.favorite = !m.favorite
    m.updatedAt = now()
    scheduleSave()
    return m
  }

  // ---------- 目标（月度 / 季度） ----------
  function sameGoalPeriod(g, year, scope, index) {
    return g.year === year && g.scope === scope && g.index === index
  }

  function addGoal({ year, scope = 'month', index = 0, name, desc = '' } = {}) {
    const g = {
      id: uid(),
      year,
      scope,
      index,
      name,
      desc: desc || '',
      done: false,
      order: state.goals.filter((x) => sameGoalPeriod(x, year, scope, index)).length,
      createdAt: now(),
    }
    state.goals.push(g)
    scheduleSave()
    return g
  }

  function updateGoal(id, p) {
    const g = state.goals.find((x) => x.id === id)
    if (!g) return null
    patch(g, p, GOAL_PATCH_KEYS)
    scheduleSave()
    return g
  }

  function deleteGoal(id) {
    state.goals = state.goals.filter((g) => g.id !== id)
    // 同步清理复盘里的关联引用（不影响其它数据）
    for (const r of state.reviews) {
      if (Array.isArray(r.goals) && r.goals.includes(id)) r.goals = r.goals.filter((x) => x !== id)
    }
    scheduleSave()
  }

  function toggleGoalDone(id, done) {
    const g = state.goals.find((x) => x.id === id)
    if (!g) return
    g.done = done != null ? done : !g.done
    scheduleSave()
  }

  function setGoalNote(year, scope, index, text) {
    const k = `${scope}-${year}-${index}`
    if (text && text.trim()) state.goalNotes[k] = text
    else delete state.goalNotes[k]
    scheduleSave()
  }

  // ---------- 兑换商店 ----------
  function addReward({
    name,
    icon = '🎁',
    desc = '',
    cost = 0,
    budget = 0,
    rarity = 'common',
    priceTier = '',
    timeHint = '',
    previewImage = '',
    previewNote = '',
    conditionText = '',
    unlockFrom = null,
    unlockUntil = null,
  } = {}) {
    const r = {
      id: uid(),
      name,
      icon: icon || '🎁',
      desc: desc || '',
      cost: Math.max(0, Math.round(Number(cost) || 0)),
      budget: Math.max(0, Number(budget) || 0),
      rarity: RARITIES_KEYS.includes(rarity) ? rarity : 'common',
      priceTier: priceTier || '',
      timeHint: TIME_HINT_KEYS.includes(timeHint) ? timeHint : '',
      previewImage: previewImage || '',
      previewNote: previewNote || '',
      conditionText: conditionText || '',
      unlockFrom: unlockFrom == null ? null : Number(unlockFrom),
      unlockUntil: unlockUntil == null ? null : Number(unlockUntil),
      customMet: false,
      redeemed: false,
      redeemedAt: null,
      order: state.rewards.length,
      createdAt: now(),
    }
    state.rewards.push(r)
    scheduleSave()
    return r
  }

  function updateReward(id, p) {
    const r = state.rewards.find((x) => x.id === id)
    if (!r) return null
    patch(r, p, REWARD_PATCH_KEYS)
    if ('cost' in p) r.cost = Math.max(0, Math.round(Number(p.cost) || 0))
    if ('budget' in p) r.budget = Math.max(0, Number(p.budget) || 0)
    if ('rarity' in p) r.rarity = RARITIES_KEYS.includes(p.rarity) ? p.rarity : 'common'
    if ('timeHint' in p) r.timeHint = TIME_HINT_KEYS.includes(p.timeHint) ? p.timeHint : ''
    if ('unlockFrom' in p) r.unlockFrom = p.unlockFrom == null ? null : Number(p.unlockFrom)
    if ('unlockUntil' in p) r.unlockUntil = p.unlockUntil == null ? null : Number(p.unlockUntil)
    scheduleSave()
    return r
  }

  function deleteReward(id) {
    state.rewards = state.rewards.filter((x) => x.id !== id)
    scheduleSave()
  }

  // 自定义文字条件：由用户手动判定是否达成
  function setRewardCustomMet(id, met) {
    const r = state.rewards.find((x) => x.id === id)
    if (!r) return null
    r.customMet = !!met
    scheduleSave()
    return r
  }

  // 兑换：需在期限内 + 额外条件达成 + 未兑换 + 未超出欠款上限；允许欠款时余额可为负
  function redeemReward(id) {
    const r = state.rewards.find((x) => x.id === id)
    if (!r) return { ok: false, reason: 'not-found', text: '奖励不存在' }
    const st = rewardStatus(state, r, now())
    if (st.redeemed) return { ok: false, reason: 'redeemed', text: '该奖励已兑换过' }
    if (!st.period.ok) return { ok: false, reason: 'period', text: st.period.text }
    if (!st.condMet) return { ok: false, reason: 'condition', text: '额外解锁条件未达成' }
    if (st.overDebtLimit) {
      return {
        ok: false,
        reason: 'debt-limit',
        text: st.allowDebt ? `超出欠款上限（最多可欠 ${st.maxDebt} 金币）` : '金币不足',
      }
    }
    const at = now()
    state.rewardRedemptions.push({ id: uid(), rewardId: r.id, name: r.name, cost: r.cost, at })
    r.redeemed = true
    r.redeemedAt = at
    scheduleSave()
    return { ok: true, reward: r, cost: r.cost, balance: shopBalance(state, at), debt: Math.max(0, r.cost - st.balance) }
  }

  // ---------- 其他预算（不绑定奖励的金额记录）----------
  function addOtherBudget({ name, amount = 0, note = '', timeHint = '' } = {}) {
    const o = {
      id: uid(),
      name,
      amount: Math.max(0, Number(amount) || 0),
      note: note || '',
      timeHint: TIME_HINT_KEYS.includes(timeHint) ? timeHint : '',
      order: state.otherBudgets.length,
      createdAt: now(),
    }
    state.otherBudgets.push(o)
    scheduleSave()
    return o
  }

  function updateOtherBudget(id, p) {
    const o = state.otherBudgets.find((x) => x.id === id)
    if (!o) return null
    patch(o, p, OTHER_BUDGET_PATCH_KEYS)
    if ('amount' in p) o.amount = Math.max(0, Number(p.amount) || 0)
    if ('timeHint' in p) o.timeHint = TIME_HINT_KEYS.includes(p.timeHint) ? p.timeHint : ''
    scheduleSave()
    return o
  }

  function deleteOtherBudget(id) {
    state.otherBudgets = state.otherBudgets.filter((x) => x.id !== id)
    scheduleSave()
  }

  // ---------- 时间板块 ----------
  function addTimeItem({ name, icon = '⏱', color = '#0EA5E9', freq = 'daily', minMin = 0, entertainment = false, status = 'doing', startedAt = null } = {}) {
    const item = {
      id: uid(),
      name,
      icon: icon || '⏱',
      color: color || '#0EA5E9',
      freq: TIME_FREQS.includes(freq) ? freq : 'daily',
      minMin: Math.max(0, Math.round(Number(minMin) || 0)),
      // 娱乐事项：超时（超过最低时长）时给出警示
      entertainment: !!entertainment,
      // 状态：正在进行 / 暂时搁置 / 归档；开始时间可空（空=立即开始）
      status: TIME_ITEM_STATUS.includes(status) ? status : 'doing',
      startedAt: startedAt == null ? null : Number(startedAt),
      order: state.timeItems.length,
      createdAt: now(),
    }
    state.timeItems.push(item)
    scheduleSave()
    return item
  }

  function updateTimeItem(id, p) {
    const item = state.timeItems.find((x) => x.id === id)
    if (!item) return null
    patch(item, p, TIME_ITEM_PATCH_KEYS)
    if ('freq' in p) item.freq = TIME_FREQS.includes(p.freq) ? p.freq : 'daily'
    if ('minMin' in p) item.minMin = Math.max(0, Math.round(Number(p.minMin) || 0))
    if ('entertainment' in p) item.entertainment = !!p.entertainment
    if ('status' in p) item.status = TIME_ITEM_STATUS.includes(p.status) ? p.status : 'doing'
    if ('startedAt' in p) item.startedAt = p.startedAt == null ? null : Number(p.startedAt)
    scheduleSave()
    return item
  }

  function deleteTimeItem(id) {
    state.timeItems = state.timeItems.filter((x) => x.id !== id)
    state.timeLogs = state.timeLogs.filter((l) => l.itemId !== id)
    if (focusState.timeItemId === id) focusState.timeItemId = null
    scheduleSave()
  }

  // 时间记录：分可为负数（撤销误记）？保持正数；at 默认为当前时刻，可补记过去
  function addTimeLog({ itemId, minutes, at = null, source = 'manual', sessionId = null } = {}) {
    const mins = Math.round(Number(minutes) || 0)
    if (!itemId || !mins) return null
    const log = {
      id: uid(),
      itemId,
      minutes: mins,
      at: at == null ? now() : Number(at),
      source: source === 'focus' ? 'focus' : 'manual',
      sessionId: sessionId || null,
    }
    state.timeLogs.push(log)
    scheduleSave()
    return log
  }

  function deleteTimeLog(id) {
    state.timeLogs = state.timeLogs.filter((l) => l.id !== id)
    scheduleSave()
  }

  // ---------- 天状态 ----------
  // 名字最多两个字
  function clipStatusName(v) {
    return String(v == null ? '' : v).trim().slice(0, 2)
  }

  function addDayStatus({ emoji = '🙂', name = '' } = {}) {
    const item = {
      id: uid(),
      emoji: String(emoji || '🙂').trim().slice(0, 4) || '🙂',
      name: clipStatusName(name),
      order: state.dayStatuses.length,
      createdAt: now(),
    }
    if (!item.name) return null
    state.dayStatuses.push(item)
    scheduleSave()
    return item
  }

  function updateDayStatus(id, p = {}) {
    const item = state.dayStatuses.find((x) => x.id === id)
    if (!item) return null
    if ('emoji' in p) item.emoji = String(p.emoji || '').trim().slice(0, 4) || item.emoji
    if ('name' in p) {
      const n = clipStatusName(p.name)
      if (n) item.name = n
    }
    scheduleSave()
    return item
  }

  function deleteDayStatus(id) {
    state.dayStatuses = state.dayStatuses.filter((x) => x.id !== id)
    state.dayStatusRecords = state.dayStatusRecords.filter((r) => r.statusId !== id)
    scheduleSave()
  }

  // 给某一天填状态（传 null 表示清除）
  function setDayStatus(dateStr, statusId) {
    if (!dateStr) return null
    state.dayStatusRecords = state.dayStatusRecords.filter((r) => r.date !== dateStr)
    if (!statusId) {
      scheduleSave()
      return null
    }
    if (!state.dayStatuses.some((s) => s.id === statusId)) return null
    const rec = { id: uid(), date: String(dateStr), statusId, createdAt: now() }
    state.dayStatusRecords.push(rec)
    scheduleSave()
    return rec
  }

  // ---------- 复盘 ----------
  function addReview({ type = 'day', periodDate = null, fields = {}, goals = [] } = {}) {
    const r = {
      id: uid(),
      type,
      periodDate: periodDate == null ? now() : periodDate,
      fields: {
        plan: fields.plan || '',
        events: fields.events || '',
        problems: fields.problems || '',
        improvement: fields.improvement || '',
        summary: fields.summary || '',
      },
      goals: Array.isArray(goals) ? [...goals] : [],
      createdAt: now(),
      updatedAt: now(),
    }
    state.reviews.push(r)
    scheduleSave()
    return r
  }

  function updateReview(id, p) {
    const r = state.reviews.find((x) => x.id === id)
    if (!r) return null
    const { fields: f, ...rest } = p
    patch(r, rest, REVIEW_PATCH_KEYS)
    if (f && typeof f === 'object') r.fields = { ...r.fields, ...f }
    r.updatedAt = now()
    scheduleSave()
    return r
  }

  function deleteReview(id) {
    state.reviews = state.reviews.filter((r) => r.id !== id)
    scheduleSave()
  }

  // ---------- 设置 ----------
  function applyThemeAll() {
    applyTheme(state.settings.theme, { mode: state.settings.mode || 'light', style: state.settings.style || 'glass' })
  }

  function setSetting(key, value) {
    if (!SETTINGS_KEYS.includes(key)) return
    state.settings[key] = value
    if (key === 'theme' || key === 'mode' || key === 'style') applyThemeAll()
    scheduleSave()
  }

  // ---------- 持久化 / 迁移 ----------
  async function init() {
    const data = await dbImpl.load()
    if (data) {
      Object.assign(state, normalizeData(data))
    } else {
      await persistNow()
    }
    if (migrateLegacySubTasks()) await persistNow()
    if (purgeFleetingTodos()) await persistNow()
    applyThemeAll()
    state.ready = true
  }

  async function reload() {
    const data = await dbImpl.load()
    if (data) Object.assign(state, normalizeData(data))
    if (migrateLegacySubTasks()) await persistNow()
    if (purgeFleetingTodos()) await persistNow()
    applyThemeAll()
  }

  function exportData() {
    return JSON.parse(JSON.stringify({ ...state, version: 1 }))
  }

  const DATA_ARRS = ['tags', 'todos', 'projects', 'projectSubTasks', 'checkins', 'checkinRecords', 'sessions', 'reviews', 'blueprints', 'relations', 'goals', 'mediaItems', 'foodItems', 'rewards', 'rewardRedemptions', 'otherBudgets', 'timeItems', 'timeLogs', 'dayStatuses', 'dayStatusRecords']

  function assertValidData(d) {
    if (!d || typeof d !== 'object') throw new Error('文件内容不是有效的数据对象')
    if (!Array.isArray(d.todos)) throw new Error('备份文件中没有找到任务数据（todos）')
  }

  async function importData(raw) {
    assertValidData(raw)
    // 宽容导入：缺失的数据块置为空并记录提示，其余数据照常恢复
    const missing = DATA_ARRS.filter((k) => !Array.isArray(raw[k]))
    const d = normalizeData(raw)
    await dbImpl.backupCurrent()
    Object.assign(state, d)
    if (migrateLegacySubTasks()) {
      /* 迁移旧备份中的项目子任务为普通待办 */
    }
    rebuildBlueprintRefs()
    applyThemeAll()
    await persistNow()
    return missing
  }

  async function clearAll() {
    await dbImpl.backupCurrent()
    Object.assign(state, defaultState())
    applyThemeAll()
    await persistNow()
  }

  function _replace(data) {
    Object.assign(state, normalizeData(data))
  }

  return {
    state,
    focusState,
    uid,
    persistNow,
    scheduleSave,
    addTodo,
    updateTodo,
    deleteTodo,
    cancelTodo,
    restoreTodo,
    duplicateTodo,
    moveTodo,
    toggleTodo,
    completeTodoBackdated,
    purgeFleetingTodos,
    addProject,
    updateProject,
    deleteProject,
    archiveProject,
    addSubTask,
    updateSubTask,
    deleteSubTask,
    cycleSubTaskStatus,
    setSubTaskOnHome,
    migrateLegacySubTasks,
    addCheckin,
    updateCheckin,
    deleteCheckin,
    archiveCheckin,
    restoreCheckin,
    toggleCheckinPin,
    addCheckinRecord,
    deleteCheckinRecord,
    addTag,
    updateTag,
    deleteTag,
    reorderTags,
    prepareFocus,
    setFocusTarget,
    setFocusMode,
    startFocusRun,
    pauseFocusRun,
    resumeFocusRun,
    endFocusRun,
    focusTick,
    skipBreak,
    breakRemainMs,
    focusElapsedMs,
    addSession,
    addManualSession,
    addReview,
    updateReview,
    deleteReview,
    addBlueprint,
    updateBlueprint,
    deleteBlueprint,
    syncRelated,
    addBlueprintDimension,
    removeBlueprintDimension,
    breakdownProject,
    breakdownTodo,
    addRelation,
    updateRelation,
    deleteRelation,
    addFood,
    updateFood,
    setFoodPercent,
    deleteFood,
    markFoodConsumed,
    markFoodDiscarded,
    restoreFood,
    addMedia,
    updateMedia,
    deleteMedia,
    setMediaStatus,
    toggleFavorite,
    addGoal,
    updateGoal,
    deleteGoal,
    toggleGoalDone,
    setGoalNote,
    addReward,
    updateReward,
    deleteReward,
    setRewardCustomMet,
    redeemReward,
    addOtherBudget,
    updateOtherBudget,
    deleteOtherBudget,
    addTimeItem,
    updateTimeItem,
    deleteTimeItem,
    addTimeLog,
    deleteTimeLog,
    addDayStatus,
    updateDayStatus,
    deleteDayStatus,
    setDayStatus,
    setFocusTimeItem,
    setSetting,
    init,
    reload,
    exportData,
    importData,
    clearAll,
    _replace,
  }
}

export const store = createStore()
