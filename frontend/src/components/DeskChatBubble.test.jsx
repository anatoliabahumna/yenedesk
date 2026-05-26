import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DeskChatBubble } from './DeskChatBubble'

describe('DeskChatBubble', () => {
  beforeEach(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: vi.fn().mockResolvedValue(undefined),
      },
    })
  })

  it('marks assistant messages as copied only after clipboard write succeeds', async () => {
    render(<DeskChatBubble message={{ role: 'assistant', content: 'Weekly summary' }} />)

    fireEvent.click(screen.getByRole('button', { name: 'Copy message' }))

    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith('Weekly summary'))
    expect(await screen.findByRole('button', { name: 'Message copied' })).toBeInTheDocument()
  })

  it('keeps the copy action unchanged when clipboard write fails', async () => {
    navigator.clipboard.writeText.mockRejectedValueOnce(new Error('clipboard denied'))
    render(<DeskChatBubble message={{ role: 'assistant', content: 'Weekly summary' }} />)

    fireEvent.click(screen.getByRole('button', { name: 'Copy message' }))

    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith('Weekly summary'))
    expect(screen.getByRole('button', { name: 'Copy message' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Message copied' })).not.toBeInTheDocument()
  })

  it('clears the pending copy feedback timer on unmount', async () => {
    const clearTimeoutSpy = vi.spyOn(window, 'clearTimeout')
    const { unmount } = render(<DeskChatBubble message={{ role: 'assistant', content: 'Weekly summary' }} />)

    fireEvent.click(screen.getByRole('button', { name: 'Copy message' }))
    await screen.findByRole('button', { name: 'Message copied' })

    clearTimeoutSpy.mockClear()
    unmount()

    expect(clearTimeoutSpy).toHaveBeenCalledTimes(1)
    expect(clearTimeoutSpy.mock.calls[0][0]).not.toBeNull()

    clearTimeoutSpy.mockRestore()
  })
})
