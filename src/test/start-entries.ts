// Test-only stand-ins for the virtual modules the Start Vite plugin generates, so
// the real request handler and the real middleware in src/start.ts can run in
// Vitest. Nothing here is part of the app build.
import { createRootRoute, createRoute, createRouter } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { createServerRpc } from '@tanstack/react-start/server-rpc'

export { startInstance } from '../start'

/** Counts runs of the protected stubs, to prove a 401 has no side effect. */
export const sideEffects = { serverFn: 0, serverRoute: 0 }

// The shape the Start compiler produces for `const listPosts = createServerFn()`.
function stubServerFn(name: string) {
  const rpc = createServerRpc(
    { id: name, name, filename: 'src/test/start-entries.ts' },
    (opts: never) => fn.__executeServer(opts),
  )
  // The compiled form passes two arguments, which the public type doesn't have.
  const builder = createServerFn({ method: 'POST' })
  const handler = builder.handler as unknown as (...args: unknown[]) => typeof fn
  const fn: { __executeServer: (opts: never) => unknown } = handler(
    rpc,
    () => ++sideEffects.serverFn,
  )
  return rpc
}

const serverFns: Record<string, unknown> = { listPosts: stubServerFn('listPosts') }
export const getServerFnById = async (id: string) => serverFns[id]

export function getRouter() {
  const root = createRootRoute()
  const probe = (path: string) =>
    createRoute({
      getParentRoute: () => root,
      path,
      server: {
        handlers: {
          GET: () => {
            sideEffects.serverRoute++
            return new Response('ran')
          },
        },
      },
    } as never)
  return createRouter({
    routeTree: root.addChildren([probe('/api/_guard-probe'), probe('/api/health')]),
  })
}

export const pluginSerializationAdapters = []
export const hasPluginAdapters = false
