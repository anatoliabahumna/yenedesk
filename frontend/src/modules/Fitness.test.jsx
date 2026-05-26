import { fireEvent, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Fitness from './Fitness'
import { renderWithProviders } from '@/test/test-utils'

const fitnessMocks = vi.hoisted(() => ({
  useFitnessData: vi.fn(),
}))

vi.mock('@/hooks/useFitnessData', () => ({
  useFitnessData: fitnessMocks.useFitnessData,
}))

function fitnessData(overrides = {}) {
  return {
    workouts: [],
    isLoading: false,
    isError: false,
    error: null,
    saveWorkout: vi.fn(),
    deleteWorkout: vi.fn(),
    ...overrides,
  }
}

describe('Fitness', () => {
  beforeEach(() => {
    fitnessMocks.useFitnessData.mockReturnValue(fitnessData())
  })

  it('renders a seven-day weekly bar frame when the week is empty', () => {
    renderWithProviders(<Fitness />)

    expect(screen.getByRole('heading', { name: 'Fitness' })).toBeInTheDocument()
    const frames = screen.getAllByLabelText('Weekly workout bars')
    expect(frames[0]).toHaveAttribute('role', 'list')
    expect(within(frames[0]).getAllByLabelText(/minutes$/)).toHaveLength(7)
    expect(screen.getByText('Log an activity to start the weekly view.')).toBeInTheDocument()
  })

  it('announces the loading state', () => {
    fitnessMocks.useFitnessData.mockReturnValue(fitnessData({ isLoading: true }))

    renderWithProviders(<Fitness />)

    expect(screen.getByRole('status')).toHaveTextContent('Loading fitness')
  })

  it('associates activity validation errors with invalid fields', () => {
    renderWithProviders(<Fitness />)

    fireEvent.click(screen.getByRole('button', { name: 'Log activity' }))

    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Date'), { target: { value: '' } })
    fireEvent.change(within(dialog).getByLabelText('Minutes'), { target: { value: '-5' } })
    fireEvent.change(within(dialog).getByLabelText('Calories'), { target: { value: '-10' } })
    fireEvent.change(within(dialog).getByLabelText('Steps'), { target: { value: '-1' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Log activity' }))

    expect(within(dialog).getByLabelText('Date')).toHaveAttribute('aria-describedby', 'fitness-date-error')
    expect(within(dialog).getByLabelText('Date')).toHaveAttribute('aria-errormessage', 'fitness-date-error')
    expect(within(dialog).getByLabelText('Minutes')).toHaveAttribute('aria-describedby', 'fitness-duration-error')
    expect(within(dialog).getByLabelText('Minutes')).toHaveAttribute('aria-errormessage', 'fitness-duration-error')
    expect(within(dialog).getByLabelText('Calories')).toHaveAttribute('aria-describedby', 'fitness-calories-error')
    expect(within(dialog).getByLabelText('Calories')).toHaveAttribute('aria-errormessage', 'fitness-calories-error')
    expect(within(dialog).getByLabelText('Steps')).toHaveAttribute('aria-describedby', 'fitness-steps-error')
    expect(within(dialog).getByLabelText('Steps')).toHaveAttribute('aria-errormessage', 'fitness-steps-error')
    expect(within(dialog).getAllByRole('alert')).toHaveLength(4)
  })

  it('uses row-specific workout action labels', () => {
    fitnessMocks.useFitnessData.mockReturnValue(fitnessData({
      workouts: [{
        id: 1,
        date: '2026-05-20',
        type: 'Running',
        duration_minutes: 35,
        calories_burned: 0,
        steps: 0,
        note: '',
      }],
    }))

    renderWithProviders(<Fitness />)

    expect(screen.getByRole('button', { name: /Edit workout Running/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Delete workout Running/i })).toBeInTheDocument()
  })
})
