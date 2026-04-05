import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  formatCurrency,
  formatDateTime,
  formatLongDate,
  formatMonthLabel,
  formatNumber,
  formatShortDate,
  formatTime,
} from './formatters'

beforeEach(() => {
  Object.defineProperty(globalThis, 'navigator', {
    value: {
      language: 'en-US',
      languages: ['en-US'],
    },
    configurable: true,
  })
})

describe('formatters', () => {
  it('formats currency and numbers', () => {
    expect(formatCurrency(1234.5)).toBe('$1,234.50')
    expect(formatNumber(1234567)).toBe('1,234,567')
  })

  it('formats dates and times consistently', () => {
    expect(formatShortDate('2026-03-30')).toBe('Mar 30')
    expect(formatLongDate('2026-03-30')).toContain('March')
    expect(formatMonthLabel('2026-03-30')).toBe('Mar')
    expect(formatTime('2026-03-30T14:45:00')).toBe('2:45 PM')
    expect(formatDateTime('2026-03-30T14:45:00')).toBe('Mar 30, 2:45 PM')
  })
})
