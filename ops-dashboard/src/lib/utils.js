import { clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs) {
  return twMerge(clsx(inputs))
}

export function formatDateTime(value) {
  if (!value) return 'Not recorded'
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return 'Unknown'
  const units = ['B', 'KB', 'MB', 'GB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`
}

export function statusTone(status) {
  if (['ok', 'passed', 'running', 'ready', 'healthy', 'queued'].includes(status)) return 'success'
  if (['warning', 'timed_out', 'stopped', 'missing', 'missing_setup', 'not_connected', 'needs_attention'].includes(status)) return 'warning'
  if (['critical', 'error', 'failed', 'offline'].includes(status)) return 'destructive'
  return 'secondary'
}
