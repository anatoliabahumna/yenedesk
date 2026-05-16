import { fireEvent, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '@/test/test-utils'
import { Sidebar } from './Sidebar'

describe('Sidebar', () => {
  it('renders the primary shell destinations', () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/review']}>
        <Sidebar isOpen={false} setIsOpen={vi.fn()} isMobile={false} />
      </MemoryRouter>,
    )

    expect(screen.getByRole('link', { name: /today/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /inbox/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /tasks/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /notes/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /finance/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /fitness/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /meals/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /review/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /settings/i })).toBeInTheDocument()
    expect(screen.getAllByRole('link')).toHaveLength(9)

    expect(screen.getByRole('link', { name: /review/i })).toHaveAttribute('aria-current', 'page')
  })

  it('uses module accent tokens and keeps the brand mark when collapsed', () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/finance']}>
        <Sidebar isOpen={false} setIsOpen={vi.fn()} isMobile={false} />
      </MemoryRouter>,
    )

    const financeLink = screen.getByRole('link', { name: /finance/i })
    expect(financeLink).toHaveAttribute('aria-current', 'page')
    expect(financeLink.style.getPropertyValue('--module-accent')).toBe('hsl(var(--m-finance))')

    fireEvent.click(screen.getByRole('button', { name: /collapse navigation/i }))

    expect(screen.getByRole('img', { name: 'YeneDesk' })).toBeInTheDocument()
  })

  it('keeps the mobile drawer open until a navigation link is selected', async () => {
    const setIsOpen = vi.fn()

    renderWithProviders(
      <MemoryRouter initialEntries={['/']}>
        <Sidebar isOpen setIsOpen={setIsOpen} isMobile />
      </MemoryRouter>,
    )

    expect(screen.getByRole('link', { name: /notes/i })).toBeInTheDocument()
    expect(setIsOpen).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('link', { name: /notes/i }))

    expect(setIsOpen).toHaveBeenCalledWith(false)
  })
})
