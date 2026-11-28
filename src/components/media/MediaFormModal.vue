<template>
  <BaseModal :open="open" :title="item ? '编辑记录' : '新增记录'" @close="$emit('close')">
    <div class="mf">
      <div class="field">
        <span class="field-label">品类</span>
        <SegControl v-model="form.category" :options="catOptions" />
      </div>

      <div class="field">
        <span class="field-label">名称 *</span>
        <input v-model="form.title" class="input" :placeholder="titlePlaceholder" @keyup.enter="save" />
      </div>

      <div class="two-col">
        <div class="field">
          <span class="field-label">{{ creatorLabel }}</span>
          <input v-model="form.creator" class="input" :placeholder="creatorPlaceholder" />
        </div>
        <div class="field">
          <span class="field-label">封面图片链接</span>
          <input v-model="form.coverUrl" class="input" placeholder="https://…（可留空）" />
        </div>
      </div>

      <div class="field">
        <span class="field-label">状态</span>
        <SegControl :model-value="form.status" :options="statusOptions" @update:model-value="form.status = $event" />
      </div>

      <!-- 进度百分比（书籍 / 影视 / 动画通用）：拖动滑杆调整 -->
      <div v-if="form.category !== 'game'" class="field">
        <div class="row-between">
          <span class="field-label" style="margin: 0">进度</span>
          <span class="prog-val" :class="{ unset: !hasProgress }">{{ hasProgress ? form.progress + '%' : '未设置（按状态显示）' }}</span>
        </div>
        <input
          class="prog-range"
          type="range"
          min="0"
          max="100"
          step="5"
          :value="hasProgress ? form.progress : 0"
          @input="onProgressInput"
        />
        <div class="row gap8 prog-tools">
          <button v-for="p in [0, 25, 50, 75, 100]" :key="p" type="button" class="prog-chip" @click="form.progress = p">{{ p }}%</button>
          <button v-if="hasProgress" type="button" class="prog-clear" @click="form.progress = null">清除</button>
        </div>
      </div>

      <!-- 游戏专属字段 -->
      <template v-if="form.category === 'game'">
        <div class="field">
          <span class="field-label">游玩时长（小时）</span>
          <input v-model.number="form.playHours" type="number" min="0" step="0.5" class="input" placeholder="如 32.5" />
        </div>
        <div class="field">
          <span class="field-label">关卡记录（逗号或换行分隔）</span>
          <textarea v-model="form.levels" class="input ta" rows="2" placeholder="如：序章、第二关、Boss 战" />
        </div>
      </template>

      <div class="field">
        <span class="field-label">五星评分</span>
        <div class="row gap4 stars">
          <button v-for="i in 5" :key="i" type="button" class="star" :class="{ on: i <= form.rating }" @click="form.rating = form.rating === i ? 0 : i">★</button>
          <span class="muted mini">{{ form.rating }} / 5（再点一次可选清零）</span>
        </div>
      </div>

      <div class="field">
        <span class="field-label">个人专属标签</span>
        <div class="row gap6">
          <input v-model="tagInput" class="input" placeholder="输入后回车添加，如：治愈、悬疑" @keyup.enter="addTag" />
          <button type="button" class="btn btn-outline btn-sm" @click="addTag">添加</button>
        </div>
        <div v-if="form.tags.length" class="row gap4 wrap tag-row">
          <span v-for="(t, i) in form.tags" :key="t + i" class="tag-chip">
            {{ t }}
            <button type="button" class="tag-x" @click="form.tags.splice(i, 1)"><Icon name="x" :size="11" /></button>
          </span>
        </div>
      </div>

      <div class="field">
        <span class="field-label">一句话短评</span>
        <input v-model="form.oneLine" class="input" placeholder="一句话评价…" />
      </div>

      <div class="field">
        <span class="field-label">观后感（可随时新增一条，自动记录当天日期）</span>
        <div class="row gap6 note-input-row">
          <input v-model="noteInput" class="input" placeholder="写一条今天的感想，回车或点「添加」" @keyup.enter="addNote" />
          <button type="button" class="btn btn-outline btn-sm" :disabled="!noteInput.trim()" @click="addNote">添加</button>
        </div>
        <div v-if="form.reviewNotes.length" class="note-list">
          <div v-for="(n, i) in form.reviewNotes" :key="n.id || i" class="note-row">
            <span class="note-date">{{ fmtDateTime(n.at) }}</span>
            <span class="note-text">{{ n.text }}</span>
            <button type="button" class="note-del" title="删除这条" @click="form.reviewNotes.splice(i, 1)">
              <Icon name="x" :size="12" />
            </button>
          </div>
        </div>
        <p v-else class="muted mini">还没有观后感条目，写下第一条吧。</p>
      </div>

      <label class="row gap8 fav-line">
        <input v-model="form.favorite" type="checkbox" />
        <span>加入「{{ wishLabel(form.category) }}」收藏清单</span>
      </label>

      <div class="row gap8" style="justify-content: flex-end">
        <button type="button" class="btn btn-outline btn-sm" @click="$emit('close')">取消</button>
        <button type="button" class="btn btn-primary btn-sm" :disabled="!form.title.trim()" @click="save">保存</button>
      </div>
    </div>
  </BaseModal>
