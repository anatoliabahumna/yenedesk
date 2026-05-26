import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { SegmentedControl, SegmentedPanel } from './SegmentedControl'

const items = [
  { id: 'all', label: 'All' },
  { id: 'open', label: 'Open' },
  { id: 'done', label: 'Done' },
]

describe('SegmentedControl', () => {
  it('exposes single-select radio semantics and keyboard movement without tab roles', () => {
    const onChange = vi.fn()

    render(<SegmentedControl items={items} value="open" onChange={onChange} label="Task filters" />)

    expect(screen.getByRole('radiogroup', { name: 'Task filters' })).toBeInTheDocument()
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
    const radio = screen.getByRole('radio', { name: 'Open' })
    expect(radio).toHaveAttribute('aria-checked', 'true')
    expect(radio).not.toHaveAttribute('aria-selected')
    expect(screen.getByRole('radio', { name: 'All' })).toHaveAttribute('aria-checked', 'false')

    fireEvent.keyDown(screen.getByRole('radiogroup', { name: 'Task filters' }), { key: 'ArrowRight' })

    expect(onChange).toHaveBeenCalledWith('done')
  })

  it('exposes tab semantics and panel wiring for section switchers', () => {
    const onChange = vi.fn()

    render(
      <>
        <SegmentedControl
          items={items}
          value="open"
          onChange={onChange}
          label="Sections"
          semantic="tabs"
          idPrefix="example-section"
        />
        <SegmentedPanel idPrefix="example-section" value="open">Open panel</SegmentedPanel>
      </>,
    )

    expect(screen.getByRole('tablist', { name: 'Sections' })).toBeInTheDocument()
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument()
    const tab = screen.getByRole('tab', { name: 'Open' })
    expect(tab).toHaveAttribute('aria-selected', 'true')
    expect(tab).not.toHaveAttribute('aria-checked')
    expect(tab).toHaveAttribute('aria-controls', 'example-section-open-panel')
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', 'example-section-open-tab')

    fireEvent.keyDown(screen.getByRole('tablist', { name: 'Sections' }), { key: 'ArrowRight' })

    expect(onChange).toHaveBeenCalledWith('done')
  })
})
