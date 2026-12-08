import {
  deleteCookie,
  getCookie,
  getRequest,
  setCookie,
} from '@tanstack/react-start/server'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import * as startup from '../startup'
import * as password from './password'
import { resetAttempts } from './rate-limit'
import { getSession, signIn, signOut } from './service'
import { createSessionToken } from './session'

vi.mock('@tanstack/react-start/server', () => ({
  getCookie: vi.fn(),
  setCookie: vi.fn(),
  deleteCookie: vi.fn(),
  getRequest: vi.fn(),
}))
vi.mock('./password', { spy: true })
vi.mock('../startup', { spy: true })

const SECRET = 's'.repeat(32)
let hash: string

beforeAll(async () => {
  hash = await password.hashPassword('right-password')
})

beforeEach(() => {
  vi.stubEnv('DATABASE_URL', 'postgresql://u:p@host.example/db')
  vi.stubEnv('ADMIN_USERNAME', 'owner')
  vi.stubEnv('ADMIN_PASSWORD_HASH', hash)
  vi.stubEnv('SESSION_SECRET', SECRET)
  vi.stubEnv('ENABLE_TEST_HOOKS', 'false')
  vi.stubEnv('NODE_ENV', 'test')
  vi.stubEnv('PROD', false)
  vi.stubEnv('TRUST_PROXY', 'false')
  vi.mocked(getRequest).mockReturnValue(new Request('http://localhost/'))
  resetAttempts('unknown')
  resetAttempts('9.9.9.9')
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.clearAllMocks()
  vi.useRealTimers()
})

const cookieCall = () => vi.mocked(setCookie).mock.calls[0]!

describe('signIn', () => {
  it('sets an httpOnly SameSite=Lax session cookie for valid credentials', async () => {
    await expect(signIn('owner', 'right-password')).resolves.toEqual({ ok: true })
    expect(setCookie).toHaveBeenCalledTimes(1)
    const [name, value, options] = cookieCall()
    expect(name).toBe('session')
    expect(options).toEqual({
      httpOnly: true,
      sameSite: 'lax',
      secure: false,
      path: '/',
      maxAge: 7 * 24 * 60 * 60,
    })
    vi.mocked(getCookie).mockReturnValue(value)
    expect(getSession()).toMatchObject({ sub: 'admin' })
  })

  it.each([
    ['NODE_ENV', 'production'],
    ['PROD', true],
  ] as const)('marks the cookie Secure when %s=%s', async (key, value) => {
    vi.stubEnv(key as 'PROD', value as boolean)
    await signIn('owner', 'right-password')
    expect(cookieCall()[2]).toMatchObject({ secure: true })
  })

  it.each([
    ['owner', 'wrong-password'],
    ['intruder', 'right-password'],
    ['OWNER', 'right-password'],
  ])('rejects %s / %s and sets no cookie', async (username, pass) => {
    await expect(signIn(username, pass)).resolves.toEqual({
      ok: false,
      error: 'Invalid username or password',
    })
    // The hash is checked even for a wrong username, so timing reveals nothing.
    expect(password.verifyPassword).toHaveBeenCalledTimes(1)
    expect(setCookie).not.toHaveBeenCalled()
  })

  it.each([
    ['', 'right-password'],
    ['   ', 'right-password'],
    ['owner', ''],
    [undefined, null],
    ['owner', 42],
  ])('rejects %j / %j before the credential check', async (username, pass) => {
    await expect(signIn(username, pass)).resolves.toEqual({
      ok: false,
      error: 'Username and password are required',
    })
    expect(password.verifyPassword).not.toHaveBeenCalled()
    expect(setCookie).not.toHaveBeenCalled()
  })
})

