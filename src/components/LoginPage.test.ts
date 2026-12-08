// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { login } from '../server/auth/login'
import { LoginPage } from './LoginPage'

const navigate = vi.fn()
vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => navigate,
  useHydrated: () => true,
}))
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }))
vi.mock('../server/auth/login', () => ({ login: vi.fn() }))

beforeEach(() => vi.resetAllMocks())
afterEach(cleanup)

function submit(username: string, password: string, redirect?: string) {
  render(createElement(LoginPage, { redirect }))
  fireEvent.change(screen.getByLabelText('Username'), { target: { value: username } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } })
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
}

const errorText = () => screen.getByTestId('login-error').textContent

describe('LoginPage', () => {
  it('goes to /posts after a successful sign-in', async () => {
    vi.mocked(login).mockResolvedValue({ ok: true })
    submit('owner', 'pw')
    await waitFor(() => expect(navigate).toHaveBeenCalledWith({ href: '/posts' }))
    expect(login).toHaveBeenCalledWith({ data: { username: 'owner', password: 'pw' } })
  })

  it.each([
    ['/posts/new', '/posts/new'],
    ['https://example.com', '/posts'],
    ['//example.com', '/posts'],
  ])('lands on the right page for redirect=%s', async (redirect, target) => {
    vi.mocked(login).mockResolvedValue({ ok: true })
    submit('owner', 'pw', redirect)
    await waitFor(() => expect(navigate).toHaveBeenCalledWith({ href: target }))
  })

  it('links the error to both inputs', () => {
    submit('', '')
    for (const label of ['Username', 'Password']) {
      const input = screen.getByLabelText(label)
      expect(input.getAttribute('aria-invalid')).toBe('true')
      expect(input.getAttribute('aria-describedby')).toBe('login-error')
    }
  })

  it('shows the server error and stays on the page', async () => {
    vi.mocked(login).mockResolvedValue({
      ok: false,
      error: 'Invalid username or password',
    })
    submit('owner', 'bad')
    await waitFor(() => expect(errorText()).toBe('Invalid username or password'))
    expect(navigate).not.toHaveBeenCalled()
    expect(screen.getByRole('button').hasAttribute('disabled')).toBe(false)
  })

  it.each([
    ['', 'pw'],
    ['owner', ''],
  ])('requires both fields (%j / %j) without calling the server', (user, pass) => {
    submit(user, pass)
    expect(errorText()).toBe('Username and password are required')
    expect(login).not.toHaveBeenCalled()
  })

  it('disables the button while submitting', () => {
    vi.mocked(login).mockReturnValue(new Promise(() => {}))
    submit('owner', 'pw')
    expect(screen.getByRole('button').hasAttribute('disabled')).toBe(true)
  })

  it('shows a generic error when the request fails', async () => {
    vi.mocked(login).mockRejectedValue(new Error('network'))
    submit('owner', 'pw')
    await waitFor(() => expect(errorText()).toBe('Sign in failed. Please try again.'))
    expect(navigate).not.toHaveBeenCalled()
  })

  it('announces errors politely and never submits credentials in the URL', () => {
    const { container } = render(createElement(LoginPage))
    expect(screen.getByTestId('login-error').getAttribute('aria-live')).toBe('polite')
    expect(container.querySelector('form')?.getAttribute('method')).toBe('post')
  })
})
