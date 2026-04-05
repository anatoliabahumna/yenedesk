import { describe, expect, it, vi } from 'vitest'
import { getLocalDateString } from './dates'

describe('getLocalDateString', () => {
  it('formats dates as YYYY-MM-DD', () => {
    expect(getLocalDateString(new Date('2026-03-30T09:15:00'))).toBe('2026-03-30')
  })

  it('pads single-digit months and days', () => {
    expect(getLocalDateString(new Date('2026-01-05T12:00:00'))).toBe('2026-01-05')
  })

  it('uses the current date when no argument is provided', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-04-02T08:00:00'))
    expect(getLocalDateString()).toBe('2026-04-02')
    vi.useRealTimers()
  })
})
