import { describe, expect, it, vi } from 'vitest'
import { checkDatabase } from './check'

const url = 'postgresql://owner:s3cretpw@ep-test.neon.example/app?sslmode=require'

describe('checkDatabase', () => {
  it('runs select 1 and returns ok', async () => {
    const query = vi.fn().mockResolvedValue([{ '?column?': 1 }])
    const connect = vi.fn().mockReturnValue(query)
    await expect(checkDatabase(url, connect)).resolves.toEqual({ ok: true })
    expect(connect).toHaveBeenCalledWith(url)
    expect(query).toHaveBeenCalledWith('select 1')
  })

  it('returns the error without the URL, password or host', async () => {
    const connect = () => () =>
      Promise.reject(new Error(`cannot reach ${url} (s3cretpw @ ep-test.neon.example)`))
    const result = await checkDatabase(url, connect)
    expect(result).toEqual({
      ok: false,
      error: 'cannot reach [redacted] ([redacted] @ [redacted])',
    })
  })

  it('redacts an invalid connection string thrown by the driver', async () => {
    const result = await checkDatabase('not-a-url-with-secret', (value) => {
      throw new Error(`Database connection string is invalid: ${value}`)
    })
    expect(result).toEqual({
      ok: false,
      error: 'Database connection string is invalid: [redacted]',
    })
  })

  it('never leaks the URL through the real driver', async () => {
    const result = await checkDatabase('garbage-secret-value')
    expect(result.ok).toBe(false)
    expect(JSON.stringify(result)).not.toContain('garbage-secret-value')
  })
})
