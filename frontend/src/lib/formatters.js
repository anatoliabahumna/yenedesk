function getLocale() {
  if (typeof navigator !== 'undefined') {
    return navigator.languages?.[0] || navigator.language || 'en-US'
  }

  return 'en-US'
}

function coerceDate(value) {
  if (!value) return null
  if (value instanceof Date) return value

  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Date(`${value}T12:00:00`)
  }

  return new Date(value)
}

export function formatCurrency(value, currency = 'USD') {
  return new Intl.NumberFormat(getLocale(), {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  }).format(Number(value || 0))
}

export function formatCompactCurrency(value, currency = 'USD') {
  return new Intl.NumberFormat(getLocale(), {
    style: 'currency',
    currency,
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(Number(value || 0))
}

export function formatNumber(value) {
  return new Intl.NumberFormat(getLocale()).format(Number(value || 0))
}

export function formatCompactDuration(minutes) {
  const numericMinutes = Math.max(0, Number(minutes) || 0)
  if (numericMinutes < 60) return `${Math.round(numericMinutes)}m`

  const hours = numericMinutes / 60
  return `${new Intl.NumberFormat(getLocale(), { maximumFractionDigits: hours >= 10 ? 0 : 1 }).format(hours)}h`
}

export function formatRatioLabel(value, cap, fallback = '0 / 0') {
  const numericValue = Number(value)
  const numericCap = Number(cap)
  if (!Number.isFinite(numericValue) || !Number.isFinite(numericCap) || numericCap <= 0) return fallback

  return `${formatNumber(numericValue)} / ${formatNumber(numericCap)}`
}

export function formatDeltaLabel(value, unit = '%') {
  const numericValue = Number(value)
  if (!Number.isFinite(numericValue) || numericValue === 0) return `0${unit}`

  const sign = numericValue > 0 ? '+' : '-'
  return `${sign}${new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 1 }).format(Math.abs(numericValue))}${unit}`
}

export function formatShortDate(value) {
  const d = coerceDate(value)
  if (!d) return ''
  return new Intl.DateTimeFormat(getLocale(), {
    month: 'short',
    day: 'numeric',
  }).format(d)
}

export function formatDateKicker(value) {
  const d = coerceDate(value)
  if (!d) return ''

  return new Intl.DateTimeFormat(getLocale(), {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(d)
}

export function formatLongDate(value) {
  const d = coerceDate(value)
  if (!d) return ''
  return new Intl.DateTimeFormat(getLocale(), {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(d)
}

export function formatTime(value) {
  const d = coerceDate(value)
  if (!d) return ''
  return new Intl.DateTimeFormat(getLocale(), {
    hour: 'numeric',
    minute: '2-digit',
  }).format(d)
}

export function formatDateTime(value) {
  const d = coerceDate(value)
  if (!d) return ''
  return new Intl.DateTimeFormat(getLocale(), {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(d)
}

export function formatMonthLabel(value) {
  const d = coerceDate(value)
  if (!d) return ''
  return new Intl.DateTimeFormat(getLocale(), {
    month: 'short',
  }).format(d)
}

export function formatMonthYear(value) {
  const d = coerceDate(value)
  if (!d) return ''
  return new Intl.DateTimeFormat(getLocale(), {
    month: 'long',
    year: 'numeric',
  }).format(d)
}

export function formatRelativeDate(value) {
  const d = coerceDate(value)
  if (!d) return ''

  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const target = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const diffDays = Math.round((today - target) / 86400000)

  if (diffDays === 0) return 'Today'
  if (diffDays === 1) return 'Yesterday'
  if (diffDays === -1) return 'Tomorrow'
  if (diffDays > 1 && diffDays <= 6) return `${diffDays} days ago`
  if (diffDays < -1 && diffDays >= -6) return `In ${Math.abs(diffDays)} days`

  return formatShortDate(value)
}

export function formatWeekLabel(value) {
  const d = coerceDate(value)
  if (!d) return ''
  const start = new Date(d)
  start.setDate(start.getDate() - start.getDay() + 1)
  const end = new Date(start)
  end.setDate(end.getDate() + 6)
  return `${formatShortDate(start)} – ${formatShortDate(end)}`
}
