import { Link, useHydrated, useNavigate } from '@tanstack/react-router'
import { useServerFn } from '@tanstack/react-start'
import { useState } from 'react'
import { logout } from '../server/auth/logout'

export function AppHeader() {
  const navigate = useNavigate()
  const signOut = useServerFn(logout)
  const hydrated = useHydrated()
  const [failed, setFailed] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  async function handleSignOut() {
    setFailed(false)
    setSubmitting(true)
    try {
      await signOut()
      await navigate({ to: '/login' })
    } catch {
      setFailed(true)
      setSubmitting(false)
    }
  }

  return (
    <header className="app-header">
      <strong>auto-post</strong>
      <nav aria-label="Main">
        <Link to="/posts" activeOptions={{ exact: true }}>
          Posts
        </Link>
        <Link to="/posts/new">New post</Link>
      </nav>
      {failed && (
        <span className="error" role="alert">
          Sign out failed. Please try again.
        </span>
      )}
      <button type="button" onClick={handleSignOut} disabled={!hydrated || submitting}>
        Sign out
      </button>
    </header>
  )
}
