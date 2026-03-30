import { useCallback, useEffect, useState } from 'react'
import { apiFetch } from '@/lib/api'

export function useApiQuery(url) {
  const [data, setData] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState(null)

  const fetchData = useCallback(async (signal) => {
    try {
      setIsLoading(true)
      setError(null)

      if (Array.isArray(url)) {
        const responses = await Promise.all(url.map((u) => apiFetch(u, { signal })))
        for (const response of responses) {
          if (!response.ok) throw new Error(`Request failed: ${response.status}`)
        }
        const results = await Promise.all(responses.map((r) => r.json()))
        setData(results)
      } else {
        const response = await apiFetch(url, { signal })
        if (!response.ok) throw new Error(`Request failed: ${response.status}`)
        const result = await response.json()
        setData(result)
      }
    } catch (err) {
      if (err.name !== 'AbortError') setError(err)
    } finally {
      setIsLoading(false)
    }
  }, [url])

  useEffect(() => {
    const abortController = new AbortController()
    fetchData(abortController.signal)
    return () => abortController.abort()
  }, [fetchData])

  const refetch = useCallback(() => fetchData(), [fetchData])

  return { data, isLoading, error, refetch }
}
