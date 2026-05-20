import { fireEvent, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '@/test/test-utils'
import { DeskChatDrawer } from './DeskChatDrawer'
import { DeskChatProvider } from '@/contexts/DeskChatContext'
import { mockJsonResponse } from '@/test/http'

beforeAll(() => {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  window.HTMLElement.prototype.scrollIntoView = vi.fn()
})

describe('DeskChatDrawer', () => {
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
    expect(screen.getByText(/I am your YeneDesk Desk Chat/i)).toBeInTheDocument()
  })

  it('allows typing and triggers token stream when form is submitted', async () => {
    const onOpenChange = vi.fn()

    // Mock response body with a stream
    const mockStream = {
      getReader: () => {
        let chunkIndex = 0
        const chunks = [
          'event: token\ndata: {"delta": "Hello "}\n\n',
          'event: tool_call\ndata: {"tool_call": {"name": "query_data"}}\n\n',
          'event: token\ndata: {"delta": "user!"}\n\n',
          'event: done\ndata: {"reply": "Hello user!", "mode": "assistant", "draftActions": []}\n\n'
        ]
        return {
          read: async () => {
            if (chunkIndex >= chunks.length) {
              return { done: true, value: undefined }
            }
            const encoder = new TextEncoder()
            const value = encoder.encode(chunks[chunkIndex++])
            return { done: false, value }
          }
        }
      }
    }

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      headers: { get: () => 'text/event-stream' },
      body: mockStream
    })

    renderWithProviders(
      <MemoryRouter>
        <DeskChatProvider>
          <DeskChatDrawer open={true} onOpenChange={onOpenChange} />
        </DeskChatProvider>
      </MemoryRouter>
    )

    const textarea = screen.getByPlaceholderText(/Ask Desk Chat/i)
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

    const textarea = screen.getByPlaceholderText(/Ask Desk Chat/i)
    fireEvent.change(textarea, { target: { value: 'hi desk chat' } })
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false })

    await waitFor(() => {
      expect(screen.queryByText('hi desk chat')).not.toBeInTheDocument()
      expect(screen.getByText(/I am your YeneDesk Desk Chat/i)).toBeInTheDocument()
    })
  })
})


