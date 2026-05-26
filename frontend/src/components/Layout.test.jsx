import { fireEvent, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { useState } from 'react'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '@/test/test-utils'
import Layout, { ShellLazyBoundary } from './Layout'

vi.mock('./AuthProvider', () => ({
  useAuth: () => ({
    logout: vi.fn(),
  }),
}))

beforeAll(() => {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }

  window.HTMLElement.prototype.scrollIntoView = vi.fn()
})

function renderLayout(initialPath = '/tasks') {
  return renderWithProviders(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<h1>Today</h1>} />
          <Route path="/inbox" element={<h1>Inbox</h1>} />
          <Route path="/tasks" element={<><h1>Tasks</h1><input aria-label="Task filter" /></>} />
          <Route path="/finance" element={<h1>Finance</h1>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

describe('Layout navigation', () => {
  it('updates the rendered outlet when a sidebar destination is selected', async () => {
    renderLayout()

    expect(screen.getByRole('heading', { name: 'Tasks' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('link', { name: 'Inbox' }))

    expect(await screen.findByRole('heading', { name: 'Inbox' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Tasks' })).not.toBeInTheDocument()
  })

  it('opens the command palette from the header trigger', async () => {
    renderLayout()

    fireEvent.click(screen.getAllByRole('button', { name: /open command palette/i })[0])

    expect(await screen.findByText('Common commands')).toBeInTheDocument()
  })

  it('keeps sign out contained in the sidebar', () => {
    renderLayout()

    const signOutButtons = screen.getAllByRole('button', { name: 'Sign out' })

    expect(signOutButtons).toHaveLength(1)
    expect(signOutButtons[0].closest('aside')).toBeTruthy()
  })

  it('opens the command palette from command-k before the palette has rendered', async () => {
    renderLayout()

    fireEvent.keyDown(document, { key: 'k', metaKey: true })

    expect(await screen.findByText('Common commands')).toBeInTheDocument()
  })

  it('opens the command palette from control-k before the palette has rendered', async () => {
    renderLayout()

    fireEvent.keyDown(document, { key: 'k', ctrlKey: true })

    expect(await screen.findByText('Common commands')).toBeInTheDocument()
  })

  it('toggles the command palette closed from command-k', async () => {
    renderLayout()

    fireEvent.keyDown(document, { key: 'k', metaKey: true })
    expect(await screen.findByText('Common commands')).toBeInTheDocument()

    fireEvent.keyDown(document, { key: 'k', metaKey: true })

    await waitFor(() => {
      expect(screen.queryByText('Common commands')).not.toBeInTheDocument()
    })
  })

  it('opens keyboard shortcuts from the shell', async () => {
    renderLayout()

    fireEvent.keyDown(document, { key: '?' })

    expect(await screen.findByText('Keyboard shortcuts')).toBeInTheDocument()
    expect(screen.getByText('Open command palette')).toBeInTheDocument()
  })

  it('keeps repeated keyboard shortcut triggers to one dialog', async () => {
    renderLayout()

    fireEvent.keyDown(document, { key: '?' })
    fireEvent.keyDown(document, { key: '?' })

    expect(await screen.findByText('Keyboard shortcuts')).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { name: 'Keyboard shortcuts' })).toHaveLength(1)
  })

  it('does not stack keyboard shortcuts on top of the command palette', async () => {
    renderLayout()

    fireEvent.keyDown(document, { key: 'k', metaKey: true })
    expect(await screen.findByText('Common commands')).toBeInTheDocument()

    fireEvent.keyDown(document, { key: '?' })

    expect(screen.queryByRole('heading', { name: 'Keyboard shortcuts' })).not.toBeInTheDocument()
  })

  it('does not stack Desk Chat on top of the command palette', async () => {
    renderLayout()

    fireEvent.keyDown(document, { key: 'k', metaKey: true })
    expect(await screen.findByText('Common commands')).toBeInTheDocument()

    fireEvent.keyDown(document, { key: 'a', metaKey: true, shiftKey: true })

    expect(screen.queryByRole('heading', { name: 'Desk Chat' })).not.toBeInTheDocument()
  })

  it('ignores the keyboard shortcuts trigger from editable fields', () => {
    renderLayout()

    const filter = screen.getByRole('textbox', { name: 'Task filter' })
    filter.focus()
    fireEvent.keyDown(filter, { key: '?' })

    expect(screen.queryByRole('heading', { name: 'Keyboard shortcuts' })).not.toBeInTheDocument()
  })

  it('ignores go navigation from editable fields', () => {
    renderLayout('/tasks')

    const filter = screen.getByRole('textbox', { name: 'Task filter' })
    filter.focus()
    fireEvent.keyDown(filter, { key: 'g' })
    fireEvent.keyDown(filter, { key: 'f' })

    expect(screen.getByRole('heading', { name: 'Tasks' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Finance' })).not.toBeInTheDocument()
  })

  it('dismisses a failed lazy shell surface', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    function BrokenShellSurface() {
      throw new Error('Chunk failed')
    }
    function BoundaryHarness() {
      const [isVisible, setIsVisible] = useState(true)
      return isVisible ? (
        <ShellLazyBoundary label="Command palette" resetKey="open" onDismiss={() => setIsVisible(false)}>
          <BrokenShellSurface />
        </ShellLazyBoundary>
      ) : (
        <p>Shell still available</p>
      )
    }

    renderWithProviders(<BoundaryHarness />)

    expect(screen.getByRole('alert')).toHaveTextContent('Command palette failed to load')
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(await screen.findByText('Shell still available')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    errorSpy.mockRestore()
  })

  it('recovers a lazy shell boundary when the reset key changes', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    function MaybeBrokenShellSurface({ broken }) {
      if (broken) throw new Error('Chunk failed')
      return <p>Recovered surface</p>
    }

    const { rerender } = renderWithProviders(
      <ShellLazyBoundary label="Command palette" resetKey="broken" onDismiss={vi.fn()}>
        <MaybeBrokenShellSurface broken />
      </ShellLazyBoundary>,
    )

    expect(screen.getByRole('alert')).toHaveTextContent('Command palette failed to load')

    rerender(
      <ShellLazyBoundary label="Command palette" resetKey="recovered" onDismiss={vi.fn()}>
        <MaybeBrokenShellSurface broken={false} />
      </ShellLazyBoundary>,
    )

    expect(await screen.findByText('Recovered surface')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    errorSpy.mockRestore()
  })

  it('supports G then route-key navigation', async () => {
    renderLayout('/')

    expect(screen.getByRole('heading', { name: 'Today' })).toBeInTheDocument()

    fireEvent.keyDown(document, { key: 'g' })
    fireEvent.keyDown(document, { key: 'f' })

    expect(await screen.findByRole('heading', { name: 'Finance' })).toBeInTheDocument()
  })
})
