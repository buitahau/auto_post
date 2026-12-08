import { describe, expect, it } from 'vitest'
import { safeRedirect } from './redirect'

describe('safeRedirect', () => {
  it.each(['/posts/new', '/posts?status=draft', '/'])('keeps %s', (path) => {
    expect(safeRedirect(path)).toBe(path)
  })

  it.each([
    'https://x.com',
    '//x.com',
    '/\\x.com',
    '/\t/x.com',
    'javascript:alert(1)',
    'posts',
    '',
    '/login',
    '/login?redirect=/posts',
    undefined,
    42,
  ])('replaces %j with /posts', (value) => {
    expect(safeRedirect(value)).toBe('/posts')
  })
})
