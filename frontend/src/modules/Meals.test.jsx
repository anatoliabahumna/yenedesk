import { screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Meals from './Meals'
import { renderWithProviders } from '@/test/test-utils'

function currentWeekDate(offset) {
  const today = new Date()
  const monday = new Date(today)
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7))
  monday.setDate(monday.getDate() + offset)
  return monday.toISOString().slice(0, 10)
}

const mealMocks = vi.hoisted(() => ({
  useMealsData: vi.fn(),
}))

vi.mock('@/hooks/useMealsData', () => ({
  useMealsData: mealMocks.useMealsData,
}))

function mealsData(overrides = {}) {
  return {
    recipes: [],
    mealPlans: [],
    isLoading: false,
    isError: false,
    error: null,
    saveRecipe: vi.fn(),
    savePlan: vi.fn(),
    deleteRecipe: vi.fn(),
    deletePlan: vi.fn(),
    ...overrides,
  }
}

describe('Meals', () => {
  beforeEach(() => {
    mealMocks.useMealsData.mockReturnValue(mealsData())
  })

  it('always renders seven stable meal slots', () => {
    renderWithProviders(<Meals />)

    const strip = screen.getByLabelText('Meal week strip')
    expect(within(strip).getAllByRole('button', { name: /meal slot$/ })).toHaveLength(7)
    expect(screen.getByText('0 / 7 planned')).toBeInTheDocument()
  })

  it('announces the loading state', () => {
    mealMocks.useMealsData.mockReturnValue(mealsData({ isLoading: true }))

    renderWithProviders(<Meals />)

    expect(screen.getByRole('status')).toHaveTextContent('Loading meals')
  })

  it('uses row-specific meal plan action labels', () => {
    mealMocks.useMealsData.mockReturnValue(mealsData({
      mealPlans: [{ id: 1, date: '2026-05-20', type: 'dinner', recipe_id: null, note: '' }],
    }))

    renderWithProviders(<Meals />)

    expect(screen.getByRole('button', { name: /Edit meal plan dinner/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Delete meal plan dinner/i })).toBeInTheDocument()
  })

  it('pluralizes meal counts in the week strip', () => {
    mealMocks.useMealsData.mockReturnValue(mealsData({
      mealPlans: [
        { id: 1, date: currentWeekDate(0), type: 'dinner', recipe_id: null, note: '' },
        { id: 2, date: currentWeekDate(0), type: 'lunch', recipe_id: null, note: '' },
      ],
    }))

    renderWithProviders(<Meals />)

    expect(screen.getByText('2 plans')).toBeInTheDocument()
  })
})
