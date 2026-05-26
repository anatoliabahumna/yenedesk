import { fireEvent, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '@/test/test-utils'
import { CommandPalette } from './CommandPalette'
import { mockJsonResponse } from '@/test/http'

beforeAll(() => {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }

  window.HTMLElement.prototype.scrollIntoView = vi.fn()
})

function LocationProbe() {
  const location = useLocation()
  return <div data-testid="current-path">{location.pathname}</div>
}

describe('CommandPalette', () => {
  it('routes from pointer clicks on mobile-friendly command rows', () => {
    const setOpen = vi.fn()

    renderWithProviders(
      <MemoryRouter initialEntries={['/notes']}>
        <CommandPalette open setOpen={setOpen} />
        <LocationProbe />
      </MemoryRouter>,
    )

    fireEvent.pointerDown(screen.getByText('Go Fitness'))

    expect(screen.getByTestId('current-path')).toHaveTextContent('/fitness')
    expect(setOpen).toHaveBeenCalledWith(false)
  })

  it('clears the command lock timer on unmount', () => {
    const clearTimeoutSpy = vi.spyOn(window, 'clearTimeout')
    const setOpen = vi.fn()

    const { unmount } = renderWithProviders(
      <MemoryRouter initialEntries={['/notes']}>
        <CommandPalette open setOpen={setOpen} />
      </MemoryRouter>,
    )

    fireEvent.pointerDown(screen.getByText('Go Fitness'))
    clearTimeoutSpy.mockClear()
    unmount()

    expect(clearTimeoutSpy.mock.calls.some(([timer]) => timer !== null && timer !== undefined)).toBe(true)

    clearTimeoutSpy.mockRestore()
  })

  it('shows default command groups and announces result counts', () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/']}>
        <CommandPalette open setOpen={vi.fn()} />
      </MemoryRouter>,
    )

    expect(screen.getByText('Common commands')).toBeInTheDocument()
    expect(screen.getByText('Navigation')).toBeInTheDocument()
    expect(screen.getByText('Actions')).toBeInTheDocument()
    expect(screen.getByText('New task')).toBeInTheDocument()
    expect(screen.getByText('Go Finance')).toBeInTheDocument()
    expect(screen.getByLabelText('Command or page')).toBeInTheDocument()
    expect(screen.getByText(/command results/i)).toHaveAttribute('aria-live', 'polite')
  })

  it('previews typed commands and confirms draft commands', async () => {
    const setOpen = vi.fn()
    globalThis.fetch = vi.fn((url) => {
      if (url === '/api/commands/preview') {
        return mockJsonResponse({
          intent: 'finance',
          confidence: 'high',
          badges: ['Expense', '$45', 'groceries', 'Date: 2026-05-22'],
          draft: {
            transaction: {
              amount: 45,
              category: 'groceries',
              date: '2026-05-22',
            },
          },
          needsConfirmation: true,
        })
      }

      if (url === '/api/commands/execute') {
        return mockJsonResponse({
          result: { route: '/finance', id: 1 },
        }, { status: 201 })
      }

      return mockJsonResponse({ error: 'Unexpected URL' }, { status: 500 })
    })

    renderWithProviders(
      <MemoryRouter initialEntries={['/']}>
        <CommandPalette open setOpen={setOpen} />
        <LocationProbe />
      </MemoryRouter>,
    )

    fireEvent.change(screen.getByPlaceholderText('Type a command or page…'), {
      target: { value: 'spend 45 on groceries Friday' },
    })

    expect(await screen.findByLabelText('Command preview')).toBeInTheDocument()
    expect(screen.getByLabelText('Draft actions')).toBeInTheDocument()
    expect(screen.getByText('$45')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))

    await waitFor(() => {
      expect(screen.getByTestId('current-path')).toHaveTextContent('/finance')
    })
    expect(setOpen).toHaveBeenCalledWith(false)
    expect(globalThis.fetch).toHaveBeenCalledWith('/api/commands/execute', expect.objectContaining({
      body: JSON.stringify({ text: 'spend 45 on groceries Friday', confirmed: true }),
    }))
  })

  it('does not confirm draft commands with Enter alone', async () => {
    globalThis.fetch = vi.fn((url) => {
      if (url === '/api/commands/preview') {
        return mockJsonResponse({
          intent: 'task',
          confidence: 'high',
          badges: ['Task'],
          draft: { task: { content: 'Call Alex' } },
          needsConfirmation: true,
        })
      }

      if (url === '/api/commands/execute') {
        return mockJsonResponse({ result: { id: 1 } }, { status: 201 })
      }

      return mockJsonResponse({ error: 'Unexpected URL' }, { status: 500 })
    })

    renderWithProviders(
      <MemoryRouter initialEntries={['/']}>
        <CommandPalette open setOpen={vi.fn()} />
      </MemoryRouter>,
    )

    const input = screen.getByPlaceholderText('Type a command or page…')
    fireEvent.change(input, { target: { value: 'add task call Alex' } })

    expect(await screen.findByLabelText('Command preview')).toBeInTheDocument()
    fireEvent.keyDown(input, { key: 'Enter' })

    expect(screen.getByRole('button', { name: 'Confirm' })).toHaveFocus()
    expect(globalThis.fetch).not.toHaveBeenCalledWith('/api/commands/execute', expect.anything())
  })

  it('runs appearance commands as local client actions', async () => {
    const setOpen = vi.fn()
    globalThis.fetch = vi.fn((url) => {
      if (url === '/api/commands/preview') {
        return mockJsonResponse({
          intent: 'setting',
          confidence: 'high',
          badges: ['Appearance', 'dark'],
          draft: { setting: { theme: 'dark' } },
          needsConfirmation: false,
        })
      }

      if (url === '/api/commands/execute') {
        return mockJsonResponse({
          result: { clientAction: { type: 'theme', value: 'dark' } },
        }, { status: 201 })
      }

      return mockJsonResponse({ error: 'Unexpected URL' }, { status: 500 })
    })

    const { themeValue } = renderWithProviders(
      <MemoryRouter initialEntries={['/']}>
        <CommandPalette open setOpen={setOpen} />
      </MemoryRouter>,
    )

    fireEvent.change(screen.getByPlaceholderText('Type a command or page…'), {
      target: { value: 'theme dark' },
    })

    expect(await screen.findByLabelText('Command preview')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Run' }))

    await waitFor(() => {
      expect(themeValue.setTheme).toHaveBeenCalledWith('dark')
    })
    expect(setOpen).toHaveBeenCalledWith(false)
  })

  it('announces command errors', async () => {
    globalThis.fetch = vi.fn((url) => {
      if (url === '/api/commands/preview') {
        return mockJsonResponse({
          intent: 'task',
          confidence: 'high',
          badges: ['Task'],
          draft: { task: { content: 'Call Alex' } },
          needsConfirmation: true,
        })
      }

      return mockJsonResponse({ error: 'Unexpected URL' }, { status: 500 })
    })

    renderWithProviders(
      <MemoryRouter initialEntries={['/']}>
        <CommandPalette open setOpen={vi.fn()} />
      </MemoryRouter>,
    )

    fireEvent.change(screen.getByPlaceholderText('Type a command or page…'), {
      target: { value: 'add task call Alex' },
    })

    expect(await screen.findByLabelText('Command preview')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Confirmation cancelled.')
  })

  it('announces execution failures while a preview is still visible', async () => {
    globalThis.fetch = vi.fn((url) => {
      if (url === '/api/commands/preview') {
        return mockJsonResponse({
          intent: 'setting',
          confidence: 'high',
          badges: ['Appearance', 'dark'],
          draft: { setting: { theme: 'dark' } },
          needsConfirmation: false,
        })
      }

      if (url === '/api/commands/execute') {
        return mockJsonResponse({ error: 'Provider is unavailable' }, { status: 503 })
      }

      return mockJsonResponse({ error: 'Unexpected URL' }, { status: 500 })
    })

    renderWithProviders(
      <MemoryRouter initialEntries={['/']}>
        <CommandPalette open setOpen={vi.fn()} />
      </MemoryRouter>,
    )

    fireEvent.change(screen.getByPlaceholderText('Type a command or page…'), {
      target: { value: 'theme dark' },
    })

    expect(await screen.findByLabelText('Command preview')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Run' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Provider is unavailable')
    expect(screen.getByLabelText('Command preview')).toBeInTheDocument()
  })

  it('keeps command rows as a single interactive item', () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/']}>
        <CommandPalette open setOpen={vi.fn()} />
      </MemoryRouter>,
    )

    const goFinance = screen.getByText('Go Finance').closest('[cmdk-item]')
    expect(goFinance).toBeInTheDocument()
    expect(goFinance.querySelector('button')).toBeNull()
  })

})
