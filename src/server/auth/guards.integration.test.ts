// AC3 / AC4: the real request handler with the middleware from src/start.ts.
import { createStartHandler } from '@tanstack/react-start/server'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { sideEffects } from '../../test/start-entries'
import { createSessionToken } from './session'

vi.hoisted(() => {
  process.env.TSS_SERVER_FN_BASE = '/_serverFn/'
})
vi.mock('../gate', () => ({ startupGate: async () => null }))

const SECRET = 's'.repeat(32)
const handler = createStartHandler(() => new Response('page'))

function call(path: string, init: { method?: string; cookie?: string } = {}) {
  return handler(
    new Request(`http://localhost${path}`, {
      method: init.method ?? 'GET',
      headers: {
        'sec-fetch-site': 'same-origin',
        'x-tsr-serverFn': 'true',
        ...(init.cookie && { cookie: init.cookie }),
      },
    }),
  )
}
const signedIn = () => `session=${createSessionToken(SECRET)}`

beforeAll(() => {
  vi.stubEnv('DATABASE_URL', 'postgresql://u:p@host.example/db')
  vi.stubEnv('ADMIN_USERNAME', 'owner')
  vi.stubEnv('ADMIN_PASSWORD_HASH', `scrypt:${'a'.repeat(22)}:${'b'.repeat(86)}`)
  vi.stubEnv('SESSION_SECRET', SECRET)
})
afterAll(() => vi.unstubAllEnvs())
beforeEach(() => Object.assign(sideEffects, { serverFn: 0, serverRoute: 0 }))

describe('anonymous callers', () => {
  it('get 401 from a protected server function, which does not run', async () => {
    const response = await call('/_serverFn/listPosts', { method: 'POST' })
    expect(response.status).toBe(401)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(sideEffects.serverFn).toBe(0)
  })

  it('get 401, not 403, for a direct call without origin headers', async () => {
    const response = await handler(
      new Request('http://localhost/_serverFn/listPosts', { method: 'POST' }),
    )
    expect(response.status).toBe(401)
    expect(sideEffects.serverFn).toBe(0)
  })

  it.each([
    '/api/_guard-probe',
    '/API/_Guard-Probe',
    '/%61pi/_guard-probe',
    '/api/_guard-probe/',
  ])('get 401 from the server route %s, which does not run', async (path) => {
    const response = await call(path)
    expect(response.status).toBe(401)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(sideEffects.serverRoute).toBe(0)
  })

  it('can reach /api/health', async () => {
    const response = await call('/api/health')
    expect(response.status).toBe(200)
    expect(sideEffects.serverRoute).toBe(1)
  })
})

describe('the signed-in admin', () => {
  it('is still refused a cross-site server-function call', async () => {
    const response = await handler(
      new Request('http://localhost/_serverFn/listPosts', {
        method: 'POST',
        headers: { cookie: signedIn(), 'sec-fetch-site': 'cross-site' },
      }),
    )
    expect(response.status).toBe(403)
    expect(sideEffects.serverFn).toBe(0)
  })

  it('runs the server function, uncached', async () => {
    const response = await call('/_serverFn/listPosts', {
      method: 'POST',
      cookie: signedIn(),
    })
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(sideEffects.serverFn).toBe(1)
  })

  it('runs the server route, uncached', async () => {
    const response = await call('/api/_guard-probe', { cookie: signedIn() })
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(sideEffects.serverRoute).toBe(1)
  })
})
