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
    expect(screen.getByText(/command results/i)).toHaveAttribute('aria-live', 'polite')
  })

  it('opens with command-k', () => {
    const setOpen = vi.fn()

    renderWithProviders(
      <MemoryRouter initialEntries={['/']}>
        <CommandPalette open={false} setOpen={setOpen} />
      </MemoryRouter>,
    )

    fireEvent.keyDown(document, { key: 'k', metaKey: true })

    expect(setOpen).toHaveBeenCalled()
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

  it('opens keyboard shortcuts with ? while the palette is closed', async () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/']}>
        <CommandPalette open={false} setOpen={vi.fn()} />
      </MemoryRouter>,
    )

    fireEvent.keyDown(document, { key: '?' })

    expect(await screen.findByText('Keyboard shortcuts')).toBeInTheDocument()
    expect(screen.getByText('Open command palette')).toBeInTheDocument()
  })
})
