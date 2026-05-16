import { fireEvent, screen } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '@/test/test-utils'
import { CommandPalette } from './CommandPalette'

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

    fireEvent.pointerDown(screen.getByText('Fitness'))

    expect(screen.getByTestId('current-path')).toHaveTextContent('/fitness')
    expect(setOpen).toHaveBeenCalledWith(false)
  })
})
