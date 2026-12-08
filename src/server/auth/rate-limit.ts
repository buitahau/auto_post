// In memory: one process, and a restart clearing it is acceptable (ADR-0004).
export const MAX_FAILURES = 5
export const WINDOW_MS = 15 * 60 * 1000
export const TOO_MANY_ATTEMPTS = 'Too many attempts. Try again in 15 minutes.'

const attempts = new Map<string, number[]>()

function recent(key: string): number[] {
  const cutoff = Date.now() - WINDOW_MS
  return (attempts.get(key) ?? []).filter((time) => time > cutoff)
}

/**
 * Counts an attempt before the password is checked, so parallel requests can't
 * slip past the limit. Returns false if the key is blocked. Call
 * `resetAttempts` when the attempt succeeds.
 */
export function takeAttempt(key: string): boolean {
  // Forget idle keys so the map can't grow forever.
  for (const other of attempts.keys()) {
    if (recent(other).length === 0) attempts.delete(other)
  }
  const times = recent(key)
  if (times.length >= MAX_FAILURES) return false
  attempts.set(key, [...times, Date.now()])
  return true
}

export function resetAttempts(key: string): void {
  attempts.delete(key)
}

let warnedNoIp = false

/** The limiter key for a request. */
export function clientIp(
  request: Request,
  options: { testHooks: boolean; trustProxy: boolean },
): string {
  if (options.testHooks) {
    const testIp = request.headers.get('x-test-client-ip')?.trim()
    if (testIp) return testIp
  }
  if (options.trustProxy) {
    // The right-most entry is the proxy's; the client can forge the others.
    const forwarded = request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim()
    if (forwarded) return forwarded
  }
  const { ip } = request as Request & { ip?: string }
  if (ip) return ip
  if (!warnedNoIp) {
    warnedNoIp = true
    // Everyone now shares one limit, so make it visible in the server logs.
    console.warn('login rate limit: no client IP, using a shared key')
  }
  return 'unknown'
}
