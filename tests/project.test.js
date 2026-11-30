import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { nextTick } from 'vue'
import { store, defaultState } from '../src/store.js'
import { initialOf, groupByInitial } from '../src/projectIndex.js'
import { parseDateStr } from '../src/utils/date.js'
import ProjectFormModal from '../src/components/project/ProjectFormModal.vue'
import TodoFormModal from '../src/components/todo/TodoFormModal.vue'
import TagPicker from '../src/components/form/TagPicker.vue'
import { catOf } from '../src/projectMeta.js'
import { projectStats, projectProgressText } from '../src/selectors.js'
import ProjectsView from '../src/views/ProjectsView.vue'
import ProjectDetailView from '../src/views/ProjectDetailView.vue'
import ConfirmDialog from '../src/components/ui/ConfirmDialog.vue'
import { settleConfirm, confirmState } from '../src/ui.js'

beforeEach(() => {
  store._replace(defaultState())
})

afterEach(() => {
  confirmState.visible = false
  confirmState.resolve = null
  document.body.innerHTML = ''
})

function stubRouter(routes) {
  return createRouter({ history: createMemoryHistory(), routes })
}

describe('ProjectFormModal', () => {
  it('新建项目保存名称与 deadline（表单已无「类型」，只用分类区分）', async () => {
    const w = mount(ProjectFormModal)
    await w.find('input.input').setValue('毕业论文')
    expect(w.text()).not.toContain('类型')
    const dateInput = w.find('input[type="date"]')
    dateInput.element.value = '2026-12-31'
    await dateInput.trigger('change')
    await w.find('.btn-primary').trigger('click')
    expect(store.state.projects).toHaveLength(1)
    const p = store.state.projects[0]
    expect(p.name).toBe('毕业论文')
    expect(p.type).toBeUndefined()
    expect(p.category).toBe('project')
    expect(p.deadline).toBe(parseDateStr('2026-12-31'))
  })

  it('选择按累计时长模式后保存 progressMode=hours', async () => {
    const w = mount(ProjectFormModal)
    await w.find('input.input').setValue('外包项目')
    const segs = w.findAll('.seg-item')
    // 分类 3 项 + 进度规则 2 项 = 5（类型已移除）
    expect(segs).toHaveLength(5)
    await segs[4].trigger('click') // 进度规则第二项
    await w.find('.btn-primary').trigger('click')
    expect(store.state.projects[0].progressMode).toBe('hours')
  })

  it('空名称校验', async () => {
    const w = mount(ProjectFormModal)
    await w.find('.btn-primary').trigger('click')
    expect(w.text()).toContain('请填写项目名称')
    expect(store.state.projects).toHaveLength(0)
  })
})

describe('项目分类（学习/项目/规划）', () => {
  it('表单可选分类并保存', async () => {
    const w = mount(ProjectFormModal)
    await w.find('input.input').setValue('考研计划')
    const segs = w.findAll('.seg-item')
    await segs[1].trigger('click') // 分类第二项 = 项目分类
    await w.find('.btn-primary').trigger('click')
    expect(store.state.projects[0].category).toBe('project')
    const w2 = mount(ProjectFormModal)
    await w2.find('input.input').setValue('学英语')
    const segs2 = w2.findAll('.seg-item')
    await segs2[0].trigger('click') // 分类第一项 = 学习分类
    await w2.find('.btn-primary').trigger('click')
    expect(store.state.projects[1].category).toBe('study')
  })

  it('老项目（无分类字段）按原类型兜底', () => {
    const p = store.addProject({ name: '老的' })
    delete p.category
    p.type = '学习'
    expect(catOf(p)).toBe('study')
    p.type = '工作'
    expect(catOf(p)).toBe('project')
  })

  it('蓝图拆解生成的项目归入规划分类', () => {
    const b = store.addBlueprint({ title: '写一本书' })
    const p = store.breakdownProject(b.id)
    expect(p.category).toBe('plan')
  })
})

