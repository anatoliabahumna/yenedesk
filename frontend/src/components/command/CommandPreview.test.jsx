import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { CommandPreview } from './CommandPreview'

describe('CommandPreview', () => {
  it('renders intent, confidence, and parser badges', () => {
    render(<CommandPreview intent="task" confidence="high" badges={['Due: Friday', 'Cost: $45']} />)

    expect(screen.getByLabelText('Command preview')).toBeInTheDocument()
    expect(screen.getByText('task')).toBeInTheDocument()
    expect(screen.getByText('high')).toBeInTheDocument()
    expect(screen.getByText('Due: Friday')).toBeInTheDocument()
    expect(screen.getByText('Cost: $45')).toBeInTheDocument()
  })

  it('renders nothing without parser output', () => {
    const { container } = render(<CommandPreview />)

    expect(container).toBeEmptyDOMElement()
  })
})

