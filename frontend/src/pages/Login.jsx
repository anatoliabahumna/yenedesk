import { useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/components/AuthProvider'
import { useTheme } from '@/components/use-theme'
import { BrandMark } from '@/components/brand/BrandMark'

export default function Login() {
  const { isAuthenticated, login, status } = useAuth()
  const { resolvedTheme, toggleTheme } = useTheme()
  const location = useLocation()
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground" role="status" aria-live="polite">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
        Loading…
      </div>
    )
  }

  if (isAuthenticated) {
    const nextPath = location.state?.from?.pathname || '/'
    return <Navigate to={nextPath} replace />
  }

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
          </div>
        </div>

        <form
          className="space-y-5"
          onSubmit={async (event) => {
            event.preventDefault()
            setError('')

            try {
              setIsSubmitting(true)
              await login(password)
            } catch (loginError) {
              setError(loginError.message || 'Login failed')
            } finally {
              setIsSubmitting(false)
            }
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="admin-password">Password</Label>
            <Input
              id="admin-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Enter password"
              aria-invalid={error ? 'true' : undefined}
              aria-describedby={error ? 'login-error' : undefined}
              aria-errormessage={error ? 'login-error' : undefined}
            />
          </div>

          {error ? (
            <div id="login-error" role="alert" className="rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
              {error}
            </div>
          ) : null}

          <Button type="submit" className="w-full" disabled={isSubmitting || !password.trim()}>
            {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
            Sign in
          </Button>
        </form>
      </div>
    </div>
  )
}
