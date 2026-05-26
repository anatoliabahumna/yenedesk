import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Loader2, RefreshCcw } from 'lucide-react'
import { SectionCard } from '@/components/app/SectionCard'
import { Button } from '@/components/ui/button'
import { useToast } from '@/components/ui/use-toast'
import { apiJsonRequest } from '@/lib/api'
import { queryKeys } from '@/lib/query'
import { getProviderLabel, normalizeConfig } from './constants'
import { StatusChip, StatusRows } from './shared'

export function AiPanel() {
  const { toast } = useToast()
  const configQuery = useQuery({
    queryKey: queryKeys.settingsIntegrationsStatus,
    queryFn: ({ signal }) => apiJsonRequest('/api/integrations/status', { signal }, 'Failed to load integration status'),
  })

  useEffect(() => {
    if (configQuery.error) toast.error('Failed to load settings', configQuery.error.message)
  }, [configQuery.error, toast])

  const config = normalizeConfig(configQuery.data)
  const reloadConfig = configQuery.refetch
  const aiApiKeyStatus = config.ai.apiKeyConfigured ? `Configured via ${config.ai.apiKeyEnvName}` : `Missing ${config.ai.apiKeyEnvName}`
  const rows = [
    {
      label: 'Provider',
      value: getProviderLabel(config.ai.provider),
    },
    {
      label: 'API key',
      value: config.ai.apiKeyConfigured ? 'Set in the server environment.' : aiApiKeyStatus,
    },
    {
      label: 'Model',
      value: config.ai.model || 'Not set',
      meta: 'Model is set on the server.',
    },
    {
      label: 'Base URL',
      value: config.ai.baseURL || 'Provider default',
      meta: 'Falls back to the provider default.',
      breakAll: true,
    },
  ]

  return (
    <SectionCard
      title="AI"
      description="Configured via environment. Refresh to re-check."
      action={<StatusChip tone={config.ai.configured ? 'success' : 'warning'}>{config.ai.configured ? 'Connected' : 'Not connected'}</StatusChip>}
    >
      {configQuery.isLoading ? (
        <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground" role="status" aria-live="polite">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading integration status…
        </div>
      ) : (
        <div className="space-y-4">
          <StatusRows rows={rows} />

          <div className="flex flex-wrap items-center justify-between gap-3 border-y border-border/70 py-4">
            <p className="text-sm text-muted-foreground">
              {config.ai.configured ? 'AI is ready to answer workspace questions and parse captures.' : 'Set the missing value on the server to enable AI parsing.'}
            </p>
            <Button variant="outline" onClick={() => reloadConfig()} disabled={configQuery.isFetching}>
              {configQuery.isFetching ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCcw className="h-4 w-4" aria-hidden="true" />}
              Refresh status
            </Button>
          </div>
        </div>
      )}
    </SectionCard>
  )
}

export default AiPanel
