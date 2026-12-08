<template>
  <BaseModal :open="open" :title="item ? '编辑时间事项' : '新增时间事项'" @close="$emit('close')">
    <div class="tf">
      <div class="field">
        <span class="field-label">名称 *</span>
        <input v-model="form.name" class="input" placeholder="如：健身、学习、弹钢琴" @keyup.enter="save" />
      </div>

      <div class="field">
        <span class="field-label">图标</span>
        <div class="icon-row">
          <button
            v-for="ic in icons"
            :key="ic"
            type="button"
            class="icon-opt"
            :class="{ on: form.icon === ic }"
            @click="form.icon = ic"
          >
            {{ ic }}
          </button>
          <input v-model="form.icon" class="input icon-input" maxlength="4" placeholder="自定义" />
        </div>
      </div>

      <div class="field">
        <span class="field-label">颜色</span>
        <div class="color-row">
          <button
            v-for="c in colors"
            :key="c"
            type="button"
            class="color-opt"
            :class="{ on: form.color === c }"
            :style="{ background: c }"
            @click="form.color = c"
          />
        </div>
      </div>

      <div class="field">
        <span class="field-label">开始时间（可空 = 立即开始）</span>
        <input type="date" class="input" :value="dateStr(form.startedAt)" @change="form.startedAt = $event.target.value ? parseDateStr($event.target.value) : null" />
        <p class="muted mini">设了未来日期时，这一天之前不算要求。</p>
      </div>

      <div class="field">
        <span class="field-label">状态</span>
        <SegControl v-model="form.status" :options="statusOptions" />
      </div>

      <div class="field">
        <span class="field-label">频率</span>
        <SegControl v-model="form.freq" :options="freqOptions" />
        <p class="muted mini">{{ freqHint }}</p>
      </div>

      <div class="field">
        <span class="field-label">最低时长（分钟，0=不要求）</span>
        <input v-model.number="form.minMin" type="number" min="0" step="5" class="input" placeholder="如 60" />
        <p class="muted mini">只设最低时长，没有上限：超过目标也算完成（可以超时）。</p>
      </div>

      <div class="row-between opt-row">
        <div class="opt-text">
          <span class="opt-name">娱乐事项</span>
          <p class="muted mini">标记为娱乐（如刷剧、游戏），超过最低时长会给警示标志。</p>
        </div>
        <Switch :model-value="!!form.entertainment" @update:model-value="form.entertainment = $event" />
      </div>

      <div class="row gap8" style="justify-content: flex-end">
        <button type="button" class="btn btn-outline btn-sm" @click="$emit('close')">取消</button>
        <button type="button" class="btn btn-primary btn-sm" :disabled="!form.name.trim()" @click="save">保存</button>
      </div>
    </div>
  </BaseModal>
</template>

<script setup>
import { computed, reactive, watch } from 'vue'
import BaseModal from '../ui/BaseModal.vue'
import SegControl from '../ui/SegControl.vue'
import Switch from '../ui/Switch.vue'
import { store } from '../../store.js'
import { TIME_FREQ_OPTIONS, TIME_ICON_CHOICES, TIME_COLOR_CHOICES } from '../../timeMeta.js'
import { fmtDate, parseDateStr } from '../../utils/date.js'
import { showToast } from '../../ui.js'

const props = defineProps({
  open: { type: Boolean, default: false },
  item: { type: Object, default: null },
})
const emit = defineEmits(['close', 'saved'])

const icons = TIME_ICON_CHOICES
const colors = TIME_COLOR_CHOICES
const freqOptions = TIME_FREQ_OPTIONS
const statusOptions = [
  { label: '正在进行', value: 'doing' },
  { label: '暂时搁置', value: 'paused' },
  { label: '归档', value: 'archived' },
]

const empty = () => ({ name: '', icon: '🏋️', color: '#0EA5E9', freq: 'daily', minMin: 0, entertainment: false, status: 'doing', startedAt: null })
const form = reactive(empty())

watch(
  () => [props.open, props.item],
  () => {
    if (!props.open) return
    Object.assign(form, empty())
    if (props.item) {
      form.name = props.item.name
      form.icon = props.item.icon || '🏋️'
      form.color = props.item.color || '#0EA5E9'
      form.freq = props.item.freq || 'daily'
      form.minMin = props.item.minMin || 0
      form.entertainment = !!props.item.entertainment
      form.status = props.item.status || 'doing'
      form.startedAt = props.item.startedAt == null ? null : props.item.startedAt
    }
  },
  { immediate: true }
)

const freqHint = computed(() => {
  if (form.freq === 'alternate') return '隔一天：单双日交替要求（不影响手动记录）'
  if (form.freq === 'free') return '不限：每天都可记录，但没有最低/最高要求'
  return '每天：每天都适用最低时长'
})

function dateStr(ts) {
  return ts == null ? '' : fmtDate(ts)
}

function save() {
  if (!form.name.trim()) return
  const payload = {
    name: form.name.trim(),
    icon: form.icon || '🏋️',
    color: form.color,
    freq: form.freq,
    minMin: Math.max(0, Math.round(Number(form.minMin) || 0)),
    entertainment: !!form.entertainment,
    status: form.status,
    startedAt: form.startedAt,
  }
  if (props.item) store.updateTimeItem(props.item.id, payload)
  else store.addTimeItem(payload)
  showToast('已保存')
  emit('saved')
  emit('close')
}
</script>

<style scoped>
.tf {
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

.icon-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.icon-opt {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: var(--panel);
  font-size: 17px;
  display: grid;
  place-items: center;
}

.icon-opt.on {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 16%, transparent);
}

.icon-input {
  width: 76px;
  text-align: center;
}

.color-row {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.color-opt {
  width: 26px;
  height: 26px;
  border-radius: 50%;
  border: 2px solid transparent;
}

.color-opt.on {
  border-color: var(--text);
  box-shadow: 0 0 0 2px var(--card) inset;
}

.mini {
  font-size: 11.5px;
  margin: 0;
}

.opt-row {
  gap: 10px;
}

.opt-text {
  min-width: 0;
}

.opt-name {
  font-size: 13.5px;
  font-weight: 700;
}
</style>
