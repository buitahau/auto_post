import { createHmac, timingSafeEqual } from 'node:crypto'

export const SESSION_COOKIE = 'session'
export const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60

export interface Session {
  sub: 'admin'
  /** Login time, in seconds since the epoch. */
  iat: number
}

const hmac = (body: string, secret: string) =>
  createHmac('sha256', secret).update(body).digest('base64url')

const nowSeconds = () => Math.floor(Date.now() / 1000)

export function createSessionToken(secret: string): string {
  const session: Session = { sub: 'admin', iat: nowSeconds() }
  const body = Buffer.from(JSON.stringify(session)).toString('base64url')
  return `${body}.${hmac(body, secret)}`
}

/** Returns null unless the signature is good and the session is at most 7 days old. */
export function verifySessionToken(
  token: string | undefined,
  secret: string,
): Session | null {
  const [body, signature, ...rest] = token?.split('.') ?? []
  if (!body || !signature || rest.length > 0) return null

  const expected = Buffer.from(hmac(body, secret))
  const actual = Buffer.from(signature)
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null

  // The signature is good, so the body is JSON that this server wrote.
  const session = JSON.parse(
    Buffer.from(body, 'base64url').toString(),
  ) as Partial<Session> | null
  if (session?.sub !== 'admin' || typeof session.iat !== 'number') return null
  if (nowSeconds() - session.iat > SESSION_MAX_AGE_SECONDS) return null
  return { sub: session.sub, iat: session.iat }
}
