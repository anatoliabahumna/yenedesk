import { screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import Fitness from './Fitness'
import { renderWithProviders } from '@/test/test-utils'

vi.mock('@/hooks/useFitnessData', () => ({
  useFitnessData: () => ({
    workouts: [],
    isLoading: false,
    isError: false,
    error: null,
    saveWorkout: vi.fn(),
    deleteWorkout: vi.fn(),
  }),
}))

describe('Fitness', () => {
  it('renders a seven-day weekly bar frame when the week is empty', () => {
    renderWithProviders(<Fitness />)

    expect(screen.getByRole('heading', { name: 'Fitness' })).toBeInTheDocument()
    const frames = screen.getAllByLabelText('Weekly workout bars')
    expect(within(frames[0]).getAllByLabelText(/minutes$/)).toHaveLength(7)
    expect(screen.getByText('The weekly frame stays ready with zero-minute days.')).toBeInTheDocument()
  })
})
