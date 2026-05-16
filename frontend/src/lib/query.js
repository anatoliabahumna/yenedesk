import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement } from 'react'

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
  settingsWeatherLocation: ['settings', 'weather-location'],
  settingsCore: ['settings', 'core'],
  settingsBackups: ['settings', 'backups'],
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
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: 1,
        refetchOnWindowFocus: false,
        staleTime: 15_000,
      },
      mutations: {
        retry: 0,
      },
    },
  })
}

const queryClient = createQueryClient()

export function QueryProvider({ children }) {
  return createElement(QueryClientProvider, { client: queryClient }, children)
}
