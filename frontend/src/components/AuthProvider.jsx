/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { apiFetch, createApiError, onUnauthorized } from '@/lib/api'
import { resetOfflineCacheOwner, setOfflineCacheOwner } from '@/lib/query'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'

const AuthContext = createContext(null)

async function readSession() {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.')
  }

  const { data, error } = await supabase.auth.getSession()
  if (error) throw error
  const activeSession = data.session
  if (!activeSession) {
    return {
      authenticated: false,
      expiresAt: null,
      userId: null,
      email: null,
    }
  }

  const response = await apiFetch('/api/auth/me', { method: 'GET' })
  if (response.status === 401) {
    return {
      authenticated: false,
      expiresAt: null,
      userId: null,
      email: null,
    }
  }
  if (!response.ok) {
    throw await createApiError(response, 'Profile check failed')
  }
  const contentType = response.headers.get('content-type') || ''
  const profile = contentType.includes('application/json') ? await response.json() : null

  return {
    authenticated: true,
    expiresAt: activeSession.expires_at
      ? new Date(activeSession.expires_at * 1000).toISOString()
      : null,
    userId: profile?.id || activeSession.user?.id || null,
    email: profile?.email || activeSession.user?.email || null,
  }
}

export function AuthProvider({ children }) {
  const [status, setStatus] = useState('loading')
  const [session, setSession] = useState({ authenticated: false, expiresAt: null, userId: null, email: null })
  const [error, setError] = useState(null)
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false)

  const refreshSession = useCallback(async () => {
    const nextSession = await readSession()
    if (nextSession.authenticated && nextSession.userId) {
      setOfflineCacheOwner(nextSession.userId)
    } else {
      resetOfflineCacheOwner()
    }
    setSession(nextSession)
    setError(null)
    setStatus(nextSession.authenticated ? 'authenticated' : 'unauthenticated')
    return nextSession
  }, [])

  useEffect(() => {
    refreshSession().catch((sessionError) => {
      resetOfflineCacheOwner()
      setSession({ authenticated: false, expiresAt: null })
      setError(sessionError)
      setStatus('error')
    })
  }, [refreshSession])

  useEffect(() => {
    return onUnauthorized(() => {
      supabase?.auth.signOut({ scope: 'global' }).catch(() => {})
      resetOfflineCacheOwner()
      setSession({ authenticated: false, expiresAt: null, userId: null, email: null })
      setError(null)
      setStatus('unauthenticated')
    })
  }, [])

  useEffect(() => {
    if (!supabase) return undefined
    const { data } = supabase.auth.onAuthStateChange((event, authSession) => {
      if (event === 'PASSWORD_RECOVERY') {
        if (authSession?.user?.id) {
          setOfflineCacheOwner(authSession.user.id)
        }
        setIsPasswordRecovery(true)
        setStatus('authenticated')
        return
      }

      if (event === 'SIGNED_OUT') {
        resetOfflineCacheOwner()
        setSession({ authenticated: false, expiresAt: null, userId: null, email: null })
        setIsPasswordRecovery(false)
        setError(null)
        setStatus('unauthenticated')
      }
    })

    return () => {
      data.subscription.unsubscribe()
    }
  }, [])

  const login = useCallback(async (email, password, { captchaToken } = {}) => {
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password,
      options: captchaToken ? { captchaToken } : undefined,
    })
    if (signInError) throw signInError
    return refreshSession()
  }, [refreshSession])

  const signUp = useCallback(async (email, password, { captchaToken } = {}) => {
    const { data, error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/login`,
        ...(captchaToken ? { captchaToken } : {}),
      },
    })
    if (signUpError) throw signUpError

    if (data.session) {
      await refreshSession()
    }

    return data
  }, [refreshSession])

  const resetPassword = useCallback(async (email, { captchaToken } = {}) => {
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/login`,
      ...(captchaToken ? { captchaToken } : {}),
    })
    if (resetError) throw resetError
  }, [])

  const updatePassword = useCallback(async (password) => {
    const { error: updateError } = await supabase.auth.updateUser({ password })
    if (updateError) throw updateError
    setIsPasswordRecovery(false)
    return refreshSession()
  }, [refreshSession])

  const logout = useCallback(async () => {
    const { error: signOutError } = await supabase.auth.signOut({ scope: 'global' })
    if (signOutError) throw signOutError

    resetOfflineCacheOwner()
    setSession({ authenticated: false, expiresAt: null, userId: null, email: null })
    setError(null)
    setIsPasswordRecovery(false)
    setStatus('unauthenticated')
  }, [])

  const value = useMemo(
    () => ({
      session,
      status,
      error,
      isAuthenticated: status === 'authenticated',
      isPasswordRecovery,
      login,
      signUp,
      resetPassword,
      updatePassword,
      logout,
      refreshSession,
    }),
    [error, isPasswordRecovery, login, logout, refreshSession, resetPassword, session, signUp, status, updatePassword],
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
