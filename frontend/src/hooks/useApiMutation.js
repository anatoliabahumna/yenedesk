import { useCallback, useState } from 'react'
import { apiFetch } from '@/lib/api'

export function useApiMutation({ onSuccess } = {}) {
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState(null)

  const mutate = useCallback(async (url, { method = 'POST', body } = {}) => {
    try {
      setIsSubmitting(true)
      setError(null)

      const options = { method }
      if (body !== undefined) {
        options.body = JSON.stringify(body)
        options.headers = { 'Content-Type': 'application/json' }
      }

      const response = await apiFetch(url, options)

      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        const err = new Error(data.error || `Request failed: ${response.status}`)
        err.status = response.status
        throw err
      }

      const data = response.status === 204 ? null : await response.json()
      if (onSuccess) onSuccess(data)
      return data
    } catch (err) {
      setError(err)
      throw err
    } finally {
      setIsSubmitting(false)
    }
  }, [onSuccess])

  return { mutate, isSubmitting, error }
}
