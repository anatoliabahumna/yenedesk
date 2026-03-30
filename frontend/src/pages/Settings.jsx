import { useEffect, useMemo, useState } from 'react'
import {
  Bot,
  KeyRound,
  Link2,
  Loader2,
  MonitorCog,
  Moon,
  RefreshCcw,
  Save,
  SendHorizontal,
  Sparkles,
  Sun,
  Unplug,
} from 'lucide-react'
import { PageHeader } from '@/components/app/PageHeader'
import { SectionCard } from '@/components/app/SectionCard'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useTheme } from '@/components/use-theme'
import { useToast } from '@/components/ui/use-toast'
import { apiFetch } from '@/lib/api'

const EMPTY_CONFIG = {
  fireworks: {
    apiKey: '',
    model: '',
    configured: false,
    apiKeySet: false,
    modelSet: false,
    sources: { apiKey: 'missing', model: 'missing' },
  },
  telegram: {
    botToken: '',
    allowedUserId: '',
    webhookSecret: '',
    appBaseUrl: '',
    configured: false,
    botTokenSet: false,
    allowedUserIdSet: false,
    webhookSecretSet: false,
    appBaseUrlSet: false,
    webhookUrl: null,
    sources: {
      botToken: 'missing',
      allowedUserId: 'missing',
      webhookSecret: 'missing',
      appBaseUrl: 'missing',
    },
  },
}

function StatusChip({ tone = 'muted', children }) {
  const tones = {
    success: 'border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    warning: 'border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-300',
    muted: 'border-border bg-muted text-muted-foreground',
  }

  return (
    <span className={`inline-flex items-center rounded-md border px-2.5 py-1 text-xs font-semibold ${tones[tone]}`}>
      {children}
    </span>
  )
}

function ConfigField({
  id,
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
  hint,
  source,
}) {
  const sourceLabel =
    source === 'saved' ? 'Saved in workspace' : source === 'env' ? 'Using environment value' : 'Not set'

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor={id}>{label}</Label>
        <span className="text-xs text-muted-foreground">{sourceLabel}</span>
      </div>
      <Input
        id={id}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        type={type}
        autoComplete="off"
      />
      {hint ? <p className="text-sm text-muted-foreground">{hint}</p> : null}
    </div>
  )
}

