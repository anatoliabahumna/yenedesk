import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ToastProvider } from './toast'
import { useToast } from './use-toast'

function visibleToastTitles(container) {
  return [...container.querySelectorAll('.pointer-events-auto p:first-of-type')].map((node) => node.textContent)
}

function ToastHarness() {
  const { toast } = useToast()

  return (
    <div>
      <button type="button" onClick={() => toast.success('Saved')}>
        Show success
      </button>
      <button type="button" onClick={() => toast.error('Save failed', 'Try again.')}>
        Show error
      </button>
      <button type="button" onClick={() => toast.success('One')}>
        Show one
      </button>
      <button type="button" onClick={() => toast.success('Two')}>
        Show two
      </button>
      <button type="button" onClick={() => toast.success('Three')}>
        Show three
      </button>
      <button type="button" onClick={() => toast.success('Four')}>
        Show four
      </button>
    </div>
  )
}

describe('ToastProvider', () => {
  it('announces success politely and errors assertively', () => {
    render(
      <ToastProvider>
        <ToastHarness />
      </ToastProvider>,
    )

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Show success' }))
    fireEvent.click(screen.getByRole('button', { name: 'Show error' }))

    const successToast = screen.getByRole('status')
    const errorToast = document.querySelector('[aria-live="assertive"]')

    expect(successToast).toHaveClass('sr-only')
    expect(successToast).toHaveTextContent('Saved')
    expect(successToast).toHaveAttribute('aria-live', 'polite')
    expect(successToast).toHaveAttribute('aria-atomic', 'true')
    expect(errorToast).toHaveClass('sr-only')
    expect(errorToast).toHaveTextContent('Save failed. Try again.')
    expect(errorToast).toHaveAttribute('aria-live', 'assertive')
    expect(errorToast).toHaveAttribute('aria-atomic', 'true')
  })

  it('clears auto-dismiss timers when a toast is dismissed', () => {
    const clearTimeoutSpy = vi.spyOn(window, 'clearTimeout')

    render(
      <ToastProvider>
        <ToastHarness />
      </ToastProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Show success' }))
    clearTimeoutSpy.mockClear()
    const dismissButton = screen.getByRole('button', { name: 'Dismiss notification' })
    expect(dismissButton).toHaveAttribute('type', 'button')
    expect(dismissButton).toHaveClass('h-8', 'w-8', 'focus-visible:ring-2')
    fireEvent.click(dismissButton)

    expect(clearTimeoutSpy).toHaveBeenCalledTimes(1)
    expect(clearTimeoutSpy.mock.calls[0][0]).not.toBeNull()

    clearTimeoutSpy.mockRestore()
  })

  it('clears pending auto-dismiss timers on unmount', () => {
    const clearTimeoutSpy = vi.spyOn(window, 'clearTimeout')
    const { unmount } = render(
      <ToastProvider>
        <ToastHarness />
      </ToastProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Show success' }))
    clearTimeoutSpy.mockClear()
    unmount()

    expect(clearTimeoutSpy).toHaveBeenCalledTimes(1)
    expect(clearTimeoutSpy.mock.calls[0][0]).not.toBeNull()

    clearTimeoutSpy.mockRestore()
  })

  it('does not schedule a timer for duplicate toasts', () => {
    const setTimeoutSpy = vi.spyOn(window, 'setTimeout')

    const { container } = render(
      <ToastProvider>
        <ToastHarness />
      </ToastProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Show success' }))
    fireEvent.click(screen.getByRole('button', { name: 'Show success' }))

    expect(visibleToastTitles(container).filter((title) => title === 'Saved')).toHaveLength(1)
    expect(setTimeoutSpy).toHaveBeenCalledTimes(1)

    setTimeoutSpy.mockRestore()
  })

  it('cleans up timers for toasts dropped by the visible limit', () => {
    const clearTimeoutSpy = vi.spyOn(window, 'clearTimeout')

    const { container } = render(
      <ToastProvider>
        <ToastHarness />
      </ToastProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Show one' }))
    fireEvent.click(screen.getByRole('button', { name: 'Show two' }))
    fireEvent.click(screen.getByRole('button', { name: 'Show three' }))
    clearTimeoutSpy.mockClear()

    fireEvent.click(screen.getByRole('button', { name: 'Show four' }))

    expect(visibleToastTitles(container)).toEqual(['Two', 'Three', 'Four'])
    expect(clearTimeoutSpy).toHaveBeenCalledTimes(1)

    clearTimeoutSpy.mockRestore()
  })
})
