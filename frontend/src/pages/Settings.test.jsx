import { QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { createQueryClient } from '@/lib/query'
import { renderWithProviders } from '@/test/test-utils'
import { mockJsonResponse } from '@/test/http'

vi.mock('@/components/AuthProvider', () => ({
  useAuth: () => ({
    session: { authenticated: true, expiresAt: '2026-04-06T10:00:00.000Z' },
    status: 'authenticated',
    isAuthenticated: true,
  }),
}))

import Settings from './Settings'
import { AiPanel } from './settings/AiPanel'
import { BackupPanel } from './settings/BackupPanel'
import { CorePanel } from './settings/CorePanel'
import { SecurityPanel } from './settings/SecurityPanel'
import { TelegramPanel } from './settings/TelegramPanel'
import { WeatherPanel } from './settings/WeatherPanel'

function renderSettings() {
  const queryClient = createQueryClient()

  return renderWithProviders(
    <QueryClientProvider client={queryClient}>
      <Settings />
    </QueryClientProvider>,
  )
}

function renderSettingsPanel(ui) {
  const queryClient = createQueryClient()

  return renderWithProviders(
    <QueryClientProvider client={queryClient}>
      {ui}
    </QueryClientProvider>,
  )
}

function createStatusResponse(overrides = {}) {
  return {
    ai: {
      provider: 'fireworks',
      adapter: 'openai-compatible',
      model: 'accounts/fireworks/routers/kimi-k2p5-turbo',
      baseURL: 'https://api.fireworks.ai/inference/v1',
      configured: true,
      apiKeyConfigured: true,
      apiKeyEnvName: 'FIREWORKS_API_KEY',
      ...overrides.ai,
    },
    telegram: {
      configured: true,
      botTokenSet: true,
      allowedUserIdSet: true,
      webhookSecretSet: true,
      appBaseUrlSet: true,
      webhookUrl: 'https://desk.example.com/api/integrations/telegram/webhook',
      ...overrides.telegram,
    },
  }
}

function createWeatherLocationResponse() {
  return {
    location: 'Warsaw, PL',
    latitude: 52.2297,
    longitude: 21.0122,
    timezone: 'Europe/Warsaw',
  }
}

function createCoreSettingsResponse() {
  return {
    values: {
      'user.timezone': 'Europe/Warsaw',
      'user.locale': 'en',
      'finance.currency': 'USD',
      'journal.prompt': 'What happened today? What did you learn?',
      'backup.schedule': 'off',
    },
  }
}

function mockSettingsEndpoints({ backups = [] } = {}) {
  globalThis.fetch = vi.fn(async (url, options = {}) => {
    if (url === '/api/integrations/status' && (!options.method || options.method === 'GET')) {
      return mockJsonResponse(createStatusResponse())
    }

    if (url === '/api/dashboard/weather-location' && (!options.method || options.method === 'GET')) {
      return mockJsonResponse(createWeatherLocationResponse())
    }

    if (url === '/api/settings' && (!options.method || options.method === 'GET')) {
      return mockJsonResponse(createCoreSettingsResponse())
    }

    if (url === '/api/backup/list') {
      return mockJsonResponse(backups)
    }

    if (url === '/api/integrations/telegram/webhook') {
      return mockJsonResponse({ webhookInfo: { url: 'https://api.telegram.org/bot' } })
    }

    throw new Error(`Unhandled request: ${options.method || 'GET'} ${url}`)
  })
}

describe('Settings', () => {
  it('shows integration status without exposing secret values or config writes', async () => {
    const requests = []

    globalThis.fetch = vi.fn(async (url, options = {}) => {
      requests.push({ url, method: options.method || 'GET' })

      if (url === '/api/integrations/status' && (!options.method || options.method === 'GET')) {
        return mockJsonResponse(createStatusResponse())
      }

      if (url === '/api/dashboard/weather-location' && (!options.method || options.method === 'GET')) {
        return mockJsonResponse(createWeatherLocationResponse())
      }

      if (url === '/api/settings' && (!options.method || options.method === 'GET')) {
        return mockJsonResponse(createCoreSettingsResponse())
      }

      if (url === '/api/backup/list') {
        return mockJsonResponse([])
      }

      if (url === '/api/integrations/telegram/webhook') {
        return mockJsonResponse({ webhookInfo: { url: 'https://api.telegram.org/bot' } })
      }

      throw new Error(`Unhandled request: ${options.method || 'GET'} ${url}`)
    })

    renderSettings()

    fireEvent.click(await screen.findByRole('tab', { name: 'Integrations' }))
    const apiKeyInput = await screen.findByLabelText('API Key')
    const botTokenInput = await screen.findByLabelText('Bot Token')
    const webhookSecretInput = await screen.findByLabelText('Webhook Secret')

    expect(apiKeyInput).toBeDisabled()
    expect(apiKeyInput).toHaveValue('')
    expect(botTokenInput).toBeDisabled()
    expect(botTokenInput).toHaveValue('')
    expect(webhookSecretInput).toBeDisabled()
    expect(webhookSecretInput).toHaveValue('')
    expect(screen.getByLabelText('Provider')).toHaveValue('Fireworks')
    expect(screen.getByLabelText('Model')).toHaveValue('accounts/fireworks/routers/kimi-k2p5-turbo')

    expect(screen.queryByRole('button', { name: /Save AI|Save Telegram|Set Webhook|Delete Webhook/i })).not.toBeInTheDocument()
    expect(requests).not.toContainEqual({ url: '/api/integrations/config', method: 'GET' })
    expect(requests.some((request) => request.url.includes('/api/integrations/config'))).toBe(false)
    expect(requests.some((request) => request.url.includes('/api/integrations/telegram/webhook/set'))).toBe(false)
  })

  it('searches cities through the backend weather-search endpoint', async () => {
    globalThis.fetch = vi.fn(async (url, options = {}) => {
      if (url === '/api/integrations/status' && (!options.method || options.method === 'GET')) {
        return mockJsonResponse(createStatusResponse())
      }

      if (url === '/api/dashboard/weather-location' && (!options.method || options.method === 'GET')) {
        return mockJsonResponse(createWeatherLocationResponse())
      }

      if (url === '/api/settings' && (!options.method || options.method === 'GET')) {
        return mockJsonResponse(createCoreSettingsResponse())
      }

      if (url === '/api/backup/list') {
        return mockJsonResponse([])
      }

      if (url === '/api/integrations/telegram/webhook') {
        return mockJsonResponse({ webhookInfo: { url: '' } })
      }

      if (url === '/api/dashboard/weather-search?q=Warsaw') {
        return mockJsonResponse({
          results: [
            {
              name: 'Warsaw',
              admin1: 'Mazovia',
              country: 'Poland',
              latitude: 52.23,
              longitude: 21.01,
              timezone: 'Europe/Warsaw',
              label: 'Warsaw, Mazovia, Poland',
            },
          ],
        })
      }

      throw new Error(`Unhandled request: ${options.method || 'GET'} ${url}`)
    })

    renderSettings()

    const searchInput = await screen.findByLabelText('Find City')
    fireEvent.change(searchInput, { target: { value: 'Warsaw' } })
    fireEvent.click(screen.getByRole('button', { name: 'Search' }))

    await screen.findByRole('button', { name: /Warsaw/i })
    expect(globalThis.fetch).toHaveBeenCalledWith(
      '/api/dashboard/weather-search?q=Warsaw',
      expect.objectContaining({ credentials: 'same-origin' }),
    )

    fireEvent.click(screen.getByRole('button', { name: /Warsaw/i }))
    await waitFor(() => expect(screen.getByLabelText('City Name')).toHaveValue('Warsaw, Mazovia, Poland'))
  })

  it('renders the weather panel independently', async () => {
    mockSettingsEndpoints()

    renderSettingsPanel(<WeatherPanel theme="light" />)

    expect(await screen.findByLabelText('Find City')).toBeInTheDocument()
    expect(screen.getByLabelText('City Name')).toHaveValue('Warsaw, PL')
  })

  it('renders the core settings panel independently', async () => {
    mockSettingsEndpoints()

    renderSettingsPanel(<CorePanel />)

    expect(await screen.findByLabelText('Timezone')).toHaveValue('Europe/Warsaw')
    expect(screen.getByLabelText('Finance Currency')).toHaveValue('USD')
  })

  it('renders the backup panel independently', async () => {
    mockSettingsEndpoints({
      backups: [
        {
          id: 'backup-1',
          file_name: 'workspace-snapshot.enc',
          created_at: '2026-05-15T10:00:00.000Z',
          size_bytes: 2048,
        },
      ],
    })

    renderSettingsPanel(<BackupPanel />)

    expect(await screen.findByText('workspace-snapshot.enc')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Download' })).toHaveAttribute('href', '/api/backup/backup-1/download')
  })

  it('renders the AI panel independently', async () => {
    mockSettingsEndpoints()

    renderSettingsPanel(<AiPanel />)

    expect(await screen.findByLabelText('Provider')).toHaveValue('Fireworks')
    expect(screen.getByLabelText('API Key')).toHaveValue('')
  })

  it('renders the Telegram panel independently', async () => {
    mockSettingsEndpoints()

    renderSettingsPanel(<TelegramPanel />)

    expect(await screen.findByLabelText('Bot Token')).toBeDisabled()
    expect(screen.getByText('https://desk.example.com/api/integrations/telegram/webhook')).toBeInTheDocument()
  })

  it('renders the security panel independently', () => {
    renderSettingsPanel(<SecurityPanel />)

    expect(screen.getByText('Browser Session')).toBeInTheDocument()
    expect(screen.getByText('Authenticated')).toBeInTheDocument()
  })
})
