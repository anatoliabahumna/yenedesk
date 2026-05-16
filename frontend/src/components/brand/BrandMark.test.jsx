import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { BrandMark } from './BrandMark'

describe('BrandMark', () => {
  it('can be exposed as a named image', () => {
    render(<BrandMark title="YeneDesk" />)

    expect(screen.getByRole('img', { name: 'YeneDesk' })).toBeInTheDocument()
  })

  it('is decorative when no title is provided', () => {
    const { container } = render(<BrandMark />)

    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })
})

