import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  ArrowUpCircle,
  Bell,
  Bot,
  CheckCircle2,
  ClipboardPaste,
  Cloud,
  Copy,
  Download,
  FileDiff,
  Globe2,
  HardDrive,
  Home,
  KeyRound,
  LifeBuoy,
  LockKeyhole,
  LogOut,
  MessageCircle,
  RefreshCw,
  RotateCcw,
  Send,
  Server,
  Settings,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Wallet,
  Wrench,
  Zap,
} from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import { Separator } from '@/components/ui/separator'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import {
  applyAiFixerSuggestion,
  backupEnv,
  createDiagnosticBundle,
  createOwnerEnrollment,
  getAuthStatus,
  getBackups,
  getOwnerOverview,
  getSession,
  login,
  logout,
  ownerSetTelegramWebhook,
  parseAiFixerReply,
  restoreEnvBackup,
  saveEnvConfig,
  setupOwnerAuth,
  testAiProvider,
  testTelegramMessage,
} from '@/lib/api'
import { cn, formatBytes, formatDateTime, statusTone } from '@/lib/utils'

const navItems = [
  { id: 'home', label: 'Status', icon: Home },
  { id: 'setup', label: 'First Run', icon: CheckCircle2 },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'install', label: 'Install & Move', icon: Cloud },
  { id: 'fixer', label: 'AI Fixer', icon: LifeBuoy },
  { id: 'updates', label: 'Updates', icon: ArrowUpCircle },
  { id: 'backups', label: 'Backups', icon: HardDrive },
  { id: 'security', label: 'Security', icon: ShieldCheck },
]

const settingsTabs = [
  { id: 'telegram', label: 'Telegram', icon: MessageCircle },
  { id: 'ai', label: 'AI', icon: Zap },
  { id: 'users', label: 'Users', icon: UserPlus },
  { id: 'domain', label: 'Domain', icon: Globe2 },
  { id: 'budget', label: 'Budget', icon: Wallet },
]

const EMPTY_PROVIDERS = []

function field(configEnv, key) {
  return configEnv?.fields?.find((item) => item.key === key) || null
}

function fieldValue(configEnv, key) {
  return field(configEnv, key)?.value || ''
}

function configured(configEnv, key) {
  return Boolean(field(configEnv, key)?.configured)
}

function StatusBadge({ status }) {
  return <Badge variant={statusTone(status)}>{status || 'unknown'}</Badge>
}