describe('项目编辑面板：二次修改与实时生效', () => {
  it('面板常驻场景下每次打开都回填最新数据，保存后写入仓库', async () => {
    const p = store.addProject({ name: '旧名称', category: 'project' })
    const w = mount(ProjectFormModal, { props: { open: false, project: p } })
    await w.setProps({ open: true })
    await nextTick()
    expect(w.find('input.input').element.value).toBe('旧名称')
    // 别处改了数据后，再次打开应看到最新值
    store.updateProject(p.id, { name: '新名称', progressMode: 'hours' })
    await w.setProps({ open: false })
    await nextTick()
    await w.setProps({ open: true })
    await nextTick()
    expect(w.find('input.input').element.value).toBe('新名称')
    // 面板内二次修改并保存 → 实时写入
    await w.find('input.input').setValue('第三次修改')
    const segs = w.findAll('.seg-item')
    await segs[4].trigger('click') // 进度规则第二项 = 按预计时长统计
    await w.find('.btn-primary').trigger('click')
    expect(store.state.projects[0].name).toBe('第三次修改')
    expect(store.state.projects[0].progressMode).toBe('hours')
    w.unmount()
  })

  it('数量统计以预设总任务数为分母（而非已建任务数）', () => {
    const p = store.addProject({ name: '预设量项目', category: 'project', totalWorkload: 10, workloadUnit: '个' })
    const t1 = store.addSubTask({ projectId: p.id, name: 't1' })
    store.addSubTask({ projectId: p.id, name: 't2' })
    store.addSubTask({ projectId: p.id, name: 't3' })
    // 已建 3 个任务，完成 1 个 → 1/10 = 10%（不是 1/3 = 33%）
    store.toggleTodo(t1.id, true)
    expect(projectStats(store.state, p.id).pct).toBe(10)
    expect(projectProgressText(store.state, p.id)).toBe('1/10 任务')
    // 未做满预设量不算完成
    expect(projectStats(store.state, p.id).allDone).toBe(false)
    // 把预设量调成 3 → 立刻按 1/3 计算
    store.updateProject(p.id, { totalWorkload: 3 })
    expect(projectStats(store.state, p.id).pct).toBe(33)
    // 三个都完成 → 100% 且达成
    const rest = store.state.todos.filter((t) => t.projectId === p.id && !t.completed)
    for (const t of rest) store.toggleTodo(t.id, true)
    expect(projectStats(store.state, p.id).pct).toBe(100)
    expect(projectStats(store.state, p.id).allDone).toBe(true)
  })

  it('未设预设量时仍按实际任务数统计（兼容旧项目）', () => {
    const p = store.addProject({ name: '老项目', category: 'project' })
    store.addSubTask({ projectId: p.id, name: 'a' })
    const b = store.addSubTask({ projectId: p.id, name: 'b' })
    store.toggleTodo(b.id, true)
    expect(projectStats(store.state, p.id).pct).toBe(50)
    expect(projectProgressText(store.state, p.id)).toBe('1/2 子任务')
  })

  it('切换进度统计方式后进度按新规则重算', () => {
    const p = store.addProject({ name: 'P', category: 'project' })
    const a = store.addSubTask({ projectId: p.id, name: 'A', estimatedHours: 8 })
    const b = store.addSubTask({ projectId: p.id, name: 'B', estimatedHours: 2 })
    store.toggleTodo(a.id, true)
    // 默认按任务数量（未设预设量）：1/2 = 50%
    expect(projectStats(store.state, p.id).pct).toBe(50)
    // 改为按预计时长并给总工作量 10 小时：8/10 = 80%
    store.updateProject(p.id, { progressMode: 'hours', totalWorkload: 10, workloadUnit: '小时' })
    expect(projectStats(store.state, p.id).pct).toBe(80)
    // 改回数量统计且清空预设量 → 回到 50%
    store.updateProject(p.id, { progressMode: 'count', totalWorkload: 0 })
    expect(projectStats(store.state, p.id).pct).toBe(50)
    expect(b.completed).toBe(false)
  })
})

