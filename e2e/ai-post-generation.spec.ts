import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { loginAsAdmin } from './fixtures/auth'
import { countPostsByTopic, getPostRow, resetDb } from './fixtures/db'

const POST_URL =
  /\/posts\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/
const GENERATE = 'Generate post'
const TOPIC_LABEL = 'Topic or idea'
const DRAFT_TIMEOUT_MS = 5000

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

  // E2E-4 (AC4): a runner error stores generation_failed and shows its message.
  test('E2E-4 / AC4: shows the usage limit message when the runner reports usage_limit', async ({
    page,
  }) => {
    // The fake runner fails for a topic that starts with "fake-fail:<code>".
    await openNewPost(page)
    await submitTopic(page, 'fake-fail:usage_limit usage limit check')

    await expect(page).toHaveURL(POST_URL)
    await expect(page.getByTestId('post-state')).toHaveText(
      'Claude usage limit reached. Try again later.',
      { timeout: DRAFT_TIMEOUT_MS },
    )
    const postId = POST_URL.exec(page.url())?.[1] ?? ''
    expect(await getPostRow(postId)).toEqual({
      topic: 'fake-fail:usage_limit usage limit check',
      status: 'generation_failed',
      generationAttempts: 1,
    })
  })

  // E2E-5 is not a runner-error scenario; the not-logged-in message is an extra AC4 case.
  test('AC4: shows the log-in instruction when the runner reports not_authenticated', async ({
    page,
  }) => {
    await openNewPost(page)
    await submitTopic(page, 'fake-fail:not_authenticated login check')

    await expect(page).toHaveURL(POST_URL)
    await expect(page.getByTestId('post-state')).toHaveText(
      "Claude CLI is not logged in on the server. Log in as the app's OS user and retry.",
      { timeout: DRAFT_TIMEOUT_MS },
    )
  })

  // E2E-5 (AC5): an unknown id and a malformed id both show "Post not found".
  for (const [label, path] of [
    ['an unknown id', `/posts/${randomUUID()}`],
    ['a malformed id', '/posts/not-a-uuid'],
  ] as const) {
    test(`E2E-5 / AC5: shows "Post not found" with a link to /posts for ${label}`, async ({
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

  // AC5 (permission): an anonymous visitor never sees a post page.
  test('AC5: sends an anonymous visitor on /posts/<id> to /login', async ({ page }) => {
    const postId = randomUUID()
    await page.goto(`/posts/${postId}`)

    await expect(page).toHaveURL(/\/login\?redirect=/)
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Post not found' })).toHaveCount(0)
  })
})
