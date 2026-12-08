import { checkDatabase } from './db/check'
import { loadEnv, type Env } from './env'

export type StartupStep = (env: Env) => void | Promise<void>

// State lives on globalThis because dev-mode HMR re-evaluates this module.
const globals = globalThis as typeof globalThis & {
  __autoPostStartup?: Promise<void>
  __autoPostStartupSteps?: Map<string, StartupStep>
}

const steps = () => (globals.__autoPostStartupSteps ??= new Map())

/**
 * Adds a step that runs after env validation and the DB check, in registration
 * order. Register at import time from `startup-steps.ts`. Registering a name
 * again replaces the function and keeps its position.
 */
export function registerStartupStep(name: string, fn: StartupStep): void {
  steps().set(name, fn)
}

/**
 * Runs all startup work exactly once per process and returns the same promise on
 * every call. In production a failure exits the process; otherwise the promise
 * stays rejected so requests can answer 503.
 */
export function runStartup(): Promise<void> {
  if (!globals.__autoPostStartup) {
    globals.__autoPostStartup = runSteps().catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error)
      console.error(`[startup] failed: ${message}`)
      if (isProduction()) process.exit(1)
      throw error
    })
    // Avoid an unhandled rejection before the first request awaits it.
    globals.__autoPostStartup.catch(() => {})
  }
  return globals.__autoPostStartup
}

export function isProduction(): boolean {
  // import.meta.env.PROD covers a built server started without NODE_ENV.
  return import.meta.env.PROD || process.env.NODE_ENV === 'production'
}

async function runSteps(): Promise<void> {
  const env = loadEnv(
    isProduction() ? { ...process.env, NODE_ENV: 'production' } : process.env,
  )

  const database = await checkDatabase(env.DATABASE_URL)
  if (!database.ok) throw new Error(`Database check failed: ${database.error}`)
  console.log('[startup] database connection ok')

  for (const [name, step] of steps()) {
    try {
      await step(env)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      throw new Error(`Startup step "${name}" failed: ${message}`, { cause: error })
    }
  }
}
