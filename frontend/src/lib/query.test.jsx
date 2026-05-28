import { describe, expect, it, afterEach, vi } from 'vitest'
import { createQueryClient, resetOfflineCacheOwner, setOfflineCacheOwner } from './query'

async function flushOfflinePersistence() {
  await vi.advanceTimersByTimeAsync(600)
}

describe('offline query cache', () => {
  afterEach(() => {
    resetOfflineCacheOwner()
    window.localStorage.clear()
    vi.useRealTimers()
  })

  it('does not persist ordinary private query results to localStorage', async () => {
    vi.useFakeTimers()
    const client = createQueryClient()

    setOfflineCacheOwner('user-a', client)
    client.setQueryData(['notes'], [{ id: 'a-note' }])
    await flushOfflinePersistence()

    const nextClient = createQueryClient()
    setOfflineCacheOwner('user-a', nextClient)
    expect(nextClient.getQueryData(['notes'])).toBeUndefined()
    expect(window.localStorage.getItem('yenedesk:query-cache:v2:user-a')).toBeNull()
  })

  it('persists only queries explicitly marked as offline-safe', async () => {
    vi.useFakeTimers()
    const client = createQueryClient()

    setOfflineCacheOwner('user-a', client)
    await client.prefetchQuery({
      queryKey: ['public-runtime-flags'],
      queryFn: async () => ({ ok: true }),
      meta: { persistOffline: true },
    })
    await flushOfflinePersistence()

    const nextClient = createQueryClient()
    setOfflineCacheOwner('user-a', nextClient)
    expect(nextClient.getQueryData(['public-runtime-flags'])).toEqual({ ok: true })
  })

  it('clears persisted owner snapshots on account switch and logout', async () => {
    const client = createQueryClient()
    const snapshot = JSON.stringify({ timestamp: Date.now(), state: { queries: [], mutations: [] } })

    window.localStorage.setItem('yenedesk:query-cache:v2:user-a', snapshot)
    window.localStorage.setItem('yenedesk:query-cache:v2:user-b', snapshot)

    setOfflineCacheOwner('user-a', client)
    setOfflineCacheOwner('user-b', client)
    expect(window.localStorage.getItem('yenedesk:query-cache:v2:user-a')).toBeNull()
    expect(window.localStorage.getItem('yenedesk:query-cache:v2:user-b')).not.toBeNull()

    resetOfflineCacheOwner(client)
    expect(window.localStorage.getItem('yenedesk:query-cache:v2:user-b')).toBeNull()
  })

  it('removes legacy v1 private cache snapshots on startup', () => {
    window.localStorage.setItem('yenedesk:query-cache:v1:user-a', '{"timestamp":1,"state":{"queries":[]}}')

    createQueryClient()

    expect(window.localStorage.getItem('yenedesk:query-cache:v1:user-a')).toBeNull()
  })

  it('clears in-memory cached rows when auth is reset', () => {
    const client = createQueryClient()

    setOfflineCacheOwner('user-a', client)
    client.setQueryData(['tasks'], [{ id: 'task-1' }])
    resetOfflineCacheOwner(client)

    expect(client.getQueryData(['tasks'])).toBeUndefined()
  })
})
