import { LogOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/components/AuthProvider'
import { StatusChip, StatusRows } from './shared'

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
        <StatusRows
          rows={[
            {
              label: 'Session status',
              value: session?.expiresAt
                ? `Active until ${new Date(session.expiresAt).toLocaleString()}`
                : 'No expiry available',
            },
            {
              label: 'Signed in as',
              value: session?.email || 'Unknown account',
            },
            {
              label: 'Access model',
              value: 'Supabase email and password',
            },
          ]}
        />

        <Button type="button" variant="outline" onClick={logout} className="w-full sm:w-auto">
          <LogOut className="h-4 w-4" aria-hidden="true" />
          Sign Out Everywhere
        </Button>
      </div>
    </section>
  )
}

export default SecurityPanel
