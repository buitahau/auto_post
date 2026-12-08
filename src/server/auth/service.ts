import { createHash, timingSafeEqual } from 'node:crypto'
import { getCookie, getRequest, setCookie } from '@tanstack/react-start/server'
import {
  CREDENTIALS_REQUIRED,
  MAX_PASSWORD_LENGTH,
  readCredentials,
  type LoginResult,
} from '../../lib/credentials'
import { loadEnv } from '../env'
import { isProduction } from '../startup'
import { verifyPassword } from './password'
import { clientIp, resetAttempts, takeAttempt, TOO_MANY_ATTEMPTS } from './rate-limit'
import {
  createSessionToken,
  SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
  verifySessionToken,
  type Session,
} from './session'

const INVALID_CREDENTIALS = 'Invalid username or password'

const cookieOptions = () => ({
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: isProduction(),
  path: '/',
})

const sameText = (a: string, b: string) =>
  timingSafeEqual(
    createHash('sha256').update(a).digest(),
    createHash('sha256').update(b).digest(),
  )

/** Checks the credentials and, if they match, sets the session cookie. */
export async function signIn(username: unknown, password: unknown): Promise<LoginResult> {
  const credentials = readCredentials(username, password)
  if (!credentials) return { ok: false, error: CREDENTIALS_REQUIRED }

  const env = loadEnv()
  const key = clientIp(getRequest(), {
    testHooks: env.ENABLE_TEST_HOOKS && !isProduction(),
    trustProxy: env.TRUST_PROXY,
  })
  if (!takeAttempt(key)) return { ok: false, error: TOO_MANY_ATTEMPTS }

  // Don't hash arbitrarily long input; it can't be the password.
  const tooLong = credentials.password.length > MAX_PASSWORD_LENGTH
  // Check both every time so timing doesn't reveal which one was wrong.
  const passwordOk =
    !tooLong && (await verifyPassword(credentials.password, env.ADMIN_PASSWORD_HASH))
  const usernameOk = sameText(credentials.username, env.ADMIN_USERNAME)
  if (!passwordOk || !usernameOk) return { ok: false, error: INVALID_CREDENTIALS }

  resetAttempts(key)
  setCookie(SESSION_COOKIE, createSessionToken(env.SESSION_SECRET), {
    ...cookieOptions(),
    maxAge: SESSION_MAX_AGE_SECONDS,
  })
  return { ok: true }
}

export function signOut(): void {
  setCookie(SESSION_COOKIE, '', {
    ...cookieOptions(),
    maxAge: 0,
    expires: new Date(0),
  })
}

export function getSession(): Session | null {
  return verifySessionToken(getCookie(SESSION_COOKIE), loadEnv().SESSION_SECRET)
}
