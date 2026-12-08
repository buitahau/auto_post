import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { envSchema, loadEnv } from './env'

const DATABASE_URL = 'postgresql://user:secret@host.example/db'
const auth = {
  ADMIN_USERNAME: 'owner',
  ADMIN_PASSWORD_HASH: `scrypt:${'a'.repeat(22)}:${'b'.repeat(86)}`,
  SESSION_SECRET: 's'.repeat(32),
}
const valid = { DATABASE_URL, ...auth }

describe('loadEnv', () => {
  it('accepts a valid environment and defaults ENABLE_TEST_HOOKS to false', () => {
    expect(loadEnv(valid).ENABLE_TEST_HOOKS).toBe(false)
  })

  it.each([undefined, '', '   '])('rejects DATABASE_URL=%j and names it', (value) => {
    expect(() => loadEnv({ ...valid, DATABASE_URL: value })).toThrow(
      /DATABASE_URL is required/,
    )
  })

  it('rejects ENABLE_TEST_HOOKS=true in production', () => {
    expect(() =>
      loadEnv({ ...valid, ENABLE_TEST_HOOKS: 'true', NODE_ENV: 'production' }),
    ).toThrow(/ENABLE_TEST_HOOKS must not be enabled/)
  })

  it('allows ENABLE_TEST_HOOKS=true outside production', () => {
    const env = loadEnv({
      ...valid,
      ENABLE_TEST_HOOKS: 'true',
      NODE_ENV: 'development',
    })
    expect(env.ENABLE_TEST_HOOKS).toBe(true)
  })

  it('allows ENABLE_TEST_HOOKS=false in production', () => {
    const env = loadEnv({
      ...valid,
      ENABLE_TEST_HOOKS: 'false',
      TRUST_PROXY: 'false',
      NODE_ENV: 'production',
    })
    expect(env.ENABLE_TEST_HOOKS).toBe(false)
  })

  it('rejects a non-boolean ENABLE_TEST_HOOKS without echoing values', () => {
    expect(() => loadEnv({ ...valid, ENABLE_TEST_HOOKS: 'yes' })).toThrow(
      /^Invalid environment: ENABLE_TEST_HOOKS must be "true" or "false"$/,
    )
  })
})

describe('loadEnv admin variables', () => {
  it.each(['ADMIN_USERNAME', 'ADMIN_PASSWORD_HASH', 'SESSION_SECRET'])(
    'names %s when it is missing or empty',
    (name) => {
      for (const value of [undefined, '']) {
        expect(() => loadEnv({ ...valid, [name]: value })).toThrow(`${name} is required`)
      }
    },
  )

  it('names every missing variable at once', () => {
    expect(() => loadEnv({ DATABASE_URL })).toThrow(
      /ADMIN_USERNAME.*ADMIN_PASSWORD_HASH.*SESSION_SECRET/,
    )
  })

  it('rejects a 31-character SESSION_SECRET and accepts 32', () => {
    expect(() => loadEnv({ ...valid, SESSION_SECRET: 's'.repeat(31) })).toThrow(
      /SESSION_SECRET must be at least 32 characters/,
    )
    expect(loadEnv(valid).SESSION_SECRET).toHaveLength(32)
  })

  it('rejects a plain password as ADMIN_PASSWORD_HASH without echoing it', () => {
    expect(() => loadEnv({ ...valid, ADMIN_PASSWORD_HASH: 'hunter2' })).toThrow(
      /^Invalid environment: ADMIN_PASSWORD_HASH must be a value from "npm run hash-password"$/,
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
      TRUST_PROXY: 'false',
      ADMIN_USERNAME: '',
      ADMIN_PASSWORD_HASH: '',
      SESSION_SECRET: '',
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
