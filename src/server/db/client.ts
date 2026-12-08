import { neon } from '@neondatabase/serverless'
import { drizzle } from 'drizzle-orm/neon-http'
import * as schema from './schema'

// Server-only: never import from client code.
export function createDb(databaseUrl: string) {
  return drizzle(neon(databaseUrl), { schema })
}
