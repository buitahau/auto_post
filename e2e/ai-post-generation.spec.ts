import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { loginAsAdmin } from './fixtures/auth'
import {
  countPostsByTopic,
  getPostFailure,
  getPostRow,
  resetDb,
  seedPost,
} from './fixtures/db'

const POST_URL =
  /\/posts\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/
const GENERATE = 'Generate post'
const TOPIC_LABEL = 'Topic or idea'
const RETRY = 'Retry'
const DRAFT_TIMEOUT_MS = 5000
const STALE_MS = 11 * 60 * 1000
const FRESH_MS = 5 * 60 * 1000

// Exact AC5 / AC1 messages (feature and task 005). Written out here on purpose so
// that a changed string in the app fails the test.
const MESSAGES = {
  cli_not_found: 'Claude CLI is not installed on the server.',
  not_authenticated:
    "Claude CLI is not logged in on the server. Log in as the app's OS user and retry.",
  usage_limit: 'Claude usage limit reached. Try again later.',
  timeout: 'Generation took too long and was stopped.',
  invalid_output: 'Claude returned an unusable result.',
  unknown: 'Generation failed.',
  generation_interrupted: 'Generation was interrupted (for example by a server restart).',
} as const

/** Types a topic into the form and clicks "Generate post" once the form is hydrated. */
async function submitTopic(page: Page, topic: string) {
  const button = page.getByRole('button', { name: GENERATE })
  await expect(button).toBeEnabled()
  await page.getByLabel(TOPIC_LABEL).fill(topic)
  await button.click()
}

/** Signs in and opens the new-post form. Each test starts from an empty database. */
async function openNewPost(page: Page) {
  await loginAsAdmin(page)
  await page.goto('/posts/new')
  await expect(page.getByRole('heading', { name: 'New post' })).toBeVisible()
}

/** Signs in and opens a post page by id. */
async function openPost(page: Page, id: string) {
  await loginAsAdmin(page)
  await page.goto(`/posts/${id}`)
}

/** A failed post as the runner would leave it after one attempt. */
function seedFailedPost(topic: string, errorCode = 'unknown') {
  return seedPost({
    status: 'generation_failed',
    topic,
    generationAttempts: 1,
    errorCode,
    errorMessage: MESSAGES[errorCode as keyof typeof MESSAGES],
  })
}

test.beforeEach(async () => {
  await resetDb()
})

