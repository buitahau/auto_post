import { setResponseStatus } from '@tanstack/react-start/server'
import { InvalidTransitionError } from './errors'

/**
 * For a server function's `catch`: answers HTTP 409 with a typed error result.
 * Any other error is rethrown.
 */
export function conflictResult(error: unknown) {
  if (!(error instanceof InvalidTransitionError)) throw error
  setResponseStatus(409)
  return { ok: false as const, error: error.message, status: error.currentStatus }
}
