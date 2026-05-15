import { useCallback, useEffect, useState } from 'react'
import {
  Bot,
  CloudSun,
  Database,
  Download,
  KeyRound,
  LockKeyhole,
  Loader2,
  MapPin,
  Moon,
  RefreshCcw,
  Save,
  Shield,
  Sun,
} from 'lucide-react'
import { PageHeader } from '@/components/app/PageHeader'
import { SectionCard } from '@/components/app/SectionCard'
import { SegmentedControl } from '@/components/app/SegmentedControl'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/components/AuthProvider'
import { useTheme } from '@/components/use-theme'
import { useToast } from '@/components/ui/use-toast'
import { apiJson, apiJsonRequest } from '@/lib/api'

const EMPTY_CONFIG = {
  ai: {
    provider: '',
    adapter: '',
    model: '',
    baseURL: '',
    configured: false,
    apiKeyConfigured: false,
    apiKeyEnvName: 'AI_API_KEY',
  },
  telegram: {
    configured: false,
    botTokenSet: false,
    allowedUserIdSet: false,
    webhookSecretSet: false,
    appBaseUrlSet: false,
    webhookUrl: null,
  },
}

const SETTINGS_SECTIONS = [
  { id: 'workspace', label: 'Workspace' },
  { id: 'core', label: 'Core' },
  { id: 'backups', label: 'Backups' },
  { id: 'integrations', label: 'Integrations' },
  { id: 'security', label: 'Security' },
]

const DEFAULT_CORE_SETTINGS = {
  'user.timezone': 'UTC',
  'user.locale': 'en',
  'finance.currency': 'USD',
  'journal.prompt': 'What happened today? What did you learn?',
  'backup.schedule': 'off',
}

function getSourceLabel(source) {
  if (source === 'saved') return 'Saved in workspace'
  if (source === 'env') return 'Using environment value'
  return 'Not set'
}

