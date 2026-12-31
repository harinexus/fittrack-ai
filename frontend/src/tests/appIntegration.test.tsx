import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ProtectedRoute } from '../components/layout/ProtectedRoute'
import { AuthProvider } from '../context/AuthContext'
import { LoginPage } from '../pages/LoginPage'
import { RegisterPage } from '../pages/RegisterPage'

describe('Frontend Auth & Routing Integration', () => {
  it('renders Sign In page with email, password, and registration link', () => {
    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/login']}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    )

    expect(screen.getByText(/Welcome back to FitTrack AI/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/Email Address/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/Password/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Sign In/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Create an account/i })).toBeInTheDocument()
  })

  it('renders Register page with regional voice coaching language options', () => {
    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/register']}>
          <Routes>
            <Route path="/register" element={<RegisterPage />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    )

    expect(screen.getByText(/Create Your FitTrack AI Account/i)).toBeInTheDocument()
    const langSelect = screen.getByLabelText(/Voice Coaching Language/i)
    expect(langSelect).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /Tamil/i })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /Hindi/i })).toBeInTheDocument()
  })

  it('redirects unauthenticated users from protected route to login', async () => {
    localStorage.clear()
    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route path="/login" element={<div>Login Screen Target</div>} />
            <Route element={<ProtectedRoute />}>
              <Route path="/" element={<div>Private Dashboard</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    )

    expect(await screen.findByText('Login Screen Target')).toBeInTheDocument()
  })
})
