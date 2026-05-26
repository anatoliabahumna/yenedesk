import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Database, Download, KeyRound, Loader2, RefreshCcw } from 'lucide-react'
import { SectionCard } from '@/components/app/SectionCard'
import { Button } from '@/components/ui/button'
import { useToast } from '@/components/ui/use-toast'
import { apiJsonRequest } from '@/lib/api'
import { queryKeys } from '@/lib/query'
import { ConfigField, StatusChip } from './shared'

export function BackupPanel() {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [backupPassphrase, setBackupPassphrase] = useState('')

  const backupsQuery = useQuery({
    queryKey: queryKeys.settingsBackups,
    queryFn: ({ signal }) => apiJsonRequest('/api/backup/list', { signal }, 'Failed to load backups'),
  })

  const createBackupMutation = useMutation({
    mutationFn: (passphrase) => apiJsonRequest('/api/backup/snapshot', {
      method: 'POST',
      body: { passphrase },
    }, 'Failed to create backup'),
    onSuccess: async () => {
      setBackupPassphrase('')
      await queryClient.invalidateQueries({ queryKey: queryKeys.settingsBackups })
      toast.success('Backup created')
    },
    onError: (error) => {
      toast.error('Backup failed', error.message)
    },
  })

  useEffect(() => {
    if (backupsQuery.error) toast.error('Backups failed', backupsQuery.error.message)
  }, [backupsQuery.error, toast])

  const createBackup = () => {
    if (!backupPassphrase.trim()) {
      toast.error('Passphrase required', 'Enter a passphrase before creating a backup.')
      return
    }

    createBackupMutation.mutate(backupPassphrase)
  }

  const backups = Array.isArray(backupsQuery.data) ? backupsQuery.data : []
  const reloadBackups = backupsQuery.refetch

  return (
    <div className="grid gap-6 xl:grid-cols-[0.9fr_1.1fr]">
      <SectionCard
        title="Create backup"
        description="Encrypted snapshots include the local workspace tables and can be restored later."
        action={<StatusChip tone="success">AES-256-GCM</StatusChip>}
      >
        <div className="space-y-4">
          <ConfigField
            id="backup-passphrase"
            label="Backup passphrase"
            value={backupPassphrase}
            onChange={(event) => setBackupPassphrase(event.target.value)}
            placeholder="Enter a strong passphrase"
            type="password"
            hint="The key is derived for this snapshot and is not stored."
          />
          <Button onClick={createBackup} disabled={createBackupMutation.isPending || !backupPassphrase.trim()}>
            {createBackupMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Database className="h-4 w-4" aria-hidden="true" />}
            Create snapshot
          </Button>
        </div>
      </SectionCard>

      <SectionCard
        title="Available backups"
        description="Download a snapshot for offline storage or restore through the backup API."
        action={
          <Button variant="outline" size="sm" onClick={() => reloadBackups()} disabled={backupsQuery.isLoading}>
            {backupsQuery.isLoading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCcw className="h-4 w-4" aria-hidden="true" />}
            Refresh
          </Button>
        }
      >
        {backupsQuery.isLoading ? (
          <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground" role="status" aria-live="polite">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Loading backups…
          </div>
        ) : backups.length ? (
          <div className="divide-y divide-border/70 border-y border-border/70">
            {backups.map((backup) => (
              <div key={backup.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-medium text-foreground">{backup.file_name || backup.id}</p>
                  <p className="text-sm text-muted-foreground">
                    {backup.created_at ? new Date(backup.created_at).toLocaleString() : 'Created'} · {Number(backup.size_bytes || 0).toLocaleString()} bytes
                  </p>
                </div>
                <a
                  href={`/api/backup/${backup.id}/download`}
                  aria-label={`Download ${backup.file_name || backup.id}`}
                  className="inline-flex h-9 items-center justify-center gap-2 rounded-md border border-input bg-background px-3 text-sm font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  Download
                </a>
              </div>
            ))}
          </div>
        ) : (
          <div className="border-y border-border/70 py-6 text-sm text-muted-foreground">
            <KeyRound className="mb-3 h-5 w-5 text-primary" aria-hidden="true" />
            Create an encrypted snapshot to make it available here.
          </div>
        )}
      </SectionCard>
    </div>
  )
}

export default BackupPanel
