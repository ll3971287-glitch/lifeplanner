// 时间板块：频率、时间格式化与规则提示

export const TIME_FREQ_OPTIONS = [
  { label: '每天', value: 'daily' },
  { label: '隔一天', value: 'alternate' },
  { label: '不限', value: 'free' },
]

export const TIME_ICON_CHOICES = ['🏋️', '📚', '🎹', '🏃', '🧘', '💻', '🎨', '✍️', '🎧', '🍳', '🌱', '🎯']

export const TIME_COLOR_CHOICES = ['#0EA5E9', '#22C55E', '#A855F7', '#F97316', '#EF4444', '#14B8A6', '#6366F1', '#EAB308']

export function freqLabel(freq) {
  const hit = TIME_FREQ_OPTIONS.find((f) => f.value === freq)
  return hit ? hit.label : '每天'
}

// 当天是否要求（隔一天：以事项创建日为第 0 天，奇偶交替）
export function allowedOnDay(item, dayTs) {
  if (!item) return true
  if (item.freq === 'alternate') {
    const base = dayIndex(item.createdAt || dayTs)
    const day = dayIndex(dayTs)
    return (day - base) % 2 === 0
  }
  return true
}

export function dayIndex(ts) {
  const d = new Date(ts)
  const t = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  return Math.floor(t / 86400000)
}

// 分钟 → 「1 小时 20 分」/「45 分钟」/「0 分钟」
export function fmtMinutes(min) {
  const n = Math.max(0, Math.round(Number(min) || 0))
  if (!n) return '0 分钟'
  const h = Math.floor(n / 60)
  const m = n % 60
  if (!h) return `${m} 分钟`
  return m ? `${h} 小时 ${m} 分` : `${h} 小时`
}
