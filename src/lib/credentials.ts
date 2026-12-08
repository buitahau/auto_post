// Shared by the login form and the login server function.
export const CREDENTIALS_REQUIRED = 'Username and password are required'

export const MAX_PASSWORD_LENGTH = 1024

export type LoginResult = { ok: true } | { ok: false; error: string }

export interface Credentials {
  username: string
  password: string
}

/** Returns trimmed-username credentials, or null if either field is empty. */
export function readCredentials(
  username: unknown,
  password: unknown,
): Credentials | null {
  if (typeof username !== 'string' || typeof password !== 'string') return null
  const trimmed = username.trim()
  return trimmed && password ? { username: trimmed, password } : null
}
