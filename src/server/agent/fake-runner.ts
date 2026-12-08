import { ERROR_MESSAGES, type ErrorCode } from '../../shared/error-messages'
import { PROMPT_VERSION } from './prompt'
import type { Runner } from './types'

const FAIL_PREFIX = /^fake-fail:(\w*)/

const isErrorCode = (code: string): code is ErrorCode =>
  Object.hasOwn(ERROR_MESSAGES, code)

/** Deterministic stand-in for the CLI runner; spawns nothing. */
export function createFakeRunner(delayMs: number): Runner {
  return async (topic, { attempt }) => {
    await new Promise((resolve) => setTimeout(resolve, delayMs))

    const failure = FAIL_PREFIX.exec(topic)?.[1]
    if (failure !== undefined) {
      const code = isErrorCode(failure) ? failure : 'unknown'
      return { ok: false, code, message: ERROR_MESSAGES[code] }
    }

    return {
      ok: true,
      text: `Fake post about ${topic} (attempt ${attempt})`,
      durationMs: delayMs,
      model: 'fake',
      promptVersion: PROMPT_VERSION,
    }
  }
}
