import { fireEvent, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '@/test/test-utils'
import { DeskChatDrawer } from './DeskChatDrawer'
import { DeskChatProvider } from '@/contexts/DeskChatContext'
import { parseSseFrames } from '@/hooks/useDeskChat'

beforeAll(() => {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  window.HTMLElement.prototype.scrollIntoView = vi.fn()
})

describe('DeskChatDrawer', () => {
  function mockCompactRail(matches = false) {
    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }))
  }

  beforeEach(() => {
    mockCompactRail(false)
    window.localStorage.clear()
    window.HTMLElement.prototype.scrollIntoView.mockClear?.()
  })

  function streamResponse(chunks) {
    return {
      ok: true,
      headers: { get: () => 'text/event-stream' },
      body: {
        getReader: () => {
          let chunkIndex = 0
          return {
            read: async () => {
              if (chunkIndex >= chunks.length) {
                return { done: true, value: undefined }
              }
              return { done: false, value: new TextEncoder().encode(chunks[chunkIndex++]) }
            }
          }
        }
      }
    }
  }

  function jsonChatResponse(payload) {
    return {
      ok: true,
      headers: { get: () => 'application/json' },
      json: async () => payload,
    }
  }

  it('renders welcome message when drawer is open', () => {
    const onOpenChange = vi.fn()
    
    renderWithProviders(
      <MemoryRouter>
        <DeskChatProvider>
          <DeskChatDrawer open={true} onOpenChange={onOpenChange} />
        </DeskChatProvider>
      </MemoryRouter>
    )

    expect(screen.getByRole('heading', { name: 'Desk Chat' })).toBeInTheDocument()
    expect(screen.getByText(/Hi, I am Desk Chat/i)).toBeInTheDocument()
    expect(screen.getByRole('log', { name: 'Chat messages' })).toBeInTheDocument()
  })

  it('renders with legacy media query listeners', () => {
    const addListener = vi.fn()
    const removeListener = vi.fn()
    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: false,
      media: query,
      addListener,
      removeListener,
    }))

    const { unmount } = renderWithProviders(
      <MemoryRouter>
        <DeskChatProvider>
          <DeskChatDrawer open={true} onOpenChange={vi.fn()} />
        </DeskChatProvider>
      </MemoryRouter>,
    )

    expect(addListener).toHaveBeenCalledTimes(2)
    unmount()
    expect(removeListener).toHaveBeenCalledTimes(2)
  })

  it('allows typing and triggers token stream when form is submitted', async () => {
    const onOpenChange = vi.fn()

    globalThis.fetch = vi.fn().mockResolvedValue(streamResponse([
      'event: token\ndata: {"delta": "Hello "}\n\n',
      'event: tool_call\ndata: {"tool_call": {"name": "query_data"}}\n\n',
      'event: token\ndata: {"delta": "user!"}\n\n',
      'event: done\ndata: {"reply": "Hello user!", "mode": "assistant", "draftActions": []}\n\n'
    ]))

    renderWithProviders(
      <MemoryRouter>
        <DeskChatProvider>
          <DeskChatDrawer open={true} onOpenChange={onOpenChange} />
        </DeskChatProvider>
      </MemoryRouter>
    )

    const textarea = screen.getByLabelText('Desk Chat message')
    fireEvent.change(textarea, { target: { value: 'hi desk chat' } })
    expect(textarea.value).toBe('hi desk chat')

    // Submit form (press Enter)
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false })

    // Input gets cleared
    expect(textarea.value).toBe('')

    // Stream gets initiated
    await waitFor(() => {
      expect(screen.getByText('Hello user!')).toBeInTheDocument()
    })
  })

  it('falls back to JSON when the chat response is not an event stream', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(jsonChatResponse({
      reply: 'JSON fallback answer',
      mode: 'assistant',
      draftActions: [],
      ingestionId: null,
    }))

    renderWithProviders(
      <MemoryRouter>
        <DeskChatProvider>
          <DeskChatDrawer open={true} onOpenChange={vi.fn()} />
        </DeskChatProvider>
      </MemoryRouter>
    )

    const textarea = screen.getByLabelText('Desk Chat message')
    fireEvent.change(textarea, { target: { value: 'fallback please' } })
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false })

    await waitFor(() => {
      expect(screen.getByText('JSON fallback answer')).toBeInTheDocument()
    })
  })

  it('clears messages and aborts stream on 401 unauthorized response', async () => {
    const onOpenChange = vi.fn()

    // Mock fetch to return a 401 response
    globalThis.fetch = vi.fn().mockResolvedValue({
      status: 401,
      ok: false,
    })

    renderWithProviders(
      <MemoryRouter>
        <DeskChatProvider>
          <DeskChatDrawer open={true} onOpenChange={onOpenChange} />
        </DeskChatProvider>
      </MemoryRouter>
    )

    const textarea = screen.getByLabelText('Desk Chat message')
    fireEvent.change(textarea, { target: { value: 'hi desk chat' } })
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false })

    await waitFor(() => {
      expect(screen.queryByText('hi desk chat')).not.toBeInTheDocument()
      expect(screen.getByText(/Hi, I am Desk Chat/i)).toBeInTheDocument()
    })
  })

  it('parses SSE frames split between event and data lines', async () => {
    expect(parseSseFrames('event: token\ndata: {"delta":"Hel"}\n\n')).toEqual([
      { event: 'token', data: '{"delta":"Hel"}' }
    ])

    globalThis.fetch = vi.fn().mockResolvedValue(streamResponse([
      'event: tok',
      'en\ndata: {"delta": "Hel"}\n\n',
      'event: done\ndata: {"reply": "Hello", "mode": "assistant", "draftActions": []}\n\n'
    ]))

    renderWithProviders(
      <MemoryRouter>
        <DeskChatProvider>
          <DeskChatDrawer open={true} onOpenChange={vi.fn()} />
        </DeskChatProvider>
      </MemoryRouter>
    )

    const textarea = screen.getByLabelText('Desk Chat message')
    fireEvent.change(textarea, { target: { value: 'split stream' } })
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false })

    await waitFor(() => {
      expect(screen.getByText('Hello')).toBeInTheDocument()
    })
  })

  it('shows a failure state when the SSE stream reports an error', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(streamResponse([
      'event: error\ndata: {"error": "upstream unavailable"}\n\n'
    ]))

    renderWithProviders(
      <MemoryRouter>
        <DeskChatProvider>
          <DeskChatDrawer open={true} onOpenChange={vi.fn()} />
        </DeskChatProvider>
      </MemoryRouter>
    )

    const textarea = screen.getByLabelText('Desk Chat message')
    fireEvent.change(textarea, { target: { value: 'fail stream' } })
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false })

    await waitFor(() => {
      expect(screen.getByText('upstream unavailable')).toBeInTheDocument()
      expect(screen.getByText('Failed to complete request. Please try again.')).toBeInTheDocument()
    })
    expect(screen.getByRole('alert')).toHaveTextContent('upstream unavailable')
  })

  it('keeps selected conversation id when sending to an active thread', async () => {
    window.localStorage.setItem('yenedesk_active_conv', '42')
    globalThis.fetch = vi.fn((url) => {
      if (String(url).includes('/messages')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({ messages: [] })
        })
      }
      return Promise.resolve(streamResponse([
        'event: done\ndata: {"reply": "Persisted", "mode": "assistant", "draftActions": []}\n\n'
      ]))
    })

    renderWithProviders(
      <MemoryRouter>
        <DeskChatProvider>
          <DeskChatDrawer open={true} onOpenChange={vi.fn()} />
        </DeskChatProvider>
      </MemoryRouter>
    )

    const textarea = screen.getByLabelText('Desk Chat message')
    fireEvent.change(textarea, { target: { value: 'use selected' } })
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false })

    await waitFor(() => {
      expect(window.localStorage.getItem('yenedesk_active_conv')).toBe('42')
      expect(globalThis.fetch).toHaveBeenCalledWith('/api/ai/ask', expect.objectContaining({
        headers: expect.objectContaining({ 'X-YeneDesk-Conversation-Id': '42' })
      }))
    })
  })

  it('renames and deletes conversations from the history rail', async () => {
    const conversations = [
      { id: 42, title: 'Old title', updated_at: '2026-05-20T10:00:00Z', message_count: 2, last_user_message: 'hello' }
    ]
    globalThis.fetch = vi.fn((url, options = {}) => {
      if (String(url).startsWith('/api/ai/conversations?')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({ conversations })
        })
      }
      if (String(url) === '/api/ai/conversations/42' && options.method === 'PATCH') {
        conversations[0] = { ...conversations[0], title: JSON.parse(options.body).title }
        return Promise.resolve({
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({ conversation: conversations[0] })
        })
      }
      if (String(url) === '/api/ai/conversations/42' && options.method === 'DELETE') {
        conversations.length = 0
        return Promise.resolve({
          ok: true,
          status: 204,
          headers: { get: () => '' },
          text: async () => ''
        })
      }
      return Promise.reject(new Error(`Unexpected ${url}`))
    })

    renderWithProviders(
      <MemoryRouter>
        <DeskChatProvider>
          <DeskChatDrawer open={true} onOpenChange={vi.fn()} />
        </DeskChatProvider>
      </MemoryRouter>
    )

    fireEvent.click(screen.getByRole('button', { name: /toggle chat history/i }))
    expect(await screen.findByText('Old title')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /rename old title/i }))
    const titleInput = screen.getByLabelText('Conversation title')
    fireEvent.change(titleInput, { target: { value: 'New title' } })
    fireEvent.click(screen.getByRole('button', { name: /save title for old title/i }))
    expect(await screen.findByText('New title')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /rename new title/i }))
    fireEvent.keyDown(screen.getByLabelText('Conversation title'), { key: 'Escape' })
    expect(screen.getByText('Chat history')).toBeInTheDocument()
    expect(screen.queryByLabelText('Conversation title')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /delete new title/i }))
    expect(screen.getByRole('heading', { name: 'Delete chat?' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(await screen.findByText('New title')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /delete new title/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => {
      expect(screen.queryByText('New title')).not.toBeInTheDocument()
    })
  })

  it('loads the history rail once when it opens', async () => {
    globalThis.fetch = vi.fn((url) => {
      if (String(url).startsWith('/api/ai/conversations?')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            conversations: [
              { id: 7, title: 'Only chat', updated_at: '2026-05-20T10:00:00Z', message_count: 1 },
            ],
          }),
        })
      }
      return Promise.reject(new Error(`Unexpected ${url}`))
    })

    renderWithProviders(
      <MemoryRouter>
        <DeskChatProvider>
          <DeskChatDrawer open={true} onOpenChange={vi.fn()} />
        </DeskChatProvider>
      </MemoryRouter>,
    )

    fireEvent.click(screen.getByRole('button', { name: /toggle chat history/i }))

    expect(await screen.findByText('Only chat')).toBeInTheDocument()
    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledTimes(1)
    })
  })

  it('keeps the compact history rail inside the Desk Chat dialog', async () => {
    mockCompactRail(true)
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      json: async () => ({ conversations: [] }),
    })

    renderWithProviders(
      <MemoryRouter>
        <DeskChatProvider>
          <DeskChatDrawer open={true} onOpenChange={vi.fn()} />
        </DeskChatProvider>
      </MemoryRouter>
    )

    fireEvent.click(screen.getByRole('button', { name: /toggle chat history/i }))

    expect(screen.getByRole('dialog', { name: /desk chat/i })).toBeInTheDocument()
    const rail = await screen.findByRole('region', { name: /chat history/i })
    expect(screen.queryByRole('dialog', { name: /chat history/i })).not.toBeInTheDocument()
    expect(document.querySelector('[aria-hidden="true"][inert]')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument()

    fireEvent.keyDown(rail, { key: 'Escape' })
    expect(screen.queryByRole('region', { name: /chat history/i })).not.toBeInTheDocument()
  })

  it('announces history rail load failures', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    globalThis.fetch = vi.fn((url) => {
      if (String(url).startsWith('/api/ai/conversations?')) {
        return Promise.reject(new Error('network down'))
      }
      return Promise.reject(new Error(`Unexpected ${url}`))
    })

    renderWithProviders(
      <MemoryRouter>
        <DeskChatProvider>
          <DeskChatDrawer open={true} onOpenChange={vi.fn()} />
        </DeskChatProvider>
      </MemoryRouter>
    )

    fireEvent.click(screen.getByRole('button', { name: /toggle chat history/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load chats.')
    consoleError.mockRestore()
  })

  it('announces chat history loading', () => {
    globalThis.fetch = vi.fn((url) => {
      if (String(url).startsWith('/api/ai/conversations?')) {
        return new Promise(() => {})
      }
      return Promise.reject(new Error(`Unexpected ${url}`))
    })

    renderWithProviders(
      <MemoryRouter>
        <DeskChatProvider>
          <DeskChatDrawer open={true} onOpenChange={vi.fn()} />
        </DeskChatProvider>
      </MemoryRouter>
    )

    fireEvent.click(screen.getByRole('button', { name: /toggle chat history/i }))

    expect(screen.getByRole('status')).toHaveTextContent('Loading chats')
  })

  it('scrolls to new messages after the user sends from older history', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(streamResponse([
      'event: done\ndata: {"reply": "Back at the bottom", "mode": "assistant", "draftActions": []}\n\n'
    ]))

    renderWithProviders(
      <MemoryRouter>
        <DeskChatProvider>
          <DeskChatDrawer open={true} onOpenChange={vi.fn()} />
        </DeskChatProvider>
      </MemoryRouter>
    )

    const messagesRegion = screen.getByRole('log', { name: 'Chat messages' })
    Object.defineProperties(messagesRegion, {
      clientHeight: { value: 120, configurable: true },
      scrollHeight: { value: 1000, configurable: true },
      scrollTop: { value: 0, configurable: true },
    })
    fireEvent.scroll(messagesRegion)
    window.HTMLElement.prototype.scrollIntoView.mockClear()

    const textarea = screen.getByLabelText('Desk Chat message')
    fireEvent.change(textarea, { target: { value: 'show my new prompt' } })
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false })

    await waitFor(() => {
      expect(window.HTMLElement.prototype.scrollIntoView).toHaveBeenCalled()
    })
  })
})
