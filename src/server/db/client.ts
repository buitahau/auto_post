import { neon } from '@neondatabase/serverless'
import { drizzle } from 'drizzle-orm/neon-http'
import * as schema from './schema'

// Server-only: never import from client code.
export function createDb(databaseUrl: string) {
  return drizzle(neon(databaseUrl), { schema })
}

let db: ReturnType<typeof createDb> | undefined

/** The app's connection, created on first use (startup validates DATABASE_URL). */
export function getDb() {
  if (db) return db
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL is not set')
  db = createDb(url)
  return db
}
