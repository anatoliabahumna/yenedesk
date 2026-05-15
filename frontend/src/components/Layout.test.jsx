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
})

function renderLayout(initialPath = '/tasks') {
  return renderWithProviders(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<h1>Today</h1>} />
          <Route path="/inbox" element={<h1>Inbox</h1>} />
          <Route path="/tasks" element={<h1>Tasks</h1>} />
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
})
