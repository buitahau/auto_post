import { existsSync } from 'node:fs'
import { defineConfig } from 'drizzle-kit'

// Does not override variables that are already set.
if (existsSync('.env')) process.loadEnvFile('.env')

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/server/db/schema.ts',
  out: './migrations',
  dbCredentials: { url: process.env.DATABASE_URL ?? '' },
})