describe('ProjectsView', () => {
  function mountView() {
    const router = stubRouter([
      { path: '/', component: { template: '<div/>' } },
      { path: '/projects/:id', component: { template: '<div/>' } },
    ])
    return { w: mount(ProjectsView, { global: { plugins: [router] } }), router }
  }

  it('分类标签切换：只渲染当前分类下的项目', async () => {
    store.addProject({ name: '学习的事', category: 'study' })
    store.addProject({ name: '项目的事', category: 'project' })
    store.addProject({ name: '规划的事', category: 'plan' })
    const { w } = mountView()
    await nextTick()
    // 默认进入「学习分类」：只看到学习分类的项目
    expect(w.text()).toContain('学习的事')
    expect(w.text()).not.toContain('项目的事')
    expect(w.text()).not.toContain('规划的事')
    // 切到项目分类
    const segs = w.findAll('.seg-item')
    await segs[1].trigger('click')
    await nextTick()
    expect(w.text()).toContain('项目的事')
    expect(w.text()).not.toContain('学习的事')
    // 切到规划分类
    await segs[2].trigger('click')
    await nextTick()
    expect(w.text()).toContain('规划的事')
    expect(w.text()).not.toContain('学习的事')
    w.unmount()
  })

  it('点卡片上的分类徽章可把项目改到其它分类', async () => {
    store.addProject({ name: '要挪的项目', category: 'project' })
    const { w } = mountView()
    await nextTick()
    await w.findAll('.seg-item')[1].trigger('click') // 默认学习分类，切到项目分类
    await nextTick()
    expect(w.text()).toContain('要挪的项目')
    await w.find('.cat-badge').trigger('click')
    await nextTick()
    const opts = [...document.querySelectorAll('.cat-opt')]
    expect(opts.length).toBe(3)
    opts[0].click() // 学习分类
    await nextTick()
    expect(store.state.projects[0].category).toBe('study')
    // 当前（项目分类）列表里不再显示
    expect(w.text()).not.toContain('要挪的项目')
    w.unmount()
  })

  it('卡片展示项目进度（项目任务=普通待办）', async () => {
    const p = store.addProject({ name: '进行中项目' })
    store.addSubTask({ projectId: p.id, name: 'a' })
    store.addSubTask({ projectId: p.id, name: 'b' })
    store.cycleSubTaskStatus(store.state.todos.find((t) => t.title === 'a').id)
    const { w } = mountView()
    await w.findAll('.seg-item')[1].trigger('click') // 切到项目分类
    await nextTick()
    expect(w.text()).toContain('进行中项目')
    expect(w.text()).toContain('1/2 子任务')
    expect(w.text()).toContain('50%')
    w.unmount()
  })

  it('缩略卡片：超长标题/描述截断（省略容器），进度条完整渲染', async () => {
    const longName = '超'.repeat(80)
    const longDesc = '很长的项目描述内容。'.repeat(60)
    const p = store.addProject({ name: longName, desc: longDesc })
    store.addSubTask({ projectId: p.id, name: 'a' })
    const { w } = mountView()
    await w.findAll('.seg-item')[1].trigger('click') // 切到项目分类
    await nextTick()
    const nameEl = w.find('.p-name')
    const descEl = w.find('.p-desc')
    expect(nameEl.attributes('title')).toBe(longName)
    expect(descEl.attributes('title')).toBe(longDesc)
    expect(descEl.classes()).toContain('desc-clamp')
    expect(w.find('.prog-slot .progress').exists()).toBe(true)
    w.unmount()
  })

  it('点击卡片跳转详情路由', async () => {
    const p = store.addProject({ name: '点我' })
    const { w, router } = mountView()
    await w.findAll('.seg-item')[1].trigger('click') // 切到项目分类
    await nextTick()
    await w.find('.p-card').trigger('click')
    await new Promise((r) => setTimeout(r, 10))
    expect(router.currentRoute.value.path).toBe(`/projects/${p.id}`)
    w.unmount()
  })

  it('归档后进入已完成区', async () => {
    const p = store.addProject({ name: '将归档' })
    store.archiveProject(p.id)
    const { w } = mountView()
    await w.findAll('.seg-item')[1].trigger('click') // 切到项目分类
    await nextTick()
    expect(w.find('.arch-head').exists()).toBe(true)
    expect(w.text()).toContain('已完成（1）')
    w.unmount()
  })
})

