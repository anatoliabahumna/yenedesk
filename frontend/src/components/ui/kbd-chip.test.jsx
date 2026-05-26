import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { KbdChip } from './kbd-chip'

describe('KbdChip', () => {
  it('renders keyboard hints with kbd styling', () => {
    render(<KbdChip>⌘K</KbdChip>)

    expect(screen.getByText('⌘K')).toHaveClass('yd-kbd')
  })
})
