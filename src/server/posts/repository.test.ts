// Runs against the real, migrated Postgres in .env.test (npm run db:migrate:test).
// It deletes only the rows it created, so other data in that database survives.
import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { neon } from '@neondatabase/serverless'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { POST_STATUSES, type PostStatus } from '../../shared/post-status'
import { InvalidTransitionError, PostNotFoundError } from './errors'
import {
  getPostById,
  insertGeneratingPost,
  listPosts,
  listPostsInStatus,
  transitionPost,
} from './repository'

const url = parseEnv(readFileSync('.env.test', 'utf8')).DATABASE_URL ?? ''
const created: string[] = []
const MISSING = '00000000-0000-4000-8000-000000000000'

const query = (text: string, params: unknown[] = []) => neon(url).query(text, params)

async function seed(
  status: PostStatus,
  {
    content = null as string | null,
    createdAt = new Date(),
    updatedAt = new Date(),
  } = {},
) {
  const [row] = await query(
    `insert into posts (topic, status, content, created_at, updated_at)
     values ($1, $2, $3, $4, $5) returning id`,
    [
      'repository test',
      status,
      content,
      createdAt.toISOString(),
      updatedAt.toISOString(),
    ],
  )
  const id = String(row?.id)
  created.push(id)
  return id
}

/** True when the Date read back is exactly the stored value (no microseconds). */
async function storedEquals(id: string, column: string, value: Date) {
  const [row] = await query(
    `select ${column} = $2::timestamptz as same from posts where id = $1`,
    [id, value.toISOString()],
  )
  return row?.same
}

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

beforeAll(() => {
  if (!url) throw new Error('DATABASE_URL is missing from .env.test')
  vi.stubEnv('DATABASE_URL', url)
})

afterAll(async () => {
  await query('delete from posts where id = any($1)', [created])
  vi.unstubAllEnvs()
})

