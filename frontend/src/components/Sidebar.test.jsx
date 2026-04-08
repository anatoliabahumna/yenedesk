import { screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '@/test/test-utils'
import { Sidebar } from './Sidebar'

describe('Sidebar', () => {
  it('renders only the six primary shell destinations', () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/review']}>
        <Sidebar isOpen={false} setIsOpen={vi.fn()} isMobile={false} />
      </MemoryRouter>,
    )

    expect(screen.getByRole('link', { name: /today/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /inbox/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /notes/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /review/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /logs/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /settings/i })).toBeInTheDocument()
    expect(screen.getAllByRole('link')).toHaveLength(6)

    expect(screen.getByRole('link', { name: /review/i })).toHaveAttribute('aria-current', 'page')
  })
})
