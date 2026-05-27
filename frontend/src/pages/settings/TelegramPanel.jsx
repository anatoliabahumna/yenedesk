import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Bot, KeyRound, Link2, Loader2, RefreshCcw, Trash2 } from 'lucide-react'
import { SectionCard } from '@/components/app/SectionCard'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useToast } from '@/components/ui/use-toast'
import { apiJsonRequest } from '@/lib/api'
import { queryKeys } from '@/lib/query'
import { normalizeConfig } from './constants'
import { StatusChip, StatusRows } from './shared'

export function TelegramPanel() {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [botToken, setBotToken] = useState('')
  const [botUsername, setBotUsername] = useState('')
  const [bindCode, setBindCode] = useState(null)

  const configQuery = useQuery({
    queryKey: queryKeys.settingsIntegrationsStatus,
    queryFn: ({ signal }) => apiJsonRequest('/api/integrations/status', { signal }, 'Failed to load integration status'),
  })

  const config = normalizeConfig(configQuery.data)
  const userTelegram = config.user.telegram
  const webhookQuery = useQuery({
    queryKey: queryKeys.settingsTelegramWebhook,
    queryFn: ({ signal }) => apiJsonRequest('/api/integrations/telegram/webhook', { signal }, 'Failed to load webhook status'),
    enabled: Boolean(userTelegram.botTokenSet || config.telegram.botTokenSet),
  })
  const bindingsQuery = useQuery({
    queryKey: queryKeys.settingsTelegramBindings,
    queryFn: ({ signal }) => apiJsonRequest('/api/integrations/telegram/bindings', { signal }, 'Failed to load Telegram bindings'),
    enabled: Boolean(userTelegram.configured),
  })

  useEffect(() => {
    if (configQuery.error) toast.error('Failed to load settings', configQuery.error.message)
  }, [configQuery.error, toast])

  useEffect(() => {
    if (webhookQuery.error) toast.error('Webhook status failed', webhookQuery.error.message)
  }, [toast, webhookQuery.error])

  const saveMutation = useMutation({
    mutationFn: () => apiJsonRequest('/api/integrations/telegram/key', {
      method: 'PUT',
      body: { botToken, botUsername },
    }, 'Failed to save Telegram key'),
    onSuccess: () => {
      setBotToken('')
      queryClient.invalidateQueries({ queryKey: queryKeys.settingsIntegrationsStatus })
      toast.success('Telegram key saved')
    },
    onError: (error) => toast.error('Telegram key was not saved', error.message),
  })

  const deleteMutation = useMutation({
    mutationFn: () => apiJsonRequest('/api/integrations/telegram/key', { method: 'DELETE' }, 'Failed to remove Telegram key'),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.settingsIntegrationsStatus })
      toast.success('Telegram key removed')
    },
    onError: (error) => toast.error('Telegram key was not removed', error.message),
  })

  const bindMutation = useMutation({
    mutationFn: () => apiJsonRequest('/api/integrations/telegram/bind/start', { method: 'POST' }, 'Failed to create Telegram bind code'),
    onSuccess: (data) => {
      setBindCode(data)
      toast.success('Telegram bind code created')
    },
    onError: (error) => toast.error('Telegram bind code failed', error.message),
  })

  const deleteBindingMutation = useMutation({
    mutationFn: (id) => apiJsonRequest(`/api/integrations/telegram/bindings/${id}`, { method: 'DELETE' }, 'Failed to remove Telegram binding'),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.settingsTelegramBindings })
      toast.success('Telegram binding removed')
    },
    onError: (error) => toast.error('Telegram binding was not removed', error.message),
  })

  const webhookInfo = webhookQuery.data?.webhookInfo || null
  const bindings = Array.isArray(bindingsQuery.data?.bindings) ? bindingsQuery.data.bindings : []
  const webhookError = webhookQuery.error?.message || ''
  const remoteWebhookState = webhookInfo?.url ? 'Webhook active' : 'Webhook not set'
  const rows = [
    {
      label: 'Bot token',
      value: userTelegram.botTokenSet ? 'Saved for this account' : 'Missing',
      meta: 'Stored encrypted on the server. The token is never returned to the browser.',
    },
    {
      label: 'Bot username',
      value: userTelegram.botUsername || 'Not set',
    },
    {
      label: 'Webhook URL',
      value: config.telegram.webhookUrl || 'Add the public API base URL on the server.',
      breakAll: true,
    },
  ]

  return (
    <SectionCard
      title="Telegram intake"
      description="Bring your own Telegram bot token for this account."
      action={<StatusChip tone={userTelegram.configured ? 'success' : 'warning'}>{userTelegram.configured ? 'Ready' : 'Needs token'}</StatusChip>}
    >
      {configQuery.isLoading ? (
        <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground" role="status" aria-live="polite">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading integration status…
        </div>
      ) : (
        <div className="space-y-5">
          <StatusRows rows={rows} />

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="telegram-bot-token">Telegram bot token</Label>
              <Input id="telegram-bot-token" type="password" value={botToken} onChange={(event) => setBotToken(event.target.value)} placeholder="Paste bot token" autoComplete="new-password" />
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="telegram-bot-username">Telegram bot username</Label>
              <Input id="telegram-bot-username" value={botUsername} onChange={(event) => setBotUsername(event.target.value)} placeholder="yenedesk_bot" />
            </div>
          </div>

          <div className="border-y border-border/70 py-4">
            <div className="flex items-center gap-2 text-sm font-medium text-foreground">
              <Bot className="h-4 w-4 text-primary" aria-hidden="true" />
              Telegram webhook
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              {webhookQuery.isFetching ? 'Checking Telegram…' : webhookInfo ? remoteWebhookState : webhookError || 'No remote status loaded yet.'}
            </p>
            {webhookInfo?.url ? <p className="mt-2 break-all text-sm text-foreground">{webhookInfo.url}</p> : null}
            {webhookInfo?.pending_update_count ? <p className="mt-2 text-sm text-muted-foreground">Pending updates: {webhookInfo.pending_update_count}</p> : null}
            {webhookInfo?.last_error_message ? <p className="mt-2 text-sm text-destructive">{webhookInfo.last_error_message}</p> : null}
          </div>

          <div className="border-b border-border/70 pb-4">
            <div className="flex items-center gap-2 text-sm font-medium text-foreground">
              <Link2 className="h-4 w-4 text-primary" aria-hidden="true" />
              Account link
            </div>
            {bindCode ? (
              <div className="mt-3 rounded-md border border-border/70 bg-surface-muted p-3">
                <div className="font-data text-sm text-foreground">{bindCode.code}</div>
                {bindCode.deepLink ? (
                  <a className="mt-2 block break-all text-sm text-primary underline-offset-4 hover:underline" href={bindCode.deepLink} target="_blank" rel="noreferrer">
                    {bindCode.deepLink}
                  </a>
                ) : null}
              </div>
            ) : null}
            {bindings.length ? (
              <div className="mt-3 divide-y divide-border/70 rounded-md border border-border/70">
                {bindings.map((binding) => (
                  <div key={binding.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                    <span className="min-w-0 flex-1 truncate text-foreground">
                      {binding.username ? `@${binding.username}` : binding.chat_id}
                    </span>
                    <Button variant="outline" size="sm" onClick={() => deleteBindingMutation.mutate(binding.id)} disabled={deleteBindingMutation.isPending}>
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                      Remove
                    </Button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-2">
            <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending || !botToken.trim()}>
              {saveMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <KeyRound className="h-4 w-4" aria-hidden="true" />}
              Save Telegram token
            </Button>
            <Button variant="outline" onClick={() => webhookQuery.refetch()} disabled={webhookQuery.isFetching || !(userTelegram.botTokenSet || config.telegram.botTokenSet)}>
              {webhookQuery.isFetching ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCcw className="h-4 w-4" aria-hidden="true" />}
              Check webhook
            </Button>
            <Button variant="outline" onClick={() => bindMutation.mutate()} disabled={bindMutation.isPending || !userTelegram.configured}>
              {bindMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Link2 className="h-4 w-4" aria-hidden="true" />}
              Create link code
            </Button>
            <Button variant="outline" onClick={() => deleteMutation.mutate()} disabled={deleteMutation.isPending || !userTelegram.configured}>
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Remove token
            </Button>
          </div>
        </div>
      )}
    </SectionCard>
  )
}

export default TelegramPanel