describe('ProjectDetailView 项目任务（普通待办语义）', () => {
  async function mountDetail(projectId) {
    const router = stubRouter([{ path: '/projects/:id', component: { template: '<div/>' } }, { path: '/projects', component: { template: '<div/>' } }])
    await router.push(`/projects/${projectId}`)
    await router.isReady()
    return mount(ProjectDetailView, { global: { plugins: [router] } })
  }

  it('网格一格一项目任务，可勾选完成', async () => {
    const p = store.addProject({ name: '网格项目' })
    const a = store.addSubTask({ projectId: p.id, name: '任务A' })
    const b = store.addSubTask({ projectId: p.id, name: '任务B', dueAt: parseDateStr('2026-10-01') + 9 * 3600000 })
    const w = await mountDetail(p.id)
    await nextTick()
    // 默认定位到未完成任务；本用例要观察勾选前后，切到「全部状态」
    await w.findAll('select')[0].setValue('all')
    await nextTick()
    const cells = w.findAll('.sub-cell')
    expect(cells).toHaveLength(2)
    expect(w.text()).toContain('0/2')
    expect(w.text()).toContain('0%')
    // 勾选完成
    await cells[0].find('.check').trigger('click')
    await nextTick()
    expect(store.state.todos.find((x) => x.id === a.id).completed).toBe(true)
    expect(w.text()).toContain('1/2')
    expect(w.text()).toContain('50%')
    // 取消勾选
    await w.findAll('.sub-cell .check')[0].trigger('click')
    await nextTick()
    expect(store.state.todos.find((x) => x.id === a.id).completed).toBe(false)
    w.unmount()
  })

  it('全部任务完成后出现归档按钮并归档', async () => {
    const p = store.addProject({ name: 'P' })
    const a = store.addSubTask({ projectId: p.id, name: 'a' })
    const b = store.addSubTask({ projectId: p.id, name: 'b' })
    store.toggleTodo(a.id, true)
    store.toggleTodo(b.id, true)
    mount(ConfirmDialog)
    const w = await mountDetail(p.id)
    await nextTick()
    const archiveBtn = w.findAll('button').find((b) => b.text().includes('归档项目'))
    expect(archiveBtn).toBeTruthy()
    await archiveBtn.trigger('click')
    await nextTick()
    settleConfirm(true)
    await new Promise((r) => setTimeout(r, 10))
    expect(store.state.projects.find((x) => x.id === p.id).completed).toBe(true)
    w.unmount()
  })

  it('点击格子打开普通待办抽屉', async () => {
    const p = store.addProject({ name: 'P' })
    store.addSubTask({ projectId: p.id, name: '可点任务' })
    const w = await mountDetail(p.id)
    await nextTick()
    await w.find('.sub-cell').trigger('click')
    await nextTick()
    const drawer = document.body.querySelector('.drawer-panel')
    expect(drawer).toBeTruthy()
    expect(drawer.textContent).toContain('可点任务')
    w.unmount()
  })

  it('新建任务按钮打开带项目归属的表单', async () => {
    const p = store.addProject({ name: 'P' })
    const w = await mountDetail(p.id)
    await nextTick()
    const addBtn = w.findAll('button').find((b) => b.text().includes('新建任务'))
    await addBtn.trigger('click')
    await nextTick()
    const panel = document.body.querySelector('.modal-panel')
    expect(panel).toBeTruthy()
    expect(panel.textContent).toContain('所属项目')
    expect(panel.textContent).toContain('P')
    w.unmount()
  })

  it('状态筛选 未完成/已完成 生效（取消的任务归入已完成分类）', async () => {
    const p = store.addProject({ name: 'P' })
    const doneTask = store.addSubTask({ projectId: p.id, name: '已完成任务' })
    store.addSubTask({ projectId: p.id, name: '未完成任务' })
    const canceled = store.addSubTask({ projectId: p.id, name: '取消的任务' })
    store.toggleTodo(doneTask.id, true)
    store.cancelTodo(canceled.id)
    const w = await mountDetail(p.id)
    await nextTick()
    // 默认即定位到「未完成」：只显示未完成的那个
    expect(w.findAll('.sub-cell')).toHaveLength(1)
    expect(w.text()).toContain('未完成任务')

    const selects = w.findAll('select')
    // 全部：三条都在
    await selects[0].setValue('all')
    await nextTick()
    expect(w.findAll('.sub-cell')).toHaveLength(3)
    // 未完成：只剩未完成的那个（取消的已归档，不算未完成）
    await selects[0].setValue('open')
    await nextTick()
    expect(w.findAll('.sub-cell')).toHaveLength(1)
    expect(w.text()).toContain('未完成任务')

    // 已完成：已完成 + 已取消都在，并标注「已取消」
    await selects[0].setValue('done')
    await nextTick()
    expect(w.findAll('.sub-cell')).toHaveLength(2)
    expect(w.text()).toContain('已完成任务')
    expect(w.text()).toContain('取消的任务')
    expect(w.text()).toContain('已取消')
    w.unmount()
  })

  it('删除项目需确认并级联清任务', async () => {
    const p = store.addProject({ name: '待删' })
    store.addSubTask({ projectId: p.id, name: 'x' })
    mount(ConfirmDialog)
    const w = await mountDetail(p.id)
    await nextTick()
    await w.find('.icon-btn.danger').trigger('click')
    await nextTick()
    expect(document.body.textContent).toContain('将同时删除 1 个任务')
    settleConfirm(true)
    await new Promise((r) => setTimeout(r, 10))
    expect(store.state.projects).toHaveLength(0)
    expect(store.state.todos).toHaveLength(0)
    w.unmount()
  })
})

