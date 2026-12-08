import { createHmac } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSessionToken, verifySessionToken } from './session'

const SECRET = 's'.repeat(32)
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000

const sign = (payload: unknown) => {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  return `${body}.${createHmac('sha256', SECRET).update(body).digest('base64url')}`
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))
})
afterEach(() => vi.useRealTimers())

describe('session token', () => {
  it('round-trips the payload', () => {
    expect(verifySessionToken(createSessionToken(SECRET), SECRET)).toEqual({
      sub: 'admin',
      iat: Date.now() / 1000,
    })
  })

  it('is valid up to 7 days and not after', () => {
    const token = createSessionToken(SECRET)
    vi.advanceTimersByTime(SEVEN_DAYS_MS)
    expect(verifySessionToken(token, SECRET)).not.toBeNull()
    vi.advanceTimersByTime(1000)
    expect(verifySessionToken(token, SECRET)).toBeNull()
  })

  it('rejects a tampered signature or payload, and another secret', () => {
    const token = createSessionToken(SECRET)
    const [body, signature] = token.split('.') as [string, string]
    const flipped = (signature.startsWith('A') ? 'B' : 'A') + signature.slice(1)
    const forged = Buffer.from('{"sub":"admin","iat":9999999999}').toString('base64url')
    expect(verifySessionToken(`${body}.${flipped}`, SECRET)).toBeNull()
    expect(verifySessionToken(`${forged}.${signature}`, SECRET)).toBeNull()
    expect(verifySessionToken(token, 'x'.repeat(32))).toBeNull()
  })

  it.each([undefined, '', 'abc', 'a.b', 'a.b.c', '.'])('rejects %j', (token) => {
    expect(verifySessionToken(token, SECRET)).toBeNull()
  })

  it.each([null, { sub: 'other', iat: 1767225600 }, { sub: 'admin' }])(
    'rejects the correctly signed but invalid payload %j',
    (payload) => {
      expect(verifySessionToken(sign(payload), SECRET)).toBeNull()
    },
  )
})
