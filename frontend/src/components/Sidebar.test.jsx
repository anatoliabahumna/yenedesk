import { fireEvent, screen, waitFor } from '@testing-library/react'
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

  it('keeps footer actions constrained inside the sidebar grid', () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/settings']}>
        <Sidebar
          isOpen={false}
          setIsOpen={vi.fn()}
          isMobile={false}
          onOpenDeskChat={vi.fn()}
          onLogout={vi.fn()}
        />
      </MemoryRouter>,
    )

    const askButton = screen.getByRole('button', { name: 'Open Desk Chat' })
    const settingsLink = screen.getByRole('link', { name: /settings/i })
    const signOutButton = screen.getByRole('button', { name: 'Sign out' })
    const footerGrid = signOutButton.parentElement

    expect(footerGrid).toHaveClass('grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2rem]')
    expect(askButton).toHaveClass('min-w-0', 'overflow-hidden')
    expect(settingsLink).toHaveClass('min-w-0', 'overflow-hidden')
    expect(signOutButton).toHaveClass('w-8', 'shrink-0')
  })

  it('labels the workspace as cloud beta when cloud-only features are unavailable', () => {
    window.__YENEDESK_CONFIG__ = { features: { recurrence: false, weather: false } }

    try {
      renderWithProviders(
        <MemoryRouter initialEntries={['/settings']}>
          <Sidebar isOpen={false} setIsOpen={vi.fn()} isMobile={false} />
        </MemoryRouter>,
      )

      expect(screen.getByText('Cloud beta')).toBeInTheDocument()
      expect(screen.getByText('private cloud workspace')).toBeInTheDocument()
      expect(screen.queryByText('Local')).not.toBeInTheDocument()
    } finally {
      delete window.__YENEDESK_CONFIG__
    }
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

  it('presents mobile navigation as a dismissible modal drawer', async () => {
    const setIsOpen = vi.fn()

    renderWithProviders(
      <MemoryRouter initialEntries={['/']}>
        <Sidebar isOpen setIsOpen={setIsOpen} isMobile />
      </MemoryRouter>,
    )

    const drawer = screen.getByRole('dialog', { name: 'Navigation' })
    expect(drawer).toHaveAttribute('aria-modal', 'true')
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /close navigation/i })).toHaveFocus()
    })

    fireEvent.keyDown(drawer, { key: 'Tab', shiftKey: true })
    expect(screen.getByRole('link', { name: /settings/i })).toHaveFocus()

    fireEvent.click(screen.getByRole('button', { name: /close navigation/i }))

    expect(setIsOpen).toHaveBeenCalledWith(false)
  })
})
