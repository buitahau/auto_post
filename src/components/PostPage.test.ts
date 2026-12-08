// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, render, screen } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getPost } from '../server/posts/generate'
import { PostPage } from './PostPage'

vi.mock('@tanstack/react-router', () => ({
  Link: ({ to, children }: { to: string; children: ReactNode }) =>
    createElement('a', { href: to }, children),
}))
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }))
vi.mock('../server/posts/generate', () => ({ getPost: vi.fn() }))

const post = (over: Record<string, unknown> = {}) =>
  ({
    id: 'abc',
    topic: 'Coffee',
    content: null,
    status: 'generating',
    errorMessage: null,
    ...over,
  }) as never

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

async function open() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    createElement(
      QueryClientProvider,
      { client },
      createElement(PostPage, { id: 'abc' }),
    ),
  )
  await advance(0)
}

describe('PostPage', () => {
  it('polls every 3 s and stops once the draft is there', async () => {
    vi.mocked(getPost)
      .mockResolvedValueOnce(post())
      .mockResolvedValue(post({ status: 'draft', content: 'The draft text' }))
    await open()
    expect(screen.getByText('Generating post')).toBeTruthy()
    expect(getPost).toHaveBeenCalledWith({ data: { id: 'abc' } })

    await advance(2900)
    expect(getPost).toHaveBeenCalledTimes(1)
    await advance(200)
    expect(screen.getByText('The draft text')).toBeTruthy()
    expect(screen.queryByText('Generating post')).toBeNull()

    await advance(10_000)
    expect(getPost).toHaveBeenCalledTimes(2)
  })

  it('announces the failure message and stops polling', async () => {
    const message = 'Claude usage limit reached. Try again later.'
    vi.mocked(getPost).mockResolvedValue(
      post({ status: 'generation_failed', errorMessage: message }),
    )
    await open()
    const state = screen.getByTestId('post-state')
    expect(state.getAttribute('aria-live')).toBe('polite')
    expect(state.textContent).toBe(message)
    await advance(10_000)
    expect(getPost).toHaveBeenCalledTimes(1)
  })

  it('shows "Post not found" with a link to the list', async () => {
    vi.mocked(getPost).mockResolvedValue(null as never)
    await open()
    expect(screen.getByRole('heading', { name: 'Post not found' })).toBeTruthy()
    expect(screen.getByRole('link').getAttribute('href')).toBe('/posts')
  })

  it('offers to try again when the post cannot be loaded', async () => {
    vi.mocked(getPost).mockRejectedValue(new Error('network'))
    await open()
    expect(screen.getByText('Could not load the post.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
  })
})
