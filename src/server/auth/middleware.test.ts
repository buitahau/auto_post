import { readFileSync } from 'node:fs'
import { setResponseStatus } from '@tanstack/react-start/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PUBLIC_API_ROUTES, PUBLIC_SERVER_FUNCTIONS } from './allowlist'
import { requireAdmin, requireAdminRequest } from './middleware'
import { getSession } from './service'

vi.mock('./service', () => ({ getSession: vi.fn() }))
vi.mock('@tanstack/react-start/server', () => ({
  setResponseHeader: vi.fn(),
  setResponseStatus: vi.fn(),
}))

type Fn = (ctx: Record<string, unknown>) => unknown
const options = requireAdmin.options as unknown as { server: Fn; client: Fn }
const requestServer = requireAdminRequest.options.server as unknown as Fn

const next = vi.fn(() => 'handled')
const callFn = (name: string, filename = 'src/server/posts.ts') =>
  options.server({ next, serverFnMeta: { name, filename } })
const callRoute = (pathname: string) => requestServer({ next, pathname })

beforeEach(() => vi.resetAllMocks())
afterEach(() => vi.unstubAllGlobals())

function thrownBy(run: () => unknown): unknown {
  try {
    run()
  } catch (error) {
    return error
  }
  throw new Error('expected a throw')
}

it('keeps both allowlists exact', () => {
  expect(PUBLIC_SERVER_FUNCTIONS).toEqual({
    login: 'src/server/auth/login.ts',
    getSession: 'src/server/auth/get-session.ts',
  })
  expect(PUBLIC_API_ROUTES).toEqual(['/api/health'])
})

describe('requireAdmin', () => {
  it.each(['logout', 'listPosts'])('401s %s without a session', (name) => {
    expect(thrownBy(() => callFn(name))).toMatchObject({ status: 401 })
    expect(next).not.toHaveBeenCalled()
    // Without this the built server replies 200.
    expect(setResponseStatus).toHaveBeenCalledWith(401)
  })

  it('calls the handler with a session', () => {
    vi.mocked(getSession).mockReturnValue({ sub: 'admin', iat: 0 })
    callFn('listPosts')
    expect(next).toHaveBeenCalled()
  })

  // A moved or renamed file would otherwise lock everyone out of signing in.
  it.each(Object.entries(PUBLIC_SERVER_FUNCTIONS))(
    'lets anonymous callers run %s from %s',
    (name, filename) => {
      expect(readFileSync(filename, 'utf8')).toContain(
        `export const ${name} = createServerFn(`,
      )
      callFn(name, filename)
      expect(next).toHaveBeenCalled()
    },
  )

  it.each(['login', 'getSession'])('401s a %s declared in another file', (name) => {
    expect(thrownBy(() => callFn(name, 'src/other.ts'))).toMatchObject({ status: 401 })
    expect(next).not.toHaveBeenCalled()
  })

  it('sends the browser to the login page when the session has ended', async () => {
    const assign = vi.fn()
    vi.stubGlobal('window', {
      location: { pathname: '/posts/new', search: '?a=1', assign },
    })
    const response = new Response(null, { status: 401 })
    await expect(options.client({ next: () => Promise.reject(response) })).rejects.toBe(
      response,
    )
    expect(assign).toHaveBeenCalledWith('/login?redirect=%2Fposts%2Fnew%3Fa%3D1')
  })

  it('stays on the page for other failures', async () => {
    const assign = vi.fn()
    vi.stubGlobal('window', { location: { assign } })
    await expect(
      options.client({ next: () => Promise.reject(new Error('network')) }),
    ).rejects.toThrow('network')
    expect(assign).not.toHaveBeenCalled()
  })
})

describe('requireAdminRequest', () => {
  it.each(['/api', '/api/posts', '/API/posts', '/api/health/x'])(
    '401s %s without a session',
    (path) => {
      expect(callRoute(path)).toMatchObject({ status: 401 })
      expect(next).not.toHaveBeenCalled()
    },
  )

  it('calls the handler with a session', () => {
    vi.mocked(getSession).mockReturnValue({ sub: 'admin', iat: 0 })
    expect(callRoute('/api/posts')).toBe('handled')
  })

  it.each(['/api/health', '/login', '/posts', '/apiary'])(
    'passes %s through without a session',
    (path) => {
      expect(callRoute(path)).toBe('handled')
    },
  )
})
