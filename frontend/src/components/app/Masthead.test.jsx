import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Masthead } from './Masthead'

describe('Masthead', () => {
  it('renders module rule, kicker, title, and artifact', () => {
    render(
      <Masthead module="finance" kicker="May" title="Finance" artifact={<span>Burn 42%</span>}>
        Month in motion
      </Masthead>,
    )

    expect(screen.getByRole('banner')).toHaveStyle('--module-accent: hsl(var(--m-finance))')
    expect(screen.getByText('May')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Finance' })).toBeInTheDocument()
    expect(screen.getByText('Burn 42%')).toBeInTheDocument()
  })
})

