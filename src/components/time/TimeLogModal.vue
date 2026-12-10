<template>
  <BaseModal :open="open" title="记录时间" @close="$emit('close')">
    <div class="tl">
      <div class="field">
        <span class="field-label">事项 *</span>
        <select v-model="itemId" class="input">
          <option value="">请选择事项</option>
          <option v-for="it in items" :key="it.id" :value="it.id">{{ it.icon }} {{ it.name }}</option>
        </select>
      </div>

      <div class="field">
        <span class="field-label">时长（分钟）</span>
        <div class="row gap6 wrap">
          <button
            v-for="m in [15, 30, 45, 60, 90, 120]"
            :key="m"
            type="button"
            class="mins-chip"
            :class="{ on: minutes === m }"
            @click="minutes = m"
          >
            {{ m }} 分钟
          </button>
        </div>
        <input v-model.number="minutes" type="number" min="1" step="5" class="input" placeholder="自定义分钟" />
      </div>

      <div class="field">
        <span class="field-label">日期（可补记过去，不能选未来）</span>
        <input type="date" class="input" :value="dateStr" :max="todayStr" @change="dateStr = $event.target.value" />
        <p class="muted mini">记录会算在这一天的统计里。</p>
      </div>

      <div class="row gap8" style="justify-content: flex-end">
        <button type="button" class="btn btn-outline btn-sm" @click="$emit('close')">取消</button>
        <button type="button" class="btn btn-primary btn-sm" :disabled="!itemId || !minutes" @click="save">保存</button>
      </div>
    </div>
  </BaseModal>
</template>

<script setup>
import { ref, watch, computed } from 'vue'
import BaseModal from '../ui/BaseModal.vue'
import { store } from '../../store.js'
import { fmtDate, parseDateStr, startOfDayTs } from '../../utils/date.js'
import { showToast } from '../../ui.js'

const props = defineProps({
  open: { type: Boolean, default: false },
  defaultItemId: { type: String, default: '' },
  // 指定日期（补记），为空则默认今天
  defaultDate: { type: Number, default: null },
})
const emit = defineEmits(['close', 'saved'])

const items = computed(() => store.state.timeItems)
const itemId = ref('')
const minutes = ref(30)
const dateStr = ref(fmtDate(Date.now()))
const todayStr = fmtDate(Date.now())

watch(
  () => [props.open, props.defaultDate],
  ([v]) => {
    if (!v) return
    itemId.value = props.defaultItemId || ''
    minutes.value = 30
    dateStr.value = fmtDate(props.defaultDate == null ? Date.now() : props.defaultDate)
  },
  { immediate: true }
)

function save() {
  if (!itemId.value || !minutes.value) return
  const day = parseDateStr(dateStr.value)
  if (Number.isNaN(day)) {
    showToast('请选择日期', 'err')
    return
  }
  if (day > startOfDayTs(Date.now())) {
    showToast('不能记录未来的日期', 'err')
    return
  }
  store.addTimeLog({ itemId: itemId.value, minutes: Number(minutes.value), at: day + 12 * 3600000, source: 'manual' })
  showToast('已记录')
  emit('saved')
  emit('close')
}
</script>

<style scoped>
.tl {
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

.input {
  width: 100%;
  padding: 9px 11px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--panel);
}

.mins-chip {
  padding: 5px 11px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--panel);
  color: var(--muted);
  font-size: 12px;
  font-weight: 600;
}

.mins-chip.on {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 14%, transparent);
  color: var(--accent-deep);
}

.mini {
  font-size: 11.5px;
  margin: 0;
}
</style>
