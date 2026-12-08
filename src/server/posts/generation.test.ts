import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { generatePost } from '../agent'
import { generationQueue } from '../agent/queue'
import { PUBLIC_SERVER_FUNCTIONS } from '../auth/allowlist'
import { requireAdmin } from '../auth/middleware'
import { InvalidTransitionError } from './errors'
import { createPost, readPost, runGeneration } from './generation'
import { getPostById, insertGeneratingPost, transitionPost } from './repository'

vi.mock('../agent', () => ({ generatePost: vi.fn() }))
vi.mock('./repository', () => ({
  getPostById: vi.fn(),
  insertGeneratingPost: vi.fn(),
  transitionPost: vi.fn(),
}))
vi.mock('../auth/service', () => ({ getSession: () => null }))
vi.mock('@tanstack/react-start/server', () => ({
  setResponseHeader: vi.fn(),
  setResponseStatus: vi.fn(),
}))

const ID = '00000000-0000-4000-8000-000000000001'
const row = (over: Record<string, unknown> = {}) =>
  ({
    id: ID,
    topic: 'Coffee',
    content: null,
    status: 'generating',
    generationAttempts: 1,
    errorCode: null,
    errorMessage: null,
    ...over,
  }) as never

const success = {
  ok: true as const,
  text: 'A post',
  durationMs: 12,
  model: 'm',
  promptVersion: 'v1',
}

// Resolves once every job queued so far has settled.
const drain = () => generationQueue.enqueue('drain', async () => {})

beforeEach(() => {
  vi.resetAllMocks()
  for (const level of ['info', 'warn', 'error'] as const) {
    vi.spyOn(console, level).mockImplementation(() => {})
  }
  vi.mocked(getPostById).mockResolvedValue(row())
  vi.mocked(insertGeneratingPost).mockResolvedValue(row())
  vi.mocked(generatePost).mockResolvedValue(success)
})
afterEach(() => vi.restoreAllMocks())

describe('createPost', () => {
  it('saves a generating post and returns its id before the runner finishes', async () => {
    let release = () => {}
    vi.mocked(generatePost).mockReturnValue(
      new Promise((resolve) => (release = () => resolve(success))),
    )

    await expect(createPost('  Coffee  ')).resolves.toEqual({ ok: true, id: ID })
    expect(insertGeneratingPost).toHaveBeenCalledWith('Coffee')
    expect(transitionPost).not.toHaveBeenCalled()

    await vi.waitFor(() =>
      expect(generatePost).toHaveBeenCalledWith('Coffee', { attempt: 1 }),
    )
    release()
    await drain()
    expect(transitionPost).toHaveBeenCalledTimes(1)
  })

  it.each(['ab', 'a'.repeat(1001), undefined])(
    'creates no row for the invalid topic %#',
    async (topic) => {
      await expect(createPost(topic)).resolves.toMatchObject({ ok: false })
      expect(insertGeneratingPost).not.toHaveBeenCalled()
    },
  )

  it('returns a typed error when the insert fails', async () => {
    vi.mocked(insertGeneratingPost).mockRejectedValue(new Error('db down'))
    await expect(createPost('Coffee')).resolves.toEqual({
      ok: false,
      error: 'Could not create the post. Please try again.',
    })
    expect(generatePost).not.toHaveBeenCalled()
  })

  it('records unknown when the run itself fails', async () => {
    vi.mocked(getPostById).mockRejectedValue(new Error('db down'))
    await createPost('Coffee')
    await drain()
    await vi.waitFor(() =>
      expect(transitionPost).toHaveBeenCalledWith(
        ID,
        ['generating'],
        'generation_failed',
        { errorCode: 'unknown', errorMessage: 'Generation failed.' },
        { expectedAttempts: 1 },
      ),
    )
  })
})

