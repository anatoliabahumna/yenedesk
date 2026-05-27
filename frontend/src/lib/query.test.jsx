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

  it('scopes persisted reads by authenticated user', async () => {
    vi.useFakeTimers()
    const client = createQueryClient()

    setOfflineCacheOwner('user-a', client)
    client.setQueryData(['notes'], [{ id: 'a-note' }])
    await flushOfflinePersistence()

    setOfflineCacheOwner('user-b', client)
    expect(client.getQueryData(['notes'])).toBeUndefined()
    client.setQueryData(['notes'], [{ id: 'b-note' }])
    await flushOfflinePersistence()

    const nextClient = createQueryClient()
    setOfflineCacheOwner('user-a', nextClient)
    expect(nextClient.getQueryData(['notes'])).toEqual([{ id: 'a-note' }])

    setOfflineCacheOwner('user-b', nextClient)
    expect(nextClient.getQueryData(['notes'])).toEqual([{ id: 'b-note' }])
  })

  it('clears in-memory cached rows when auth is reset', () => {
    const client = createQueryClient()

    setOfflineCacheOwner('user-a', client)
    client.setQueryData(['tasks'], [{ id: 'task-1' }])
    resetOfflineCacheOwner(client)

    expect(client.getQueryData(['tasks'])).toBeUndefined()
  })
})
