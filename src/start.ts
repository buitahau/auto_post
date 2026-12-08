import {
  createCsrfMiddleware,
  createMiddleware,
  createStart,
} from '@tanstack/react-start'
import { startupGate } from './server/gate'

// No request is handled until startup has finished.
const startupMiddleware = createMiddleware().server(async ({ next }) => {
  const failure = await startupGate()
  return failure ?? next()
})

// Rejects cross-site server-function calls. This is not authentication, which
// admin-access/003 adds to the same chain.
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === 'serverFn',
})

export const startInstance = createStart(() => ({
  requestMiddleware: [startupMiddleware, csrfMiddleware],
}))
