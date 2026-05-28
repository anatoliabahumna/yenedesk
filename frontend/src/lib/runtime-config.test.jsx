import { afterEach, describe, expect, it } from 'vitest'
import { publicFeatureEnabled } from './runtime-config'

describe('runtime config feature flags', () => {
  afterEach(() => {
    delete window.__YENEDESK_CONFIG__
  })

  it('defaults cloud feature controls to enabled for local static development', () => {
    delete window.__YENEDESK_CONFIG__

    expect(publicFeatureEnabled('recurrence')).toBe(true)
    expect(publicFeatureEnabled('weather')).toBe(true)
  })

  it('uses explicit runtime feature flags from /env.js', () => {
    window.__YENEDESK_CONFIG__ = {
      features: {
        recurrence: false,
        weather: '0',
      },
    }

    expect(publicFeatureEnabled('recurrence')).toBe(false)
    expect(publicFeatureEnabled('weather')).toBe(false)
  })
})
