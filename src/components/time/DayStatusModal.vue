<template>
  <BaseModal :open="open" title="天状态设置" @close="$emit('close')">
    <div class="dsm-body">
      <p class="muted mini">自定义每天可用的状态：一个 emoji + 不超过两个字的名字。</p>

      <div class="dsm-list">
        <div v-for="st in statuses" :key="st.id" class="dsm-row">
          <input
            class="input dsm-emoji"
            :value="st.emoji"
            maxlength="4"
            aria-label="状态 emoji"
            @input="store.updateDayStatus(st.id, { emoji: $event.target.value })"
          />
          <input
            class="input dsm-name"
            :value="st.name"
            maxlength="2"
            aria-label="状态名称"
            @input="store.updateDayStatus(st.id, { name: $event.target.value })"
          />
          <button type="button" class="btn btn-outline btn-sm" @click="remove(st)">
            删除
          </button>
        </div>
        <p v-if="!statuses.length" class="muted mini">还没有状态，先在下面添加一个吧。</p>
      </div>

      <div class="dsm-add">
        <input v-model="newEmoji" class="input dsm-emoji" maxlength="4" placeholder="🙂" aria-label="新状态 emoji" />
        <input v-model="newName" class="input dsm-name" maxlength="2" placeholder="状态名（≤2字）" aria-label="新状态名称" />
        <button type="button" class="btn btn-primary btn-sm" :disabled="!newName.trim()" @click="add">
          <Icon name="plus" :size="13" /> 添加
        </button>
      </div>
    </div>
  </BaseModal>
</template>

<script setup>
import { computed, ref } from 'vue'
import BaseModal from '../ui/BaseModal.vue'
import Icon from '../ui/Icon.vue'
import { store } from '../../store.js'
import { showToast } from '../../ui.js'

defineProps({ open: { type: Boolean, default: false } })
defineEmits(['close'])

const statuses = computed(() => [...(store.state.dayStatuses || [])].sort((a, b) => (a.order || 0) - (b.order || 0)))
const newEmoji = ref('')
const newName = ref('')

function add() {
  const created = store.addDayStatus({ emoji: newEmoji.value.trim() || '🙂', name: newName.value })
  if (!created) return
  newEmoji.value = ''
  newName.value = ''
  showToast(`已添加状态「${created.emoji} ${created.name}」`)
}

function remove(st) {
  store.deleteDayStatus(st.id)
  showToast(`已删除状态「${st.name}」`)
}
</script>

<style scoped>
.dsm-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.dsm-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.dsm-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.dsm-add {
  display: flex;
  align-items: center;
  gap: 6px;
  padding-top: 8px;
  border-top: 1px dashed var(--line);
}

.dsm-emoji {
  width: 56px;
  text-align: center;
  flex: none;
}

.dsm-name {
  flex: 1;
  min-width: 0;
}
</style>
