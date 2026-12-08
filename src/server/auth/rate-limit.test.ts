import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clientIp, resetAttempts, takeAttempt } from './rate-limit'

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  ;['a', 'b'].forEach(resetAttempts)
})

const fail = (key: string, times: number) =>
  Array.from({ length: times }, () => takeAttempt(key))

describe('limiter', () => {
  it('allows 5 attempts and blocks the 6th, per key', () => {
    expect(fail('a', 6)).toEqual([true, true, true, true, true, false])
    expect(takeAttempt('b')).toBe(true)
  })

  it('unblocks after 15 minutes, even if blocked attempts continued', () => {
    fail('a', 5)
    vi.advanceTimersByTime(15 * 60 * 1000 - 1)
    expect(takeAttempt('a')).toBe(false)
    vi.advanceTimersByTime(1)
    expect(takeAttempt('a')).toBe(true)
  })

  it('resets on success', () => {
    fail('a', 4)
    resetAttempts('a')
    expect(fail('a', 5)).not.toContain(false)
  })
})

describe('clientIp', () => {
  const request = (headers: Record<string, string>, ip = '127.0.0.1') =>
    Object.assign(new Request('http://localhost/', { headers }), { ip })
  const off = { testHooks: false, trustProxy: false }
  const forwarded = { 'x-forwarded-for': '1.1.1.1, 2.2.2.2' }
  const test = { 'x-test-client-ip': '9.9.9.9' }

  it('uses the right-most X-Forwarded-For entry only behind a trusted proxy', () => {
    expect(clientIp(request(forwarded), { ...off, trustProxy: true })).toBe('2.2.2.2')
    expect(clientIp(request(forwarded), off)).toBe('127.0.0.1')
  })

  it('honours X-Test-Client-Ip only with test hooks on', () => {
    expect(clientIp(request(test), { ...off, testHooks: true })).toBe('9.9.9.9')
    expect(clientIp(request(test), off)).toBe('127.0.0.1')
  })

  it('prefers the test header over the proxy header', () => {
    const both = request({ ...test, ...forwarded })
    expect(clientIp(both, { testHooks: true, trustProxy: true })).toBe('9.9.9.9')
  })

  it('falls back to the socket address, then a shared key', () => {
    expect(clientIp(request({}), { testHooks: true, trustProxy: true })).toBe('127.0.0.1')
  })

  it('warns once when it has to use the shared key', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(clientIp(new Request('http://localhost/'), off)).toBe('unknown')
    expect(clientIp(new Request('http://localhost/'), off)).toBe('unknown')
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
  })
})
