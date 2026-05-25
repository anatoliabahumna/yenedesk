/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { apiFetch, createApiError, jsonRequest, onUnauthorized } from '@/lib/api'

const AuthContext = createContext(null)

async function readSession() {
  const response = await apiFetch('/api/auth/session', { method: 'GET' })
  if (response.status === 401) {
    return {
      authenticated: false,
      expiresAt: null,
    }
  }
  if (!response.ok) {
    throw await createApiError(response, 'Session check failed')
  }
  const contentType = response.headers.get('content-type') || ''
  const data = contentType.includes('application/json') ? await response.json() : null

  return {
    authenticated: Boolean(data?.authenticated),
    expiresAt: data?.expiresAt || null,
  }
}

export function AuthProvider({ children }) {
  const [status, setStatus] = useState('loading')
  const [session, setSession] = useState({ authenticated: false, expiresAt: null })
  const [error, setError] = useState(null)

  const refreshSession = useCallback(async () => {
    const nextSession = await readSession()
    setSession(nextSession)
    setError(null)
    setStatus(nextSession.authenticated ? 'authenticated' : 'unauthenticated')
    return nextSession
  }, [])

  useEffect(() => {
    refreshSession().catch((sessionError) => {
      setSession({ authenticated: false, expiresAt: null })
      setError(sessionError)
      setStatus('error')
    })
  }, [refreshSession])

  useEffect(() => {
    return onUnauthorized(() => {
      setSession({ authenticated: false, expiresAt: null })
      setError(null)
      setStatus('unauthenticated')
    })
  }, [])

  const login = useCallback(async (password) => {
    const response = await apiFetch(
      '/api/auth/login',
      jsonRequest('POST', { password }),
    )

    if (!response.ok) {
      throw await createApiError(response, 'Login failed')
    }

    const data = await response.json()
    const nextSession = {
      authenticated: Boolean(data?.authenticated),
      expiresAt: data?.expiresAt || null,
    }

    setSession(nextSession)
    setError(null)
    setStatus(nextSession.authenticated ? 'authenticated' : 'unauthenticated')
    return nextSession
  }, [])

  const logout = useCallback(async () => {
    const response = await apiFetch('/api/auth/logout', { method: 'POST' })
    if (!response.ok && response.status !== 204) {
      throw await createApiError(response, 'Logout failed')
    }

    setSession({ authenticated: false, expiresAt: null })
    setError(null)
    setStatus('unauthenticated')
  }, [])

  const value = useMemo(
    () => ({
      session,
      status,
      error,
      isAuthenticated: status === 'authenticated',
      login,
      logout,
      refreshSession,
    }),
    [error, login, logout, refreshSession, session, status],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }

  return context
}
