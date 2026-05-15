import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Loader2, RefreshCcw } from 'lucide-react'
import { SectionCard } from '@/components/app/SectionCard'
import { Button } from '@/components/ui/button'
import { useToast } from '@/components/ui/use-toast'
import { apiJsonRequest } from '@/lib/api'
import { queryKeys } from '@/lib/query'
import { getProviderLabel, normalizeConfig } from './constants'
import { ConfigField, StatusChip } from './shared'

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

  return (
    <SectionCard
      title="AI"
      description="The provider and model that power Ask Your Desk and structured capture."
      action={<StatusChip tone={config.ai.configured ? 'success' : 'warning'}>{config.ai.configured ? 'Configured' : 'Needs setup'}</StatusChip>}
    >
      {configQuery.isLoading ? (
        <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading integration status...
        </div>
      ) : (
        <div className="space-y-4">
          <ConfigField
            id="ai-provider"
            label="Provider"
            value={getProviderLabel(config.ai.provider)}
            onChange={() => {}}
            placeholder="AI_PROVIDER"
            disabled
          />

          <ConfigField
            id="ai-api-key"
            label="API Key"
            value=""
            onChange={() => {}}
            placeholder={config.ai.apiKeyConfigured ? 'Configured on the server' : `Set ${config.ai.apiKeyEnvName} in backend/.env`}
            type="password"
            disabled
            hint="Managed server-side only. Configure the provider key in the backend environment."
            statusLabel={aiApiKeyStatus}
          />

          <ConfigField
            id="ai-model"
            label="Model"
            value={config.ai.model || ''}
            onChange={() => {}}
            placeholder="AI_MODEL"
            disabled
            hint="Set AI_MODEL in the backend environment or app_settings table."
          />

          <ConfigField
            id="ai-base-url"
            label="Base URL"
            value={config.ai.baseURL || ''}
            onChange={() => {}}
            placeholder="AI_BASE_URL"
            disabled
            hint="Provider default unless AI_BASE_URL is configured."
          />

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background px-4 py-4">
            <p className="text-sm text-muted-foreground">
              {config.ai.configured ? 'AI is ready to answer workspace questions and parse captures.' : 'Set the missing backend environment value to enable AI parsing.'}
            </p>
            <Button variant="outline" onClick={() => reloadConfig()} disabled={configQuery.isFetching}>
              {configQuery.isFetching ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCcw className="h-4 w-4" aria-hidden="true" />}
              Refresh Status
            </Button>
          </div>
        </div>
      )}
    </SectionCard>
  )
}

export default AiPanel
