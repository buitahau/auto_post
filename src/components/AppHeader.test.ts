// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { logout } from '../server/auth/logout'
import { AppHeader } from './AppHeader'

const navigate = vi.fn()
vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => navigate,
  useHydrated: () => true,
  Link: ({ to, children }: { to: string; children: ReactNode }) =>
    createElement('a', { href: to }, children),
}))
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }))
vi.mock('../server/auth/logout', () => ({ logout: vi.fn() }))

beforeEach(() => vi.resetAllMocks())
afterEach(cleanup)

const signOut = () => {
  render(createElement(AppHeader))
  fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
}

describe('AppHeader', () => {
  it('signs out, then goes to /login', async () => {
    vi.mocked(logout).mockResolvedValue(undefined)
    signOut()
    await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: '/login' }))
    expect(logout).toHaveBeenCalledTimes(1)
  })

  it('stays and shows an error when sign-out fails', async () => {
    vi.mocked(logout).mockRejectedValue(new Error('network'))
    signOut()
    expect((await screen.findByRole('alert')).textContent).toContain('Sign out failed')
    expect(navigate).not.toHaveBeenCalled()
  })
})
