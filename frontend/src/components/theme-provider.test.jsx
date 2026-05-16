import { describe, expect, it } from 'vitest'
import { applyDensity } from './theme-provider'

describe('applyDensity', () => {
  it('sets the body density contract', () => {
    applyDensity('compact')
    expect(document.body.dataset.density).toBe('compact')

    applyDensity('comfortable')
    expect(document.body.dataset.density).toBe('comfortable')
  })

  it('falls back to cozy for unknown values', () => {
    applyDensity('wide')

    expect(document.body.dataset.density).toBe('cozy')
  })
})

