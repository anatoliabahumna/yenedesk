import { useCallback, useEffect, useState } from 'react'
import { apiFetch } from '@/lib/api'

const defaultWeather = {
  location: 'Warsaw, PL',
  temp: '—',
  condition: 'Unavailable',
}

const defaultQuote = {
  text: 'Stay close to what matters, and let the noise wait.',
  author: 'Yene Desk',
  source: 'Fallback',
  sourceUrl: 'https://zenquotes.io/',
}

async function fetchJson(url, signal) {
  const response = await apiFetch(url, { signal })

  if (!response.ok) {
    throw new Error(`Request failed: ${response.status}`)
  }

  return response.json()
}

function getGoalPercent(vitalityData) {
  return Math.min(Math.round(((vitalityData.steps || 0) / 10000) * 100), 100)
}

export function useDashboardData() {
  const [state, setState] = useState({
    reminders: [],
    focusItems: [],
    vitality: { steps: 0, duration: 0, calories: 0, goalPercent: 0 },
    weather: defaultWeather,
    quote: defaultQuote,
    isLoading: true,
    error: null,
  })

  const refresh = useCallback(async (signal) => {
    try {
      setState((currentState) => ({ ...currentState, isLoading: true, error: null }))

      const [remindersResult, focusItemsResult, vitalityResult, contextResult] =
        await Promise.allSettled([
          fetchJson('/api/tasks?type=reminder&completed=false&limit=4', signal),
          fetchJson('/api/tasks?type=focus&completed=false&limit=4', signal),
          fetchJson('/api/fitness/today', signal),
          fetchJson('/api/dashboard/context', signal),
        ])

      setState((currentState) => {
        const hasCoreError =
          remindersResult.status === 'rejected' ||
          focusItemsResult.status === 'rejected' ||
          vitalityResult.status === 'rejected'

        const nextWeather =
          contextResult.status === 'fulfilled'
            ? contextResult.value.weather || currentState.weather || defaultWeather
            : currentState.weather || defaultWeather

        const nextQuote =
          contextResult.status === 'fulfilled'
            ? contextResult.value.quote || currentState.quote || defaultQuote
            : currentState.quote || defaultQuote

        return {
          reminders:
            remindersResult.status === 'fulfilled'
              ? remindersResult.value
              : currentState.reminders,
          focusItems:
            focusItemsResult.status === 'fulfilled'
              ? focusItemsResult.value
              : currentState.focusItems,
          vitality:
            vitalityResult.status === 'fulfilled'
              ? {
                  ...vitalityResult.value,
                  goalPercent: getGoalPercent(vitalityResult.value),
                }
              : currentState.vitality,
          weather: nextWeather,
          quote: nextQuote,
          isLoading: false,
          error: hasCoreError ? new Error('Some dashboard data could not be loaded.') : null,
        }
      })
    } catch (error) {
      if (error.name === 'AbortError') return

      setState((currentState) => ({
        ...currentState,
        isLoading: false,
        error,
      }))
    }
  }, [])

  useEffect(() => {
    const abortController = new AbortController()
    refresh(abortController.signal)

    return () => abortController.abort()
  }, [refresh])

  return {
    ...state,
    refresh,
  }
}
