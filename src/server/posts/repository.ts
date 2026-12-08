// Server-only data access for `posts`. Status changes go through
// `transitionPost`; nothing else may write `status`.
import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import type { PostStatus } from '../../shared/post-status'
import { getDb } from '../db/client'
import { nowMs, posts, type Post } from '../db/schema'
import { InvalidTransitionError, PostNotFoundError } from './errors'
import { isPairAllowed, NON_BLANK_PATTERN, requiresContent } from './transitions'

export type PostPatch = Partial<
  Omit<Post, 'id' | 'topic' | 'status' | 'createdAt' | 'updatedAt'>
>

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Returns null for an unknown id; a malformed one never reaches the database. */
export async function getPostById(id: string): Promise<Post | null> {
  if (!UUID.test(id)) return null
  const [post] = await getDb().select().from(posts).where(eq(posts.id, id))
  return post ?? null
}

// `nulls last` matches the (status, created_at) index, so Postgres can use it.
const newestFirst = [sql`${posts.createdAt} desc nulls last`, desc(posts.id)]

/** Newest first. */
export async function listPosts(options: {
  statuses: readonly PostStatus[]
  limit: number
  offset: number
}): Promise<Post[]> {
  return getDb()
    .select()
    .from(posts)
    .where(inArray(posts.status, [...options.statuses]))
    .orderBy(...newestFirst)
    .limit(options.limit)
    .offset(options.offset)
}

/** Every post in one status, for the startup sweeps. */
export async function listPostsInStatus(status: PostStatus): Promise<Post[]> {
  return getDb()
    .select()
    .from(posts)
    .where(eq(posts.status, status))
    .orderBy(...newestFirst)
}

/** A new post on its first generation attempt. */
export async function insertGeneratingPost(topic: string): Promise<Post> {
  const [post] = await getDb()
    .insert(posts)
    .values({ topic, status: 'generating', generationAttempts: 1 })
    .returning()
  if (!post) throw new Error('insertGeneratingPost: insert returned no row')
  return post
}

/**
 * Moves a post to `to` only if its status is still one of `from` (and its
 * attempt number is `expectedAttempts`, when given), in one conditional UPDATE.
 * Throws `InvalidTransitionError` or `PostNotFoundError`; the row is unchanged.
 */
export async function transitionPost(
  id: string,
  from: readonly PostStatus[],
  to: PostStatus,
  patch: PostPatch = {},
  opts: { expectedAttempts?: number } = {},
): Promise<Post> {
  // Only the pairs are checked here; the UPDATE itself checks the content.
  const allowed = from.length > 0 && from.every((status) => isPairAllowed(status, to))

  if (allowed && UUID.test(id)) {
    const [post] = await getDb()
      .update(posts)
      .set({ ...patch, status: to, updatedAt: nowMs })
      .where(
        and(
          eq(posts.id, id),
          sql`${posts.status} = any(${sql.param([...from])})`,
          opts.expectedAttempts === undefined
            ? undefined
            : eq(posts.generationAttempts, opts.expectedAttempts),
          // Applies only to rows leaving a status that needs earlier content.
          ...from
            .filter((status) => requiresContent(status, to))
            .map(
              (status) =>
                sql`(${posts.status} <> ${status} or coalesce(${posts.content}, '') ~ ${NON_BLANK_PATTERN})`,
            ),
        ),
      )
      .returning()
    if (post) return post
  }

  // Nothing was written; this read only names the current status in the error.
  const current = await getPostById(id)
  if (!current) throw new PostNotFoundError()
  throw new InvalidTransitionError(current.status)
}
