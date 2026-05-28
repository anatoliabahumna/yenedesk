import { useState } from 'react'
import { Download, Loader2, Trash2 } from 'lucide-react'
import { SectionCard } from '@/components/app/SectionCard'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useToast } from '@/components/ui/use-toast'
import { apiJsonRequest, apiRequest } from '@/lib/api'
import { StatusRows } from './shared'

export function OperationsPanel({ onAccountDeleted = () => {} }) {
  const { toast } = useToast()
  const [isExporting, setIsExporting] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState('')

  const exportData = async () => {
    setIsExporting(true)
    try {
      const { data } = await apiRequest('/api/export', {}, 'Failed to export account data')
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `yenedesk-export-${new Date().toISOString().slice(0, 10)}.json`
      link.click()
      URL.revokeObjectURL(url)
      toast.success('Export prepared')
    } catch (error) {
      toast.error('Export failed', error.message)
    } finally {
      setIsExporting(false)
    }
  }

  const deleteAccountData = async () => {
    if (deleteConfirm !== 'DELETE') return
    setIsDeleting(true)
    try {
      await apiJsonRequest('/api/account', {
        method: 'DELETE',
        body: { confirm: 'DELETE' },
      }, 'Failed to delete account data')
      toast.success('Account data deleted')
      onAccountDeleted()
    } catch (error) {
      toast.error('Deletion failed', error.message)
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <SectionCard
      title="Operations"
      description="Cloud backup, export, and account data deletion status."
    >
      <div className="space-y-6">
        <StatusRows
          rows={[
            { label: 'Database backups', value: 'Managed by the public-cloud runbook' },
            { label: 'User export', value: 'Authenticated JSON export' },
            { label: 'Account deletion', value: 'Authenticated app-data deletion' },
          ]}
        />

        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={exportData} disabled={isExporting}>
            {isExporting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />}
            Export data
          </Button>
        </div>

        <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3">
          <h3 className="text-sm font-semibold text-foreground">Delete account data</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Deletes YeneDesk app data for this account. Supabase Auth user removal is completed by the operator runbook.
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(10rem,18rem)_auto]">
            <Input
              value={deleteConfirm}
              onChange={(event) => setDeleteConfirm(event.target.value)}
              placeholder="Type DELETE"
              aria-label="Delete account confirmation"
            />
            <Button type="button" variant="destructive" onClick={deleteAccountData} disabled={isDeleting || deleteConfirm !== 'DELETE'}>
              {isDeleting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Trash2 className="h-4 w-4" aria-hidden="true" />}
              Delete data
            </Button>
          </div>
        </div>
      </div>
    </SectionCard>
  )
}

export default OperationsPanel
