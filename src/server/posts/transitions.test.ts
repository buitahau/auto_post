import { beforeEach, describe, expect, it, vi } from 'vitest'
import { POST_STATUSES, type PostStatus } from '../../shared/post-status'
import { getDb } from '../db/client'
import { InvalidTransitionError } from './errors'
import { transitionPost } from './repository'
import { isTransitionAllowed } from './transitions'

vi.mock('../db/client', () => ({ getDb: vi.fn() }))

// Copied by hand from docs/diagram/post-lifecycle.md, without the self-loops.
const DIAGRAM = [
  'generating>draft',
  'generating>generation_failed',
  'generation_failed>generating',
  'generation_failed>draft',
  'generation_failed>discarded',
  'draft>generating',
  'draft>discarded',
  'draft>publishing',
  'publishing>published',
  'publishing>publish_failed',
  'publish_failed>publishing',
  'publish_failed>discarded',
]

const pairs = POST_STATUSES.flatMap((from) =>
  POST_STATUSES.map((to) => [from, to, DIAGRAM.includes(`${from}>${to}`)] as const),
)

describe('isTransitionAllowed', () => {
  it.each(pairs)('%s -> %s is allowed: %s', (from, to, allowed) => {
    expect(isTransitionAllowed(from, to, 'text')).toBe(allowed)
  })

  it.each([null, undefined, '', '   ', '\n\t'])(
    'rejects generation_failed -> draft with content %j',
    (content) => {
      expect(isTransitionAllowed('generation_failed', 'draft', content)).toBe(false)
    },
  )
})

describe('transitionPost with a pair outside the table', () => {
  const update = vi.fn()
  const where = vi.fn()

  beforeEach(() => {
    vi.mocked(getDb).mockReturnValue({
      update,
      select: () => ({ from: () => ({ where }) }),
    } as unknown as ReturnType<typeof getDb>)
    where.mockResolvedValue([{ status: 'generating' }])
  })

  it.each<[PostStatus[], PostStatus]>([
    [['generating'], 'publishing'],
    [['draft'], 'draft'],
    [['generating', 'published'], 'draft'],
    [[], 'draft'],
  ])('never issues an UPDATE (%j -> %s)', async (from, to) => {
    const id = '00000000-0000-4000-8000-000000000000'
    await expect(transitionPost(id, from, to)).rejects.toThrow(InvalidTransitionError)
    expect(update).not.toHaveBeenCalled()
  })
})
