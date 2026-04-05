import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Bot,
  CloudSun,
  KeyRound,
  Link2,
  Loader2,
  MapPin,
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
import { apiJson, apiJsonRequest } from '@/lib/api'

const EMPTY_CONFIG = {
  fireworks: {
    model: '',
    configured: false,
    apiKeySet: false,
    modelSet: false,
    sources: { apiKey: 'missing', model: 'missing' },
  },
  telegram: {
    allowedUserId: '',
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

function buildDraft(config = EMPTY_CONFIG) {
  return {
    fireworks: {
      apiKey: '',
      model: config.fireworks.model || '',
    },
    telegram: {
      botToken: '',
      allowedUserId: config.telegram.allowedUserId || '',
      webhookSecret: '',
      appBaseUrl: config.telegram.appBaseUrl || '',
    },
    clear: {
      fireworks: {
        apiKey: false,
      },
      telegram: {
        botToken: false,
        webhookSecret: false,
      },
    },
  }
}

const EMPTY_DRAFT = buildDraft()

function getSourceLabel(source) {
  if (source === 'saved') return 'Saved in workspace'
  if (source === 'env') return 'Using environment value'
  return 'Not set'
}

function hasSecretValue({ draftValue, isSet, clearFlag }) {
  if (clearFlag) return false
  if (String(draftValue || '').trim()) return true
  return Boolean(isSet)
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
  statusLabel,
  action,
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor={id}>{label}</Label>
        <div className="flex items-center gap-2">
          {statusLabel ? <span className="text-xs text-muted-foreground">{statusLabel}</span> : null}
          <span className="text-xs text-muted-foreground">{getSourceLabel(source)}</span>
          {action}
        </div>
      </div>
      <Input
        id={id}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        type={type}
        autoComplete={type === 'password' ? 'new-password' : 'off'}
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
  const [draft, setDraft] = useState(EMPTY_DRAFT)
  const [isLoadingConfig, setIsLoadingConfig] = useState(true)
  const [configError, setConfigError] = useState('')
  const [webhookInfo, setWebhookInfo] = useState(null)
  const [webhookError, setWebhookError] = useState('')
  const [isSavingFireworks, setIsSavingFireworks] = useState(false)
  const [isSavingTelegram, setIsSavingTelegram] = useState(false)
  const [isLoadingWebhookInfo, setIsLoadingWebhookInfo] = useState(false)
  const [isSettingWebhook, setIsSettingWebhook] = useState(false)
  const [isDeletingWebhook, setIsDeletingWebhook] = useState(false)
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

  const applyConfig = useCallback((nextConfig) => {
    setConfig(nextConfig)
    setDraft(buildDraft(nextConfig))
  }, [])

  const updateDraftField = useCallback((section, field, value) => {
    setDraft((current) => {
      const nextDraft = {
        ...current,
        [section]: {
          ...current[section],
          [field]: value,
        },
      }

      if (section === 'fireworks' && field === 'apiKey') {
        nextDraft.clear = {
          ...current.clear,
          fireworks: {
            ...current.clear.fireworks,
            apiKey: false,
          },
          telegram: current.clear.telegram,
        }
      }

      if (section === 'telegram' && (field === 'botToken' || field === 'webhookSecret')) {
        nextDraft.clear = {
          ...current.clear,
          fireworks: current.clear.fireworks,
          telegram: {
            ...current.clear.telegram,
            [field]: false,
          },
        }
      }

      return nextDraft
    })
  }, [])

  const toggleSecretClear = useCallback((section, field) => {
    setDraft((current) => ({
      ...current,
      [section]: {
        ...current[section],
        [field]: '',
      },
      clear: {
        ...current.clear,
        [section]: {
          ...current.clear[section],
          [field]: !current.clear[section][field],
        },
      },
    }))
  }, [])

  const fetchConfig = useCallback(async ({ silent = false, signal } = {}) => {
    try {
      if (!silent) setIsLoadingConfig(true)
      setConfigError('')

      const data = await apiJson('/api/integrations/config', { signal }, 'Failed to load integration settings')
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

  useEffect(() => {
    const abortController = new AbortController()

    async function load() {
      const [data] = await Promise.all([
        fetchConfig({ signal: abortController.signal }),
        fetchWeatherLocation({ signal: abortController.signal }),
      ])
      if (!data?.telegram?.botTokenSet || abortController.signal.aborted) return

      await loadWebhookInfo({ silent: true, signal: abortController.signal })
    }

    load()

    return () => abortController.abort()
  }, [fetchConfig, fetchWeatherLocation, loadWebhookInfo])

  const telegramReadyForWebhook = useMemo(
    () =>
      Boolean(
        hasSecretValue({
          draftValue: draft.telegram.botToken,
          isSet: config.telegram.botTokenSet,
          clearFlag: draft.clear.telegram.botToken,
        }) &&
          draft.telegram.allowedUserId.trim() &&
          hasSecretValue({
            draftValue: draft.telegram.webhookSecret,
            isSet: config.telegram.webhookSecretSet,
            clearFlag: draft.clear.telegram.webhookSecret,
          }) &&
          draft.telegram.appBaseUrl.trim(),
      ),
    [config.telegram.botTokenSet, config.telegram.webhookSecretSet, draft],
  )

  const telegramHasPendingChanges = useMemo(
    () =>
      Boolean(
        draft.clear.telegram.botToken ||
          draft.clear.telegram.webhookSecret ||
          draft.telegram.botToken.trim() ||
          draft.telegram.webhookSecret.trim() ||
          draft.telegram.allowedUserId.trim() !== (config.telegram.allowedUserId || '') ||
          draft.telegram.appBaseUrl.trim() !== (config.telegram.appBaseUrl || ''),
      ),
    [config.telegram.allowedUserId, config.telegram.appBaseUrl, draft],
  )

  const persistConfig = async ({ section }) => {
    const setter = section === 'fireworks' ? setIsSavingFireworks : setIsSavingTelegram

    try {
      setter(true)

      const payload =
        section === 'fireworks'
          ? {
              fireworks: {
                model: draft.fireworks.model,
              },
            }
          : {
              telegram: {
                allowedUserId: draft.telegram.allowedUserId,
                appBaseUrl: draft.telegram.appBaseUrl,
              },
            }

      if (section === 'fireworks') {
        if (draft.fireworks.apiKey.trim()) {
          payload.fireworks.apiKey = draft.fireworks.apiKey.trim()
        }

        if (draft.clear.fireworks.apiKey) {
          payload.fireworks.clearApiKey = true
        }
      }

      if (section === 'telegram') {
        if (draft.telegram.botToken.trim()) {
          payload.telegram.botToken = draft.telegram.botToken.trim()
        }

        if (draft.clear.telegram.botToken) {
          payload.telegram.clearBotToken = true
        }

        if (draft.telegram.webhookSecret.trim()) {
          payload.telegram.webhookSecret = draft.telegram.webhookSecret.trim()
        }

        if (draft.clear.telegram.webhookSecret) {
          payload.telegram.clearWebhookSecret = true
        }
      }

      const data = await apiJsonRequest(
        '/api/integrations/config',
        { method: 'PUT', body: payload },
        'Failed to save integration settings',
      )

      setConfig(data)
      const nextDraft = buildDraft(data)
      setDraft((current) => ({
        fireworks: section === 'fireworks' ? nextDraft.fireworks : current.fireworks,
        telegram: section === 'telegram' ? nextDraft.telegram : current.telegram,
        clear: {
          fireworks: section === 'fireworks' ? nextDraft.clear.fireworks : current.clear.fireworks,
          telegram: section === 'telegram' ? nextDraft.clear.telegram : current.clear.telegram,
        },
      }))
      toast.success(section === 'fireworks' ? 'Fireworks settings saved' : 'Telegram settings saved')

      if (section === 'telegram') {
        if (data.telegram.botTokenSet) {
          await loadWebhookInfo({ silent: true })
        } else {
          setWebhookInfo(null)
          setWebhookError('')
        }
      }

      return data
    } catch (error) {
      toast.error('Save failed', error.message)
      return null
    } finally {
      setter(false)
    }
  }

  const handleWebhookAction = async ({ action, method, successTitle, setBusy }) => {
    try {
      setBusy(true)

      const data = await apiJson(action, { method }, 'Webhook action failed')
      setWebhookInfo(data.webhookInfo)
      setWebhookError('')
      toast.success(successTitle)
    } catch (error) {
      toast.error('Webhook action failed', error.message)
    } finally {
      setBusy(false)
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

      const response = await fetch(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=5&language=en&format=json`,
      )
      const data = await response.json()
      const results = Array.isArray(data?.results) ? data.results : []

      setCityResults(results)
      if (!results.length) {
        toast.error('No results', `No cities found for "${query}".`)
      }
    } catch {
      toast.error('Search failed', 'Could not reach the geocoding service.')
    } finally {
      setIsSearchingCity(false)
    }
  }

  const selectCity = (city) => {
    setWeatherLocation({
      location: [city.name, city.admin1, city.country_code?.toUpperCase()].filter(Boolean).join(', '),
      latitude: String(city.latitude ?? ''),
      longitude: String(city.longitude ?? ''),
      timezone: city.timezone || 'UTC',
    })
    setCityResults([])
    setWeatherSearch('')
  }

  const remoteWebhookState = webhookInfo?.url ? 'Webhook active' : 'Webhook not set'
  const fireworksApiKeyStatus = draft.clear.fireworks.apiKey
    ? 'Will clear on save'
    : config.fireworks.apiKeySet
      ? 'Saved value present'
      : 'No saved value'
  const telegramBotTokenStatus = draft.clear.telegram.botToken
    ? 'Will clear on save'
    : config.telegram.botTokenSet
      ? 'Saved value present'
      : 'No saved value'
  const telegramWebhookSecretStatus = draft.clear.telegram.webhookSecret
    ? 'Will clear on save'
    : config.telegram.webhookSecretSet
      ? 'Saved value present'
      : 'No saved value'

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
              <span>Open Navigation Palette</span>
              <kbd className="rounded-md border border-border bg-muted px-2 py-1 font-mono text-xs text-foreground">⌘ K</kbd>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-border bg-background px-4 py-3">
              <span>Dismiss dialog or drawer</span>
              <kbd className="rounded-md border border-border bg-muted px-2 py-1 font-mono text-xs text-foreground">Esc</kbd>
            </div>
          </div>
        </SectionCard>
      </div>

      <SectionCard
        title="Weather Location"
        description="Set the city and coordinates used for dashboard weather."
        action={
          weatherLocation.location ? (
            <StatusChip tone="success">
              <MapPin className="mr-1 h-3 w-3" aria-hidden="true" />
              {weatherLocation.location}
            </StatusChip>
          ) : (
            <StatusChip tone="warning">Not set</StatusChip>
          )
        }
      >
        {isLoadingWeather ? (
          <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Loading weather location…
          </div>
        ) : (
          <div className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="weather-search">Search City</Label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  id="weather-search"
                  value={weatherSearch}
                  onChange={(event) => setWeatherSearch(event.target.value)}
                  placeholder="e.g. Berlin, Paris, Amsterdam"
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

            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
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
              <p className="text-sm text-muted-foreground">
                The dashboard weather card will refresh against this location on the next fetch.
              </p>
              <Button onClick={saveWeatherLocation} disabled={isSavingWeather}>
                {isSavingWeather ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
                Save Location
              </Button>
            </div>
          </div>
        )}
      </SectionCard>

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
                value={draft.fireworks.apiKey}
                onChange={(event) => updateDraftField('fireworks', 'apiKey', event.target.value)}
                placeholder="fwk_..."
                type="password"
                hint="Saved secrets are never returned to the browser. Leave this empty to keep the current saved value."
                source={config.fireworks.sources?.apiKey}
                statusLabel={fireworksApiKeyStatus}
                action={
                  config.fireworks.sources?.apiKey === 'saved' ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => toggleSecretClear('fireworks', 'apiKey')}
                    >
                      {draft.clear.fireworks.apiKey ? 'Undo Clear' : 'Clear Saved'}
                    </Button>
                  ) : null
                }
              />

              <ConfigField
                id="fireworks-model"
                label="Model"
                value={draft.fireworks.model}
                onChange={(event) => updateDraftField('fireworks', 'model', event.target.value)}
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
                  value={draft.telegram.botToken}
                  onChange={(event) => updateDraftField('telegram', 'botToken', event.target.value)}
                  placeholder="123456:ABC..."
                  type="password"
                  hint="Saved secrets are never returned to the browser. Leave this empty to keep the current saved token."
                  source={config.telegram.sources?.botToken}
                  statusLabel={telegramBotTokenStatus}
                  action={
                    config.telegram.sources?.botToken === 'saved' ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => toggleSecretClear('telegram', 'botToken')}
                      >
                        {draft.clear.telegram.botToken ? 'Undo Clear' : 'Clear Saved'}
                      </Button>
                    ) : null
                  }
                />

                <ConfigField
                  id="telegram-user-id"
                  label="Allowed User ID"
                  value={draft.telegram.allowedUserId}
                  onChange={(event) => updateDraftField('telegram', 'allowedUserId', event.target.value)}
                  placeholder="123456789"
                  hint="Only this Telegram user can submit messages to the workspace."
                  source={config.telegram.sources?.allowedUserId}
                />

                <ConfigField
                  id="telegram-webhook-secret"
                  label="Webhook Secret"
                  value={draft.telegram.webhookSecret}
                  onChange={(event) => updateDraftField('telegram', 'webhookSecret', event.target.value)}
                  placeholder="choose-a-secret-token"
                  type="password"
                  hint="Saved secrets are never returned to the browser. Leave this empty to keep the current saved secret."
                  source={config.telegram.sources?.webhookSecret}
                  statusLabel={telegramWebhookSecretStatus}
                  action={
                    config.telegram.sources?.webhookSecret === 'saved' ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => toggleSecretClear('telegram', 'webhookSecret')}
                      >
                        {draft.clear.telegram.webhookSecret ? 'Undo Clear' : 'Clear Saved'}
                      </Button>
                    ) : null
                  }
                />

                <ConfigField
                  id="telegram-app-base-url"
                  label="App Base URL"
                  value={draft.telegram.appBaseUrl}
                  onChange={(event) => updateDraftField('telegram', 'appBaseUrl', event.target.value)}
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
                  disabled={isLoadingWebhookInfo || !config.telegram.botTokenSet}
                >
                  {isLoadingWebhookInfo ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCcw className="h-4 w-4" aria-hidden="true" />}
                  Check Webhook
                </Button>
                <Button
                  variant="outline"
                  onClick={async () => {
                    const saved = telegramHasPendingChanges
                      ? await persistConfig({ section: 'telegram' })
                      : config

                    if (!saved?.telegram?.botTokenSet) return

                    await handleWebhookAction({
                      action: '/api/integrations/telegram/webhook/set',
                      method: 'POST',
                      successTitle: 'Webhook configured',
                      setBusy: setIsSettingWebhook,
                    })
                  }}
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
                  disabled={!config.telegram.botTokenSet || isDeletingWebhook}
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
