import { useEffect, useRef, useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/components/AuthProvider'
import { useTheme } from '@/components/use-theme'
import { BrandMark } from '@/components/brand/BrandMark'
import { turnstileSiteKey } from '@/lib/supabase'

function TurnstileChallenge({ onToken }) {
  const containerRef = useRef(null)

  useEffect(() => {
    if (!turnstileSiteKey || typeof window === 'undefined') return undefined

    let widgetId = null
    let cancelled = false

    function renderWidget() {
      if (cancelled || !containerRef.current || !window.turnstile) return
      widgetId = window.turnstile.render(containerRef.current, {
        sitekey: turnstileSiteKey,
        callback: onToken,
        'expired-callback': () => onToken(''),
        'error-callback': () => onToken(''),
      })
    }

    if (!window.turnstile) {
      const existingScript = document.querySelector('script[data-turnstile-script="true"]')
      const script = existingScript || document.createElement('script')
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
      script.async = true
      script.defer = true
      script.dataset.turnstileScript = 'true'
      script.addEventListener('load', renderWidget, { once: true })
      if (!existingScript) document.head.appendChild(script)
    } else {
      renderWidget()
    }

    return () => {
      cancelled = true
      if (widgetId && window.turnstile) {
        window.turnstile.remove(widgetId)
      }
    }
  }, [onToken])

  if (!turnstileSiteKey) return null

  return (
    <div className="space-y-2">
      <Label>Verification</Label>
      <div ref={containerRef} className="min-h-[65px]" />
    </div>
  )
}

export default function Login() {
  const {
    isAuthenticated,
    isPasswordRecovery,
    login,
    resetPassword,
    signUp,
    status,
    updatePassword,
  } = useAuth()
  const { resolvedTheme, toggleTheme } = useTheme()
  const location = useLocation()
  const [mode, setMode] = useState('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [captchaToken, setCaptchaToken] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const effectiveMode = isPasswordRecovery ? 'update-password' : mode
  const requiresCaptcha = effectiveMode !== 'update-password' && (Boolean(turnstileSiteKey) || import.meta.env.PROD)

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground" role="status" aria-live="polite">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
        Loading…
      </div>
    )
  }

  if (isAuthenticated && !isPasswordRecovery) {
    const nextPath = location.state?.from?.pathname || '/'
    return <Navigate to={nextPath} replace />
  }

  const title = {
    login: 'Sign in',
    signup: 'Create account',
    reset: 'Reset password',
    'update-password': 'Choose a new password',
  }[effectiveMode]

  const submitLabel = {
    login: 'Sign in',
    signup: 'Create account',
    reset: 'Send reset email',
    'update-password': 'Update password',
  }[effectiveMode]

  const requiresEmail = effectiveMode !== 'update-password'
  const requiresPassword = effectiveMode !== 'reset'
  const canSubmit =
    (!requiresEmail || email.trim()) &&
    (!requiresPassword || password.trim()) &&
    (!requiresCaptcha || captchaToken)

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
        className="absolute right-4 top-4 inline-flex min-h-9 items-center rounded-full border border-border bg-surface/80 px-3 py-1.5 text-xs font-medium text-foreground shadow-sm backdrop-blur transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        {resolvedTheme === 'dark' ? 'Light' : 'Dark'}
      </button>

      <div className="w-full max-w-md rounded-lg border border-border/70 bg-card/95 p-8 [box-shadow:var(--shadow-pop)] backdrop-blur">
        <div className="mb-8 space-y-4">
          <BrandMark size="xl" title="YeneDesk" />
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">YeneDesk</h1>
            <p className="mt-1 text-sm text-muted-foreground">{title}</p>
          </div>
        </div>

        <form
          className="space-y-5"
          onSubmit={async (event) => {
            event.preventDefault()
            setError('')
            setNotice('')

            try {
              setIsSubmitting(true)
              if (effectiveMode === 'login') {
                await login(email.trim(), password, { captchaToken })
              } else if (effectiveMode === 'signup') {
                await signUp(email.trim(), password, { captchaToken })
                setNotice('Check your email to confirm your account.')
              } else if (effectiveMode === 'reset') {
                await resetPassword(email.trim(), { captchaToken })
                setNotice('Check your email for the reset link.')
              } else {
                await updatePassword(password)
                setNotice('Password updated.')
              }
            } catch (loginError) {
              setError(loginError.message || 'Authentication failed')
            } finally {
              setCaptchaToken('')
              setIsSubmitting(false)
            }
          }}
        >
          {requiresEmail ? (
            <div className="space-y-2">
              <Label htmlFor="auth-email">Email</Label>
              <Input
                id="auth-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                aria-invalid={error ? 'true' : undefined}
                aria-describedby={error ? 'login-error' : undefined}
                aria-errormessage={error ? 'login-error' : undefined}
              />
            </div>
          ) : null}

          {requiresPassword ? (
            <div className="space-y-2">
              <Label htmlFor="auth-password">Password</Label>
              <Input
                id="auth-password"
                type="password"
                autoComplete={effectiveMode === 'update-password' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={effectiveMode === 'update-password' ? 'New password' : 'Password'}
                aria-invalid={error ? 'true' : undefined}
                aria-describedby={error ? 'login-error' : undefined}
                aria-errormessage={error ? 'login-error' : undefined}
              />
            </div>
          ) : null}

          {effectiveMode !== 'update-password' ? <TurnstileChallenge onToken={setCaptchaToken} /> : null}

          {requiresCaptcha && !turnstileSiteKey ? (
            <div role="alert" className="rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
              Verification is unavailable.
            </div>
          ) : null}

          {error ? (
            <div id="login-error" role="alert" className="rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
              {error}
            </div>
          ) : null}

          {notice ? (
            <div role="status" className="rounded-xl border border-primary/20 bg-primary/5 px-4 py-3 text-sm text-primary">
              {notice}
            </div>
          ) : null}

          <Button type="submit" className="w-full" disabled={isSubmitting || !canSubmit}>
            {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
            {submitLabel}
          </Button>
        </form>

        {effectiveMode !== 'update-password' ? (
          <div className="mt-6 flex flex-wrap justify-center gap-2 text-sm">
            <button
              type="button"
              className="font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              onClick={() => {
                setMode(mode === 'login' ? 'signup' : 'login')
                setError('')
                setNotice('')
              }}
            >
              {mode === 'login' ? 'Create an account' : 'Sign in instead'}
            </button>
            <span className="text-muted-foreground" aria-hidden="true">·</span>
            <button
              type="button"
              className="font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              onClick={() => {
                setMode(mode === 'reset' ? 'login' : 'reset')
                setError('')
                setNotice('')
              }}
            >
              {mode === 'reset' ? 'Back to sign in' : 'Forgot password?'}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  )
}
