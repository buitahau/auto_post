import { spawn } from 'node:child_process'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { generatePost } from './index'
import { PROMPT_VERSION } from './prompt'

vi.mock('node:child_process', () => ({ spawn: vi.fn() }))

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubEnv('DATABASE_URL', 'postgresql://u:p@host.example/db')
  vi.stubEnv('ADMIN_USERNAME', 'owner')
  vi.stubEnv('ADMIN_PASSWORD_HASH', `scrypt:${'a'.repeat(22)}:${'b'.repeat(86)}`)
  vi.stubEnv('SESSION_SECRET', 's'.repeat(32))
  vi.stubEnv('ENABLE_TEST_HOOKS', 'false')
  vi.stubEnv('NODE_ENV', 'test')
  vi.stubEnv('CLAUDE_RUNNER', 'fake')
  vi.stubEnv('FAKE_RUNNER_DELAY_MS', '')
})

afterEach(() => {
  expect(spawn).not.toHaveBeenCalled()
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

async function run(topic: string, attempt = 1) {
  const result = generatePost(topic, { attempt })
  await vi.runAllTimersAsync()
  return result
}

describe('generatePost with CLAUDE_RUNNER=fake', () => {
  it.each([1, 2])('returns the deterministic text for attempt %i', async (attempt) => {
    await expect(run('bread', attempt)).resolves.toEqual({
      ok: true,
      text: `Fake post about bread (attempt ${attempt})`,
      durationMs: 300,
      model: 'fake',
      promptVersion: PROMPT_VERSION,
    })
  })

  it.each([
    ['', 300],
    ['1500', 1500],
  ])('waits for FAKE_RUNNER_DELAY_MS=%j', async (value, delay) => {
    vi.stubEnv('FAKE_RUNNER_DELAY_MS', value)
    const settled = vi.fn()
    const result = generatePost('bread', { attempt: 1 }).then(settled)
    await vi.advanceTimersByTimeAsync(delay - 1)
    expect(settled).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    await result
    expect(settled).toHaveBeenCalled()
  })

  it.each([
    'cli_not_found',
    'not_authenticated',
    'usage_limit',
    'timeout',
    'invalid_output',
    'unknown',
  ])('returns the error named by fake-fail:%s', async (code) => {
    await expect(run(`fake-fail:${code} bread`)).resolves.toEqual({
      ok: false,
      code,
      message: expect.any(String),
    })
  })

  it.each(['fake-fail:nope', 'fake-fail:toString', 'fake-fail:'])(
    'maps %s to unknown',
    async (topic) => {
      await expect(run(topic)).resolves.toMatchObject({ ok: false, code: 'unknown' })
    },
  )

  it('is refused when NODE_ENV=production', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    await expect(generatePost('bread', { attempt: 1 })).rejects.toThrow(
      /CLAUDE_RUNNER must not be "fake"/,
    )
  })
})

describe('generatePost with CLAUDE_RUNNER=cli', () => {
  it('is not implemented yet', async () => {
    vi.stubEnv('CLAUDE_RUNNER', 'cli')
    await expect(generatePost('bread', { attempt: 1 })).rejects.toThrow(/not implemented/)
  })
})
