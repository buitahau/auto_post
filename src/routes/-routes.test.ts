// @vitest-environment jsdom
// AC1, AC6, AC7: the real route tree, with only the session lookup mocked.
import { createMemoryHistory, createRouter } from '@tanstack/react-router'
import { createElement, type FunctionComponent } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routeTree } from '../routeTree.gen'
import { getSession } from '../server/auth/get-session'

vi.mock('../server/auth/get-session', () => ({ getSession: vi.fn() }))
vi.mock('../server/auth/login', () => ({ login: vi.fn() }))
vi.mock('../server/auth/logout', () => ({ logout: vi.fn() }))

async function visit(path: string) {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
  })
  await router.load()
  return router
}

const anonymous = () => vi.mocked(getSession).mockResolvedValue(null)
const signedIn = () => vi.mocked(getSession).mockResolvedValue({ sub: 'admin', iat: 0 })

beforeEach(() => {
  vi.resetAllMocks()
  window.scrollTo = () => {}
})

describe('anonymous visitor', () => {
  it.each(['/posts', '/posts/new'])('is sent from %s to login', async (path) => {
    anonymous()
    const { location } = (await visit(path)).state
    expect(location.pathname).toBe('/login')
    expect(location.search).toEqual({ redirect: path })
  })

  it('is sent from / to /login', async () => {
    anonymous()
    expect((await visit('/')).state.location.href).toBe('/login')
  })
})

describe('signed-in admin', () => {
  it('is sent from / to /posts', async () => {
    signedIn()
    expect((await visit('/')).state.location.pathname).toBe('/posts')
  })

  it.each([
    ['/posts', 'Posts'],
    ['/posts/new', 'New post'],
  ])('sees the %s placeholder heading', async (path, heading) => {
    signedIn()
    const router = await visit(path)
    expect(router.state.location.pathname).toBe(path)
    const page = router.state.matches.at(-1)!.routeId
    const routes = router.routesById as unknown as Record<
      string,
      { options: { component: FunctionComponent } }
    >
    const Component = routes[page]!.options.component
    expect(renderToStaticMarkup(createElement(Component))).toBe(
      `<main><h1>${heading}</h1></main>`,
    )
  })
})
