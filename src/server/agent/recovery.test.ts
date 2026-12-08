import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ERROR_MESSAGES, type ErrorCode } from '../../shared/error-messages'
import type { Post } from '../db/schema'
import { InvalidTransitionError } from '../posts/errors'
import { getPostById, listPostsInStatus, transitionPost } from '../posts/repository'
import { generationQueue } from './queue'
import { recoverIfStale, sweepGenerating } from './recovery'

vi.mock('../posts/repository', () => ({
  getPostById: vi.fn(),
  listPostsInStatus: vi.fn(),
  transitionPost: vi.fn(),
}))
vi.mock('../db/check', () => ({ checkDatabase: async () => ({ ok: true }) }))

const MINUTE = 60_000
const NOW = new Date('2026-12-08T12:00:00Z')

const row = (id: string, ageMinutes: number, over: Partial<Post> = {}) =>
  ({
    id,
    status: 'generating',
    generationAttempts: 2,
    updatedAt: new Date(NOW.getTime() - ageMinutes * MINUTE),
    ...over,
  }) as Post

const interrupted = (id: string) => [
  id,
  ['generating'],
  'generation_failed',
  {
    errorCode: 'generation_interrupted',
    errorMessage: 'Generation was interrupted (for example by a server restart).',
  },
  { expectedAttempts: 2 },
]

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ now: NOW })
  for (const level of ['log', 'warn', 'error'] as const) {
    vi.spyOn(console, level).mockImplementation(() => {})
  }
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('error messages (AC1)', () => {
  it('has a message for every code the runner and the sweep can produce', () => {
    // A Record, so adding a code to the union without listing it here fails tsc.
    const codes: Record<ErrorCode, true> = {
      cli_not_found: true,
      not_authenticated: true,
      usage_limit: true,
      timeout: true,
      invalid_output: true,
      unknown: true,
      generation_interrupted: true,
    }
    expect(Object.keys(ERROR_MESSAGES).sort()).toEqual(Object.keys(codes).sort())
    expect(ERROR_MESSAGES.generation_interrupted).toBe(
      'Generation was interrupted (for example by a server restart).',
    )
  })
})

describe('sweepGenerating (AC4)', () => {
  it('marks every generating post, whatever its age', async () => {
    vi.mocked(listPostsInStatus).mockResolvedValue([row('new', 1), row('old', 60)])
    await sweepGenerating()
    expect(listPostsInStatus).toHaveBeenCalledExactlyOnceWith('generating')
    expect(vi.mocked(transitionPost).mock.calls).toEqual([
      interrupted('new'),
      interrupted('old'),
    ])
  })

  it('carries on past a post that moved on, and fails on a database error', async () => {
    vi.mocked(listPostsInStatus).mockResolvedValue([row('a', 1), row('b', 1)])
    vi.mocked(transitionPost).mockRejectedValueOnce(new InvalidTransitionError('draft'))
    await sweepGenerating()
    expect(transitionPost).toHaveBeenCalledTimes(2)

    vi.mocked(transitionPost).mockRejectedValue(new Error('db down'))
    await expect(sweepGenerating()).rejects.toThrow('db down')
  })

  it('is registered as a startup step that runs once per process', async () => {
    vi.stubEnv('DATABASE_URL', 'postgresql://u:p@host.example/db')
    vi.stubEnv('ADMIN_USERNAME', 'owner')
    vi.stubEnv('ADMIN_PASSWORD_HASH', `scrypt:${'a'.repeat(22)}:${'b'.repeat(86)}`)
    vi.stubEnv('SESSION_SECRET', 's'.repeat(32))
    vi.mocked(listPostsInStatus).mockResolvedValue([])
    const { runStartup } = await import('../startup')
    await import('../startup-steps')

    await runStartup()
    await runStartup()
    expect(listPostsInStatus).toHaveBeenCalledExactlyOnceWith('generating')
  })
})

describe('recoverIfStale (AC5)', () => {
  const marked = row('x', 0, { status: 'generation_failed' })

  it('marks a post that is not queued and older than 10 minutes', async () => {
    vi.mocked(transitionPost).mockResolvedValue(marked)
    await expect(recoverIfStale(row('x', 11))).resolves.toBe(marked)
    expect(vi.mocked(transitionPost).mock.calls).toEqual([interrupted('x')])
  })

  it.each([5, 10])('leaves an unqueued post that is %i minutes old', async (age) => {
    const post = row('x', age)
    await expect(recoverIfStale(post)).resolves.toBe(post)
    expect(transitionPost).not.toHaveBeenCalled()
  })

  it('leaves a post waiting behind 4 others for more than 10 minutes', async () => {
    let release = () => {}
    const blocked = new Promise<void>((resolve) => (release = resolve))
    const jobs = ['1', '2', '3', '4', 'x'].map((id) =>
      generationQueue.enqueue(id, () => blocked),
    )
    const post = row('x', 0)
    await vi.advanceTimersByTimeAsync(11 * MINUTE)

    await expect(recoverIfStale(post)).resolves.toBe(post)
    expect(transitionPost).not.toHaveBeenCalled()
    release()
    await Promise.all(jobs)
  })

  it('leaves other statuses alone', async () => {
    const post = row('x', 60, { status: 'draft' })
    await expect(recoverIfStale(post)).resolves.toBe(post)
    expect(transitionPost).not.toHaveBeenCalled()
  })

  it('reads the post again when its run finished in the meantime', async () => {
    const draft = row('x', 0, { status: 'draft' })
    vi.mocked(transitionPost).mockRejectedValue(new InvalidTransitionError('draft'))
    vi.mocked(getPostById).mockResolvedValue(draft)
    await expect(recoverIfStale(row('x', 11))).resolves.toBe(draft)
  })
})
