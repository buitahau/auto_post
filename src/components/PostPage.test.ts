// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getPost, retryGeneration } from '../server/posts/generate'
import { ERROR_MESSAGES } from '../shared/error-messages'
import { PostPage } from './PostPage'

vi.mock('@tanstack/react-router', () => ({
  Link: ({ to, children }: { to: string; children: ReactNode }) =>
    createElement('a', { href: to }, children),
}))
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }))
vi.mock('../server/posts/generate', () => ({
  getPost: vi.fn(),
  retryGeneration: vi.fn(),
}))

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

describe('PostPage retry (005)', () => {
  const failed = post({
    status: 'generation_failed',
    errorMessage: ERROR_MESSAGES.timeout,
  })
  const button = () => screen.queryByRole<HTMLButtonElement>('button', { name: 'Retry' })

  async function clickRetry() {
    fireEvent.click(button()!)
    await advance(0)
  }

  it.each(Object.values(ERROR_MESSAGES))('shows "%s" with Retry', async (message) => {
    vi.mocked(getPost).mockResolvedValue(
      post({ status: 'generation_failed', errorMessage: message }),
    )
    await open()
    expect(screen.getByText(message)).toBeTruthy()
    expect(button()).toBeTruthy()
  })

  it('is disabled in flight, so a second click sends nothing (AC6)', async () => {
    vi.mocked(getPost).mockResolvedValue(failed)
    vi.mocked(retryGeneration).mockReturnValue(new Promise(() => {}) as never)
    await open()
    await clickRetry()
    expect(button()!.disabled).toBe(true)
    await clickRetry()
    expect(retryGeneration).toHaveBeenCalledTimes(1)
    expect(retryGeneration).toHaveBeenCalledWith({ data: { id: 'abc' } })
  })

  it('shows "Generating post" and resumes polling (AC2)', async () => {
    vi.mocked(getPost)
      .mockResolvedValueOnce(failed)
      .mockResolvedValue(post({ status: 'draft', content: 'Second try' }))
    vi.mocked(retryGeneration).mockResolvedValue({ ok: true } as never)
    await open()
    await clickRetry()
    expect(screen.getByText('Generating post')).toBeTruthy()
    expect(button()).toBeNull()
    await advance(3100)
    expect(screen.getByText('Second try')).toBeTruthy()
  })

  it('loads the real state when the retry is refused (AC3)', async () => {
    vi.mocked(getPost).mockResolvedValueOnce(failed).mockResolvedValue(post())
    vi.mocked(retryGeneration).mockResolvedValue({
      ok: false,
      error: "This action isn't allowed while the post is generating.",
    } as never)
    await open()
    await clickRetry()
    expect(screen.getByText('Generating post')).toBeTruthy()
  })

  it('drops the refusal once the post moves on, even if it fails again', async () => {
    vi.mocked(getPost)
      .mockResolvedValueOnce(failed)
      .mockResolvedValueOnce(post())
      .mockResolvedValue(failed)
    vi.mocked(retryGeneration).mockResolvedValue({
      ok: false,
      error: "This action isn't allowed while the post is generating.",
    } as never)
    await open()
    await clickRetry()
    expect(screen.getByText('Generating post')).toBeTruthy()
    await advance(3100)
    expect(screen.getByRole('alert').textContent).toBe('')
    expect(button()!.disabled).toBe(false)
  })

  it('keeps the refusal while the post is still failed', async () => {
    vi.mocked(getPost).mockResolvedValue(failed)
    vi.mocked(retryGeneration).mockResolvedValue({
      ok: false,
      error: 'Could not retry. Please try again.',
    } as never)
    await open()
    await clickRetry()
    expect(screen.getByRole('alert').textContent).toBe(
      'Could not retry. Please try again.',
    )
  })

  it('says so and enables the button again when the request fails', async () => {
    vi.mocked(getPost).mockResolvedValue(failed)
    vi.mocked(retryGeneration).mockRejectedValue(new Error('network'))
    await open()
    await clickRetry()
    expect(screen.getByRole('alert').textContent).toBe(
      'Could not retry. Please try again.',
    )
    expect(button()!.disabled).toBe(false)
  })
})
