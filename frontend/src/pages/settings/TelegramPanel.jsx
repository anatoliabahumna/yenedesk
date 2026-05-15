import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Bot, Loader2, RefreshCcw } from 'lucide-react'
import { SectionCard } from '@/components/app/SectionCard'
import { Button } from '@/components/ui/button'
import { useToast } from '@/components/ui/use-toast'
import { apiJsonRequest } from '@/lib/api'
import { queryKeys } from '@/lib/query'
import { normalizeConfig } from './constants'
import { ConfigField, StatusChip } from './shared'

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

  return (
    <SectionCard
      title="Telegram Intake"
      description="The capture intake channel behind the Inbox and review flow."
      action={<StatusChip tone={config.telegram.configured ? 'success' : 'warning'}>{config.telegram.configured ? 'Configured' : 'Needs setup'}</StatusChip>}
    >
      {configQuery.isLoading ? (
        <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading integration status...
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <ConfigField
              id="telegram-bot-token"
              label="Bot Token"
              value=""
              onChange={() => {}}
              placeholder={config.telegram.botTokenSet ? 'Configured on the server' : 'Set TELEGRAM_BOT_TOKEN in backend/.env'}
              type="password"
              disabled
              hint="Managed server-side only. Set TELEGRAM_BOT_TOKEN in the backend environment."
              source={config.telegram.sources?.botToken}
              statusLabel={telegramBotTokenStatus}
            />

            <ConfigField
              id="telegram-user-id"
              label="Allowed User ID"
              value=""
              onChange={() => {}}
              placeholder={config.telegram.allowedUserIdSet ? 'Configured on the server' : 'Set TELEGRAM_ALLOWED_USER_ID in backend/.env'}
              disabled
              hint="Only this Telegram user can submit messages to the workspace."
              statusLabel={telegramAllowedUserStatus}
            />

            <ConfigField
              id="telegram-webhook-secret"
              label="Webhook Secret"
              value=""
              onChange={() => {}}
              placeholder={config.telegram.webhookSecretSet ? 'Configured on the server' : 'Set TELEGRAM_WEBHOOK_SECRET in backend/.env'}
              type="password"
              disabled
              hint="Managed server-side only. Set TELEGRAM_WEBHOOK_SECRET in the backend environment."
              source={config.telegram.sources?.webhookSecret}
              statusLabel={telegramWebhookSecretStatus}
            />

            <ConfigField
              id="telegram-app-base-url"
              label="App Base URL"
              value=""
              onChange={() => {}}
              placeholder={config.telegram.appBaseUrlSet ? 'Configured on the server' : 'Set APP_BASE_URL in backend/.env'}
              disabled
              hint="Used to compute the webhook URL for deployed environments."
              statusLabel={telegramAppBaseUrlStatus}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-[1fr_0.9fr]">
            <div className="rounded-xl border border-border bg-background px-4 py-4">
              <div className="text-sm font-medium text-foreground">Webhook URL</div>
              <p className="mt-2 break-all text-sm text-muted-foreground">
                {config.telegram.webhookUrl || 'Add an app base URL to generate the webhook endpoint.'}
              </p>
            </div>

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
              onClick={() => reloadWebhookInfo()}
              disabled={webhookQuery.isFetching || !config.telegram.botTokenSet}
            >
              {webhookQuery.isFetching ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCcw className="h-4 w-4" aria-hidden="true" />}
              Check Webhook
            </Button>
          </div>

          <p className="text-sm text-muted-foreground">
            Messages stay in preview mode until you confirm them. Use the CLI scripts for webhook set/delete operations in deployed HTTPS environments.
          </p>
        </div>
      )}
    </SectionCard>
  )
}

export default TelegramPanel
