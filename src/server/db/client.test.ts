import { afterEach, describe, expect, it, vi } from 'vitest'
import { getDb } from './client'

describe('getDb', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('fails clearly when DATABASE_URL is not set', () => {
    vi.stubEnv('DATABASE_URL', '')
    expect(() => getDb()).toThrow('DATABASE_URL is not set')
  })
})
