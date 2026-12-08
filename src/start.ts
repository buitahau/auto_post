import {
  createCsrfMiddleware,
  createMiddleware,
  createStart,
} from '@tanstack/react-start'
import { csrfFailure, requireAdmin, requireAdminRequest } from './server/auth/middleware'
import { startupGate } from './server/gate'

// No request is handled until startup has finished.
const startupMiddleware = createMiddleware().server(async ({ next }) => {
  const failure = await startupGate()
  return failure ?? next()
})

// Rejects cross-site server-function calls. This is not authentication.
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === 'serverFn',
  failureResponse: csrfFailure,
})

export const startInstance = createStart(() => ({
  requestMiddleware: [startupMiddleware, csrfMiddleware, requireAdminRequest],
  functionMiddleware: [requireAdmin],
}))