describe('posts table (AC1)', () => {
  it('has the specified columns, nullability and types', async () => {
    const rows = await query(
      `select column_name, data_type, is_nullable from information_schema.columns
       where table_schema = 'public' and table_name = 'posts'`,
    )
    const columns = Object.fromEntries(
      rows.map((r) => [
        r.column_name,
        `${r.data_type}${r.is_nullable === 'YES' ? '?' : ''}`,
      ]),
    )
    const time = 'timestamp with time zone'
    expect(columns).toEqual({
      id: 'uuid',
      topic: 'text',
      content: 'text?',
      status: 'text',
      error_code: 'text?',
      error_message: 'text?',
      generation_attempts: 'integer',
      prompt_version: 'text?',
      generation_meta: 'jsonb?',
      facebook_post_id: 'text?',
      facebook_permalink: 'text?',
      published_at: `${time}?`,
      created_at: time,
      updated_at: time,
    })
  })

  it('accepts the 7 statuses and no other', async () => {
    for (const status of POST_STATUSES) await seed(status)
    await expect(seed('queued' as PostStatus)).rejects.toThrow(/posts_status_check/)
  })

  it('defaults attempts and millisecond timestamps', async () => {
    const [inserted] = await query(
      `insert into posts (topic, status) values ('repository test', 'draft')
       returning id`,
    )
    const id = String(inserted?.id)
    created.push(id)
    const [row] = await query(
      `select generation_attempts,
         updated_at = date_trunc('milliseconds', updated_at) as ms
       from posts where id = $1`,
      [id],
    )
    expect(row).toEqual({ generation_attempts: 0, ms: true })
  })

  it('has the (status, created_at desc) index', async () => {
    const [row] = await query(
      `select indexdef from pg_indexes where indexname = 'posts_status_created_at_idx'`,
    )
    expect(row?.indexdef).toMatch(/\(status, created_at DESC/)
  })
})

describe('insertGeneratingPost and getPostById', () => {
  it('inserts a first attempt that reads back exactly', async () => {
    const post = await insertGeneratingPost('a topic')
    created.push(post.id)
    expect(post).toMatchObject({
      topic: 'a topic',
      status: 'generating',
      generationAttempts: 1,
      content: null,
    })
    expect(await getPostById(post.id)).toEqual(post)
    expect(await storedEquals(post.id, 'updated_at', post.updatedAt)).toBe(true)
    expect(await storedEquals(post.id, 'created_at', post.createdAt)).toBe(true)
  })

  it('returns null for an unknown or malformed id', async () => {
    expect(await getPostById(MISSING)).toBeNull()
    expect(await getPostById('not-a-uuid')).toBeNull()
  })
})

describe('transitionPost (AC2, AC3)', () => {
  it('applies the patch and a millisecond updated_at', async () => {
    const old = new Date('2000-01-01T00:00:00.000Z')
    const id = await seed('generating', { updatedAt: old })
    const post = await transitionPost(id, ['generating'], 'draft', {
      content: 'text',
      generationMeta: { model: 'm' },
    })
    expect(post).toMatchObject({
      status: 'draft',
      content: 'text',
      generationMeta: { model: 'm' },
    })
    expect(post.updatedAt.getTime()).toBeGreaterThan(Date.parse('2001-01-01'))
    expect(await storedEquals(id, 'updated_at', post.updatedAt)).toBe(true)
  })

  it('accepts any of several from statuses', async () => {
    const id = await seed('publish_failed')
    const post = await transitionPost(id, ['draft', 'publish_failed'], 'publishing')
    expect(post.status).toBe('publishing')
  })

  it.each<[PostStatus, PostStatus[], PostStatus]>([
    ['generating', ['generating'], 'publishing'],
    ['published', ['draft'], 'publishing'],
  ])('leaves a %s row unchanged (%j -> %s)', async (status, from, to) => {
    const id = await seed(status)
    const before = await getPostById(id)
    await expect(transitionPost(id, from, to)).rejects.toMatchObject({
      name: 'InvalidTransitionError',
      currentStatus: status,
    })
    expect(await getPostById(id)).toEqual(before)
  })

  it('lets exactly one of two concurrent publishes win', async () => {
    const id = await seed('draft')
    const results = await Promise.allSettled([
      transitionPost(id, ['draft'], 'publishing'),
      transitionPost(id, ['draft'], 'publishing'),
    ])
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected'])
    const lost = results.find((r) => r.status === 'rejected')
    expect(lost?.reason).toBeInstanceOf(InvalidTransitionError)
    expect(lost?.reason.currentStatus).toBe('publishing')
  })

  it('checks expectedAttempts', async () => {
    const post = await insertGeneratingPost('attempts')
    created.push(post.id)
    await expect(
      transitionPost(post.id, ['generating'], 'draft', {}, { expectedAttempts: 0 }),
    ).rejects.toThrow(InvalidTransitionError)
    expect(await getPostById(post.id)).toEqual(post)
    await expect(
      transitionPost(post.id, ['generating'], 'draft', {}, { expectedAttempts: 1 }),
    ).resolves.toMatchObject({ status: 'draft' })
  })

  it.each([null, '', '   ', '\n\t', '\u00a0\u2003\u3000\ufeff'])(
    'does not restore a draft with content %j',
    async (content) => {
      const id = await seed('generation_failed', { content })
      await expect(transitionPost(id, ['generation_failed'], 'draft')).rejects.toThrow(
        InvalidTransitionError,
      )
      expect((await getPostById(id))?.status).toBe('generation_failed')
    },
  )

  it('restores a draft with non-ASCII content', async () => {
    const id = await seed('generation_failed', { content: '\u00a0é' })
    await expect(
      transitionPost(id, ['generation_failed'], 'draft'),
    ).resolves.toMatchObject({ status: 'draft' })
  })

  it('restores a draft that has content', async () => {
    const id = await seed('generation_failed', { content: 'earlier text' })
    await expect(
      transitionPost(id, ['generation_failed'], 'draft'),
    ).resolves.toMatchObject({ status: 'draft', content: 'earlier text' })
  })

  it('throws PostNotFoundError for an unknown or malformed id', async () => {
    for (const id of [MISSING, 'nope']) {
      await expect(transitionPost(id, ['draft'], 'discarded')).rejects.toThrow(
        PostNotFoundError,
      )
    }
  })
})

describe('lists (AC5)', () => {
  // Far in the future, so these are the newest rows whatever else is stored.
  const at = (minute: number) => ({
    createdAt: new Date(Date.UTC(2999, 0, 1, 0, minute)),
  })
  let ids: string[]

  beforeAll(async () => {
    ids = [
      await seed('published', at(1)),
      await seed('discarded', at(2)),
      await seed('published', at(3)),
      await seed('published', at(4)),
    ]
  })

  const list = async (statuses: PostStatus[], limit: number, offset: number) =>
    (await listPosts({ statuses, limit, offset })).map((post) => post.id)

  it('returns newest first with status filter, limit and offset', async () => {
    const [a, b, c, d] = ids
    expect(await list(['published', 'discarded'], 4, 0)).toEqual([d, c, b, a])
    expect(await list(['published'], 2, 0)).toEqual([d, c])
    expect(await list(['published'], 1, 2)).toEqual([a])
    expect(await list([], 10, 0)).toEqual([])
  })

  it('lists every post in one status, newest first', async () => {
    const [a, , c, d] = ids
    const found = await listPostsInStatus('published')
    expect(found.every((post) => post.status === 'published')).toBe(true)
    expect(found.slice(0, 3).map((post) => post.id)).toEqual([d, c, a])
  })
})
