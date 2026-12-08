import { describe, expect, it } from 'vitest'
import { hashPassword, isPasswordHash, verifyPassword } from './password'

describe('password hashing', () => {
  it('verifies the right password and rejects a wrong one', async () => {
    const hash = await hashPassword('correct horse')
    await expect(verifyPassword('correct horse', hash)).resolves.toBe(true)
    await expect(verifyPassword('wrong horse', hash)).resolves.toBe(false)
  })

  it('salts every hash', async () => {
    expect(await hashPassword('same')).not.toBe(await hashPassword('same'))
  })

  // A `$` would be expanded by Vite's .env loading.
  it('produces a value that needs no escaping in .env files', async () => {
    const hash = await hashPassword('x')
    expect(hash).toMatch(/^scrypt:[\w-]+:[\w-]+$/)
    expect(isPasswordHash(hash)).toBe(true)
  })

  it.each(['', 'plain-password', 'scrypt:abc', 'scrypt::', 'md5:aa:bb', 'scrypt:aa:bb'])(
    'treats the malformed hash %j as no match',
    async (hash) => {
      expect(isPasswordHash(hash)).toBe(false)
      await expect(verifyPassword('plain-password', hash)).resolves.toBe(false)
    },
  )
})
