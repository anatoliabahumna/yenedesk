import { describe, expect, it } from 'vitest'
import { appRoutes, getRouteMeta } from './routes'

describe('appRoutes', () => {
  it('defines the core product shell destinations', () => {
    expect(appRoutes.map((route) => route.path)).toEqual([
      '/',
      '/inbox',
      '/tasks',
      '/notes',
      '/review',
      '/finance',
      '/logs',
      '/settings',
    ])

    expect(appRoutes.map((route) => route.title)).toEqual([
      'Today',
      'Inbox',
      'Tasks',
      'Notes',
      'Review',
      'Finance',
      'Logs',
      'Settings',
    ])

    expect(appRoutes.some((route) => route.path === '/pc')).toBe(false)
    expect(appRoutes.some((route) => ['/fitness', '/meals'].includes(route.path))).toBe(false)
  })
})

describe('getRouteMeta', () => {
  it('returns the matching shell entry when the path is known', () => {
    expect(getRouteMeta('/review')).toMatchObject({
      title: 'Review',
      path: '/review',
    })
  })

  it('falls back to Today metadata for unknown routes', () => {
    expect(getRouteMeta('/legacy')).toMatchObject({
      title: 'Today',
      path: '/legacy',
    })
  })
})