describe('项目字母索引', () => {
  it('按名称首字母分组：汉字取拼音首字母、英文取首字母、数字归 #', () => {
    expect(initialOf('学习的事')).toBe('X')
    expect(initialOf('规划的事')).toBe('G')
    expect(initialOf('考研计划')).toBe('K')
    expect(initialOf('阿米巴')).toBe('A')
    expect(initialOf('English Project')).toBe('E')
    expect(initialOf('iPhone 改造')).toBe('I')
    expect(initialOf('123 计划')).toBe('#')
    expect(initialOf('')).toBe('#')

    const groups = groupByInitial([
      { name: '考研' },
      { name: '阿米巴' },
      { name: '学习的事' },
      { name: 'English' },
      { name: '123 计划' },
    ])
    expect(groups.map((g) => g.letter)).toEqual(['A', 'E', 'K', 'X', '#'])
    expect(groups.find((g) => g.letter === 'X').items.map((i) => i.name)).toEqual(['学习的事'])
  })
})

describe('ProjectsView 右侧字母索引栏', () => {
  function mountList() {
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: { template: '<div/>' } }, { path: '/projects/:id', component: { template: '<div/>' } }] })
    router.push('/')
    return { w: mount(ProjectsView, { global: { plugins: [router] } }), router }
  }

  it('项目按首字母分组展示，右侧字母栏只点亮有项目的字母', async () => {
    store.addProject({ name: '学习的事', category: 'study' })
    store.addProject({ name: '规划的事', category: 'study' })
    store.addProject({ name: '阿米巴', category: 'study' })
    const { w } = mountList()
    await nextTick()
    // 分组标题
    const lettersShown = w.findAll('.idx-letter').map((el) => el.text().replace(/\s+/g, ''))
    expect(lettersShown).toEqual(['A1个', 'G1个', 'X1个'])
    // 锚点存在（供点击定位）
    expect(w.find('#proj-idx-A').exists()).toBe(true)
    expect(w.find('#proj-idx-X').exists()).toBe(true)
    // 字母栏
    const items = w.findAll('.idx-item')
    expect(items).toHaveLength(27) // A-Z + #
    const on = items.filter((i) => i.classes().includes('on')).map((i) => i.text())
    expect(on).toEqual(['A', 'G', 'X'])
    const offA = items.find((i) => i.text() === 'B')
    expect(offA.attributes('disabled')).toBeDefined()
    // 点击已点亮的字母不报错（jsdom 无 scrollIntoView 也能安全跳过）
    const itemA = items.find((i) => i.text() === 'A')
    expect(itemA.attributes('disabled')).toBeUndefined()
    await itemA.trigger('click')
    expect(w.find('#proj-idx-A').exists()).toBe(true)
    w.unmount()
  })

  it('切换分类后字母栏跟随当前分类的项目变化', async () => {
    store.addProject({ name: '学习的事', category: 'study' })
    store.addProject({ name: '房租项目', category: 'project' })
    const { w } = mountList()
    await nextTick()
    expect(w.findAll('.idx-letter')).toHaveLength(1)
    expect(w.find('#proj-idx-X').exists()).toBe(true)
    // 切到「项目」分类
    await w.findAll('.seg-item')[1].trigger('click')
    await nextTick()
    expect(w.find('#proj-idx-F').exists()).toBe(true)
    expect(w.findAll('.idx-letter').map((el) => el.text().replace(/\s+/g, ''))).toEqual(['F1个'])
    w.unmount()
  })
})

