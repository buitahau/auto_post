import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { neon } from '@neondatabase/serverless'

// Writes directly to the .env.test database, never the .env one.
function testDb() {
  const url = parseEnv(readFileSync('.env.test', 'utf8')).DATABASE_URL
  if (!url) throw new Error('DATABASE_URL is missing from .env.test')
  return neon(url)
}

/** Empties `posts`. A no-op on a database that has not been migrated. */
export async function resetDb(): Promise<void> {
  const sql = testDb()
  const [row] = await sql.query(
    `select to_regclass('public.posts') is not null as "exists"`,
  )
  if (row?.exists) await sql.query('truncate table posts restart identity cascade')
}

/** Counts the rows whose topic matches exactly. Used to prove no row was created. */
export async function countPostsByTopic(topic: string): Promise<number> {
  const [row] = await testDb().query(
    'select count(*)::int as "count" from posts where topic = $1',
    [topic],
  )
  return Number(row?.count ?? 0)
}

/** Reads one post row by id, or null when it does not exist. */
export async function getPostRow(
  id: string,
): Promise<{ topic: string; status: string; generationAttempts: number } | null> {
  const [row] = await testDb().query(
    `select topic, status, generation_attempts as "generationAttempts"
       from posts where id = $1`,
    [id],
  )
  if (!row) return null
  return {
    topic: String(row.topic),
    status: String(row.status),
    generationAttempts: Number(row.generationAttempts),
  }
}

/** Reads the error columns of one post row, or null when it does not exist. */
export async function getPostFailure(id: string): Promise<{
  status: string
  errorCode: string | null
  errorMessage: string | null
} | null> {
  const [row] = await testDb().query(
    `select status, error_code as "errorCode", error_message as "errorMessage"
       from posts where id = $1`,
    [id],
  )
  if (!row) return null
  return {
    status: String(row.status),
    errorCode: row.errorCode === null ? null : String(row.errorCode),
    errorMessage: row.errorMessage === null ? null : String(row.errorMessage),
  }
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

/** Inserts a post row and returns its id. Columns follow src/server/db/schema.ts. */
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