function IconButton({ label, children, ...props }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button size="icon" variant="outline" aria-label={label} {...props}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

function NativeSelect({ value, onChange, children, ...props }) {
  return (
    <select
      className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors focus:outline-none focus:ring-2 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      {...props}
    >
      {children}
    </select>
  )
}

function TextArea({ className, ...props }) {
  return (
    <textarea
      className={cn(
        'min-h-32 w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm outline-none transition-colors focus:ring-2 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    />
  )
}

function copyToClipboard(text) {
  if (!text) return
  try {
    const writeResult = navigator.clipboard?.writeText?.(String(text))
    if (writeResult?.catch) writeResult.catch(() => {})
  } catch {
    // Clipboard access can be blocked outside secure browser contexts.
  }
}

function OwnerSetupScreen({ onConfigured }) {
  const [username, setUsername] = useState('owner')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [setupToken, setSetupToken] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const score = Math.min(100, Math.round((password.length / 16) * 60) + (/[A-Z]/.test(password) ? 10 : 0) + (/\d/.test(password) ? 10 : 0) + (/[^A-Za-z0-9]/.test(password) ? 20 : 0))
  const passwordMismatch = error === 'The passwords do not match.'

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    if (password !== confirm) {
      setError('The passwords do not match.')
      return
    }
    setPending(true)
    try {
      await setupOwnerAuth(username, password, setupToken)
      await onConfigured()
    } catch (setupError) {
      setError(setupError.message)
    } finally {
      setPending(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-6">
      <Card className="w-full max-w-lg">
        <CardHeader>
          <div className="mb-2 flex size-11 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <LockKeyhole aria-hidden="true" />
          </div>
          <CardTitle>Create your owner account</CardTitle>
          <CardDescription>This is the account you will use to manage YeneDesk from the browser.</CardDescription>
        </CardHeader>
        <CardContent>
          <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
            <div className="flex flex-col gap-2">
              <Label htmlFor="setup-username">Owner name</Label>
              <Input id="setup-username" autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="setup-password">Password</Label>
              <Input id="setup-password" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} />
              <Progress value={score} aria-label="Password strength" />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="setup-confirm">Confirm password</Label>
              <Input
                id="setup-confirm"
                type="password"
                autoComplete="new-password"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                aria-invalid={passwordMismatch ? 'true' : undefined}
                aria-describedby={passwordMismatch ? 'setup-error' : undefined}
                aria-errormessage={passwordMismatch ? 'setup-error' : undefined}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="setup-token">Setup token</Label>
              <Input id="setup-token" type="password" autoComplete="one-time-code" value={setupToken} onChange={(event) => setSetupToken(event.target.value)} />
            </div>
            {error ? (
              <Alert variant="destructive">
                <AlertTitle>Account setup failed</AlertTitle>
                <AlertDescription id="setup-error">{error}</AlertDescription>
              </Alert>
            ) : null}
            <Button disabled={pending || password.length < 12 || password !== confirm} type="submit">
              <KeyRound data-icon="inline-start" aria-hidden="true" />
              {pending ? 'Creating account' : 'Create owner account'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  )
}

function LoginScreen({ authStatus, onLogin }) {
  const [username, setUsername] = useState('admin')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  if (authStatus && !authStatus.configured) {
    return <OwnerSetupScreen onConfigured={onLogin} />
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setPending(true)
    try {
      await login(username, password)
      await onLogin()
    } catch (loginError) {
      setError(loginError.message)
    } finally {
      setPending(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <div className="mb-2 flex size-11 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <LockKeyhole aria-hidden="true" />
          </div>
          <CardTitle>YeneDesk Owner Console</CardTitle>
          <CardDescription>Sign in to manage setup, health, fixes, updates, and backups.</CardDescription>
        </CardHeader>
        <CardContent>
          <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
            <div className="flex flex-col gap-2">
              <Label htmlFor="username">Owner name</Label>
              <Input id="username" autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                aria-invalid={error ? 'true' : undefined}
                aria-describedby={error ? 'login-error' : undefined}
                aria-errormessage={error ? 'login-error' : undefined}
              />
            </div>
            {error ? (
              <Alert variant="destructive">
                <AlertTitle>Sign in failed</AlertTitle>
                <AlertDescription id="login-error">{error}</AlertDescription>
              </Alert>
            ) : null}
            <Button disabled={pending} type="submit">
              <KeyRound data-icon="inline-start" aria-hidden="true" />
              {pending ? 'Checking password' : 'Sign in'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  )
}

function Sidebar({ activeTab, onTabChange }) {
  return (
    <aside className="sidebar-rail flex min-h-screen flex-col gap-6 p-4">
      <div className="flex items-center gap-3 px-2">
        <div className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <Wrench aria-hidden="true" />
        </div>
        <div>
          <p className="text-sm font-semibold leading-none">YeneDesk</p>
          <p className="text-xs text-muted-foreground">Owner console</p>
        </div>
      </div>

      <nav className="flex flex-col gap-1" aria-label="Owner console">
        {navItems.map((item) => {
          const Icon = item.icon
          const isActive = activeTab === item.id
          return (
            <button
              key={item.id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'flex h-9 items-center gap-2 rounded-md px-2 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground',
                isActive && 'bg-background text-foreground shadow-sm',
              )}
              onClick={() => onTabChange(item.id)}
            >
              <Icon data-icon="inline-start" aria-hidden="true" />
              {item.label}
            </button>
          )
        })}
      </nav>

      <div className="mt-auto rounded-lg border bg-background p-3">
        <div className="mb-2 flex items-center gap-2 text-sm font-medium">
          <ShieldCheck data-icon="inline-start" aria-hidden="true" />
          Protected changes
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Secrets are write-only, every important change is recorded, and risky AI fixes require typed approval.
        </p>
      </div>
    </aside>
  )
}

function Header({ session, overview, onRefresh, onLogout, refreshing }) {
  return (
    <header className="sticky top-0 z-10 border-b bg-background/90 px-6 py-4 backdrop-blur">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-normal">YeneDesk Owner Console</h1>
          <p className="text-sm text-muted-foreground">{overview?.status?.sentence || 'Checking YeneDesk status'}</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline">Session until {formatDateTime(session?.expiresAt)}</Badge>
          <IconButton label="Refresh console" onClick={onRefresh} disabled={refreshing}>
            <RefreshCw data-icon="inline-start" className={cn(refreshing && 'animate-spin')} aria-hidden="true" />
          </IconButton>
          <IconButton label="Sign out" onClick={onLogout}>
            <LogOut data-icon="inline-start" aria-hidden="true" />
          </IconButton>
        </div>
      </div>
    </header>
  )
}

function StatusHero({ overview, onNavigate, onTestAi, onTestTelegram, busyAction }) {
  const status = overview?.status || {}
  const variant = status.level === 'red' ? 'destructive' : status.level === 'yellow' ? 'warning' : 'success'
  return (
    <Alert variant={variant}>
      <Sparkles data-icon="inline-start" aria-hidden="true" />
      <AlertTitle className="text-base">{status.sentence || 'Checking YeneDesk'}</AlertTitle>
      <AlertDescription>
        <div className="mt-2 flex flex-col gap-3">
          <p>{status.detail || 'The console is gathering the latest status.'}</p>
          <div className="flex flex-wrap gap-2">
            {status.level === 'red' || status.level === 'yellow' ? (
              <Button type="button" onClick={() => onNavigate('fixer')}>
                <LifeBuoy data-icon="inline-start" aria-hidden="true" />
                Fix this
              </Button>
            ) : null}
            <Button type="button" variant="outline" onClick={onTestTelegram} disabled={busyAction === 'telegram-test'}>
              <Send data-icon="inline-start" aria-hidden="true" />
              Test Telegram
            </Button>
            <Button type="button" variant="outline" onClick={onTestAi} disabled={busyAction === 'ai-test'}>
              <Zap data-icon="inline-start" aria-hidden="true" />
              Test AI
            </Button>
          </div>
        </div>
      </AlertDescription>
    </Alert>
  )
}

function MetricCard({ icon: Icon, label, value, detail, status }) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted">
              <Icon aria-hidden="true" />
            </div>
            <CardTitle className="text-sm">{label}</CardTitle>
          </div>
          {status ? <StatusBadge status={status} /> : null}
        </div>
      </CardHeader>
      <CardContent>
        <p className="break-words text-xl font-semibold leading-tight">{value}</p>
        <p className="mt-1 text-sm text-muted-foreground">{detail}</p>
      </CardContent>
    </Card>
  )
}

function Checklist({ steps = [], onNavigate }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>First-run checklist</CardTitle>
        <CardDescription>Everything needed to get from a fresh console to a working first bot message.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {steps.map((item) => (
          <button
            key={item.id}
            type="button"
            className="flex items-start justify-between gap-3 rounded-md border p-3 text-left transition-colors hover:bg-muted"
            onClick={() => onNavigate(item.target)}
          >
            <div className="min-w-0">
              <p className="text-sm font-medium">{item.title}</p>
              <p className="mt-1 text-xs text-muted-foreground">{item.detail}</p>
            </div>
            <StatusBadge status={item.status === 'complete' ? 'ok' : 'missing'} />
          </button>
        ))}
      </CardContent>
    </Card>
  )
}

function HomePage({ overview, onNavigate, actions, busyAction }) {
  return (
    <div className="flex flex-col gap-4">
      <StatusHero
        overview={overview}
        onNavigate={onNavigate}
        onTestAi={actions.testAi}
        onTestTelegram={actions.testTelegram}
        busyAction={busyAction}
      />

      <div className="metric-grid">
        <MetricCard
          icon={MessageCircle}
          label="Telegram"
          value={overview?.settings?.telegram?.configured ? 'Connected' : 'Needs setup'}
          detail={overview?.settings?.telegram?.allowedUserId ? `Allowed user ${overview.settings.telegram.allowedUserId}` : 'Add the bot token and approve yourself.'}
          status={overview?.settings?.telegram?.configured ? 'ok' : 'warning'}
        />
        <MetricCard
          icon={Bot}
          label="AI provider"
          value={overview?.settings?.ai?.providerName || 'Not connected'}
          detail={overview?.settings?.ai?.model || 'Pick a provider and paste a key.'}
          status={overview?.settings?.ai?.configured ? 'ok' : 'warning'}
        />
        <MetricCard
          icon={Wallet}
          label="AI cost"
          value={overview?.settings?.budget?.todayLabel || 'not tracked yet'}
          detail={overview?.settings?.budget?.capUsd ? `Monthly cap: $${overview.settings.budget.capUsd}` : 'Set a monthly cap before real usage.'}
          status={overview?.settings?.budget?.capUsd ? 'ok' : 'warning'}
        />
        <MetricCard
          icon={HardDrive}
          label="Backups"
          value={`${overview?.backups?.count || 0} saved`}
          detail={overview?.backups?.latest ? `Latest ${formatDateTime(overview.backups.latest.createdAt)}` : 'Take the first backup after setup.'}
          status={overview?.backups?.count ? 'ok' : 'warning'}
        />
      </div>

      <div className="dashboard-grid">
        <Checklist steps={overview?.onboarding?.steps || []} onNavigate={onNavigate} />
        <Card>
          <CardHeader>
            <CardTitle>Owner actions</CardTitle>
            <CardDescription>Common tasks without raw files, logs, or command lines.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {[
              ['Connect Telegram', 'Paste the BotFather token and send a test message.', 'settings', MessageCircle],
              ['Connect AI', 'Choose a provider, model, and budget cap.', 'settings', Zap],
              ['Ask AI to fix a problem', 'Generate a diagnostic bundle and paste the reply back.', 'fixer', LifeBuoy],
              ['Back up now', 'Save a restorable copy of the current settings.', 'backups', HardDrive],
            ].map(([title, detail, target, Icon]) => (
              <button key={title} type="button" className="flex items-start gap-3 rounded-md border p-3 text-left hover:bg-muted" onClick={() => onNavigate(target)}>
                <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted">
                  <Icon aria-hidden="true" />
                </div>
                <div>
                  <p className="text-sm font-medium">{title}</p>
                  <p className="text-xs text-muted-foreground">{detail}</p>
                </div>
              </button>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function SetupPage({ overview, onNavigate }) {
  const completed = overview?.onboarding?.completedCount || 0
  const total = overview?.onboarding?.totalCount || 6
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>First-run onboarding</CardTitle>
          <CardDescription>You will need a Telegram account, an AI API key, and, for a real server, a hosting account with a credit card.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">{completed} of {total} steps complete</p>
            <Badge variant={completed === total ? 'success' : 'warning'}>{completed === total ? 'Ready' : 'In progress'}</Badge>
          </div>
          <Progress value={(completed / total) * 100} aria-label="Onboarding progress" />
        </CardContent>
      </Card>
      <Checklist steps={overview?.onboarding?.steps || []} onNavigate={onNavigate} />
    </div>
  )
}

function SecretInput({ id, label, configured: isConfigured, value, onChange, placeholder = 'Leave blank to keep current value' }) {
  return (
    <div className="flex flex-col gap-2 rounded-md border p-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <Label htmlFor={id}>{label}</Label>
          <p className="mt-1 text-xs text-muted-foreground">{isConfigured ? 'Already saved. Paste a new value only if you want to replace it.' : 'Paste the value here.'}</p>
        </div>
        <StatusBadge status={isConfigured ? 'ok' : 'warning'} />
      </div>
      <Input id={id} type="password" autoComplete="off" placeholder={placeholder} value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  )
}

function TelegramWizard({ configEnv, overview, actions, busyAction }) {
  const [botToken, setBotToken] = useState('')
  const [webhookSecret, setWebhookSecret] = useState('')
  const [appBaseUrl, setAppBaseUrl] = useState('')
  const [allowedUserId, setAllowedUserId] = useState('')

  useEffect(() => {
    setBotToken('')
    setWebhookSecret('')
    setAppBaseUrl(fieldValue(configEnv, 'APP_BASE_URL'))
    setAllowedUserId(fieldValue(configEnv, 'TELEGRAM_ALLOWED_USER_ID'))
  }, [configEnv])

  function generateSecret() {
    const bytes = new Uint8Array(24)
    crypto.getRandomValues(bytes)
    setWebhookSecret(Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(''))
  }

  async function handleSave(event) {
    event.preventDefault()
    const values = {}
    if (botToken) values.TELEGRAM_BOT_TOKEN = botToken
    if (webhookSecret) values.TELEGRAM_WEBHOOK_SECRET = webhookSecret
    if (appBaseUrl !== fieldValue(configEnv, 'APP_BASE_URL')) values.APP_BASE_URL = appBaseUrl
    if (allowedUserId !== fieldValue(configEnv, 'TELEGRAM_ALLOWED_USER_ID')) values.TELEGRAM_ALLOWED_USER_ID = allowedUserId
    await actions.saveConfig(values)
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={handleSave}>
      <Card>
        <CardHeader>
          <CardTitle>Telegram bot</CardTitle>
          <CardDescription>Open Telegram, search for @BotFather, create a bot, and paste the token here.</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <SecretInput id="telegram-token" label="Bot token" configured={configured(configEnv, 'TELEGRAM_BOT_TOKEN')} value={botToken} onChange={setBotToken} />
          <div className="flex flex-col gap-2 rounded-md border p-3">
            <Label htmlFor="app-base-url">Public YeneDesk URL</Label>
            <Input id="app-base-url" value={appBaseUrl} placeholder="https://desk.example.com" onChange={(event) => setAppBaseUrl(event.target.value)} />
            <p className="text-xs text-muted-foreground">This is where Telegram sends messages for your bot.</p>
          </div>
          <div className="flex flex-col gap-2 rounded-md border p-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <Label htmlFor="webhook-secret">Webhook secret</Label>
                <p className="mt-1 text-xs text-muted-foreground">{configured(configEnv, 'TELEGRAM_WEBHOOK_SECRET') ? 'Already saved.' : 'Generate a secret before setting the webhook.'}</p>
              </div>
              <Button type="button" size="sm" variant="outline" onClick={generateSecret}>Generate</Button>
            </div>
            <Input id="webhook-secret" type="password" autoComplete="off" value={webhookSecret} onChange={(event) => setWebhookSecret(event.target.value)} />
          </div>
          <div className="flex flex-col gap-2 rounded-md border p-3">
            <Label htmlFor="allowed-user">Your Telegram user ID</Label>
            <Input id="allowed-user" value={allowedUserId} placeholder="123456789" onChange={(event) => setAllowedUserId(event.target.value)} />
            <p className="text-xs text-muted-foreground">Message your bot once, then approve the ID that appears in your bot logs or welcome response.</p>
          </div>
        </CardContent>
      </Card>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busyAction === 'config'}>
          <KeyRound data-icon="inline-start" aria-hidden="true" />
          Save Telegram settings
        </Button>
        <Button type="button" variant="outline" onClick={actions.setWebhook} disabled={busyAction === 'telegram-webhook'}>
          <MessageCircle data-icon="inline-start" aria-hidden="true" />
          Set webhook
        </Button>
        <Button type="button" variant="outline" onClick={actions.testTelegram} disabled={busyAction === 'telegram-test'}>
          <Send data-icon="inline-start" aria-hidden="true" />
          Send test message
        </Button>
      </div>
      <KeyValueGrid
        items={[
          ['Expected webhook', overview?.settings?.telegram?.webhookUrl || 'Add the public URL first'],
          ['Telegram status', overview?.settings?.telegram?.webhookInfo?.url || overview?.settings?.telegram?.webhookInfo?.error || 'Not checked yet'],
        ]}
      />
    </form>
  )
}

function AiWizard({ configEnv, overview, actions, busyAction }) {
  const providers = overview?.settings?.providers || EMPTY_PROVIDERS
  const [provider, setProvider] = useState('')
  const [model, setModel] = useState('')
  const [baseURL, setBaseURL] = useState('')
  const [apiKey, setApiKey] = useState('')

  useEffect(() => {
    const active = overview?.settings?.ai?.provider || fieldValue(configEnv, 'AI_PROVIDER') || 'fireworks'
    const providerExists = providers.some((item) => item.id === active)
    setProvider(providerExists || !providers.length ? active : providers[0].id)
    setModel(fieldValue(configEnv, 'AI_MODEL') || overview?.settings?.ai?.model || '')
    setBaseURL(fieldValue(configEnv, 'AI_BASE_URL') || overview?.settings?.ai?.baseURL || '')
    setApiKey('')
  }, [configEnv, overview, providers])

  const selected = providers.find((item) => item.id === provider)
  const keyEnv = selected?.defaults?.apiKeyEnv || 'AI_API_KEY'

  function selectProvider(id) {
    const next = providers.find((item) => item.id === id)
    setProvider(id)
    setModel(next?.defaults?.model || '')
    setBaseURL(next?.defaults?.baseURL || '')
  }

  function focusProvider(id) {
    window.requestAnimationFrame(() => {
      document.querySelector(`[data-provider-id="${id}"]`)?.focus()
    })
  }

  function handleProviderKeyDown(event) {
    if (!providers.length) return

    const currentIndex = Math.max(0, providers.findIndex((item) => item.id === provider))
    const lastIndex = providers.length - 1
    let nextIndex = currentIndex

    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') nextIndex = currentIndex === lastIndex ? 0 : currentIndex + 1
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') nextIndex = currentIndex === 0 ? lastIndex : currentIndex - 1
    else if (event.key === 'Home') nextIndex = 0
    else if (event.key === 'End') nextIndex = lastIndex
    else return

    event.preventDefault()
    const nextProvider = providers[nextIndex]
    selectProvider(nextProvider.id)
    focusProvider(nextProvider.id)
  }

  async function handleSave(event) {
    event.preventDefault()
    const values = { AI_PROVIDER: provider, AI_MODEL: model, AI_BASE_URL: baseURL }
    if (apiKey && keyEnv) values[keyEnv] = apiKey
    await actions.saveConfig(values)
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={handleSave}>
      <Card>
        <CardHeader>
          <CardTitle>AI provider</CardTitle>
          <CardDescription>Pick the provider you pay for, paste a key, and send one test request.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3" role="radiogroup" aria-label="AI provider" onKeyDown={handleProviderKeyDown}>
            {providers.map((item) => (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={provider === item.id ? 'true' : 'false'}
                tabIndex={provider === item.id ? 0 : -1}
                data-provider-id={item.id}
                className={cn('rounded-md border p-3 text-left transition-colors hover:bg-muted', provider === item.id && 'border-primary bg-muted')}
                onClick={() => selectProvider(item.id)}
              >
                <p className="text-sm font-medium">{item.name}</p>
                <p className="mt-1 text-xs text-muted-foreground">{item.estimate}</p>
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="flex flex-col gap-2 rounded-md border p-3">
              <Label htmlFor="ai-model">Model</Label>
              <Input id="ai-model" value={model} onChange={(event) => setModel(event.target.value)} />
            </div>
            <div className="flex flex-col gap-2 rounded-md border p-3">
              <Label htmlFor="ai-base-url">Provider URL</Label>
              <Input id="ai-base-url" value={baseURL} onChange={(event) => setBaseURL(event.target.value)} />
            </div>
          </div>
          <SecretInput
            id="ai-key"
            label={`${selected?.name || provider} API key`}
            configured={configured(configEnv, keyEnv)}
            value={apiKey}
            onChange={setApiKey}
          />
          {selected?.url ? (
            <a className="text-sm text-primary underline-offset-4 hover:underline" href={selected.url} target="_blank" rel="noreferrer">
              Open {selected.name} key page
            </a>
          ) : null}
        </CardContent>
      </Card>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busyAction === 'config'}>
          <KeyRound data-icon="inline-start" aria-hidden="true" />
          Save AI settings
        </Button>
        <Button type="button" variant="outline" onClick={actions.testAi} disabled={busyAction === 'ai-test'}>
          <Zap data-icon="inline-start" aria-hidden="true" />
          Send test request
        </Button>
      </div>
    </form>
  )
}

function UsersWizard({ configEnv, actions, busyAction }) {
  const [allowedUserId, setAllowedUserId] = useState('')

  useEffect(() => {
    setAllowedUserId(fieldValue(configEnv, 'TELEGRAM_ALLOWED_USER_ID'))
  }, [configEnv])

  async function handleSave(event) {
    event.preventDefault()
    await actions.saveConfig({ TELEGRAM_ALLOWED_USER_ID: allowedUserId })
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={handleSave}>
      <Card>
        <CardHeader>
          <CardTitle>Allowed Telegram users</CardTitle>
          <CardDescription>Only approved Telegram users can talk to your YeneDesk bot.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid gap-3 md:grid-cols-[1fr_auto]">
            <div>
              <Label htmlFor="users-allowed-user" className="sr-only">Telegram user ID</Label>
              <Input id="users-allowed-user" value={allowedUserId} placeholder="Telegram user ID" onChange={(event) => setAllowedUserId(event.target.value)} />
            </div>
            <Button type="submit" disabled={busyAction === 'config'}>
              <UserPlus data-icon="inline-start" aria-hidden="true" />
              Save user
            </Button>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>User</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Last active</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {fieldValue(configEnv, 'TELEGRAM_ALLOWED_USER_ID') ? (
                <TableRow>
                  <TableCell>{fieldValue(configEnv, 'TELEGRAM_ALLOWED_USER_ID')}</TableCell>
                  <TableCell><StatusBadge status="ok" /></TableCell>
                  <TableCell>Not tracked yet</TableCell>
                </TableRow>
              ) : (
                <TableRow>
                  <TableCell colSpan={3} className="text-center text-muted-foreground">No allowed users yet.</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </form>
  )
}

function DomainWizard({ configEnv, actions, busyAction }) {
  const [url, setUrl] = useState('')

  useEffect(() => {
    setUrl(fieldValue(configEnv, 'APP_BASE_URL'))
  }, [configEnv])

  async function handleSave(event) {
    event.preventDefault()
    await actions.saveConfig({ APP_BASE_URL: url })
  }

  return (
    <form className="dashboard-grid" onSubmit={handleSave}>
      <Card>
        <CardHeader>
          <CardTitle>Domain & HTTPS</CardTitle>
          <CardDescription>Use the temporary URL first. Add a real domain when you are ready.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <Label htmlFor="domain-url">Public URL</Label>
          <Input id="domain-url" value={url} placeholder="https://desk.yourdomain.com" onChange={(event) => setUrl(event.target.value)} />
          <Button type="submit" disabled={busyAction === 'config'}>
            <Globe2 data-icon="inline-start" aria-hidden="true" />
            Save URL
          </Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>What to add at your domain host</CardTitle>
          <CardDescription>After your server has a public address, add one record.</CardDescription>
        </CardHeader>
        <CardContent className="rounded-md border bg-muted/45 p-3 text-sm">
          Add an A record for your chosen name and point it at the server address shown by your hosting provider.
        </CardContent>
      </Card>
    </form>
  )
}

function BudgetWizard({ configEnv, overview, actions, busyAction }) {
  const [cap, setCap] = useState('')
  const [fallback, setFallback] = useState('')
  const [mode, setMode] = useState('downgrade')
  const [alerts, setAlerts] = useState(false)

  useEffect(() => {
    setCap(fieldValue(configEnv, 'AI_MONTHLY_BUDGET_USD'))
    setFallback(fieldValue(configEnv, 'AI_BUDGET_FALLBACK_MODEL'))
    setMode(fieldValue(configEnv, 'AI_BUDGET_MODE') || 'downgrade')
    setAlerts(['true', '1', 'yes', 'on'].includes(fieldValue(configEnv, 'TELEGRAM_ALERTS_ENABLED').toLowerCase()))
  }, [configEnv])

  async function handleSave(event) {
    event.preventDefault()
    await actions.saveConfig({
      AI_MONTHLY_BUDGET_USD: cap,
      AI_BUDGET_FALLBACK_MODEL: fallback,
      AI_BUDGET_MODE: mode,
      TELEGRAM_ALERTS_ENABLED: alerts ? 'true' : 'false',
    })
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={handleSave}>
      <Card>
        <CardHeader>
          <CardTitle>Budget caps</CardTitle>
          <CardDescription>Set a monthly AI spend limit and choose what happens when it is reached.</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="flex flex-col gap-2 rounded-md border p-3">
            <Label htmlFor="budget-cap">Monthly cap in dollars</Label>
            <Input id="budget-cap" inputMode="decimal" value={cap} placeholder="20" onChange={(event) => setCap(event.target.value)} />
          </div>
          <div className="flex flex-col gap-2 rounded-md border p-3">
            <Label htmlFor="fallback-model">Fallback model</Label>
            <Input id="fallback-model" value={fallback} placeholder={overview?.settings?.ai?.model || 'smaller model'} onChange={(event) => setFallback(event.target.value)} />
          </div>
          <div className="flex flex-col gap-2 rounded-md border p-3">
            <Label htmlFor="budget-mode">When the cap is reached</Label>
            <NativeSelect id="budget-mode" value={mode} onChange={setMode}>
              <option value="downgrade">Switch to fallback model</option>
              <option value="hard-stop">Stop answering until next month</option>
              <option value="notify-only">Warn me only</option>
            </NativeSelect>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-md border p-3">
            <div>
              <p className="text-sm font-medium">Tell me on Telegram when something breaks</p>
              <p className="text-xs text-muted-foreground">A single plain-language alert goes to the allowed user.</p>
            </div>
            <Switch checked={alerts} onCheckedChange={setAlerts} aria-label="Telegram alerts" />
          </div>
        </CardContent>
      </Card>
      <Button type="submit" disabled={busyAction === 'config'}>
        <Wallet data-icon="inline-start" aria-hidden="true" />
        Save budget
      </Button>
    </form>
  )
}

function SettingsPage({ configEnv, overview, actions, busyAction }) {
  const [active, setActive] = useState('telegram')
  const page = {
    telegram: <TelegramWizard configEnv={configEnv} overview={overview} actions={actions} busyAction={busyAction} />,
    ai: <AiWizard configEnv={configEnv} overview={overview} actions={actions} busyAction={busyAction} />,
    users: <UsersWizard configEnv={configEnv} actions={actions} busyAction={busyAction} />,
    domain: <DomainWizard configEnv={configEnv} actions={actions} busyAction={busyAction} />,
    budget: <BudgetWizard configEnv={configEnv} overview={overview} actions={actions} busyAction={busyAction} />,
  }[active]

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        {settingsTabs.map((item) => {
          const Icon = item.icon
          return (
            <Button key={item.id} type="button" variant={active === item.id ? 'default' : 'outline'} onClick={() => setActive(item.id)}>
              <Icon data-icon="inline-start" aria-hidden="true" />
              {item.label}
            </Button>
          )
        })}
      </div>
      {page}
    </div>
  )
}

function KeyValueGrid({ items }) {
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
      {items.map(([label, value]) => (
        <div key={label} className="rounded-md border p-3">
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="mt-1 break-words text-sm font-medium">{String(value || 'Not set')}</p>
        </div>
      ))}
    </div>
  )
}

function InstallPage({ overview, actions, busyAction }) {
  const [target, setTarget] = useState('vps')
  const [instructions, setInstructions] = useState(null)

  async function createInstructions(nextTarget = target) {
    const result = await actions.createEnrollment(nextTarget)
    setInstructions(result.instructions)
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Where should YeneDesk live?</CardTitle>
          <CardDescription>Use this computer for trying it. Use a small server for real daily use. Docker is for owners who already use Docker Desktop.</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {[
            ['local', 'On my computer', 'Free and easiest for trying YeneDesk.', Server],
            ['vps', 'On a server', 'Best for real use; the smallest server is enough.', Cloud],
            ['docker', 'In Docker', 'Use this if Docker Desktop is already familiar.', Bot],
          ].map(([id, title, detail, Icon]) => (
            <button
              key={id}
              type="button"
              className={cn('rounded-md border p-4 text-left hover:bg-muted', target === id && 'border-primary bg-muted')}
              onClick={() => {
                setTarget(id)
                setInstructions(null)
              }}
            >
              <Icon className="mb-3" aria-hidden="true" />
              <p className="text-sm font-medium">{title}</p>
              <p className="mt-1 text-xs text-muted-foreground">{detail}</p>
            </button>
          ))}
        </CardContent>
      </Card>

      <div className="dashboard-grid">
        <Card>
          <CardHeader>
            <CardTitle>{target === 'vps' ? 'Server setup' : target === 'docker' ? 'Docker setup' : 'Computer setup'}</CardTitle>
            <CardDescription>
              {target === 'vps'
                ? 'Create an Ubuntu 22.04 server and paste the generated text into the provider User Data box.'
                : target === 'docker'
                  ? 'Copy the generated command into Docker Desktop or a command window.'
                  : 'Copy the installer command into Terminal on Mac or Command Prompt on Windows.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <Button type="button" onClick={() => createInstructions()} disabled={busyAction === 'enrollment'}>
              <Copy data-icon="inline-start" aria-hidden="true" />
              Generate setup text
            </Button>
            {instructions ? (
              <div className="rounded-md border">
                <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
                  <p className="text-sm font-medium">{instructions.title}</p>
                  <Button type="button" size="sm" variant="outline" onClick={() => copyToClipboard(instructions.script)}>
                    <Copy data-icon="inline-start" aria-hidden="true" />
                    Copy
                  </Button>
                </div>
                <pre className="max-h-96 overflow-auto p-3 text-xs leading-relaxed text-muted-foreground">{instructions.script}</pre>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Progress</CardTitle>
            <CardDescription>The console waits for the new YeneDesk instance to connect.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {(instructions?.checkpoints || ['Choose a place', 'Generate setup text', 'Wait for connection']).map((item, index) => (
              <div key={item} className="flex items-center gap-3 rounded-md border p-3">
                <div className="flex size-7 items-center justify-center rounded-md bg-muted text-xs font-medium">{index + 1}</div>
                <p className="text-sm">{item}</p>
              </div>
            ))}
            <Separator />
            <KeyValueGrid
              items={[
                ['Local status', overview?.install?.local?.detail || 'Not checked'],
                ['Server status', overview?.install?.vps?.detail || 'Not connected yet'],
              ]}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function FixerPage({ actions, busyAction }) {
  const [bundle, setBundle] = useState(null)
  const [reply, setReply] = useState('')
  const [suggestion, setSuggestion] = useState(null)
  const [confirmation, setConfirmation] = useState('')
  const [result, setResult] = useState('')

  async function generateBundle() {
    const next = await actions.createBundle()
    setBundle(next)
    setSuggestion(null)
    setResult('')
  }

  function downloadBundle() {
    if (!bundle?.markdown) return
    const blob = new Blob([bundle.markdown], { type: 'text/markdown' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = bundle.filename || 'yenedesk-diagnostic.md'
    anchor.click()
    URL.revokeObjectURL(url)
  }

  async function parseReply() {
    const parsed = await actions.parseFixer(reply)
    setSuggestion(parsed.suggestion)
    setConfirmation('')
    setResult('')
  }

  async function applySuggestion() {
    const applied = await actions.applyFixer(suggestion, confirmation)
    setResult(applied.ok ? 'The fix was applied. A fresh health check is running now.' : 'The fix was not applied.')
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>AI Fixer</CardTitle>
          <CardDescription>Generate a short diagnostic bundle, paste it into your AI assistant, then paste the answer back here.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={generateBundle} disabled={busyAction === 'bundle'}>
              <LifeBuoy data-icon="inline-start" aria-hidden="true" />
              Generate diagnostic bundle
            </Button>
            <Button type="button" variant="outline" disabled={!bundle?.markdown} onClick={() => copyToClipboard(bundle.markdown)}>
              <Copy data-icon="inline-start" aria-hidden="true" />
              Copy
            </Button>
            <Button type="button" variant="outline" disabled={!bundle?.markdown} onClick={downloadBundle}>
              <Download data-icon="inline-start" aria-hidden="true" />
              Download
            </Button>
          </div>
          {bundle?.markdown ? (
            <TextArea className="min-h-64 font-mono text-xs" readOnly value={bundle.markdown} aria-label="Diagnostic bundle markdown" />
          ) : (
            <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">No diagnostic bundle generated yet.</div>
          )}
        </CardContent>
      </Card>

      <div className="dashboard-grid">
        <Card>
          <CardHeader>
            <CardTitle>Paste the AI reply</CardTitle>
            <CardDescription>The console will look for a dashboard settings change, a unified diff, safe checks, or an explanation.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <TextArea className="min-h-64" value={reply} onChange={(event) => setReply(event.target.value)} placeholder="Paste what Claude, ChatGPT, or Cursor said…" aria-label="AI reply" />
            <Button type="button" onClick={parseReply} disabled={!reply.trim() || busyAction === 'fixer-parse'}>
              <ClipboardPaste data-icon="inline-start" aria-hidden="true" />
              Read AI reply
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Suggested action</CardTitle>
            <CardDescription>Nothing runs unless it matches an allowed dashboard action.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {suggestion ? (
              <>
                <Alert variant={suggestion.kind === 'code_diff' ? 'warning' : 'default'}>
                  <AlertTitle>{suggestion.title}</AlertTitle>
                  <AlertDescription>{suggestion.summary}</AlertDescription>
                </Alert>
                {suggestion.kind === 'config_change' ? (
                  <div className="flex flex-col gap-2">
                    {Object.entries(suggestion.changes || {}).map(([key, value]) => (
                      <div key={key} className="rounded-md border p-3">
                        <p className="text-sm font-medium">{key.replaceAll('_', ' ').toLowerCase()}</p>
                        <p className="mt-1 break-words text-sm text-muted-foreground">{value}</p>
                      </div>
                    ))}
                  </div>
                ) : null}
                {suggestion.kind === 'code_diff' ? (
                  <div className="rounded-md border">
                    <div className="border-b px-3 py-2 text-sm font-medium">{suggestion.files?.join(', ') || 'Code diff'}</div>
                    <pre className="max-h-72 overflow-auto p-3 text-xs text-muted-foreground">{suggestion.diff}</pre>
                  </div>
                ) : null}
                {suggestion.kind === 'diagnostic_steps' ? (
                  <div className="flex flex-col gap-2">
                    {(suggestion.steps || []).map((step) => <div key={step.id} className="rounded-md border p-3 text-sm">{step.label}</div>)}
                  </div>
                ) : null}
                {suggestion.confirmationPhrase ? (
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="fix-confirmation">Type {suggestion.confirmationPhrase}</Label>
                    <Input id="fix-confirmation" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
                    <Button type="button" onClick={applySuggestion} disabled={confirmation !== suggestion.confirmationPhrase || busyAction === 'fixer-apply'}>
                      <FileDiff data-icon="inline-start" aria-hidden="true" />
                      Apply and check
                    </Button>
                  </div>
                ) : null}
                {result ? <Alert><AlertTitle>Fix applied</AlertTitle><AlertDescription>{result}</AlertDescription></Alert> : null}
              </>
            ) : (
              <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">Paste an AI reply and click Read AI reply.</div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function UpdatesPage({ overview, actions, busyAction }) {
  return (
    <div className="dashboard-grid">
      <Card>
        <CardHeader>
          <CardTitle>Update YeneDesk</CardTitle>
          <CardDescription>One-button updates use the existing release machinery and keep the previous version as last known good.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <KeyValueGrid
            items={[
              ['Current version', overview?.update?.currentVersion || 'unknown'],
              ['Branch', overview?.update?.branch || 'unknown'],
              ['Last update', overview?.update?.latestDeploy ? formatDateTime(overview.update.latestDeploy.finishedAt || overview.update.latestDeploy.createdAt) : 'No update recorded'],
              ['Release feed', overview?.update?.available ? 'New version available' : 'Not connected yet'],
            ]}
          />
          <Alert variant="warning">
            <AlertTitle>Release feed not connected</AlertTitle>
            <AlertDescription>{overview?.update?.changelog}</AlertDescription>
          </Alert>
          <Button type="button" variant="outline" onClick={actions.backupConfig} disabled={busyAction === 'backup-env'}>
            <HardDrive data-icon="inline-start" aria-hidden="true" />
            Back up before updating
          </Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Auto-rollback path</CardTitle>
          <CardDescription>If a future update fails the health check, the console will restore the last known good version automatically.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {['Take backup', 'Install new version', 'Run health check', 'Keep or restore previous version'].map((item, index) => (
            <div key={item} className="flex items-center gap-3 rounded-md border p-3">
              <div className="flex size-7 items-center justify-center rounded-md bg-muted text-xs font-medium">{index + 1}</div>
              <p className="text-sm">{item}</p>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}

function BackupsPage({ backups, actions, busyAction }) {
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Backups</CardTitle>
            <CardDescription>Save and restore the settings that let YeneDesk connect to Telegram and AI.</CardDescription>
          </div>
          <Button type="button" variant="outline" onClick={actions.backupConfig} disabled={busyAction === 'backup-env'}>
            <HardDrive data-icon="inline-start" aria-hidden="true" />
            Back up now
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Created</TableHead>
              <TableHead>Reason</TableHead>
              <TableHead>Size</TableHead>
              <TableHead className="text-right">Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(backups?.configBackups || []).length ? backups.configBackups.map((backup) => (
              <TableRow key={backup.id}>
                <TableCell>{formatDateTime(backup.createdAt)}</TableCell>
                <TableCell>{backup.reason}</TableCell>
                <TableCell>{formatBytes(backup.sizeBytes)}</TableCell>
                <TableCell className="text-right">
                  <Button type="button" size="sm" variant="outline" onClick={() => actions.restoreBackup(backup.path)}>
                    <RotateCcw data-icon="inline-start" aria-hidden="true" />
                    Restore
                  </Button>
                </TableCell>
              </TableRow>
            )) : (
              <TableRow>
                <TableCell colSpan={4} className="text-center text-muted-foreground">No backups yet.</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  )
}

function SecurityPage({ overview }) {
  return (
    <div className="dashboard-grid">
      <Card>
        <CardHeader>
          <CardTitle>Security</CardTitle>
          <CardDescription>Your account is protected by password login, server-side sessions, write-only secrets, and an audit record.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {[
            ['Password login', 'Enabled for the owner console.', 'ok'],
            ['2FA', 'Planned: required before applying risky AI code fixes.', 'warning'],
            ['Secrets', 'Secret values are never shown again after save.', 'ok'],
            ['Audit', 'Important owner actions are recorded automatically.', 'ok'],
          ].map(([label, detail, status]) => (
            <div key={label} className="flex items-center justify-between gap-3 rounded-md border p-3">
              <div>
                <p className="text-sm font-medium">{label}</p>
                <p className="text-xs text-muted-foreground">{detail}</p>
              </div>
              <StatusBadge status={status} />
            </div>
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Alerts</CardTitle>
          <CardDescription>Breakage alerts are intentionally simple.</CardDescription>
        </CardHeader>
        <CardContent className="flex items-center justify-between rounded-md border p-3">
          <div>
            <p className="text-sm font-medium">Tell me on Telegram when something breaks</p>
            <p className="text-xs text-muted-foreground">Change this from Settings, then Telegram.</p>
          </div>
          <Badge variant={overview?.settings?.alerts?.telegramEnabled ? 'success' : 'warning'}>
            {overview?.settings?.alerts?.telegramEnabled ? 'On' : 'Off'}
          </Badge>
        </CardContent>
      </Card>
    </div>
  )
}

function Dashboard({ state, activeTab, setActiveTab, onRefresh, onLogout, refreshing, actions, busyAction, error }) {
  const { session, overview, configEnv, backups } = state
  const page = {
    home: <HomePage overview={overview} onNavigate={setActiveTab} actions={actions} busyAction={busyAction} />,
    setup: <SetupPage overview={overview} onNavigate={setActiveTab} />,
    settings: <SettingsPage configEnv={configEnv} overview={overview} actions={actions} busyAction={busyAction} />,
    install: <InstallPage overview={overview} actions={actions} busyAction={busyAction} />,
    fixer: <FixerPage actions={actions} busyAction={busyAction} />,
    updates: <UpdatesPage overview={overview} actions={actions} busyAction={busyAction} />,
    backups: <BackupsPage backups={backups} actions={actions} busyAction={busyAction} />,
    security: <SecurityPage overview={overview} />,
  }[activeTab]

  return (
    <div className="admin-shell">
      <Sidebar activeTab={activeTab} onTabChange={setActiveTab} />
      <div className="min-w-0">
        <Header session={session} overview={overview} onRefresh={onRefresh} onLogout={onLogout} refreshing={refreshing} />
        <main className="flex flex-col gap-4 p-6">
          <div className="lg:hidden">
            <NativeSelect value={activeTab} onChange={setActiveTab} aria-label="Console page">
              {navItems.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </NativeSelect>
          </div>
          {error ? (
            <Alert variant="destructive">
              <AlertTriangle data-icon="inline-start" aria-hidden="true" />
              <AlertTitle>Request failed</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
          {page}
        </main>
      </div>
    </div>
  )
}

export default function App() {
  const [authStatus, setAuthStatus] = useState(null)
  const [session, setSession] = useState(null)
  const [overview, setOverview] = useState(null)
  const [configEnv, setConfigEnv] = useState(null)
  const [backups, setBackups] = useState(null)
  const [activeTab, setActiveTab] = useState(() => {
    const hash = window.location.hash.replace(/^#/, '')
    return navItems.some((item) => item.id === hash) ? hash : 'home'
  })
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [busyAction, setBusyAction] = useState('')
  const [error, setError] = useState('')

  async function loadOwnerData() {
    const [ownerData, backupData] = await Promise.all([getOwnerOverview(), getBackups()])
    setOverview(ownerData.overview)
    setConfigEnv(ownerData.configEnv)
    setBackups(backupData)
  }

  async function refreshAll() {
    setRefreshing(true)
    setError('')
    try {
      await loadOwnerData()
    } catch (refreshError) {
      if (refreshError.status === 401) setSession(null)
      else setError(refreshError.message)
    } finally {
      setRefreshing(false)
    }
  }

  async function bootstrap() {
    setLoading(true)
    try {
      const status = await getAuthStatus()
      setAuthStatus(status.auth)
      if (!status.auth?.configured) return
      const current = await getSession()
      setSession(current.session)
      if (current.session) await loadOwnerData()
    } catch (bootstrapError) {
      if (bootstrapError.body?.auth) setAuthStatus(bootstrapError.body.auth)
      if (bootstrapError.status !== 401 && bootstrapError.status !== 503) setError(bootstrapError.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    bootstrap()
    // The initial bootstrap intentionally runs once on app mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (window.location.hash !== `#${activeTab}`) {
      window.history.replaceState(null, '', `#${activeTab}`)
    }
  }, [activeTab])

  useEffect(() => {
    const onHashChange = () => {
      const hash = window.location.hash.replace(/^#/, '')
      if (navItems.some((item) => item.id === hash)) setActiveTab(hash)
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  useEffect(() => {
    if (!session) return undefined
    const timer = setInterval(refreshAll, 30_000)
    return () => clearInterval(timer)
    // Refresh cadence follows the current signed-in session only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session])

  async function runAction(key, fn, options = {}) {
    setBusyAction(key)
    setError('')
    try {
      const result = await fn()
      if (options.refresh !== false) await refreshAll()
      return result
    } catch (actionError) {
      setError(actionError.message)
      throw actionError
    } finally {
      setBusyAction('')
    }
  }

  const actions = {
    saveConfig(values) {
      if (!Object.keys(values || {}).length) return Promise.resolve(null)
      return runAction('config', () => saveEnvConfig(values))
    },
    testTelegram() {
      return runAction('telegram-test', testTelegramMessage)
    },
    testAi() {
      return runAction('ai-test', testAiProvider)
    },
    setWebhook() {
      return runAction('telegram-webhook', ownerSetTelegramWebhook)
    },
    backupConfig() {
      return runAction('backup-env', () => backupEnv('owner-manual'))
    },
    restoreBackup(path) {
      if (!window.confirm('Restore this settings backup? A backup of the current settings will be taken first.')) return Promise.resolve(null)
      return runAction('restore-env', () => restoreEnvBackup(path))
    },
    createEnrollment(target) {
      return runAction('enrollment', () => createOwnerEnrollment(target), { refresh: false })
    },
    createBundle() {
      return runAction('bundle', createDiagnosticBundle, { refresh: false })
    },
    parseFixer(reply) {
      return runAction('fixer-parse', () => parseAiFixerReply(reply), { refresh: false })
    },
    applyFixer(suggestion, confirmation) {
      return runAction('fixer-apply', () => applyAiFixerSuggestion(suggestion, confirmation))
    },
  }

  async function handleLogin() {
    const current = await getSession()
    setAuthStatus(current.auth)
    setSession(current.session)
    if (current.session) await refreshAll()
  }

  async function handleLogout() {
    await logout()
    setSession(null)
    setOverview(null)
    setConfigEnv(null)
    setBackups(null)
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex items-center gap-3 text-sm text-muted-foreground" role="status" aria-live="polite">
          <Sparkles className="animate-pulse" aria-hidden="true" />
          Loading owner console
        </div>
      </main>
    )
  }

  if (!session) {
    return <LoginScreen authStatus={authStatus} onLogin={handleLogin} />
  }

  return (
    <TooltipProvider>
      <Dashboard
        state={{ session, overview, configEnv, backups }}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onRefresh={refreshAll}
        onLogout={handleLogout}
        refreshing={refreshing}
        actions={actions}
        busyAction={busyAction}
        error={error}
      />
    </TooltipProvider>
  )
}