describe('项目子任务默认继承项目标签', () => {
  it('在项目里新建任务：默认带上项目标签；编辑已有任务不覆盖原标签', async () => {
    const tg1 = store.addTag({ name: '重要', color: '#ef4444' })
    const tg2 = store.addTag({ name: '复习', color: '#3b82f6' })
    const p = store.addProject({ name: '考研计划', tagIds: [tg1.id] })

    // 新建任务（项目页表单）
    const w = mount(TodoFormModal, { props: { project: p } })
    await nextTick()
    await w.find('input.input').setValue('背单词')
    expect(w.findComponent(TagPicker).props('modelValue')).toEqual([tg1.id])
    await w.find('.btn-primary').trigger('click')
    const created = store.state.todos.find((t) => t.title === '背单词')
    expect(created.tagIds).toEqual([tg1.id])
    w.unmount()

    // 编辑已有任务：保留它自己的标签，不被项目标签覆盖
    const own = store.addSubTask({ projectId: p.id, name: '已有任务', tagIds: [tg2.id] })
    const w2 = mount(TodoFormModal, { props: { project: p, todo: own } })
    await nextTick()
    expect(w2.findComponent(TagPicker).props('modelValue')).toEqual([tg2.id])
    await w2.find('.btn-primary').trigger('click')
    expect(store.state.todos.find((t) => t.id === own.id).tagIds).toEqual([tg2.id])
    w2.unmount()
  })

  it('给项目任务加子任务（不传 project）也会带出项目标签', async () => {
    const tg = store.addTag({ name: '论文', color: '#7c3aed' })
    const p = store.addProject({ name: '毕业论文', tagIds: [tg.id] })
    const parent = store.addSubTask({ projectId: p.id, name: '文献综述' })

    const w = mount(TodoFormModal, { props: { defaultParentId: parent.id } })
    await nextTick()
    expect(w.findComponent(TagPicker).props('modelValue')).toEqual([tg.id])
    await w.find('input.input').setValue('找 10 篇文献')
    await w.find('.btn-primary').trigger('click')
    const child = store.state.todos.find((t) => t.title === '找 10 篇文献')
    expect(child.parentId).toBe(parent.id)
    expect(child.tagIds).toEqual([tg.id])
    w.unmount()
  })

  it('表单里改选所属项目时，未选标签则默认带入该项目标签', async () => {
    const tg = store.addTag({ name: '运维', color: '#0ea5e9' })
    const p = store.addProject({ name: '服务器迁移', tagIds: [tg.id] })
    const w = mount(TodoFormModal)
    await nextTick()
    expect(w.findComponent(TagPicker).props('modelValue')).toEqual([])
    // 模拟选择所属项目（表单内部选择器）
    await w.find('select.select').setValue('p:' + p.id)
    await nextTick()
    expect(w.findComponent(TagPicker).props('modelValue')).toEqual([tg.id])
    w.unmount()
  })
})

describe('项目详情：关联任务与清理', () => {
  async function mountDetail(projectId) {
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/projects/:id', component: { template: '<div/>' } }, { path: '/projects', component: { template: '<div/>' } }] })
    await router.push(`/projects/${projectId}`)
    await router.isReady()
    return mount(ProjectDetailView, { global: { plugins: [router] } })
  }

  it('别的任务关联本项目后，在项目详情页可见并可打开；删除项目时清理引用', async () => {
    const p = store.addProject({ name: '考研项目' })
    const t = store.addTodo({ title: '任务关联到这里', projectLinks: [p.id] })

    const w = await mountDetail(p.id)
    await nextTick()
    expect(w.text()).toContain('关联任务（1）')
    expect(w.text()).toContain('任务关联到这里')
    // 点击进入任务抽屉
    await w.find('.linked-row').trigger('click')
    await nextTick()
    expect(document.body.querySelector('.drawer-panel').textContent).toContain('任务关联到这里')
    w.unmount()

    // 删除项目 → 任务上的关联被清理
    store.deleteProject(p.id)
    expect(store.state.todos.find((x) => x.id === t.id).projectLinks).toEqual([])
  })
})
