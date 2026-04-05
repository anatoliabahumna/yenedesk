import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import Settings from './Settings'
import { renderWithProviders } from '@/test/test-utils'
import { mockJsonResponse } from '@/test/http'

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

  it('requires an explicit clear action for saved secrets', async () => {
    let lastRequestBody = null

    global.fetch = vi.fn(async (url, options = {}) => {
      if (url === '/api/integrations/config' && (!options.method || options.method === 'GET')) {
        return mockJsonResponse(createConfigResponse())
      }

      if (url === '/api/integrations/telegram/webhook') {
        return mockJsonResponse({ webhookInfo: { url: 'https://api.telegram.org/bot' } })
      }

      if (url === '/api/integrations/config' && options.method === 'PUT') {
        lastRequestBody = JSON.parse(options.body)
        return mockJsonResponse(createConfigResponse({
          fireworks: {
            apiKeySet: false,
          },
        }))
      }

      throw new Error(`Unhandled request: ${options.method || 'GET'} ${url}`)
    })

    renderWithProviders(<Settings />)

    await screen.findByText('Fireworks AI')

    fireEvent.click(screen.getAllByRole('button', { name: 'Clear Saved' })[0])
    fireEvent.click(screen.getByRole('button', { name: 'Save Fireworks' }))

    await waitFor(() => expect(lastRequestBody).not.toBeNull())
    expect(lastRequestBody).toEqual({
      fireworks: {
        model: 'accounts/fireworks/routers/kimi-k2p5-turbo',
        clearApiKey: true,
      },
    })
  })
})
