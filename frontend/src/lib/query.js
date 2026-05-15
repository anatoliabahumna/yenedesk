import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement } from 'react'

export const queryKeys = {
  dashboardSummary: ['dashboard', 'summary'],
  dashboardOpenLoops: ['dashboard', 'open-loops'],
  mealRecipes: ['meals', 'recipes'],
  mealPlans: ['meals', 'plans'],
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
