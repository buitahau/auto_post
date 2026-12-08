import { loadEnv } from '../env'
import { createCliRunner } from './claude-runner'
import { createFakeRunner } from './fake-runner'
import type { Runner } from './types'

export type { GenerateOptions, GenerateResult } from './types'

/** Generates a post with the runner named by CLAUDE_RUNNER. */
export const generatePost: Runner = async (topic, options) => {
  const env = loadEnv()
  if (env.CLAUDE_RUNNER === 'fake') {
    return createFakeRunner(env.FAKE_RUNNER_DELAY_MS)(topic, options)
  }
  return createCliRunner({
    bin: env.CLAUDE_BIN,
    model: env.CLAUDE_MODEL,
    timeoutMs: env.CLAUDE_TIMEOUT_MS,
  })(topic, options)
}