describe('signIn rate limit', () => {
  const TOO_MANY = {
    ok: false,
    error: 'Too many attempts. Try again in 15 minutes.',
  }
  const failTimes = async (times: number) => {
    for (let i = 0; i < times; i++) await signIn('owner', 'wrong-password')
  }
  const from = (ip: string) =>
    vi
      .mocked(getRequest)
      .mockReturnValue(
        new Request('http://localhost/', { headers: { 'x-test-client-ip': ip } }),
      )

  it('rejects the 6th attempt even with correct credentials', async () => {
    await failTimes(5)
    vi.mocked(password.verifyPassword).mockClear()
    await expect(signIn('owner', 'right-password')).resolves.toEqual(TOO_MANY)
    expect(password.verifyPassword).not.toHaveBeenCalled()
    expect(setCookie).not.toHaveBeenCalled()
  })

  it('counts parallel attempts', async () => {
    const results = await Promise.all(
      Array.from({ length: 8 }, () => signIn('owner', 'wrong-password')),
    )
    expect(password.verifyPassword).toHaveBeenCalledTimes(5)
    expect(results.filter((r) => !r.ok && r.error === TOO_MANY.error)).toHaveLength(3)
  })

  it('resets the counter after a successful login', async () => {
    await failTimes(4)
    await signIn('owner', 'right-password')
    await failTimes(4)
    await expect(signIn('owner', 'right-password')).resolves.toEqual({ ok: true })
  })

  it('keys on X-Test-Client-Ip only when test hooks are on', async () => {
    vi.stubEnv('ENABLE_TEST_HOOKS', 'true')
    from('9.9.9.9')
    await failTimes(5)
    await expect(signIn('owner', 'right-password')).resolves.toEqual(TOO_MANY)
    vi.mocked(getRequest).mockReturnValue(new Request('http://localhost/'))
    await expect(signIn('owner', 'right-password')).resolves.toEqual({ ok: true })

    vi.stubEnv('ENABLE_TEST_HOOKS', 'false')
    from('9.9.9.9')
    await failTimes(5)
    from('8.8.8.8')
    await expect(signIn('owner', 'right-password')).resolves.toEqual(TOO_MANY)
  })

  it('ignores X-Test-Client-Ip in production, even with test hooks on', async () => {
    vi.stubEnv('ENABLE_TEST_HOOKS', 'true')
    // The env loader refuses this pair, so fake the check to reach the guard.
    vi.mocked(startup.isProduction).mockReturnValue(true)
    for (let i = 0; i < 5; i++) {
      from(`10.0.0.${i}`)
      await failTimes(1)
    }
    from('10.0.0.9')
    await expect(signIn('owner', 'right-password')).resolves.toEqual(TOO_MANY)
    vi.mocked(startup.isProduction).mockRestore()
  })

  it('rejects an over-long password without hashing it', async () => {
    await expect(signIn('owner', 'x'.repeat(1025))).resolves.toEqual({
      ok: false,
      error: 'Invalid username or password',
    })
    expect(password.verifyPassword).not.toHaveBeenCalled()
  })
})

describe('signOut', () => {
  it('expires the session cookie', () => {
    signOut()
    expect(deleteCookie).not.toHaveBeenCalled()
    const [name, value, options] = cookieCall()
    expect([name, value]).toEqual(['session', ''])
    expect(options?.expires?.getTime()).toBeLessThan(Date.now())
    expect(options).toMatchObject({ maxAge: 0, path: '/', httpOnly: true })
  })
})

describe('getSession', () => {
  it('returns null without a cookie', () => {
    vi.mocked(getCookie).mockReturnValue(undefined)
    expect(getSession()).toBeNull()
  })

  it('returns null for a tampered signature', () => {
    vi.mocked(getCookie).mockReturnValue(`${createSessionToken(SECRET)}x`)
    expect(getSession()).toBeNull()
  })

  it('returns null for a session older than 7 days', () => {
    vi.useFakeTimers()
    vi.mocked(getCookie).mockReturnValue(createSessionToken(SECRET))
    expect(getSession()).not.toBeNull()
    vi.advanceTimersByTime(7 * 24 * 60 * 60 * 1000 + 1000)
    expect(getSession()).toBeNull()
  })
})
