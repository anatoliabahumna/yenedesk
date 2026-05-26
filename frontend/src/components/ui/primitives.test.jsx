import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Card } from './card'
import { Badge } from './badge'
import { Button } from './button'
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle, DrawerTrigger } from './drawer'
import { Field } from './field'
import { IconButton } from './icon-button'
import { ListRow } from './list-row'
import { Skeleton } from './skeleton'
import { StatusDot } from './status-dot'
import { Surface } from './surface'
import { DateGroupHeader, TableHeader, TableShell } from './table'
import { Toolbar } from './toolbar'

describe('UI primitives', () => {
  it('renders the compound Card API', () => {
    render(
      <Card>
        <Card.Header>
          <Card.Title>Today</Card.Title>
          <Card.Description>Due before midnight.</Card.Description>
          <Card.Actions><button type="button">Action</button></Card.Actions>
        </Card.Header>
        <Card.Body>Body</Card.Body>
      </Card>,
    )

    expect(screen.getByText('Today')).toBeInTheDocument()
    expect(screen.getByText('Due before midnight.')).toBeInTheDocument()
    expect(screen.getByText('Body')).toBeInTheDocument()
  })

  it('renders tone primitives without errors', () => {
    render(
      <div>
        <Surface variant="default">Default</Surface>
        <Surface variant="muted">Muted</Surface>
        <Surface variant="sunken">Sunken</Surface>
        <Surface variant="raised">Raised</Surface>
        <Badge tone="neutral">Neutral</Badge>
        <Badge tone="accent">Accent</Badge>
        <Badge tone="success">Success</Badge>
        <Badge tone="warning">Warning</Badge>
        <Badge tone="danger">Danger</Badge>
        <StatusDot tone="neutral" />
        <StatusDot tone="accent" />
        <StatusDot tone="success" />
        <Skeleton className="h-4 w-4" />
      </div>,
    )

    expect(screen.getByText('Default')).toBeInTheDocument()
    expect(screen.getByText('Danger')).toBeInTheDocument()
  })

  it('renders ListRow slots', () => {
    render(
      <ListRow
        leading={<span>Leading</span>}
        title="Row title"
        subtitle="Subtitle"
        meta="Meta"
        trailing={<span>Trailing</span>}
      />,
    )

    expect(screen.getByText('Leading')).toBeInTheDocument()
    expect(screen.getByText('Row title')).toBeInTheDocument()
    expect(screen.getByText('Subtitle')).toBeInTheDocument()
    expect(screen.getByText('Meta')).toBeInTheDocument()
    expect(screen.getByText('Trailing')).toBeInTheDocument()
  })

  it('requires an aria-label for IconButton and keeps a focus-visible ring class', () => {
    expect(() => render(<IconButton />)).toThrow(/aria-label/)

    render(<IconButton aria-label="Open menu">?</IconButton>)
    expect(screen.getByLabelText('Open menu').className).toContain('focus-visible:ring-2')
  })

  it('defaults Button to type button and preserves submit buttons', () => {
    render(
      <div>
        <Button>Plain action</Button>
        <Button type="submit">Submit action</Button>
      </div>,
    )

    expect(screen.getByRole('button', { name: 'Plain action' })).toHaveAttribute('type', 'button')
    expect(screen.getByRole('button', { name: 'Submit action' })).toHaveAttribute('type', 'submit')
  })

  it('renders Field in label, control, hint order', () => {
    render(
      <Field label="Name" htmlFor="name" hint="Shown in the app.">
        <input id="name" />
      </Field>,
    )

    const field = screen.getByText('Name').parentElement
    expect([...field.children].map((node) => node.tagName)).toEqual(['LABEL', 'INPUT', 'P'])
    expect(screen.getByLabelText('Name')).toHaveAttribute('aria-describedby', 'name-hint')
    expect(screen.getByText('Shown in the app.')).toHaveAttribute('id', 'name-hint')
  })

  it('binds Field errors to the control', () => {
    render(
      <Field label="Amount" htmlFor="amount" error="Amount is required.">
        <input id="amount" aria-describedby="amount-help" aria-invalid="false" />
      </Field>,
    )

    const control = screen.getByLabelText('Amount')
    expect(control).toHaveAttribute('aria-invalid', 'true')
    expect(control).toHaveAttribute('aria-describedby', 'amount-help amount-error')
    expect(control).toHaveAttribute('aria-errormessage', 'amount-error')
    expect(screen.getByRole('alert')).toHaveAttribute('id', 'amount-error')
  })

  it('renders table and toolbar slots', () => {
    render(
      <div>
        <TableShell>
          <TableHeader>Columns</TableHeader>
          <DateGroupHeader>May</DateGroupHeader>
        </TableShell>
        <Toolbar left="Left" center="Center" right="Right" />
      </div>,
    )

    expect(screen.getByText('Columns')).toBeInTheDocument()
    expect(screen.getByText('May')).toBeInTheDocument()
    expect(screen.getByText('Left')).toBeInTheDocument()
    expect(screen.getByText('Center')).toBeInTheDocument()
    expect(screen.getByText('Right')).toBeInTheDocument()
  })

  it('opens Drawer content from a right-edge panel', async () => {
    render(
      <Drawer>
        <DrawerTrigger>Open drawer</DrawerTrigger>
        <DrawerContent>
          <DrawerHeader>
            <DrawerTitle>Recurring</DrawerTitle>
            <DrawerDescription>Build a repeat rule.</DrawerDescription>
          </DrawerHeader>
        </DrawerContent>
      </Drawer>,
    )

    fireEvent.click(screen.getByText('Open drawer'))
    expect(await screen.findByText('Recurring')).toBeInTheDocument()
    expect(screen.getByRole('dialog').className).toContain('right-0')
  })
})
