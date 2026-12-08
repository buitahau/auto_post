import { runStartup } from './startup'
import './startup-steps'

export const STARTUP_FAILED_MESSAGE = 'Server failed to start; check the logs.'

/** Waits for startup. Returns a 503 response if it failed, otherwise null. */
export async function startupGate(): Promise<Response | null> {
  try {
    await runStartup()
    return null
  } catch {
    // Already logged by runStartup().
    return new Response(STARTUP_FAILED_MESSAGE, {
      status: 503,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    })
  }
}
