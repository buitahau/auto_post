import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { envSchema, loadEnv } from './env'

const DATABASE_URL = 'postgresql://user:secret@host.example/db'

describe('loadEnv', () => {
  it('accepts a valid environment and defaults ENABLE_TEST_HOOKS to false', () => {
    expect(loadEnv({ DATABASE_URL }).ENABLE_TEST_HOOKS).toBe(false)
  })

  it.each([undefined, '', '   '])('rejects DATABASE_URL=%j and names it', (value) => {
    expect(() => loadEnv({ DATABASE_URL: value })).toThrow(/DATABASE_URL is required/)
  })

  it('rejects ENABLE_TEST_HOOKS=true in production', () => {
    expect(() =>
      loadEnv({ DATABASE_URL, ENABLE_TEST_HOOKS: 'true', NODE_ENV: 'production' }),
    ).toThrow(/ENABLE_TEST_HOOKS must not be enabled/)
  })

  it('allows ENABLE_TEST_HOOKS=true outside production', () => {
    const env = loadEnv({
      DATABASE_URL,
      ENABLE_TEST_HOOKS: 'true',
      NODE_ENV: 'development',
    })
    expect(env.ENABLE_TEST_HOOKS).toBe(true)
  })

  it('allows ENABLE_TEST_HOOKS=false in production', () => {
    const env = loadEnv({
      DATABASE_URL,
      ENABLE_TEST_HOOKS: 'false',
      NODE_ENV: 'production',
    })
    expect(env.ENABLE_TEST_HOOKS).toBe(false)
  })

  it('rejects a non-boolean ENABLE_TEST_HOOKS without echoing values', () => {
    expect(() => loadEnv({ DATABASE_URL, ENABLE_TEST_HOOKS: 'yes' })).toThrow(
      /^Invalid environment: ENABLE_TEST_HOOKS must be "true" or "false"$/,
    )
  })
})

describe('.env.example', () => {
  const example = readFileSync(new URL('../../.env.example', import.meta.url), 'utf8')
  const entries = example
    .split('\n')
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => line.split('=') as [string, string])

  it('lists every variable of the env schema (except NODE_ENV)', () => {
    const expected = Object.keys(envSchema.shape).filter((key) => key !== 'NODE_ENV')
    expect(entries.map(([key]) => key).sort()).toEqual(expected.sort())
  })

  it('contains no real values', () => {
    expect(Object.fromEntries(entries)).toEqual({
      DATABASE_URL: '',
      ENABLE_TEST_HOOKS: 'false',
    })
  })

  it('is committed while .env and .env.test are git-ignored', () => {
    const ignored = readFileSync(
      new URL('../../.gitignore', import.meta.url),
      'utf8',
    ).split('\n')
    expect(ignored).toEqual(expect.arrayContaining(['.env', '.env.*', '!.env.example']))
  })
})
