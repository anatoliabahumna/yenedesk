import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Bot, Loader2, RefreshCcw } from 'lucide-react'
import { SectionCard } from '@/components/app/SectionCard'
import { Button } from '@/components/ui/button'
import { useToast } from '@/components/ui/use-toast'
import { apiJsonRequest } from '@/lib/api'
import { queryKeys } from '@/lib/query'
import { normalizeConfig } from './constants'
import { StatusChip, StatusRows } from './shared'

export function TelegramPanel() {
  const { toast } = useToast()
  const configQuery = useQuery({
    queryKey: queryKeys.settingsIntegrationsStatus,
    queryFn: ({ signal }) => apiJsonRequest('/api/integrations/status', { signal }, 'Failed to load integration status'),
  })

  const config = normalizeConfig(configQuery.data)
  const webhookQuery = useQuery({
    queryKey: queryKeys.settingsTelegramWebhook,
    queryFn: ({ signal }) => apiJsonRequest('/api/integrations/telegram/webhook', { signal }, 'Failed to load webhook status'),
    enabled: Boolean(config.telegram.botTokenSet),
  })

  useEffect(() => {
    if (configQuery.error) toast.error('Failed to load settings', configQuery.error.message)
  }, [configQuery.error, toast])

  useEffect(() => {
    if (webhookQuery.error) toast.error('Webhook status failed', webhookQuery.error.message)
  }, [toast, webhookQuery.error])

  const reloadWebhookInfo = webhookQuery.refetch
  const webhookInfo = webhookQuery.data?.webhookInfo || null
  const webhookError = webhookQuery.error?.message || ''
  const remoteWebhookState = webhookInfo?.url ? 'Webhook active' : 'Webhook not set'
  const telegramBotTokenStatus = config.telegram.botTokenSet ? 'Available via environment' : 'Missing environment value'
  const telegramAllowedUserStatus = config.telegram.allowedUserIdSet ? 'Configured' : 'Missing environment or setting value'
  const telegramWebhookSecretStatus = config.telegram.webhookSecretSet ? 'Available via environment' : 'Missing environment value'
  const telegramAppBaseUrlStatus = config.telegram.appBaseUrlSet ? 'Configured' : 'Missing environment or setting value'
  const rows = [
    {
      label: 'Bot token',
      value: telegramBotTokenStatus,
      meta: 'Set in the server environment.',
    },
    {
      label: 'Allowed user ID',
      value: telegramAllowedUserStatus,
      meta: 'Only this Telegram user can submit messages to the workspace.',
    },
    {
      label: 'Webhook secret',
      value: telegramWebhookSecretStatus,
      meta: 'Set in the server environment.',
    },
    {
      label: 'App base URL',
      value: telegramAppBaseUrlStatus,
      meta: 'Used to compute the webhook URL for deployed environments.',
    },
    {
      label: 'Webhook URL',
      value: config.telegram.webhookUrl || 'Add an app base URL to generate the webhook endpoint.',
      breakAll: true,
    },
  ]

  return (
    <SectionCard
      title="Telegram Intake"
      description="Configured via environment. Re-check the webhook when deployment settings change."
      action={<StatusChip tone={config.telegram.configured ? 'success' : 'warning'}>{config.telegram.configured ? 'Connected' : 'Not connected'}</StatusChip>}
    >
      {configQuery.isLoading ? (
        <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading integration status...
        </div>
      ) : (
        <div className="space-y-4">
          <StatusRows rows={rows} />

          <div className="grid gap-4 lg:grid-cols-[1fr_0.9fr]">
            <div className="rounded-xl border border-border bg-background px-4 py-4">
              <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                <Bot className="h-4 w-4 text-primary" aria-hidden="true" />
                Telegram webhook
              </div>
              <p className="mt-2 text-sm text-muted-foreground">
                {webhookQuery.isFetching ? 'Checking Telegram...' : webhookInfo ? remoteWebhookState : webhookError || 'No remote status loaded yet.'}
              </p>
              {webhookInfo?.url ? (
                <p className="mt-2 break-all text-sm text-foreground">{webhookInfo.url}</p>
              ) : null}
              {webhookInfo?.pending_update_count ? (
                <p className="mt-2 text-sm text-muted-foreground">Pending updates: {webhookInfo.pending_update_count}</p>
              ) : null}
              {webhookInfo?.last_error_message ? (
                <p className="mt-2 text-sm text-destructive">{webhookInfo.last_error_message}</p>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => {
                if (webhookQuery.isFetching || !config.telegram.botTokenSet) return
                reloadWebhookInfo()
              }}
              data-busy={webhookQuery.isFetching || !config.telegram.botTokenSet}
            >
              {webhookQuery.isFetching ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCcw className="h-4 w-4" aria-hidden="true" />}
              Check Webhook
            </Button>
          </div>
        </div>
      )}
    </SectionCard>
  )
}

export default TelegramPanel
