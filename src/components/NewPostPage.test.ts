// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPostFromTopic } from '../server/posts/generate'
import { NewPostPage } from './NewPostPage'

const navigate = vi.fn()
vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => navigate,
  useHydrated: () => true,
}))
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }))
vi.mock('../server/posts/generate', () => ({ createPostFromTopic: vi.fn() }))

beforeEach(() => vi.resetAllMocks())
afterEach(cleanup)

const button = () => screen.getByRole('button', { name: 'Generate post' })
const errorText = () => screen.getByTestId('topic-error').textContent

function submit(topic: string) {
  render(createElement(NewPostPage))
  fireEvent.change(screen.getByLabelText('Topic or idea'), { target: { value: topic } })
  fireEvent.click(button())
}

describe('NewPostPage', () => {
  it('sends the trimmed topic and opens the new post', async () => {
    vi.mocked(createPostFromTopic).mockResolvedValue({ ok: true, id: 'abc' })
    submit('  Coffee  ')
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith({
        to: '/posts/$id',
        params: { id: 'abc' },
      }),
    )
    expect(createPostFromTopic).toHaveBeenCalledWith({ data: { topic: 'Coffee' } })
  })

  it.each([
    ['', 'Topic must be at least 3 characters'],
    ['ab', 'Topic must be at least 3 characters'],
    ['a'.repeat(1001), 'Topic must be 1000 characters or fewer'],
  ])('rejects topic %# without calling the server', (topic, message) => {
    submit(topic)
    expect(errorText()).toBe(message)
    expect(createPostFromTopic).not.toHaveBeenCalled()
    expect(screen.getByRole('textbox').getAttribute('aria-invalid')).toBe('true')
  })

  it('counts the trimmed characters', () => {
    render(createElement(NewPostPage))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: ' ab😀 ' } })
    expect(screen.getByText('3 / 1000')).toBeTruthy()
  })

  it('disables the button while submitting', () => {
    vi.mocked(createPostFromTopic).mockReturnValue(new Promise(() => {}) as never)
    submit('Coffee')
    expect(button().hasAttribute('disabled')).toBe(true)
  })

  it.each([
    ['the server error', () => Promise.resolve({ ok: false, error: 'Nope' }), 'Nope'],
    [
      'a generic error',
      () => Promise.reject(new Error('network')),
      'Could not create the post. Please try again.',
    ],
  ])('shows %s and stays on the form', async (_label, respond, message) => {
    vi.mocked(createPostFromTopic).mockImplementation(respond as never)
    submit('Coffee')
    await waitFor(() => expect(errorText()).toBe(message))
    expect(navigate).not.toHaveBeenCalled()
    expect(button().hasAttribute('disabled')).toBe(false)
  })
})
