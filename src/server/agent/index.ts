import { loadEnv } from '../env'
import { createFakeRunner } from './fake-runner'
import type { Runner } from './types'

export type { GenerateOptions, GenerateResult } from './types'

/** Generates a post with the runner named by CLAUDE_RUNNER. */
export const generatePost: Runner = async (topic, options) => {
  const env = loadEnv()
  if (env.CLAUDE_RUNNER === 'fake') {
    return createFakeRunner(env.FAKE_RUNNER_DELAY_MS)(topic, options)
  }
  throw new Error('The Claude CLI runner is not implemented yet')
}
