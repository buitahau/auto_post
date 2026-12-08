import { describe, expect, it } from 'vitest'
import { validateTopic } from './topic'

const SHORT = 'Topic must be at least 3 characters'
const LONG = 'Topic must be 1000 characters or fewer'

describe('validateTopic (AC3)', () => {
  it.each([
    ['empty', '', SHORT],
    ['whitespace', '   \n\t ', SHORT],
    ['2 characters', 'ab', SHORT],
    ['2 characters in padding', '  ab  ', SHORT],
    ['2 emoji (4 UTF-16 units)', '😀😀', SHORT],
    ['not a string', undefined, SHORT],
    ['1001 characters', 'a'.repeat(1001), LONG],
  ])('rejects %s', (_label, value, error) => {
    expect(validateTopic(value)).toEqual({ ok: false, error })
  })

  it.each([
    ['3 characters', 'abc', 'abc'],
    ['padded text, trimmed', '  abc  ', 'abc'],
    ['1000 characters', 'a'.repeat(1000), 'a'.repeat(1000)],
    ['1000 emoji', '😀'.repeat(1000), '😀'.repeat(1000)],
  ])('accepts %s', (_label, value, topic) => {
    expect(validateTopic(value)).toEqual({ ok: true, topic })
  })
})
