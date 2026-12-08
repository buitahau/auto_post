import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'

// `scrypt:<salt>:<key>` in base64url. No `$`, which .env loaders expand.
const FORMAT = /^scrypt:([\w-]{22}):([\w-]{86})$/
const KEY_LENGTH = 64

function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_LENGTH, (error, key) =>
      error ? reject(error) : resolve(key),
    )
  })
}

export function isPasswordHash(value: string): boolean {
  return FORMAT.test(value)
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  const key = await deriveKey(password, salt)
  return `scrypt:${salt.toString('base64url')}:${key.toString('base64url')}`
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  const [, salt, key] = FORMAT.exec(hash) ?? []
  if (!salt || !key) return false
  const actual = await deriveKey(password, Buffer.from(salt, 'base64url'))
  return timingSafeEqual(actual, Buffer.from(key, 'base64url'))
}
