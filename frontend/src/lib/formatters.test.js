import { beforeEach, describe, expect, it } from 'vitest'
import {
  formatCompactCurrency,
  formatCompactDuration,
  formatCurrency,
  formatDateTime,
  formatDateKicker,
  formatDeltaLabel,
  formatLongDate,
  formatMonthLabel,
  formatNumber,
  formatRatioLabel,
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
    expect(formatCompactCurrency(1234.5)).toBe('$1.2K')
    expect(formatNumber(1234567)).toBe('1,234,567')
  })

  it('formats dates and times consistently', () => {
    expect(formatShortDate('2026-03-30')).toBe('Mar 30')
    expect(formatDateKicker('2026-03-30')).toBe('Mon, Mar 30')
    expect(formatLongDate('2026-03-30')).toContain('March')
    expect(formatMonthLabel('2026-03-30')).toBe('Mar')
    expect(formatTime('2026-03-30T14:45:00')).toBe('2:45 PM')
    expect(formatDateTime('2026-03-30T14:45:00')).toBe('Mar 30, 2:45 PM')
  })

  it('formats compact workshop metric labels', () => {
    expect(formatCompactDuration(35)).toBe('35m')
    expect(formatCompactDuration(95)).toBe('1.6h')
    expect(formatRatioLabel(4, 7)).toBe('4 / 7')
    expect(formatRatioLabel(null, null)).toBe('0 / 0')
    expect(formatDeltaLabel(12.345)).toBe('+12.3%')
    expect(formatDeltaLabel(-4, ' pts')).toBe('-4 pts')
  })
})
