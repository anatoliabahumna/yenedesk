import { QueryClient, QueryClientProvider, dehydrate, hydrate } from '@tanstack/react-query'
import { createElement } from 'react'

const OFFLINE_CACHE_PREFIX = 'yenedesk:query-cache:v2'
const LEGACY_OFFLINE_CACHE_PREFIXES = ['yenedesk:query-cache:v1']
const OFFLINE_CACHE_MAX_AGE_MS = 60 * 60 * 1000
let offlineCacheOwnerId = null
let offlineCacheClient = null

export const queryKeys = {
  dashboardSummary: ['dashboard', 'summary'],
  dashboardOpenLoops: ['dashboard', 'open-loops'],
  mealRecipes: ['meals', 'recipes'],
  mealPlans: ['meals', 'plans'],
  notesRoot: ['notes'],
  notes: ({ tag = '' } = {}) => ['notes', { tag: tag.trim() }],
  notesSearch: ({ q = '', limit = 50 } = {}) => ['notes', 'search', { q: q.trim(), limit }],
  noteTags: ['notes', 'tags'],
  financeSummary: ({ month = '' } = {}) => ['finance', 'summary', { month }],
  financeRecurring: ['finance', 'recurring'],
  fitnessWorkouts: ['fitness', 'workouts'],
  settingsIntegrationsStatus: ['settings', 'integrations', 'status'],
  settingsTelegramWebhook: ['settings', 'integrations', 'telegram-webhook'],
  settingsTelegramBindings: ['settings', 'integrations', 'telegram-bindings'],
  settingsWeatherLocation: ['settings', 'weather-location'],
  settingsCore: ['settings', 'core'],
  tasksRoot: ['tasks'],
  tasks: ({ view = 'today', search = '' } = {}) => [
    'tasks',
    {
      view,
      q: view === 'all' ? search.trim() : '',
    },
  ],
}

export function createQueryClient() {
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        retry: 1,
        refetchOnWindowFocus: false,
        staleTime: 15_000,
        gcTime: 7 * 24 * 60 * 60 * 1000,
      },
      mutations: {
        retry: 0,
      },
    },
  })
  removeLegacyUnscopedOfflineCache()
  persistOfflineCache(client)
  return client
}

const queryClient = createQueryClient()

export function QueryProvider({ children }) {
  return createElement(QueryClientProvider, { client: queryClient }, children)
}

function storageAvailable() {
  return typeof window !== 'undefined' && window.localStorage
}

function offlineCacheKey(ownerId = offlineCacheOwnerId) {
  return ownerId ? `${OFFLINE_CACHE_PREFIX}:${ownerId}` : null
}

function removeLegacyUnscopedOfflineCache() {
  if (!storageAvailable()) return
  for (const prefix of LEGACY_OFFLINE_CACHE_PREFIXES) {
    for (const key of offlineCacheKeys(prefix)) {
      window.localStorage.removeItem(key)
    }
  }
}

export function setOfflineCacheOwner(ownerId, client = queryClient) {
  const nextOwnerId = ownerId ? String(ownerId) : null
  if (offlineCacheOwnerId === nextOwnerId && offlineCacheClient === client) return
  if (offlineCacheOwnerId !== nextOwnerId) {
    removeOfflineCache(offlineCacheOwnerId)
  }
  offlineCacheOwnerId = nextOwnerId
  offlineCacheClient = client
  client.clear()
  hydrateOfflineCache(client)
}

export function resetOfflineCacheOwner(client = queryClient) {
  removeOfflineCache(offlineCacheOwnerId)
  offlineCacheOwnerId = null
  offlineCacheClient = null
  client.clear()
}

export function clearOfflineCache(ownerId = offlineCacheOwnerId) {
  removeOfflineCache(ownerId)
}

function offlineCacheKeys(prefix = OFFLINE_CACHE_PREFIX) {
  if (!storageAvailable()) return []
  const keys = []
  for (let index = 0; index < window.localStorage.length; index += 1) {
    const key = window.localStorage.key(index)
    if (key === prefix || key?.startsWith(`${prefix}:`)) {
      keys.push(key)
    }
  }
  return keys
}

function removeOfflineCache(ownerId) {
  if (!storageAvailable()) return
  const key = offlineCacheKey(ownerId)
  if (key) {
    window.localStorage.removeItem(key)
  }
}

function hydrateOfflineCache(client) {
  if (!storageAvailable()) return
  const key = offlineCacheKey()
  if (!key) return
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return
    const snapshot = JSON.parse(raw)
    if (!snapshot?.timestamp || Date.now() - snapshot.timestamp > OFFLINE_CACHE_MAX_AGE_MS) {
      window.localStorage.removeItem(key)
      return
    }
    hydrate(client, snapshot.state)
  } catch (error) {
    console.warn('Failed to hydrate offline cache', error)
    window.localStorage.removeItem(key)
  }
}

function persistOfflineCache(client) {
  if (!storageAvailable()) return
  let timer = null
  const write = () => {
    timer = null
    const key = offlineCacheKey()
    if (!key) return
    try {
      const state = dehydrate(client, {
        shouldDehydrateQuery: (query) => query.state.status === 'success' && query.meta?.persistOffline === true,
      })
      if (state.queries.length === 0 && state.mutations.length === 0) {
        window.localStorage.removeItem(key)
        return
      }
      window.localStorage.setItem(key, JSON.stringify({
        timestamp: Date.now(),
        state,
      }))
    } catch (error) {
      console.warn('Failed to persist offline cache', error)
    }
  }
  client.getQueryCache().subscribe(() => {
    if (timer !== null) window.clearTimeout(timer)
    timer = window.setTimeout(write, 500)
  })
}
