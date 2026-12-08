import { useHydrated, useNavigate } from '@tanstack/react-router'
import { useServerFn } from '@tanstack/react-start'
import { useState, type FormEvent } from 'react'
import {
  CREDENTIALS_REQUIRED,
  MAX_PASSWORD_LENGTH,
  readCredentials,
} from '../lib/credentials'
import { safeRedirect } from '../lib/redirect'
import { login } from '../server/auth/login'

export function LoginPage({ redirect }: Readonly<{ redirect?: string }>) {
  const navigate = useNavigate()
  const signIn = useServerFn(login)
  // The button stays disabled until React can handle the submit.
  const hydrated = useHydrated()
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const credentials = readCredentials(form.get('username'), form.get('password'))
    if (!credentials) {
      setError(CREDENTIALS_REQUIRED)
      return
    }

    setError('')
    setSubmitting(true)
    try {
      const result = await signIn({ data: credentials })
      if (result.ok) {
        await navigate({ href: safeRedirect(redirect) })
        return
      }
      setError(result.error)
    } catch {
      setError('Sign in failed. Please try again.')
    }
    setSubmitting(false)
  }

  const errorProps = error
    ? { 'aria-invalid': true, 'aria-describedby': 'login-error' }
    : {}

  return (
    <main>
      <div className="card">
        <h1>auto-post</h1>
        {/* method="post" keeps the password out of the URL in every case. */}
        <form method="post" noValidate onSubmit={handleSubmit}>
          <label htmlFor="username">Username</label>
          <input
            id="username"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            required
            {...errorProps}
          />
          <label htmlFor="password">Password</label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            maxLength={MAX_PASSWORD_LENGTH}
            required
            {...errorProps}
          />
          <p
            id="login-error"
            className="error"
            aria-live="polite"
            data-testid="login-error"
          >
            {error}
          </p>
          <button type="submit" disabled={!hydrated || submitting}>
            Sign in
          </button>
        </form>
      </div>
    </main>
  )
}
