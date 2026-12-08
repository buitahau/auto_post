import { describe, expect, it } from 'vitest'
import { countChars } from './text-length'

describe('countChars', () => {
  it.each([
    ['empty', '', 0],
    ['ASCII', 'Hello', 5],
    ['multi-line', 'a\nb\n', 4],
    ['an astral emoji', '😀', 1],
    ['a joined emoji sequence', '👩‍💻', 3],
    ['a combining mark', 'é', 2],
    ['a precomposed letter', 'é', 1],
  ])('counts code points for %s', (_label, text, expected) => {
    expect(countChars(text)).toBe(expected)
  })
})
