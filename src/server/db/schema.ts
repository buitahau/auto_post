// Drizzle table definitions. After a change run `npm run db:generate`.
import { sql } from 'drizzle-orm'
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core'
// A relative import: drizzle-kit loads this file too.
import { POST_STATUSES } from '../../shared/post-status'

/**
 * Postgres keeps microseconds, which a JS Date drops. Every write of a
 * timestamp that is compared later (`updated_at`) must use this expression.
 */
export const nowMs = sql`date_trunc('milliseconds', now())`

const timestamptz = (name: string) => timestamp(name, { withTimezone: true })

export const posts = pgTable(
  'posts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    topic: text('topic').notNull(),
    content: text('content'),
    status: text('status', { enum: POST_STATUSES }).notNull(),
    errorCode: text('error_code'),
    errorMessage: text('error_message'),
    generationAttempts: integer('generation_attempts').notNull().default(0),
    promptVersion: text('prompt_version'),
    generationMeta: jsonb('generation_meta').$type<Record<string, unknown>>(),
    facebookPostId: text('facebook_post_id'),
    facebookPermalink: text('facebook_permalink'),
    publishedAt: timestamptz('published_at'),
    createdAt: timestamptz('created_at').notNull().default(nowMs),
    updatedAt: timestamptz('updated_at').notNull().default(nowMs),
  },
  (table) => [
    check(
      'posts_status_check',
      sql`${table.status} in (${sql.raw(POST_STATUSES.map((s) => `'${s}'`).join(', '))})`,
    ),
    index('posts_status_created_at_idx').on(table.status, table.createdAt.desc()),
  ],
)

export type Post = typeof posts.$inferSelect
