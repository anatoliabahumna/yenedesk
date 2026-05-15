import { LockKeyhole, Shield } from 'lucide-react'
import { SectionCard } from '@/components/app/SectionCard'
import { useAuth } from '@/components/AuthProvider'
import { StatusChip } from './shared'

export function SecurityPanel() {
  const { session, status } = useAuth()

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <SectionCard
        title="Browser Session"
        description="Current browser access state for this private workspace."
        action={
          <StatusChip tone={status === 'authenticated' ? 'success' : 'warning'}>
            {status === 'authenticated' ? 'Authenticated' : 'Pending'}
          </StatusChip>
        }
      >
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
              Browser access is protected by a server-issued admin session. Keep `ADMIN_PASSWORD` and `SESSION_SECRET` managed in the backend environment.
            </p>
          </div>
        </div>
      </SectionCard>

      <SectionCard
        title="Operational Guardrails"
        description="What should stay server-managed instead of becoming user-facing configuration."
      >
        <div className="space-y-4 text-sm text-muted-foreground">
          <div className="rounded-xl border border-border bg-background px-4 py-4">
            API keys, bot tokens, and webhook secrets should remain environment-only values. The UI should expose readiness and status, not raw secrets.
          </div>
          <div className="rounded-xl border border-border bg-background px-4 py-4">
            Keep this app single-user and private. The current session model matches that scope and should not be generalized into multi-user auth without a product-level change.
          </div>
        </div>
      </SectionCard>
    </div>
  )
}

export default SecurityPanel