describe('runGeneration', () => {
  it('stores the text and metadata as a draft', async () => {
    await runGeneration(ID, 1)
    expect(transitionPost).toHaveBeenCalledWith(
      ID,
      ['generating'],
      'draft',
      {
        content: 'A post',
        promptVersion: 'v1',
        generationMeta: { durationMs: 12, model: 'm', attempt: 1 },
        errorCode: null,
        errorMessage: null,
      },
      { expectedAttempts: 1 },
    )
  })

  it('logs the post id around the run', async () => {
    await runGeneration(ID, 1)
    const lines = vi.mocked(console.info).mock.calls.map(([line]) => String(line))
    expect(lines).toEqual([
      `[generation] post=${ID} attempt=1 started`,
      expect.stringMatching(
        new RegExp(`post=${ID} attempt=1 finished durationMs=\\d+ code=ok$`),
      ),
    ])
  })

  it('stores the code and message of a runner error', async () => {
    vi.mocked(generatePost).mockResolvedValue({
      ok: false,
      code: 'usage_limit',
      message: 'Claude usage limit reached. Try again later.',
    })
    await runGeneration(ID, 1)
    expect(transitionPost).toHaveBeenCalledWith(
      ID,
      ['generating'],
      'generation_failed',
      {
        errorCode: 'usage_limit',
        errorMessage: 'Claude usage limit reached. Try again later.',
      },
      { expectedAttempts: 1 },
    )
  })

  it('stores unknown when the runner throws', async () => {
    vi.mocked(generatePost).mockRejectedValue(new Error('boom'))
    await runGeneration(ID, 1)
    expect(transitionPost).toHaveBeenCalledWith(
      ID,
      ['generating'],
      'generation_failed',
      { errorCode: 'unknown', errorMessage: 'Generation failed.' },
      { expectedAttempts: 1 },
    )
  })

  it.each([
    ['is gone', null],
    ['already failed', row({ status: 'generation_failed' })],
    ['is on a newer attempt', row({ generationAttempts: 2 })],
  ])('does not call the runner when the post %s', async (_label, post) => {
    vi.mocked(getPostById).mockResolvedValue(post)
    await runGeneration(ID, 1)
    expect(generatePost).not.toHaveBeenCalled()
    expect(transitionPost).not.toHaveBeenCalled()
  })

  it('drops a result that lost the race', async () => {
    vi.mocked(transitionPost).mockRejectedValue(new InvalidTransitionError('generating'))
    await expect(runGeneration(ID, 1)).resolves.toBeUndefined()
    expect(transitionPost).toHaveBeenCalledTimes(1)
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining(`post=${ID}`))
  })
})

describe('readPost (AC5)', () => {
  it('returns only what the page needs', async () => {
    await expect(readPost(ID)).resolves.toEqual({
      id: ID,
      topic: 'Coffee',
      content: null,
      status: 'generating',
      errorMessage: null,
    })
  })

  it('returns null for an unknown id', async () => {
    vi.mocked(getPostById).mockResolvedValue(null)
    await expect(readPost(ID)).resolves.toBeNull()
  })

  it.each(['not-a-uuid', '', undefined, 42])(
    'returns null for %j without calling the repository',
    async (id) => {
      await expect(readPost(id)).resolves.toBeNull()
      expect(getPostById).not.toHaveBeenCalled()
    },
  )
})

describe('admin guard (AC5)', () => {
  it.each(['createPostFromTopic', 'getPost'])('rejects an anonymous %s', (name) => {
    const filename = 'src/server/posts/generate.ts'
    expect(readFileSync(filename, 'utf8')).toContain(
      `export const ${name} = createServerFn(`,
    )
    expect(PUBLIC_SERVER_FUNCTIONS[name]).toBeUndefined()
    const server = requireAdmin.options.server as unknown as (ctx: object) => unknown
    const next = vi.fn()
    let thrown: unknown
    try {
      server({ next, serverFnMeta: { name, filename } })
    } catch (error) {
      thrown = error
    }
    expect(thrown).toMatchObject({ status: 401 })
    expect(next).not.toHaveBeenCalled()
  })
})