function IntegrationSkeleton() {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {[...Array(2)].map((_, index) => (
        <div key={index} className="surface-panel p-6">
          <div className="space-y-4">
            <div className="h-5 w-40 animate-pulse rounded bg-muted/60" />
            <div className="h-4 w-full animate-pulse rounded bg-muted/40" />
            <div className="grid gap-4">
              <div className="h-11 w-full animate-pulse rounded-md bg-muted/50" />
              <div className="h-11 w-full animate-pulse rounded-md bg-muted/50" />
              <div className="h-11 w-full animate-pulse rounded-md bg-muted/50" />
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

export default function Settings() {
  const { theme, toggleTheme } = useTheme()
  const { toast } = useToast()
  const [config, setConfig] = useState(EMPTY_CONFIG)
  const [isLoadingConfig, setIsLoadingConfig] = useState(true)
  const [configError, setConfigError] = useState('')
  const [webhookInfo, setWebhookInfo] = useState(null)
  const [webhookError, setWebhookError] = useState('')
  const [isSavingFireworks, setIsSavingFireworks] = useState(false)
  const [isSavingTelegram, setIsSavingTelegram] = useState(false)
  const [isLoadingWebhookInfo, setIsLoadingWebhookInfo] = useState(false)
  const [isSettingWebhook, setIsSettingWebhook] = useState(false)
  const [isDeletingWebhook, setIsDeletingWebhook] = useState(false)

  const telegramReadyForWebhook = useMemo(
    () =>
      Boolean(
        config.telegram.botToken &&
          config.telegram.allowedUserId &&
          config.telegram.webhookSecret &&
          config.telegram.appBaseUrl,
      ),
    [config.telegram],
  )

  const fetchConfig = async ({ silent = false } = {}) => {
    try {
      if (!silent) setIsLoadingConfig(true)
      setConfigError('')

      const response = await apiFetch('/api/integrations/config')
      if (!response.ok) throw new Error('Failed to load integration settings')

      const data = await response.json()
      setConfig(data)
      return data
    } catch (error) {
      setConfigError(error.message)
      if (!silent) toast.error('Failed to load settings', error.message)
      return null
    } finally {
      if (!silent) setIsLoadingConfig(false)
    }
  }

  const loadWebhookInfo = async ({ silent = false } = {}) => {
    try {
      setIsLoadingWebhookInfo(true)
      setWebhookError('')

      const response = await apiFetch('/api/integrations/telegram/webhook')
      const data = await response.json()

      if (!response.ok) throw new Error(data.error || 'Failed to load webhook status')

      setWebhookInfo(data.webhookInfo)
      return data
    } catch (error) {
      setWebhookInfo(null)
      setWebhookError(error.message)
      if (!silent) toast.error('Webhook status failed', error.message)
      return null
    } finally {
      setIsLoadingWebhookInfo(false)
    }
  }

  useEffect(() => {
    let isMounted = true

    async function load() {
      const data = await fetchConfig()
      if (!isMounted) return

      if (data?.telegram?.botToken) {
        await loadWebhookInfo({ silent: true })
      }
    }

    load()

    return () => {
      isMounted = false
    }
  }, [])

  const persistConfig = async ({ section }) => {
    const setter = section === 'fireworks' ? setIsSavingFireworks : setIsSavingTelegram

    try {
      setter(true)

      const response = await apiFetch('/api/integrations/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fireworks: {
            apiKey: config.fireworks.apiKey,
            model: config.fireworks.model,
          },
          telegram: {
            botToken: config.telegram.botToken,
            allowedUserId: config.telegram.allowedUserId,
            webhookSecret: config.telegram.webhookSecret,
            appBaseUrl: config.telegram.appBaseUrl,
          },
        }),
      })

      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Failed to save integration settings')

      setConfig(data)
      toast.success(section === 'fireworks' ? 'Fireworks settings saved' : 'Telegram settings saved')

      if (section === 'telegram' && data.telegram.botToken) {
        await loadWebhookInfo({ silent: true })
      }
    } catch (error) {
      toast.error('Save failed', error.message)
    } finally {
      setter(false)
    }
  }

  const handleWebhookAction = async ({ action, method, successTitle, setBusy }) => {
    try {
      setBusy(true)

      const response = await apiFetch(action, { method })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Webhook action failed')

      setWebhookInfo(data.webhookInfo)
      setWebhookError('')
      toast.success(successTitle)
    } catch (error) {
      toast.error('Webhook action failed', error.message)
    } finally {
      setBusy(false)
    }
  }

  const remoteWebhookState = webhookInfo?.url ? 'Webhook active' : 'Webhook not set'

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Adjust the workspace appearance and configure the integrations that power Telegram intake and AI parsing."
        actions={
          <Button onClick={toggleTheme}>
            {theme === 'dark' ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
            Toggle Theme
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1.3fr_0.9fr]">
        <SectionCard
          title="Appearance"
          description="The interface supports both light and dark themes with shared tokens across the app shell."
        >
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-border bg-background p-5">
              <div className="mb-3 flex items-center gap-3">
                <div className="rounded-lg bg-primary/10 p-2 text-primary">
                  <MonitorCog className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="font-medium text-foreground">Current Theme</h3>
                  <p className="text-sm text-muted-foreground">Stored locally for this workspace.</p>
                </div>
              </div>
              <p className="text-sm leading-6 text-muted-foreground">
                The active theme is <span className="font-medium text-foreground">{theme}</span>.
              </p>
            </div>
            <div className="rounded-xl border border-border bg-background p-5">
              <div className="mb-3 flex items-center gap-3">
                <div className="rounded-lg bg-primary/10 p-2 text-primary">
                  <Sparkles className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="font-medium text-foreground">Design Direction</h3>
                  <p className="text-sm text-muted-foreground">Editorial surfaces, solid inputs, and calmer feedback states.</p>
                </div>
              </div>
              <p className="text-sm leading-6 text-muted-foreground">
                Shared components inherit the same typography, spacing, focus, and motion behavior.
              </p>
            </div>
          </div>
        </SectionCard>

        <SectionCard title="Keyboard" description="Shortcuts that work across the new shell.">
          <div className="space-y-4 text-sm text-muted-foreground">
            <div className="flex items-center justify-between rounded-xl border border-border bg-background px-4 py-3">
              <span>Open Command Palette</span>
              <kbd className="rounded-md border border-border bg-muted px-2 py-1 font-mono text-xs text-foreground">⌘ K</kbd>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-border bg-background px-4 py-3">
              <span>Dismiss dialog or drawer</span>
              <kbd className="rounded-md border border-border bg-muted px-2 py-1 font-mono text-xs text-foreground">Esc</kbd>
            </div>
          </div>
        </SectionCard>
      </div>

      {configError ? (
        <div className="rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {configError}
        </div>
      ) : null}

      {isLoadingConfig ? (
        <IntegrationSkeleton />
      ) : (
        <div className="grid gap-6 xl:grid-cols-[0.95fr_1.05fr]">
          <SectionCard
            title="Fireworks AI"
            description="Save the API key and model used to parse Telegram messages into notes, journals, and reminders."
            action={<StatusChip tone={config.fireworks.configured ? 'success' : 'warning'}>{config.fireworks.configured ? 'Configured' : 'Needs setup'}</StatusChip>}
          >
            <div className="space-y-5">
              <ConfigField
                id="fireworks-api-key"
                label="API Key"
                value={config.fireworks.apiKey}
                onChange={(event) =>
                  setConfig((current) => ({
                    ...current,
                    fireworks: {
                      ...current.fireworks,
                      apiKey: event.target.value,
                    },
                  }))}
                placeholder="fwk_..."
                type="password"
                hint="Stored in the local workspace database. Saved values override environment values when present."
                source={config.fireworks.sources?.apiKey}
              />

              <ConfigField
                id="fireworks-model"
                label="Model"
                value={config.fireworks.model}
                onChange={(event) =>
                  setConfig((current) => ({
                    ...current,
                    fireworks: {
                      ...current.fireworks,
                      model: event.target.value,
                    },
                  }))}
                placeholder="accounts/fireworks/routers/kimi-k2p5-turbo"
                hint="Use the exact Fireworks router or model identifier. Requests are sent to the Fireworks inference base URL."
                source={config.fireworks.sources?.model}
              />

              <div className="rounded-xl border border-border bg-background px-4 py-4 text-sm text-muted-foreground">
                <div className="mb-2 flex items-center gap-2 text-foreground">
                  <KeyRound className="h-4 w-4 text-primary" aria-hidden="true" />
                  Parser readiness
                </div>
                <p>The parser can run only when both the Fireworks API key and model are present.</p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                <p className="text-sm text-muted-foreground">
                  {config.fireworks.configured ? 'Fireworks is ready for message parsing.' : 'Add the missing fields to enable AI parsing.'}
                </p>
                <Button onClick={() => persistConfig({ section: 'fireworks' })} disabled={isSavingFireworks}>
                  {isSavingFireworks ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
                  Save Fireworks
                </Button>
              </div>
            </div>
          </SectionCard>

          <SectionCard
            title="Telegram Intake"
            description="Configure the bot credentials, authorized user, and webhook target directly from the app."
            action={<StatusChip tone={config.telegram.configured ? 'success' : 'warning'}>{config.telegram.configured ? 'Configured' : 'Needs setup'}</StatusChip>}
          >
            <div className="space-y-5">
              <div className="grid gap-4 md:grid-cols-2">
                <ConfigField
                  id="telegram-bot-token"
                  label="Bot Token"
                  value={config.telegram.botToken}
                  onChange={(event) =>
                    setConfig((current) => ({
                      ...current,
                      telegram: {
                        ...current.telegram,
                        botToken: event.target.value,
                      },
                    }))}
                  placeholder="123456:ABC..."
                  type="password"
                  source={config.telegram.sources?.botToken}
                />

                <ConfigField
                  id="telegram-user-id"
                  label="Allowed User ID"
                  value={config.telegram.allowedUserId}
                  onChange={(event) =>
                    setConfig((current) => ({
                      ...current,
                      telegram: {
                        ...current.telegram,
                        allowedUserId: event.target.value,
                      },
                    }))}
                  placeholder="123456789"
                  hint="Only this Telegram user can submit messages to the workspace."
                  source={config.telegram.sources?.allowedUserId}
                />

                <ConfigField
                  id="telegram-webhook-secret"
                  label="Webhook Secret"
                  value={config.telegram.webhookSecret}
                  onChange={(event) =>
                    setConfig((current) => ({
                      ...current,
                      telegram: {
                        ...current.telegram,
                        webhookSecret: event.target.value,
                      },
                    }))}
                  placeholder="choose-a-secret-token"
                  type="password"
                  source={config.telegram.sources?.webhookSecret}
                />

                <ConfigField
                  id="telegram-app-base-url"
                  label="App Base URL"
                  value={config.telegram.appBaseUrl}
                  onChange={(event) =>
                    setConfig((current) => ({
                      ...current,
                      telegram: {
                        ...current.telegram,
                        appBaseUrl: event.target.value,
                      },
                    }))}
                  placeholder="https://your-app.example.com"
                  hint="Used to compute the webhook URL for deployed environments."
                  source={config.telegram.sources?.appBaseUrl}
                />
              </div>

              <div className="grid gap-4 lg:grid-cols-[1fr_0.9fr]">
                <div className="rounded-xl border border-border bg-background px-4 py-4">
                  <div className="mb-2 flex items-center gap-2 text-sm font-medium text-foreground">
                    <Link2 className="h-4 w-4 text-primary" aria-hidden="true" />
                    Computed webhook URL
                  </div>
                  <p className="break-all text-sm text-muted-foreground">
                    {config.telegram.webhookUrl || 'Add an app base URL to generate the webhook endpoint.'}
                  </p>
                </div>

                <div className="rounded-xl border border-border bg-background px-4 py-4">
                  <div className="mb-2 flex items-center gap-2 text-sm font-medium text-foreground">
                    <Bot className="h-4 w-4 text-primary" aria-hidden="true" />
                    Remote webhook state
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {isLoadingWebhookInfo ? 'Checking Telegram…' : webhookInfo ? remoteWebhookState : webhookError || 'No remote status loaded yet.'}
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
                <Button onClick={() => persistConfig({ section: 'telegram' })} disabled={isSavingTelegram}>
                  {isSavingTelegram ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
                  Save Telegram
                </Button>
                <Button
                  variant="outline"
                  onClick={() => loadWebhookInfo()}
                  disabled={isLoadingWebhookInfo || !config.telegram.botToken}
                >
                  {isLoadingWebhookInfo ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCcw className="h-4 w-4" aria-hidden="true" />}
                  Check Webhook
                </Button>
                <Button
                  variant="outline"
                  onClick={() =>
                    handleWebhookAction({
                      action: '/api/integrations/telegram/webhook/set',
                      method: 'POST',
                      successTitle: 'Webhook configured',
                      setBusy: setIsSettingWebhook,
                    })}
                  disabled={!telegramReadyForWebhook || isSettingWebhook}
                >
                  {isSettingWebhook ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <SendHorizontal className="h-4 w-4" aria-hidden="true" />}
                  Set Webhook
                </Button>
                <Button
                  variant="outline"
                  onClick={() =>
                    handleWebhookAction({
                      action: '/api/integrations/telegram/webhook',
                      method: 'DELETE',
                      successTitle: 'Webhook deleted',
                      setBusy: setIsDeletingWebhook,
                    })}
                  disabled={!config.telegram.botToken || isDeletingWebhook}
                >
                  {isDeletingWebhook ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Unplug className="h-4 w-4" aria-hidden="true" />}
                  Delete Webhook
                </Button>
              </div>

              <div className="rounded-xl border border-border bg-background px-4 py-4 text-sm text-muted-foreground">
                <div className="mb-2 font-medium text-foreground">How this flow works</div>
                <p>Telegram messages stay in preview mode until you confirm them in chat.</p>
                <p className="mt-2">Webhook mode is for deployed HTTPS environments. Local development can still use polling from the backend scripts when needed.</p>
              </div>
            </div>
          </SectionCard>
        </div>
      )}
    </div>
  )
}
