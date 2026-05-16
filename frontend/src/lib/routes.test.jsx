import { describe, expect, it } from 'vitest'
import { appRoutes, getRouteMeta } from './routes'

describe('appRoutes', () => {
  it('defines the core product shell destinations', () => {
    expect(appRoutes.map((route) => route.path)).toEqual([
      '/',
      '/tasks',
      '/inbox',
      '/notes',
      '/finance',
      '/fitness',
      '/meals',
      '/review',
      '/settings',
    ])

    expect(appRoutes.map((route) => route.title)).toEqual([
      'Today',
      'Tasks',
      'Inbox',
      'Notes',
      'Finance',
      'Fitness',
      'Meals',
      'Review',
      'Settings',
    ])

    expect(appRoutes.some((route) => route.path === '/pc')).toBe(false)
    expect(appRoutes.some((route) => route.path === '/logs')).toBe(false)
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
