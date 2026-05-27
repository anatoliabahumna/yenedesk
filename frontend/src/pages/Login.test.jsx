import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Login from './Login'

const authState = vi.hoisted(() => ({
  isAuthenticated: false,
  isPasswordRecovery: false,
  login: vi.fn(),
  resetPassword: vi.fn(),
  signUp: vi.fn(),
  status: 'unauthenticated',
  updatePassword: vi.fn(),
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
    authState.isPasswordRecovery = false
    authState.login = vi.fn()
    authState.resetPassword = vi.fn()
    authState.signUp = vi.fn()
    authState.status = 'unauthenticated'
    authState.updatePassword = vi.fn()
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

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'user@example.com' } })
    const password = screen.getByLabelText('Password')
    fireEvent.change(password, { target: { value: 'wrong password' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Invalid password')
    expect(alert).toHaveAttribute('id', 'login-error')
    await waitFor(() => expect(password).toHaveAttribute('aria-invalid', 'true'))
    expect(password).toHaveAttribute('aria-describedby', 'login-error')
    expect(password).toHaveAttribute('aria-errormessage', 'login-error')
    expect(authState.login).toHaveBeenCalledWith('user@example.com', 'wrong password', { captchaToken: '' })
  })

  it('supports public account signup with email and password', async () => {
    authState.signUp = vi.fn().mockResolvedValue({})

    render(
      <MemoryRouter>
        <Login />
      </MemoryRouter>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Create an account' }))
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'new@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'correct horse battery staple' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))

    await screen.findByText('Check your email to confirm your account.')
    expect(authState.signUp).toHaveBeenCalledWith('new@example.com', 'correct horse battery staple', { captchaToken: '' })
  })

  it('supports password reset email flow', async () => {
    authState.resetPassword = vi.fn().mockResolvedValue()

    render(
      <MemoryRouter>
        <Login />
      </MemoryRouter>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Forgot password?' }))
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'user@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send reset email' }))

    await screen.findByText('Check your email for the reset link.')
    expect(authState.resetPassword).toHaveBeenCalledWith('user@example.com', { captchaToken: '' })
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
