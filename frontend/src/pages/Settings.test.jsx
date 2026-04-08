import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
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

function createConfigResponse(overrides = {}) {
  return {
    fireworks: {
      model: 'accounts/fireworks/routers/kimi-k2p5-turbo',
      configured: true,
      apiKeySet: true,
      modelSet: true,
      sources: {
        apiKey: 'saved',
        model: 'saved',
      },
      ...overrides.fireworks,
    },
    telegram: {
      allowedUserId: '123456789',
      appBaseUrl: 'https://desk.example.com',
      configured: true,
      botTokenSet: true,
      allowedUserIdSet: true,
      webhookSecretSet: true,
      appBaseUrlSet: true,
      webhookUrl: 'https://desk.example.com/api/integrations/telegram/webhook',
      sources: {
        botToken: 'saved',
        allowedUserId: 'saved',
        webhookSecret: 'saved',
        appBaseUrl: 'saved',
      },
      ...overrides.telegram,
    },
  }
}

describe('Settings', () => {
  it('keeps secret inputs empty and saves only the edited section', async () => {
    let lastRequestBody = null

    global.fetch = vi.fn(async (url, options = {}) => {
      if (url === '/api/integrations/config' && (!options.method || options.method === 'GET')) {
        return mockJsonResponse(createConfigResponse())
      }

      if (url === '/api/dashboard/weather-location' && (!options.method || options.method === 'GET')) {
        return mockJsonResponse({
          location: 'Warsaw, PL',
          latitude: 52.2297,
          longitude: 21.0122,
          timezone: 'Europe/Warsaw',
        })
      }

      if (url === '/api/integrations/telegram/webhook') {
        return mockJsonResponse({ webhookInfo: { url: 'https://api.telegram.org/bot' } })
      }

      if (url === '/api/integrations/config' && options.method === 'PUT') {
        lastRequestBody = JSON.parse(options.body)
        return mockJsonResponse(createConfigResponse({
          fireworks: {
            model: lastRequestBody.fireworks.model,
          },
        }))
      }

      throw new Error(`Unhandled request: ${options.method || 'GET'} ${url}`)
    })

    renderWithProviders(<Settings />)

    fireEvent.click(await screen.findByRole('tab', { name: 'Integrations' }))
    await screen.findByText('Fireworks AI')

    expect(screen.getByLabelText('API Key')).toHaveValue('')
    expect(screen.getByLabelText('Bot Token')).toHaveValue('')
    expect(screen.getByLabelText('Webhook Secret')).toHaveValue('')

    fireEvent.change(screen.getByLabelText('Model'), {
      target: { value: 'accounts/fireworks/models/new-router' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save Fireworks' }))

    await waitFor(() => expect(lastRequestBody).not.toBeNull())
    expect(lastRequestBody).toEqual({
      fireworks: {
        model: 'accounts/fireworks/models/new-router',
      },
    })
  })

  it('shows secret fields as server-managed and never submits them', async () => {
    global.fetch = vi.fn(async (url, options = {}) => {
      if (url === '/api/integrations/config' && (!options.method || options.method === 'GET')) {
        return mockJsonResponse(createConfigResponse())
      }

      if (url === '/api/dashboard/weather-location' && (!options.method || options.method === 'GET')) {
        return mockJsonResponse({
          location: 'Warsaw, PL',
          latitude: 52.2297,
          longitude: 21.0122,
          timezone: 'Europe/Warsaw',
        })
      }

      if (url === '/api/integrations/telegram/webhook') {
        return mockJsonResponse({ webhookInfo: { url: 'https://api.telegram.org/bot' } })
      }

      throw new Error(`Unhandled request: ${options.method || 'GET'} ${url}`)
    })

    renderWithProviders(<Settings />)

    fireEvent.click(await screen.findByRole('tab', { name: 'Integrations' }))
    await screen.findByText('Fireworks AI')

    expect(screen.getByLabelText('API Key')).toBeDisabled()
    expect(screen.getByLabelText('Bot Token')).toBeDisabled()
    expect(screen.getByLabelText('Webhook Secret')).toBeDisabled()
    expect(screen.getAllByText(/Managed server-side only/i)).toHaveLength(3)
  })
})
