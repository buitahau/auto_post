import { deleteCookie, getCookie, setCookie } from '@tanstack/react-start/server'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import * as password from './password'
import { getSession, signIn, signOut } from './service'
import { createSessionToken } from './session'

vi.mock('@tanstack/react-start/server', () => ({
  getCookie: vi.fn(),
  setCookie: vi.fn(),
  deleteCookie: vi.fn(),
}))
vi.mock('./password', { spy: true })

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