</template>

<script setup>
import { ref, reactive, computed, watch } from 'vue'
import BaseModal from '../ui/BaseModal.vue'
import SegControl from '../ui/SegControl.vue'
import Icon from '../ui/Icon.vue'
import { store } from '../../store.js'
import { MEDIA_CATS, MEDIA_STATUS_ORDER, statusLabel, wishLabel } from '../../mediaMeta.js'
import { fmtDate, fmtDateTime } from '../../utils/date.js'

const props = defineProps({
  open: { type: Boolean, default: false },
  item: { type: Object, default: null },
  defaultCategory: { type: String, default: 'book' },
})
const emit = defineEmits(['close', 'saved'])

const catOptions = MEDIA_CATS.map((c) => ({ label: c.label, value: c.key }))
const statusOptions = MEDIA_STATUS_ORDER.map((k) => ({ label: statusLabel(k), value: k }))

const CREATOR_LABEL = { book: '作者', movie: '导演 / 主创', series: '主创 / 演员', anime: '原作 / 主创', game: '开发商 / 制作组' }
const CREATOR_PH = { book: '如：余华', movie: '如：诺兰', series: '如：HBO', anime: '如：京阿尼', game: '如：任天堂' }
const TITLE_PH = { book: '书名', movie: '片名', series: '剧名', anime: '动画名', game: '游戏名' }
const creatorLabel = computed(() => CREATOR_LABEL[form.category] || '作者 / 主创')
const creatorPlaceholder = computed(() => CREATOR_PH[form.category] || '')
const titlePlaceholder = computed(() => TITLE_PH[form.category] || '名称')

const empty = () => ({
  category: props.defaultCategory,
  status: 'todo',
  title: '',
  creator: '',
  coverUrl: '',
  rating: 0,
  tags: [],
  oneLine: '',
  favorite: false,
  progress: null,
  reviewNotes: [],
  playHours: 0,
  levels: '',
})

const form = reactive(empty())
const tagInput = ref('')
const noteInput = ref('')

function apply(m) {
  Object.assign(form, empty())
  if (!m) return
  form.category = m.category
  form.status = m.status
  form.title = m.title
  form.creator = m.creator || ''
  form.coverUrl = m.coverUrl || ''
  form.rating = m.rating || 0
  form.tags = [...(m.tags || [])]
  form.oneLine = m.oneLine || ''
  form.favorite = !!m.favorite
  form.progress = m.progress == null || m.progress === '' ? null : Number(m.progress)
  form.reviewNotes = (m.reviewNotes || []).map((n) => ({ ...n }))
  form.playHours = m.playHours || 0
  form.levels = m.levels || ''
}

