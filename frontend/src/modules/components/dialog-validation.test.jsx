import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { CategoryDialog } from './CategoryDialog'
import { PlanDialog } from './PlanDialog'
import { RecipeDialog } from './RecipeDialog'
import { RecurringDrawer } from './RecurringDrawer'
import { TransactionDialog } from './TransactionDialog'

const noop = vi.fn()

function expectInvalidControl(label, errorText, errorId) {
  const control = screen.getByLabelText(label)
  const error = screen.getByText(errorText)

  expect(control).toHaveAttribute('aria-invalid', 'true')
  expect(control).toHaveAttribute('aria-describedby', errorId)
  expect(control).toHaveAttribute('aria-errormessage', errorId)
  expect(error).toHaveAttribute('id', errorId)
  expect(error).toHaveAttribute('role', 'alert')
}

describe('dialog validation accessibility', () => {
  it('binds category validation errors to the name field', () => {
    render(
      <CategoryDialog
        isOpen
        onOpenChange={noop}
        currentCategory={null}
        form={{ name: '', kind: 'expense' }}
        setForm={noop}
        formErrors={{ name: 'Category name is required' }}
        isSubmitting={false}
        onSubmit={noop}
      />,
    )

    expectInvalidControl('Name', 'Category name is required', 'category-name-error')
  })

  it('binds transaction validation errors to their controls', () => {
    render(
      <TransactionDialog
        isOpen
        onOpenChange={noop}
        currentTransaction={null}
        form={{ category_id: '', amount: '', date: '', note: '' }}
        setForm={noop}
        formErrors={{
          category_id: 'Please select a category',
          amount: 'Amount must be greater than 0',
          date: 'Date is required',
        }}
        isSubmitting={false}
        onSubmit={noop}
        categories={[{ id: 1, name: 'Food', kind: 'expense' }]}
      />,
    )

    expectInvalidControl('Category', 'Please select a category', 'transaction-category-error')
    expectInvalidControl('Amount', 'Amount must be greater than 0', 'transaction-amount-error')
    expectInvalidControl('Date', 'Date is required', 'transaction-date-error')
  })

  it('binds recipe and meal plan validation errors to their controls', () => {
    const { rerender } = render(
      <RecipeDialog
        isOpen
        onOpenChange={noop}
        currentRecipe={null}
        form={{ title: '', ingredients: '', steps: '' }}
        setForm={noop}
        formErrors={{ title: 'Recipe title is required' }}
        isSubmitting={false}
        onSubmit={noop}
      />,
    )

    expectInvalidControl('Title', 'Recipe title is required', 'recipe-title-error')

    rerender(
      <PlanDialog
        isOpen
        onOpenChange={noop}
        currentPlan={null}
        form={{ date: '', type: 'dinner', recipe_id: '', note: '' }}
        setForm={noop}
        formErrors={{ date: 'Date is required' }}
        isSubmitting={false}
        onSubmit={noop}
        recipes={[]}
      />,
    )

    expectInvalidControl('Date', 'Date is required', 'plan-date-error')
  })

  it('binds recurring transaction validation errors to their controls', () => {
    const onSubmit = vi.fn()

    render(
      <RecurringDrawer
        categories={[]}
        open
        onOpenChange={noop}
        onSubmit={onSubmit}
        isSubmitting={false}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Add recurring' }))

    expectInvalidControl('Category', 'Create or choose a category first', 'recurring-category-error')
    expectInvalidControl('Amount', 'Amount must be greater than 0', 'recurring-amount-error')
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('submits a valid recurring transaction rule', async () => {
    const onSubmit = vi.fn().mockResolvedValue(false)

    render(
      <RecurringDrawer
        categories={[{ id: 1, name: 'Rent', kind: 'expense' }]}
        open
        onOpenChange={noop}
        onSubmit={onSubmit}
        isSubmitting={false}
      />,
    )

    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '1200.50' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add recurring' }))

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
        category_id: 1,
        amount: 1200.5,
        recurrence_rule: 'monthly:1@09:00',
      }))
    })
  })

  it('submits weekly recurring rules in the backend recurrence format', async () => {
    const onSubmit = vi.fn().mockResolvedValue(false)

    render(
      <RecurringDrawer
        categories={[{ id: 1, name: 'Rent', kind: 'expense' }]}
        open
        onOpenChange={noop}
        onSubmit={onSubmit}
        isSubmitting={false}
      />,
    )

    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '1200.50' } })
    fireEvent.change(screen.getByLabelText('Frequency'), { target: { value: 'weekly' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add recurring' }))

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
        recurrence_rule: 'weekly:mon@09:00',
      }))
    })
  })
})
