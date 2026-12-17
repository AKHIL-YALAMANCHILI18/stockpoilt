import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { AuthProvider } from '@/contexts/AuthContext'
import { LoginPage } from '@/pages/LoginPage'

describe('LoginPage', () => {
  it('renders employee sign-in form and demo prefill buttons', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <AuthProvider>
          <LoginPage />
        </AuthProvider>
      </MemoryRouter>
    )

    expect(screen.getByRole('heading', { name: 'Employee Sign In' })).toBeInTheDocument()
    expect(screen.getByLabelText('Work Email')).toBeInTheDocument()
    expect(screen.getByLabelText('Password')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Manager' }))
    expect(screen.getByLabelText('Work Email')).toHaveValue('manager@stockpilot.demo')

    await user.click(screen.getByRole('button', { name: 'Forgot password?' }))
    expect(screen.getByText('Reset Password')).toBeInTheDocument()
  })
})
