import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { HomePage } from './HomePage'

// AC1 / AC4: sample test proving Vitest runs.
describe('HomePage', () => {
  it('renders the placeholder heading', () => {
    expect(renderToStaticMarkup(createElement(HomePage))).toContain('<h1>auto-post</h1>')
  })
})
