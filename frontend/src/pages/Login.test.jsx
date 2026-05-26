import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Login from './Login'

const authState = vi.hoisted(() => ({
  isAuthenticated: false,
  login: vi.fn(),
  status: 'unauthenticated',
}))

const themeState = vi.hoisted(() => ({
  resolvedTheme: 'light',
  toggleTheme: vi.fn(),
}))

vi.mock('@/components/AuthProvider', () => ({
  useAuth: () => authState,
}))

vi.mock('@/components/use-theme', () => ({
  useTheme: () => themeState,
}))

describe('Login', () => {
  beforeEach(() => {
    authState.isAuthenticated = false
    authState.login = vi.fn()
    authState.status = 'unauthenticated'
    themeState.resolvedTheme = 'light'
    themeState.toggleTheme = vi.fn()
  })

  it('announces login failures and ties them to the password field', async () => {
    authState.login = vi.fn().mockRejectedValue(new Error('Invalid password'))

    render(
      <MemoryRouter>
        <Login />
      </MemoryRouter>,
    )

    const password = screen.getByLabelText('Password')
    fireEvent.change(password, { target: { value: 'wrong password' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Invalid password')
    expect(alert).toHaveAttribute('id', 'login-error')
    await waitFor(() => expect(password).toHaveAttribute('aria-invalid', 'true'))
    expect(password).toHaveAttribute('aria-describedby', 'login-error')
    expect(password).toHaveAttribute('aria-errormessage', 'login-error')
  })

  it('announces the session loading state', () => {
    authState.status = 'loading'

    render(
      <MemoryRouter>
        <Login />
      </MemoryRouter>,
    )

    expect(screen.getByRole('status')).toHaveTextContent('Loading')
  })

  it('exposes an accessible theme toggle', () => {
    render(
      <MemoryRouter>
        <Login />
      </MemoryRouter>,
    )

    const themeToggle = screen.getByRole('button', { name: 'Switch to dark theme' })
    expect(themeToggle).toHaveClass('min-h-9', 'focus-visible:ring-2')

    fireEvent.click(themeToggle)
    expect(themeState.toggleTheme).toHaveBeenCalled()
  })
})