test.describe('AI post generation (ai-post-generation/004)', () => {
  // E2E-1 (AC1, AC2): the redirect is quick and the draft appears on the same page.
  test('E2E-1 / AC1, AC2: generates a draft on the same page without reloading', async ({
    page,
  }) => {
    const topic = 'Morning coffee tips for busy founders'
    await openNewPost(page)

    // A flag on the window disappears on a full reload, so it proves there was none.
    await page.evaluate(() => Object.assign(window, { __noReload: true }))

    const startedAt = Date.now()
    await submitTopic(page, topic)
    await expect(page).toHaveURL(POST_URL, { timeout: 1000 })
    expect(Date.now() - startedAt).toBeLessThan(1000)

    const postId = POST_URL.exec(page.url())?.[1] ?? ''
    const row = await getPostRow(postId)
    expect(row?.topic).toBe(topic)

    await expect(page.getByText('Generating post')).toBeVisible()
    await expect(page.getByTestId('post-content')).toHaveText(
      `Fake post about ${topic} (attempt 1)`,
      { timeout: DRAFT_TIMEOUT_MS },
    )
    await expect(page.getByText('Draft ready')).toBeVisible()
    await expect(page.getByText('Generating post')).toHaveCount(0)

    expect(
      await page.evaluate(() => (window as { __noReload?: boolean }).__noReload),
    ).toBe(true)
    expect(await getPostRow(postId)).toEqual({
      topic,
      status: 'draft',
      generationAttempts: 1,
    })
  })

  // E2E-1 (AC1): the boundary topic of exactly 1000 characters is accepted.
  test('E2E-1 / AC1: accepts a topic of exactly 1000 characters', async ({ page }) => {
    const topic = 'a'.repeat(1000)
    await openNewPost(page)
    await submitTopic(page, topic)

    await expect(page).toHaveURL(POST_URL)
    await expect(page.getByTestId('post-content')).toHaveText(
      `Fake post about ${topic} (attempt 1)`,
      { timeout: DRAFT_TIMEOUT_MS },
    )
  })

  // E2E-2 (AC3): an empty topic is refused on the form and no row is created.
  test('E2E-2 / AC3: shows "Topic must be at least 3 characters" for an empty topic and stays on the form', async ({
    page,
  }) => {
    await openNewPost(page)
    await submitTopic(page, '')

    await expect(page.getByTestId('topic-error')).toHaveText(
      'Topic must be at least 3 characters',
    )
    await expect(page).toHaveURL(/\/posts\/new$/)
    expect(await countPostsByTopic('')).toBe(0)
  })

  // E2E-2 (AC3): whitespace counts as empty after trimming.
  test('E2E-2 / AC3: treats a whitespace-only topic as empty', async ({ page }) => {
    await openNewPost(page)
    await submitTopic(page, '   \n  ')

    await expect(page.getByTestId('topic-error')).toHaveText(
      'Topic must be at least 3 characters',
    )
    await expect(page).toHaveURL(/\/posts\/new$/)
  })

  // E2E-2 (AC3): a topic of two characters is too short; three is the minimum.
  test('E2E-2 / AC3: rejects a 2-character topic and no row is created', async ({
    page,
  }) => {
    await openNewPost(page)
    await submitTopic(page, 'ab')

    await expect(page.getByTestId('topic-error')).toHaveText(
      'Topic must be at least 3 characters',
    )
    await expect(page).toHaveURL(/\/posts\/new$/)
    expect(await countPostsByTopic('ab')).toBe(0)
  })

  // E2E-3 (AC3): a topic over 1000 characters is refused and no row is created.
  test('E2E-3 / AC3: shows "Topic must be 1000 characters or fewer" for a 1001-character topic', async ({
    page,
  }) => {
    const topic = 'b'.repeat(1001)
    await openNewPost(page)
    await submitTopic(page, topic)

    await expect(page.getByTestId('topic-error')).toHaveText(
      'Topic must be 1000 characters or fewer',
    )
    await expect(page).toHaveURL(/\/posts\/new$/)
    expect(await countPostsByTopic(topic)).toBe(0)
  })

  // E2E-4 (AC5): a runner error stores generation_failed and shows its message.
  test('E2E-4 / AC5: shows the usage limit message when the runner reports usage_limit', async ({
    page,
  }) => {
    // The fake runner fails for a topic that starts with "fake-fail:<code>".
    await openNewPost(page)
    await submitTopic(page, 'fake-fail:usage_limit usage limit check')

    await expect(page).toHaveURL(POST_URL)
    await expect(page.getByTestId('post-state')).toHaveText(MESSAGES.usage_limit, {
      timeout: DRAFT_TIMEOUT_MS,
    })
    await expect(page.getByRole('button', { name: RETRY })).toBeVisible()
    const postId = POST_URL.exec(page.url())?.[1] ?? ''
    expect(await getPostRow(postId)).toEqual({
      topic: 'fake-fail:usage_limit usage limit check',
      status: 'generation_failed',
      generationAttempts: 1,
    })
  })

  // E2E-5 (AC5, task 005 E2E-1): the log-in instruction after a not_authenticated run.
  test('E2E-5 / AC5: shows the log-in instruction when the runner reports not_authenticated', async ({
    page,
  }) => {
    await openNewPost(page)
    await submitTopic(page, 'fake-fail:not_authenticated login check')

    await expect(page).toHaveURL(POST_URL)
    await expect(page.getByTestId('post-state')).toHaveText(MESSAGES.not_authenticated, {
      timeout: DRAFT_TIMEOUT_MS,
    })
    await expect(page.getByRole('button', { name: RETRY })).toBeVisible()
  })

  // AC1 (task 005): the other runner codes each show their exact message and Retry.
  for (const code of ['cli_not_found', 'timeout', 'invalid_output', 'unknown'] as const) {
    test(`AC1: shows the exact message and Retry for ${code}`, async ({ page }) => {
      await openNewPost(page)
      await submitTopic(page, `fake-fail:${code} message check`)

      await expect(page).toHaveURL(POST_URL)
      await expect(page.getByTestId('post-state')).toHaveText(MESSAGES[code], {
        timeout: DRAFT_TIMEOUT_MS,
      })
      await expect(page.getByRole('button', { name: RETRY })).toBeVisible()
      const postId = POST_URL.exec(page.url())?.[1] ?? ''
      expect(await getPostFailure(postId)).toEqual({
        status: 'generation_failed',
        errorCode: code,
        errorMessage: MESSAGES[code],
      })
    })
  }

  // E2E-6 (AC2, task 005 E2E-2): Retry moves a failed post through to a draft.
  test('E2E-6 / AC2: Retry on a failed post shows "Generating post" and then the draft', async ({
    page,
  }) => {
    const topic = 'Retry after a failed run'
    const id = await seedFailedPost(topic)
    await openPost(page, id)

    await expect(page.getByTestId('post-state')).toHaveText(MESSAGES.unknown)
    await page.evaluate(() => Object.assign(window, { __noReload: true }))

    await page.getByRole('button', { name: RETRY }).click()
    await expect(page.getByText('Generating post')).toBeVisible()
    await expect(page.getByTestId('post-content')).toHaveText(
      `Fake post about ${topic} (attempt 2)`,
      { timeout: DRAFT_TIMEOUT_MS },
    )
    await expect(page.getByText('Draft ready')).toBeVisible()
    await expect(page.getByText(MESSAGES.unknown)).toHaveCount(0)
    await expect(page.getByRole('button', { name: RETRY })).toHaveCount(0)

    expect(
      await page.evaluate(() => (window as { __noReload?: boolean }).__noReload),
    ).toBe(true)
    expect(await getPostRow(id)).toEqual({
      topic,
      status: 'draft',
      generationAttempts: 2,
    })
    // The error columns are cleared when the retry starts.
    expect(await getPostFailure(id)).toEqual({
      status: 'draft',
      errorCode: null,
      errorMessage: null,
    })
  })

  // E2E-7 (AC5, task 005 E2E-3): a generating post left behind by a restart is shown as interrupted.
  test('E2E-7 / AC5: shows "Generation was interrupted" and Retry for a post generating 11 minutes ago', async ({
    page,
  }) => {
    const id = await seedPost({
      status: 'generating',
      topic: 'Orphaned by a restart',
      generationAttempts: 1,
      updatedAt: new Date(Date.now() - STALE_MS),
    })
    await openPost(page, id)

    await expect(page.getByTestId('post-state')).toHaveText(
      MESSAGES.generation_interrupted,
    )
    await expect(page.getByRole('button', { name: RETRY })).toBeVisible()
    expect(await getPostFailure(id)).toEqual({
      status: 'generation_failed',
      errorCode: 'generation_interrupted',
      errorMessage: MESSAGES.generation_interrupted,
    })
  })

  // E2E-7 (AC5 negative): a generating post updated 5 minutes ago is not marked.
  test('E2E-7 / AC5: keeps a post generating 5 minutes ago as "Generating post"', async ({
    page,
  }) => {
    const id = await seedPost({
      status: 'generating',
      topic: 'Still within the window',
      generationAttempts: 1,
      updatedAt: new Date(Date.now() - FRESH_MS),
    })
    await openPost(page, id)

    // The page shows "Generating post" only after the server reports `generating`,
    // so the status is already decided by the time this assertion passes.
    await expect(page.getByText('Generating post')).toBeVisible()
    await expect(page.getByRole('button', { name: RETRY })).toHaveCount(0)
    expect((await getPostFailure(id))?.status).toBe('generating')
  })

  // E2E-7 (AC2 after AC5): Retry works on an interrupted post and produces a draft.
  test('E2E-7 / AC2: Retry on an interrupted post produces a draft', async ({ page }) => {
    const topic = 'Interrupted then retried'
    const id = await seedPost({
      status: 'generating',
      topic,
      generationAttempts: 1,
      updatedAt: new Date(Date.now() - STALE_MS),
    })
    await openPost(page, id)
    await expect(page.getByTestId('post-state')).toHaveText(
      MESSAGES.generation_interrupted,
    )

    await page.getByRole('button', { name: RETRY }).click()
    await expect(page.getByTestId('post-content')).toHaveText(
      `Fake post about ${topic} (attempt 2)`,
      { timeout: DRAFT_TIMEOUT_MS },
    )
    expect(await getPostRow(id)).toEqual({
      topic,
      status: 'draft',
      generationAttempts: 2,
    })
  })

  // 005 E2E-4 (AC6): a double click disables Retry while the request is in flight,
  // and the draft appears once. The first request is held at the network layer so
  // the in-flight state can be observed deterministically.
  test('005 E2E-4 / AC6: disables Retry after a double click and produces the draft once', async ({
    page,
  }) => {
    const topic = 'Double click retry check'
    const id = await seedFailedPost(topic)
    await loginAsAdmin(page)

    let retryRequests = 0
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    // Server functions are POST requests under /_serverFn. The page makes no other POST.
    await page.route('**/_serverFn/**', async (route) => {
      if (route.request().method() !== 'POST') return route.continue()
      retryRequests += 1
      await gate
      return route.continue()
    })
    const retryStatuses: number[] = []
    page.on('response', (response) => {
      if (
        response.request().method() === 'POST' &&
        response.url().includes('/_serverFn/')
      ) {
        retryStatuses.push(response.status())
      }
    })

    await page.goto(`/posts/${id}`)
    const retry = page.getByRole('button', { name: RETRY })
    await expect(retry).toBeEnabled()
    await retry.dblclick()

    await expect.poll(() => retryRequests).toBeGreaterThanOrEqual(1)
    await expect(retry).toBeDisabled()

    release()
    await expect(page.getByTestId('post-content')).toHaveText(
      `Fake post about ${topic} (attempt 2)`,
      { timeout: DRAFT_TIMEOUT_MS },
    )
    // No "Could not retry" or conflict message appears after the draft.
    await expect(page.getByRole('alert')).toHaveCount(0)
    // One run only: the attempt advanced once, and a second click that got through
    // is refused by the server (409, AC3) rather than starting another run.
    expect(await getPostRow(id)).toEqual({
      topic,
      status: 'draft',
      generationAttempts: 2,
    })
    await expect.poll(() => retryStatuses.length).toBe(retryRequests)
    expect(retryStatuses.filter((status) => status < 300)).toHaveLength(1)
    expect(retryStatuses.every((status) => status < 300 || status === 409)).toBe(true)
  })

  // E2E-8 (AC12): an id that doesn't exist or isn't a valid uuid shows "Post not found".
  for (const [label, path] of [
    ['an unknown id', `/posts/${randomUUID()}`],
    ['a malformed id', '/posts/not-a-uuid'],
  ] as const) {
    test(`E2E-8 / AC12: shows "Post not found" with a link to /posts for ${label}`, async ({
      page,
    }) => {
      await loginAsAdmin(page)
      await page.goto(path)

      await expect(page.getByRole('heading', { name: 'Post not found' })).toBeVisible()
      const link = page.getByRole('link', { name: 'Back to posts' })
      await expect(link).toHaveAttribute('href', '/posts')
      await link.click()
      await expect(page).toHaveURL(/\/posts$/)
    })
  }

  // AC12 (permission): an anonymous visitor never sees a post page.
  test('AC12: sends an anonymous visitor on /posts/<id> to /login', async ({ page }) => {
    const postId = randomUUID()
    await page.goto(`/posts/${postId}`)

    await expect(page).toHaveURL(/\/login\?redirect=/)
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Post not found' })).toHaveCount(0)
  })
})
