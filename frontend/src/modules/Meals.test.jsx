import { screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import Meals from './Meals'
import { renderWithProviders } from '@/test/test-utils'

vi.mock('@/hooks/useMealsData', () => ({
  useMealsData: () => ({
    recipes: [],
    mealPlans: [],
    isLoading: false,
    saveRecipe: vi.fn(),
    savePlan: vi.fn(),
    deleteRecipe: vi.fn(),
    deletePlan: vi.fn(),
  }),
}))

describe('Meals', () => {
  it('always renders seven stable meal slots', () => {
    renderWithProviders(<Meals />)

    const strip = screen.getByLabelText('Meal week strip')
    expect(within(strip).getAllByRole('button', { name: /meal slot$/ })).toHaveLength(7)
    expect(screen.getByText('0 / 7 planned')).toBeInTheDocument()
  })
})
