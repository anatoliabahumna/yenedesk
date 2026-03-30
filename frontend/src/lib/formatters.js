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

export function formatNumber(value) {
  return new Intl.NumberFormat(getLocale()).format(Number(value || 0))
}

export function formatShortDate(value) {
  const d = coerceDate(value)
  if (!d) return ''
  return new Intl.DateTimeFormat(getLocale(), {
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
