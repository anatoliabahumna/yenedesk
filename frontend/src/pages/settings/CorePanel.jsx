import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, Save } from 'lucide-react'
import { SectionCard } from '@/components/app/SectionCard'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { useToast } from '@/components/ui/use-toast'
import { apiJsonRequest } from '@/lib/api'
import { queryKeys } from '@/lib/query'
import { DEFAULT_CORE_SETTINGS } from './constants'
import { ConfigField, StatusChip } from './shared'

export function CorePanel() {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [coreSettings, setCoreSettings] = useState(DEFAULT_CORE_SETTINGS)

  const coreSettingsQuery = useQuery({
    queryKey: queryKeys.settingsCore,
    queryFn: ({ signal }) => apiJsonRequest('/api/settings', { signal }, 'Failed to load core settings'),
  })

  const saveCoreSettingsMutation = useMutation({
    mutationFn: (values) => apiJsonRequest('/api/settings', {
      method: 'PUT',
      body: { values },
    }, 'Failed to save core settings'),
    onSuccess: async (data) => {
      setCoreSettings({
        ...DEFAULT_CORE_SETTINGS,
        ...(data?.values || {}),
      })
      await queryClient.invalidateQueries({ queryKey: queryKeys.settingsCore })
      toast.success('Core settings saved')
    },
    onError: (error) => {
      toast.error('Save failed', error.message)
    },
  })

  useEffect(() => {
    if (!coreSettingsQuery.data) return
    setCoreSettings({
      ...DEFAULT_CORE_SETTINGS,
      ...(coreSettingsQuery.data?.values || {}),
    })
  }, [coreSettingsQuery.data])

  useEffect(() => {
    if (coreSettingsQuery.error) toast.error('Core settings failed', coreSettingsQuery.error.message)
  }, [coreSettingsQuery.error, toast])

  const saveCoreSettings = () => {
    saveCoreSettingsMutation.mutate({
      'user.timezone': coreSettings['user.timezone'],
      'user.locale': coreSettings['user.locale'],
      'finance.currency': coreSettings['finance.currency'],
      'journal.prompt': coreSettings['journal.prompt'],
      'backup.schedule': coreSettings['backup.schedule'],
    })
  }

  return (
    <SectionCard
      title="Core Modules"
      description="Shared preferences used by Tasks, Notes, Journals, Finance, and backup scheduling."
      action={<StatusChip>{coreSettings['finance.currency']}</StatusChip>}
    >
      {coreSettingsQuery.isLoading ? (
        <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading core settings...
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid gap-4 md:grid-cols-2">
            <ConfigField
              id="user-timezone"
              label="Timezone"
              value={coreSettings['user.timezone'] || ''}
              onChange={(event) => setCoreSettings((current) => ({ ...current, 'user.timezone': event.target.value }))}
              placeholder="Europe/Warsaw"
              hint="Used for natural-language due dates, recurrence, and journal dates."
            />
            <ConfigField
              id="user-locale"
              label="Locale"
              value={coreSettings['user.locale'] || ''}
              onChange={(event) => setCoreSettings((current) => ({ ...current, 'user.locale': event.target.value }))}
              placeholder="en"
            />
            <ConfigField
              id="finance-currency"
              label="Finance Currency"
              value={coreSettings['finance.currency'] || ''}
              onChange={(event) => setCoreSettings((current) => ({ ...current, 'finance.currency': event.target.value.toUpperCase() }))}
              placeholder="USD"
              hint="One currency per workspace."
            />
            <div className="space-y-2">
              <Label htmlFor="backup-schedule">Backup Schedule</Label>
              <select
                id="backup-schedule"
                value={coreSettings['backup.schedule'] || 'off'}
                onChange={(event) => setCoreSettings((current) => ({ ...current, 'backup.schedule': event.target.value }))}
                className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="off">Off</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </select>
              <p className="text-xs text-muted-foreground">The scheduler reads this preference for future automatic backups.</p>
            </div>
          </div>

          <ConfigField
            id="journal-prompt"
            label="Journal Prompt"
            value={coreSettings['journal.prompt'] || ''}
            onChange={(event) => setCoreSettings((current) => ({ ...current, 'journal.prompt': event.target.value }))}
            placeholder="What happened today? What did you learn?"
            hint="Used when today's journal is created."
          />

          <div className="flex justify-end border-t border-border pt-4">
            <Button onClick={saveCoreSettings} disabled={saveCoreSettingsMutation.isPending}>
              {saveCoreSettingsMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
              Save Core Settings
            </Button>
          </div>
        </div>
      )}
    </SectionCard>
  )
}

export default CorePanel
