import { fireEvent, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '@/test/test-utils'
import Layout from './Layout'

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
          <Route path="/tasks" element={<h1>Tasks</h1>} />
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

  it('supports G then route-key navigation', async () => {
    renderLayout('/')

    expect(screen.getByRole('heading', { name: 'Today' })).toBeInTheDocument()

    fireEvent.keyDown(document, { key: 'g' })
    fireEvent.keyDown(document, { key: 'f' })

    expect(await screen.findByRole('heading', { name: 'Finance' })).toBeInTheDocument()
  })
})
