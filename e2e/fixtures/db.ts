import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { neon } from '@neondatabase/serverless'

// Writes directly to the .env.test database, never the .env one.
function testDb() {
  const url = parseEnv(readFileSync('.env.test', 'utf8')).DATABASE_URL
  if (!url) throw new Error('DATABASE_URL is missing from .env.test')
  return neon(url)
}

/** Empties `posts`. A no-op until the table exists. */
export async function resetDb(): Promise<void> {
  const sql = testDb()
  const [row] = await sql.query(
    `select to_regclass('public.posts') is not null as "exists"`,
  )
  if (row?.exists) await sql.query('truncate table posts restart identity cascade')
}

export interface SeedPost {
  status: string
  topic?: string
  content?: string | null
  updatedAt?: Date
  createdAt?: Date
  generationAttempts?: number
  errorCode?: string | null
  errorMessage?: string | null
}

// TODO(ai-post-generation/003): align these columns with src/server/db/schema.ts.
/** Inserts a post row and returns its id. Needs the table from ai-post-generation/003. */
export async function seedPost({
  status,
  topic = 'E2E topic',
  content = null,
  updatedAt = new Date(),
  createdAt = updatedAt,
  generationAttempts = 0,
  errorCode = null,
  errorMessage = null,
}: SeedPost): Promise<string> {
  const [row] = await testDb().query(
    `insert into posts
       (id, topic, content, status, error_code, error_message,
        generation_attempts, created_at, updated_at)
     values (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8)
     returning id`,
    [
      topic,
      content,
      status,
      errorCode,
      errorMessage,
      generationAttempts,
      createdAt.toISOString(),
      updatedAt.toISOString(),
    ],
  )
  if (!row?.id) throw new Error('seedPost: insert returned no id')
  return String(row.id)
}
