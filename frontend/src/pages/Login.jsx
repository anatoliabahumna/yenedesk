import { useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { Loader2, LockKeyhole } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/components/AuthProvider'
import { useTheme } from '@/components/use-theme'

export default function Login() {
  const { isAuthenticated, login, status } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const location = useLocation()
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
        Checking session…
      </div>
    )
  }

  if (isAuthenticated) {
    const nextPath = location.state?.from?.pathname || '/'
    return <Navigate to={nextPath} replace />
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_top,_rgba(218,165,32,0.18),_transparent_32%),linear-gradient(180deg,_rgba(248,244,236,1)_0%,_rgba(244,238,227,1)_55%,_rgba(238,231,220,1)_100%)] px-4 py-10 dark:bg-[radial-gradient(circle_at_top,_rgba(240,189,85,0.12),_transparent_28%),linear-gradient(180deg,_rgba(23,28,39,1)_0%,_rgba(17,22,31,1)_100%)]">
      <button
        type="button"
        onClick={toggleTheme}
        className="absolute right-4 top-4 rounded-full border border-border bg-background/80 px-3 py-1.5 text-xs font-medium text-foreground shadow-sm backdrop-blur"
      >
        {theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
      </button>

      <div className="w-full max-w-md rounded-[28px] border border-border/70 bg-background/90 p-8 shadow-[0_24px_80px_rgba(15,23,42,0.12)] backdrop-blur">
        <div className="mb-8 space-y-3">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <LockKeyhole className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">Admin Sign In</h1>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              This workspace now requires a server-issued admin session. Enter the configured admin password to continue.
            </p>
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
            <Label htmlFor="admin-password">Admin Password</Label>
            <Input
              id="admin-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Enter your admin password"
            />
          </div>

          {error ? (
            <div className="rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
              {error}
            </div>
          ) : null}

          <Button type="submit" className="w-full" disabled={isSubmitting || !password.trim()}>
            {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
            Sign In
          </Button>
        </form>
      </div>
    </div>
  )
}
