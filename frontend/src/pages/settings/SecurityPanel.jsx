import { LockKeyhole, LogOut, Shield } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/components/AuthProvider'
import { StatusChip } from './shared'

export function SecurityPanel() {
  const { logout, session, status } = useAuth()

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-medium text-foreground">Session</h3>
          <p className="text-sm text-muted-foreground">Current browser access state for this private workspace.</p>
        </div>
        <StatusChip tone={status === 'authenticated' ? 'success' : 'warning'}>
          {status === 'authenticated' ? 'Authenticated' : 'Pending'}
        </StatusChip>
      </div>

      <div className="space-y-4">
        <div className="rounded-xl border border-border bg-background px-4 py-4">
          <div className="flex items-center gap-2 text-sm font-medium text-foreground">
            <Shield className="h-4 w-4 text-primary" aria-hidden="true" />
            Session status
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            {session?.expiresAt
              ? `This browser session is active until ${new Date(session.expiresAt).toLocaleString()}.`
              : 'No session expiry is currently available.'}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-background px-4 py-4">
          <div className="flex items-center gap-2 text-sm font-medium text-foreground">
            <LockKeyhole className="h-4 w-4 text-primary" aria-hidden="true" />
            Access model
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            Sign-in is protected by an admin session set in the server environment.
          </p>
        </div>

        <Button type="button" variant="outline" onClick={logout} className="w-full sm:w-auto">
          <LogOut className="h-4 w-4" aria-hidden="true" />
          Sign Out Everywhere
        </Button>
      </div>
    </section>
  )
}

export default SecurityPanel