function getProviderLabel(provider) {
  const value = String(provider || '').trim()
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : 'Not set'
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
  disabled = false,
  hint,
  source,
  statusLabel,
  action,
}) {
  const meta = [statusLabel, source ? getSourceLabel(source) : null].filter(Boolean)

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor={id}>{label}</Label>
        {action ? <div className="flex items-center gap-2">{action}</div> : null}
      </div>
      <Input
        id={id}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        type={type}
        disabled={disabled}
        autoComplete={type === 'password' ? 'new-password' : 'off'}
      />
      {meta.length || hint ? (
        <div className="space-y-1 text-xs text-muted-foreground">
          {meta.length ? <p>{meta.join(' · ')}</p> : null}
          {hint ? <p>{hint}</p> : null}
        </div>
      ) : null}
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
  const { session, status } = useAuth()
  const { toast } = useToast()
  const [activeSection, setActiveSection] = useState('workspace')
  const [config, setConfig] = useState(EMPTY_CONFIG)
  const [isLoadingConfig, setIsLoadingConfig] = useState(true)
  const [configError, setConfigError] = useState('')
  const [webhookInfo, setWebhookInfo] = useState(null)
  const [webhookError, setWebhookError] = useState('')
  const [isLoadingWebhookInfo, setIsLoadingWebhookInfo] = useState(false)
  const [weatherLocation, setWeatherLocation] = useState({
    location: '',
    latitude: '',
    longitude: '',
    timezone: '',
  })
  const [isLoadingWeather, setIsLoadingWeather] = useState(true)
  const [isSavingWeather, setIsSavingWeather] = useState(false)
  const [weatherSearch, setWeatherSearch] = useState('')
  const [isSearchingCity, setIsSearchingCity] = useState(false)
  const [cityResults, setCityResults] = useState([])
  const [coreSettings, setCoreSettings] = useState(DEFAULT_CORE_SETTINGS)
  const [isLoadingCoreSettings, setIsLoadingCoreSettings] = useState(true)
  const [isSavingCoreSettings, setIsSavingCoreSettings] = useState(false)
  const [backups, setBackups] = useState([])
  const [backupPassphrase, setBackupPassphrase] = useState('')
  const [isLoadingBackups, setIsLoadingBackups] = useState(true)
  const [isCreatingBackup, setIsCreatingBackup] = useState(false)

  const applyConfig = useCallback((nextConfig) => {
    setConfig({
      ...EMPTY_CONFIG,
      ...nextConfig,
      ai: {
        ...EMPTY_CONFIG.ai,
        ...nextConfig.ai,
      },
      telegram: {
        ...EMPTY_CONFIG.telegram,
        ...nextConfig.telegram,
      },
    })
  }, [])

  const fetchConfig = useCallback(async ({ silent = false, signal } = {}) => {
    try {
      if (!silent) setIsLoadingConfig(true)
      setConfigError('')

      const data = await apiJson('/api/integrations/status', { signal }, 'Failed to load integration status')
      if (signal?.aborted) return null

      applyConfig(data)
      return data
    } catch (error) {
      if (error.name === 'AbortError') return null

      setConfigError(error.message)
      if (!silent) toast.error('Failed to load settings', error.message)
      return null
    } finally {
      if (!silent && !signal?.aborted) setIsLoadingConfig(false)
    }
  }, [applyConfig, toast])

  const loadWebhookInfo = useCallback(async ({ silent = false, signal } = {}) => {
    try {
      setIsLoadingWebhookInfo(true)
      setWebhookError('')

      const data = await apiJson('/api/integrations/telegram/webhook', { signal }, 'Failed to load webhook status')
      if (signal?.aborted) return null

      setWebhookInfo(data.webhookInfo)
      return data
    } catch (error) {
      if (error.name === 'AbortError') return null

      setWebhookInfo(null)
      setWebhookError(error.message)
      if (!silent) toast.error('Webhook status failed', error.message)
      return null
    } finally {
      if (!signal?.aborted) setIsLoadingWebhookInfo(false)
    }
  }, [toast])

  const fetchWeatherLocation = useCallback(async ({ signal } = {}) => {
    try {
      setIsLoadingWeather(true)

      const data = await apiJson('/api/dashboard/weather-location', { signal }, 'Failed to load weather location')
      if (signal?.aborted) return null

      setWeatherLocation({
        location: data.location || '',
        latitude: String(data.latitude ?? ''),
        longitude: String(data.longitude ?? ''),
        timezone: data.timezone || '',
      })

      return data
    } catch (error) {
      if (error.name === 'AbortError') return null

      toast.error('Weather location failed', error.message)
      return null
    } finally {
      if (!signal?.aborted) setIsLoadingWeather(false)
    }
  }, [toast])

  const fetchCoreSettings = useCallback(async ({ signal } = {}) => {
    try {
      setIsLoadingCoreSettings(true)
      const data = await apiJson('/api/settings', { signal }, 'Failed to load core settings')
      if (signal?.aborted) return null

      setCoreSettings({
        ...DEFAULT_CORE_SETTINGS,
        ...(data?.values || {}),
      })
      return data
    } catch (error) {
      if (error.name === 'AbortError') return null
      toast.error('Core settings failed', error.message)
      return null
    } finally {
      if (!signal?.aborted) setIsLoadingCoreSettings(false)
    }
  }, [toast])

  const fetchBackups = useCallback(async ({ signal } = {}) => {
    try {
      setIsLoadingBackups(true)
      const data = await apiJson('/api/backup/list', { signal }, 'Failed to load backups')
      if (signal?.aborted) return null

      setBackups(Array.isArray(data) ? data : [])
      return data
    } catch (error) {
      if (error.name === 'AbortError') return null
      toast.error('Backups failed', error.message)
      return null
    } finally {
      if (!signal?.aborted) setIsLoadingBackups(false)
    }
  }, [toast])

  useEffect(() => {
    const abortController = new AbortController()

    async function load() {
      const [data] = await Promise.all([
        fetchConfig({ signal: abortController.signal }),
        fetchWeatherLocation({ signal: abortController.signal }),
        fetchCoreSettings({ signal: abortController.signal }),
        fetchBackups({ signal: abortController.signal }),
      ])
      if (!data?.telegram?.botTokenSet || abortController.signal.aborted) return

      await loadWebhookInfo({ silent: true, signal: abortController.signal })
    }

    load()

    return () => abortController.abort()
  }, [fetchBackups, fetchConfig, fetchCoreSettings, fetchWeatherLocation, loadWebhookInfo])

  const saveCoreSettings = async () => {
    try {
      setIsSavingCoreSettings(true)
      const data = await apiJsonRequest('/api/settings', {
        method: 'PUT',
        body: {
          values: {
            'user.timezone': coreSettings['user.timezone'],
            'user.locale': coreSettings['user.locale'],
            'finance.currency': coreSettings['finance.currency'],
            'journal.prompt': coreSettings['journal.prompt'],
            'backup.schedule': coreSettings['backup.schedule'],
          },
        },
      }, 'Failed to save core settings')

      setCoreSettings({
        ...DEFAULT_CORE_SETTINGS,
        ...(data?.values || {}),
      })
      toast.success('Core settings saved')
    } catch (error) {
      toast.error('Save failed', error.message)
    } finally {
      setIsSavingCoreSettings(false)
    }
  }

  const createBackup = async () => {
    if (!backupPassphrase.trim()) {
      toast.error('Passphrase required', 'Enter a passphrase before creating a backup.')
      return
    }

    try {
      setIsCreatingBackup(true)
      await apiJsonRequest('/api/backup/snapshot', {
        method: 'POST',
        body: { passphrase: backupPassphrase },
      }, 'Failed to create backup')
      setBackupPassphrase('')
      await fetchBackups()
      toast.success('Backup created')
    } catch (error) {
      toast.error('Backup failed', error.message)
    } finally {
      setIsCreatingBackup(false)
    }
  }

  const saveWeatherLocation = async () => {
    const latitude = Number.parseFloat(weatherLocation.latitude)
    const longitude = Number.parseFloat(weatherLocation.longitude)

    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || !weatherLocation.location.trim()) {
      toast.error('Invalid location', 'City name, latitude, and longitude are required.')
      return
    }

    try {
      setIsSavingWeather(true)

      const data = await apiJsonRequest(
        '/api/dashboard/weather-location',
        {
          method: 'PUT',
          body: {
            latitude,
            longitude,
            location: weatherLocation.location.trim(),
            timezone: weatherLocation.timezone.trim() || 'UTC',
          },
        },
        'Failed to save weather location',
      )

      setWeatherLocation({
        location: data.location,
        latitude: String(data.latitude),
        longitude: String(data.longitude),
        timezone: data.timezone,
      })
      setCityResults([])
      toast.success('Weather location saved')
    } catch (error) {
      toast.error('Save failed', error.message)
    } finally {
      setIsSavingWeather(false)
    }
  }

  const searchCity = async () => {
    const query = weatherSearch.trim()
    if (!query) return

    try {
      setIsSearchingCity(true)
      setCityResults([])

      const data = await apiJson(
        `/api/dashboard/weather-search?q=${encodeURIComponent(query)}`,
        {},
        'Failed to search cities',
      )
      const results = Array.isArray(data?.results) ? data.results : []

      setCityResults(results)
      if (!results.length) {
        toast.error('No results', `No cities found for "${query}".`)
      }
    } catch (error) {
      toast.error('Search failed', error.message)
    } finally {
      setIsSearchingCity(false)
    }
  }

  const selectCity = (city) => {
    setWeatherLocation({
      location: city.label || [city.name, city.admin1, city.country].filter(Boolean).join(', '),
      latitude: String(city.latitude ?? ''),
      longitude: String(city.longitude ?? ''),
      timezone: city.timezone || 'UTC',
    })
    setCityResults([])
    setWeatherSearch('')
  }

  const remoteWebhookState = webhookInfo?.url ? 'Webhook active' : 'Webhook not set'
  const aiApiKeyStatus = config.ai.apiKeyConfigured ? `Configured via ${config.ai.apiKeyEnvName}` : `Missing ${config.ai.apiKeyEnvName}`
  const telegramBotTokenStatus = config.telegram.botTokenSet ? 'Available via environment' : 'Missing environment value'
  const telegramAllowedUserStatus = config.telegram.allowedUserIdSet ? 'Configured' : 'Missing environment or setting value'
  const telegramWebhookSecretStatus = config.telegram.webhookSecretSet ? 'Available via environment' : 'Missing environment value'
  const telegramAppBaseUrlStatus = config.telegram.appBaseUrlSet ? 'Configured' : 'Missing environment or setting value'

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Workspace preferences, capture infrastructure, and security controls."
        actions={
          <>
            <SegmentedControl items={SETTINGS_SECTIONS} value={activeSection} onChange={setActiveSection} />
            <Button onClick={toggleTheme}>
              {theme === 'dark' ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
              Toggle Theme
            </Button>
          </>
        }
      />

      {activeSection === 'workspace' ? (
        <SectionCard
          title="Workspace"
          description="Local appearance preferences and the weather location used on the dashboard."
          action={
            weatherLocation.location ? (
              <StatusChip tone="success">
                <MapPin className="mr-1 h-3 w-3" aria-hidden="true" />
                {weatherLocation.location}
              </StatusChip>
            ) : (
              <StatusChip tone="warning">Weather not set</StatusChip>
            )
          }
        >
          <div className="grid gap-6 xl:grid-cols-[0.75fr_1.25fr]">
            <div className="space-y-4">
              <div className="rounded-xl border border-border bg-background px-4 py-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-medium text-foreground">Theme</h3>
                    <p className="text-sm text-muted-foreground">Stored locally for this browser.</p>
                  </div>
                  <StatusChip>{theme === 'dark' ? 'Dark' : 'Light'}</StatusChip>
                </div>
                <p className="mt-3 text-sm text-muted-foreground">
                  Switch between light and dark without affecting any synced workspace data.
                </p>
              </div>

              <div className="rounded-xl border border-border bg-background px-4 py-4">
                <h3 className="font-medium text-foreground">Shortcuts</h3>
                <div className="mt-3 space-y-2 text-sm text-muted-foreground">
                  <div className="flex items-center justify-between gap-3 rounded-lg bg-muted/40 px-3 py-2">
                    <span>Open navigation palette</span>
                    <kbd className="rounded-md border border-border bg-background px-2 py-1 font-mono text-xs text-foreground">⌘ K</kbd>
                  </div>
                  <div className="flex items-center justify-between gap-3 rounded-lg bg-muted/40 px-3 py-2">
                    <span>Dismiss dialog or drawer</span>
                    <kbd className="rounded-md border border-border bg-background px-2 py-1 font-mono text-xs text-foreground">Esc</kbd>
                  </div>
                </div>
              </div>
            </div>

            {isLoadingWeather ? (
              <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Loading weather location…
              </div>
            ) : (
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="weather-search">Find City</Label>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Input
                      id="weather-search"
                      value={weatherSearch}
                      onChange={(event) => setWeatherSearch(event.target.value)}
                      placeholder="Berlin, Paris, Amsterdam"
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          searchCity()
                        }
                      }}
                    />
                    <Button type="button" variant="outline" onClick={searchCity} disabled={isSearchingCity || !weatherSearch.trim()}>
                      {isSearchingCity ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <CloudSun className="h-4 w-4" aria-hidden="true" />}
                      Search
                    </Button>
                  </div>
                </div>

                {cityResults.length ? (
                  <div className="rounded-xl border border-border bg-background">
                    {cityResults.map((city) => (
                      <button
                        key={`${city.id}-${city.latitude}-${city.longitude}`}
                        type="button"
                        onClick={() => selectCity(city)}
                        className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm transition-colors hover:bg-accent/50 first:rounded-t-xl last:rounded-b-xl"
                      >
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                        <span className="flex-1">
                          <span className="font-medium text-foreground">{city.name}</span>
                          {city.admin1 ? <span className="text-muted-foreground">, {city.admin1}</span> : null}
                          {city.country ? <span className="text-muted-foreground"> — {city.country}</span> : null}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {city.latitude?.toFixed?.(2)}, {city.longitude?.toFixed?.(2)}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : null}

                <div className="grid gap-4 md:grid-cols-2">
                  <ConfigField
                    id="weather-city"
                    label="City Name"
                    value={weatherLocation.location}
                    onChange={(event) => setWeatherLocation((current) => ({ ...current, location: event.target.value }))}
                    placeholder="Warsaw, PL"
                  />
                  <ConfigField
                    id="weather-timezone"
                    label="Timezone"
                    value={weatherLocation.timezone}
                    onChange={(event) => setWeatherLocation((current) => ({ ...current, timezone: event.target.value }))}
                    placeholder="Europe/Warsaw"
                  />
                  <ConfigField
                    id="weather-latitude"
                    label="Latitude"
                    value={weatherLocation.latitude}
                    onChange={(event) => setWeatherLocation((current) => ({ ...current, latitude: event.target.value }))}
                    placeholder="52.2297"
                  />
                  <ConfigField
                    id="weather-longitude"
                    label="Longitude"
                    value={weatherLocation.longitude}
                    onChange={(event) => setWeatherLocation((current) => ({ ...current, longitude: event.target.value }))}
                    placeholder="21.0122"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                  <p className="text-sm text-muted-foreground">Kept as a lightweight workspace signal rather than a main product feature.</p>
                  <Button onClick={saveWeatherLocation} disabled={isSavingWeather}>
                    {isSavingWeather ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
                    Save Location
                  </Button>
                </div>
              </div>
            )}
          </div>
        </SectionCard>
      ) : null}

      {configError ? (
        <div className="rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {configError}
        </div>
      ) : null}

      {activeSection === 'core' ? (
        <SectionCard
          title="Core Modules"
          description="Shared preferences used by Tasks, Notes, Journals, Finance, and backup scheduling."
          action={<StatusChip>{coreSettings['finance.currency']}</StatusChip>}
        >
          {isLoadingCoreSettings ? (
            <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Loading core settings…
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
                <Button onClick={saveCoreSettings} disabled={isSavingCoreSettings}>
                  {isSavingCoreSettings ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
                  Save Core Settings
                </Button>
              </div>
            </div>
          )}
        </SectionCard>
      ) : null}

      {activeSection === 'backups' ? (
        <div className="grid gap-6 xl:grid-cols-[0.9fr_1.1fr]">
          <SectionCard
            title="Create Backup"
            description="Encrypted snapshots include the local workspace tables and can be restored later."
            action={<StatusChip tone="success">AES-256-GCM</StatusChip>}
          >
            <div className="space-y-4">
              <ConfigField
                id="backup-passphrase"
                label="Backup Passphrase"
                value={backupPassphrase}
                onChange={(event) => setBackupPassphrase(event.target.value)}
                placeholder="Enter a strong passphrase"
                type="password"
                hint="The key is derived for this snapshot and is not stored."
              />
              <Button onClick={createBackup} disabled={isCreatingBackup || !backupPassphrase.trim()}>
                {isCreatingBackup ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Database className="h-4 w-4" aria-hidden="true" />}
                Create Snapshot
              </Button>
            </div>
          </SectionCard>

          <SectionCard
            title="Available Backups"
            description="Download a snapshot for offline storage or restore through the backup API."
            action={
              <Button variant="outline" size="sm" onClick={() => fetchBackups()} disabled={isLoadingBackups}>
                {isLoadingBackups ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCcw className="h-4 w-4" aria-hidden="true" />}
                Refresh
              </Button>
            }
          >
            {isLoadingBackups ? (
              <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Loading backups…
              </div>
            ) : backups.length ? (
              <div className="divide-y divide-border rounded-xl border border-border bg-background">
                {backups.map((backup) => (
                  <div key={backup.id} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="font-medium text-foreground">{backup.file_name || backup.id}</p>
                      <p className="text-sm text-muted-foreground">
                        {backup.created_at ? new Date(backup.created_at).toLocaleString() : 'Created'} · {Number(backup.size_bytes || 0).toLocaleString()} bytes
                      </p>
                    </div>
                    <a
                      href={`/api/backup/${backup.id}/download`}
                      className="inline-flex h-9 items-center justify-center gap-2 rounded-md border border-input bg-background px-3 text-sm font-medium text-foreground shadow-sm transition-colors hover:bg-accent hover:text-accent-foreground"
                    >
                      <Download className="h-4 w-4" aria-hidden="true" />
                      Download
                    </a>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-border bg-background px-4 py-6 text-sm text-muted-foreground">
                <KeyRound className="mb-3 h-5 w-5 text-primary" aria-hidden="true" />
                No backups yet.
              </div>
            )}
          </SectionCard>
        </div>
      ) : null}

      {activeSection === 'integrations' && isLoadingConfig ? (
        <IntegrationSkeleton />
      ) : null}

      {activeSection === 'integrations' && !isLoadingConfig ? (
        <div className="grid gap-6 xl:grid-cols-[0.95fr_1.05fr]">
          <SectionCard
            title="AI"
            description="The provider and model that power Ask Your Desk and structured capture."
            action={<StatusChip tone={config.ai.configured ? 'success' : 'warning'}>{config.ai.configured ? 'Configured' : 'Needs setup'}</StatusChip>}
          >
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
                <Button variant="outline" onClick={() => fetchConfig({ silent: true })} disabled={isLoadingConfig}>
                  {isLoadingConfig ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCcw className="h-4 w-4" aria-hidden="true" />}
                  Refresh Status
                </Button>
              </div>
            </div>
          </SectionCard>

          <SectionCard
            title="Telegram Intake"
            description="The capture intake channel behind the Inbox and review flow."
            action={<StatusChip tone={config.telegram.configured ? 'success' : 'warning'}>{config.telegram.configured ? 'Configured' : 'Needs setup'}</StatusChip>}
          >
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
                <Button
                  variant="outline"
                  onClick={() => loadWebhookInfo()}
                  disabled={isLoadingWebhookInfo || !config.telegram.botTokenSet}
                >
                  {isLoadingWebhookInfo ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCcw className="h-4 w-4" aria-hidden="true" />}
                  Check Webhook
                </Button>
              </div>

              <p className="text-sm text-muted-foreground">
                Messages stay in preview mode until you confirm them. Use the CLI scripts for webhook set/delete operations in deployed HTTPS environments.
              </p>
            </div>
          </SectionCard>
        </div>
      ) : null}

      {activeSection === 'security' ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <SectionCard
            title="Browser Session"
            description="Current browser access state for this private workspace."
            action={
              <StatusChip tone={status === 'authenticated' ? 'success' : 'warning'}>
                {status === 'authenticated' ? 'Authenticated' : 'Pending'}
              </StatusChip>
            }
          >
            <div className="space-y-4">
              <div className="rounded-xl border border-border bg-background px-4 py-4">
                <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <Shield className="h-4 w-4 text-primary" aria-hidden="true" />
                  Session status
                </div>
                <p className="mt-2 text-sm text-muted-foreground">
                  {session?.expiresAt
                    ? `This browser session is active until ${new Date(session.expiresAt).toLocaleString()}.`
                    : 'No session expiry is currently available.'}
                </p>
              </div>

              <div className="rounded-xl border border-border bg-background px-4 py-4">
                <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <LockKeyhole className="h-4 w-4 text-primary" aria-hidden="true" />
                  Access model
                </div>
                <p className="mt-2 text-sm text-muted-foreground">
                  Browser access is protected by a server-issued admin session. Keep `ADMIN_PASSWORD` and `SESSION_SECRET` managed in the backend environment.
                </p>
              </div>
            </div>
          </SectionCard>

          <SectionCard
            title="Operational Guardrails"
            description="What should stay server-managed instead of becoming user-facing configuration."
          >
            <div className="space-y-4 text-sm text-muted-foreground">
              <div className="rounded-xl border border-border bg-background px-4 py-4">
                API keys, bot tokens, and webhook secrets should remain environment-only values. The UI should expose readiness and status, not raw secrets.
              </div>
              <div className="rounded-xl border border-border bg-background px-4 py-4">
                Keep this app single-user and private. The current session model matches that scope and should not be generalized into multi-user auth without a product-level change.
              </div>
            </div>
          </SectionCard>
        </div>
      ) : null}
    </div>
  )
}
