import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Sparkline } from './Sparkline'
import { Meter } from './Meter'
import { MetricTile } from './MetricTile'
import { WeekRibbon } from './WeekRibbon'

describe('data primitives', () => {
  it('renders a sparkline without axes, grid, or fill and handles short series', () => {
    const { rerender, container } = render(<Sparkline values={[]} title="Empty trend" />)

    expect(screen.getByRole('img', { name: 'Empty trend' })).toBeInTheDocument()
    expect(container.querySelectorAll('path')).toHaveLength(1)
    expect(container.querySelector('path')).toHaveAttribute('fill', 'none')
    expect(container.querySelectorAll('line')).toHaveLength(0)

    rerender(<Sparkline values={[5]} title="Single trend" />)
    expect(screen.getByRole('img', { name: 'Single trend' })).toBeInTheDocument()

    rerender(<Sparkline values={[1, 2, 3, 4, 5, 6, 7]} title="Week trend" />)
    expect(screen.getByRole('img', { name: 'Week trend' })).toBeInTheDocument()
  })

  it('renders a capped meter with an optional pace marker', () => {
    const { container } = render(<Meter value={120} cap={100} label="Burn" pacePercent={45} />)

    expect(screen.getByRole('meter')).toHaveAttribute('aria-valuenow', '100')
    expect(container.querySelector('[style*="width: 100%"]')).toBeInTheDocument()
    expect(container.querySelector('[style*="left: 45%"]')).toBeInTheDocument()
  })

  it('renders metric tile labels, data typography, and insight copy', () => {
    render(<MetricTile label="Spend" value="$42" insight="Under pace" sparkline={<Sparkline values={[1, 2]} />} />)

    expect(screen.getByLabelText('Spend')).toBeInTheDocument()
    expect(screen.getByText('$42')).toHaveClass('font-data')
    expect(screen.getByText('Under pace')).toBeInTheDocument()
  })

  it('renders seven week states and a visible today marker', () => {
    const { container } = render(<WeekRibbon todayIndex={2} days={['done', 'partial', 'missed']} />)

    const week = screen.getByRole('list', { name: 'Week status' })
    expect(within(week).getAllByRole('listitem')).toHaveLength(7)
    expect(screen.getByRole('listitem', { name: 'Wed: missed, today' })).toHaveAttribute('aria-current', 'date')
    expect(container.querySelector('[data-today="true"]')).toHaveTextContent('Wed')
    expect(container.querySelector('[data-today="true"] [aria-hidden="true"]')).toBeInTheDocument()
  })
})
