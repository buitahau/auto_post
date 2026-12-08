import { createMiddleware, createServerOnlyFn } from '@tanstack/react-start'
import { setResponseHeader, setResponseStatus } from '@tanstack/react-start/server'
import { loginHref } from '../../lib/redirect'
import { PUBLIC_API_ROUTES, PUBLIC_SERVER_FUNCTIONS } from './allowlist'
import { getSession } from './service'

const unauthorized = () => new Response('Unauthorized', { status: 401 })

/** Reply to a failed CSRF check: an anonymous caller is still told 401. */
// Server-only so that src/start.ts doesn't pull the session code into the client.
export const csrfFailure = createServerOnlyFn(() =>
  getSession() ? new Response('Forbidden', { status: 403 }) : unauthorized(),
)

// Route matching ignores case, so this check must too.
const isApiPath = (pathname: string) => /^\/api(\/|$)/i.test(pathname)

/** Global guard for server functions. Runs before validators and handlers. */
export const requireAdmin = createMiddleware({ type: 'function' })
  // A session that ended mid-use sends the browser back to the login page.
  .client(async ({ next }) => {
    try {
      return await next()
    } catch (error) {
      if (
        typeof window !== 'undefined' &&
        error instanceof Response &&
        error.status === 401
      ) {
        const { pathname, search } = window.location
        window.location.assign(loginHref(pathname + search))
      }
      throw error
    }
  })
  .server(({ next, serverFnMeta }) => {
    const { name, filename } = serverFnMeta
    if (PUBLIC_SERVER_FUNCTIONS[name] !== filename && !getSession()) {
      // The built server drops a thrown Response's status (it answers 200), so
      // set it on the reply as well.
      setResponseStatus(401)
      throw unauthorized()
    }
    return next()
  })

/**
 * Global guard for server routes, which function middleware does not cover.
 * Server routes must live under /api/. Pages redirect in the `_authed` layout.
 */
export const requireAdminRequest = createMiddleware().server(({ next, pathname }) => {
  if (PUBLIC_API_ROUTES.includes(pathname)) return next()
  // Keeps signed-in content out of the browser cache and history.
  setResponseHeader('Cache-Control', 'no-store')
  if (isApiPath(pathname) && !getSession()) return unauthorized()
  return next()
})