watch(
  () => [props.open, props.item],
  () => {
    if (!props.open) return
    apply(props.item)
    tagInput.value = ''
  },
  { immediate: true }
)

const hasProgress = computed(() => form.progress != null && form.progress !== '')

function onProgressInput(e) {
  form.progress = Number(e.target.value)
}

function dateStr(ts) {
  return ts == null ? '' : fmtDate(ts)
}

// 观后感：新增一条（自动带当天日期）
function addNote() {
  const text = noteInput.value.trim()
  if (!text) return
  form.reviewNotes.push({ id: `n${Date.now().toString(36)}`, at: Date.now(), text })
  noteInput.value = ''
}
function addTag() {
  const t = tagInput.value.trim()
  if (!t) return
  if (!form.tags.includes(t)) form.tags.push(t)
  tagInput.value = ''
}

function save() {
  if (!form.title.trim()) return
  const payload = {
    ...form,
    title: form.title.trim(),
    tags: [...form.tags],
    progress: form.progress === '' || form.progress == null ? null : Math.max(0, Math.min(100, Math.round(Number(form.progress) || 0))),
    reviewNotes: form.reviewNotes.map((n) => ({ ...n })),
  }
  if (props.item) store.updateMedia(props.item.id, payload)
  else store.addMedia(payload)
  emit('saved')
  emit('close')
}
</script>

<style scoped>
.mf {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.field-label {
  font-size: 12.5px;
  font-weight: 700;
  color: var(--muted);
}

.two-col {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.input {
  width: 100%;
  padding: 9px 11px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--panel);
}

.input.ta {
  resize: vertical;
  line-height: 1.5;
}

.stars {
  align-items: center;
}

.star {
  font-size: 20px;
  line-height: 1;
  color: var(--line);
  padding: 0 1px;
}

.star.on {
  color: var(--warn);
}

.prog-val {
  font-size: 13px;
  font-weight: 800;
  color: var(--accent-deep);
}

.prog-val.unset {
  color: var(--muted);
  font-weight: 600;
}

.prog-range {
  width: 100%;
  height: 26px;
  accent-color: var(--accent-deep);
  cursor: pointer;
}

.prog-tools {
  flex-wrap: wrap;
}

.prog-chip {
  font-size: 11.5px;
  font-weight: 700;
  padding: 3px 9px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--panel);
  color: var(--muted);
}

.prog-clear {
  font-size: 11.5px;
  font-weight: 700;
  padding: 3px 9px;
  border-radius: 999px;
  color: var(--danger);
  border: 1px solid color-mix(in srgb, var(--danger) 30%, transparent);
}

.note-input-row {
  align-items: center;
}

.note-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 4px;
}

.note-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 6px 8px;
  border-radius: 9px;
  background: color-mix(in srgb, var(--line) 30%, transparent);
}

.note-date {
  flex: none;
  font-size: 11.5px;
  font-weight: 700;
  color: var(--accent-deep);
}

.note-text {
  flex: 1;
  min-width: 0;
  font-size: 13px;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
}

.note-del {
  flex: none;
  color: var(--text-dim);
  width: 22px;
  height: 22px;
  display: grid;
  place-items: center;
  border-radius: 6px;
}

.tag-row {
  margin-top: 2px;
}

.tag-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11.5px;
  padding: 2px 9px;
  border-radius: 999px;
  color: var(--accent-deep);
  background: color-mix(in srgb, var(--accent) 13%, transparent);
}

.tag-x {
  display: grid;
  place-items: center;
  color: inherit;
}

.fav-line {
  align-items: center;
  font-size: 13.5px;
}

.fav-line input {
  width: 15px;
  height: 15px;
  accent-color: var(--accent);
}
</style>
