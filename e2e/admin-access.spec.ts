import { expect, test, type Browser, type Page } from '@playwright/test'
import { ADMIN_PASSWORD, ADMIN_USERNAME, loginAsAdmin } from './fixtures/auth'

const SESSION_COOKIE = 'session'
const INVALID_MESSAGE = 'Invalid username or password'
const TOO_MANY_MESSAGE = 'Too many attempts. Try again in 15 minutes.'

/** Fills the login form and waits for the login request to finish. */
async function submitLogin(page: Page, password: string) {
  await page.getByLabel('Username').fill(ADMIN_USERNAME)
  await page.getByLabel('Password').fill(password)
  await Promise.all([
    page.waitForResponse((response) => response.request().method() === 'POST'),
    page.getByRole('button', { name: 'Sign in' }).click(),
  ])
}

/** A new browser context. Its requests carry `headers`, e.g. the test client IP. */
function newContext(browser: Browser, headers?: Record<string, string>) {
  return browser.newContext({
    baseURL: test.info().project.use.baseURL,
    extraHTTPHeaders: headers,
  })
}

test.describe('admin login and logout', () => {
  // E2E-1 (AC1): correct credentials land on /posts and set the session cookie.
  test('E2E-1 / AC1: signs in with the correct credentials and sees the posts page', async ({
    page,
    context,
  }) => {
    await page.goto('/login')
    await page.getByLabel('Username').fill(ADMIN_USERNAME)
    await page.getByLabel('Password').fill(ADMIN_PASSWORD)
    await page.getByRole('button', { name: 'Sign in' }).click()

    await expect(page).toHaveURL(/\/posts$/)
    await expect(page.getByRole('heading', { name: 'Posts' })).toBeVisible()

    const session = (await context.cookies()).find((c) => c.name === SESSION_COOKIE)
    expect(session).toBeDefined()
    expect(session?.httpOnly).toBe(true)
    expect(session?.sameSite).toBe('Lax')
    // Dev runs without NODE_ENV=production, so the cookie is not Secure here.
    expect(session?.secure).toBe(false)
  })

  // E2E-2 (AC2): a wrong password shows the error, stays on /login, sets no cookie.
  test('E2E-2 / AC2: shows an error for a wrong password and stays on the login page', async ({
    page,
    context,
  }) => {
    await page.goto('/login')
    await page.getByLabel('Username').fill(ADMIN_USERNAME)
    await page.getByLabel('Password').fill(`${ADMIN_PASSWORD}-wrong`)
    await page.getByRole('button', { name: 'Sign in' }).click()

    await expect(page.getByTestId('login-error')).toHaveText(
      'Invalid username or password',
    )
    await expect(page).toHaveURL(/\/login$/)
    const session = (await context.cookies()).find((c) => c.name === SESSION_COOKIE)
    expect(session).toBeUndefined()
  })

  // E2E-3 (AC3): an empty password shows the required-fields message.
  test('E2E-3 / AC3: shows "Username and password are required" for an empty password', async ({
    page,
  }) => {
    await page.goto('/login')
    await page.getByLabel('Username').fill(ADMIN_USERNAME)
    await page.getByRole('button', { name: 'Sign in' }).click()

    await expect(page.getByTestId('login-error')).toHaveText(
      'Username and password are required',
    )
    await expect(page).toHaveURL(/\/login$/)
  })

  // E2E-4 (AC4): Sign out clears the cookie and lands on /login.
  test('E2E-4 / AC4: signs out from the header and lands on the login page', async ({
    page,
    context,
  }) => {
    await loginAsAdmin(page)
    await page.getByRole('button', { name: 'Sign out' }).click()

    await expect(page).toHaveURL(/\/login$/)
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible()
    const session = (await context.cookies()).find((c) => c.name === SESSION_COOKIE)
    expect(session).toBeUndefined()
  })
})

test.describe('route protection and login rate limit (admin-access/003)', () => {
  // E2E-1 (AC1, AC7): an anonymous visit to a protected page redirects to /login
  // with the path, and after signing in the admin lands on that path.
  test('E2E-1 / AC1, AC7: sends an anonymous visitor to /login and back to /posts/new after sign-in', async ({
    page,
  }) => {
    await page.goto('/posts/new')

    const loginUrl = new URL(page.url())
    expect(loginUrl.pathname).toBe('/login')
    expect(loginUrl.searchParams.get('redirect')).toBe('/posts/new')

    await submitLogin(page, ADMIN_PASSWORD)

    await expect(page.getByRole('heading', { name: 'New post' })).toBeVisible()
    expect(new URL(page.url()).pathname).toBe('/posts/new')
  })

  // E2E-2 (AC2): a redirect that is not a same-site path is ignored, and the admin lands on /posts.
  for (const redirect of [
    'https://example.com',
    '//example.com',
    'javascript:alert(1)',
    'posts/new',
  ]) {
    test(`E2E-2 / AC2: ignores redirect "${redirect}" and lands on /posts after sign-in`, async ({
      page,
    }) => {
      await page.goto(`/login?redirect=${encodeURIComponent(redirect)}`)
      await submitLogin(page, ADMIN_PASSWORD)

      await expect(page.getByRole('heading', { name: 'Posts' })).toBeVisible()
      const landed = new URL(page.url())
      expect(landed.hostname).toBe('localhost')
      expect(landed.pathname).toBe('/posts')
    })
  }

  // E2E-3 (AC4): after sign-out, the back button must not show the protected page.
  test('E2E-3 / AC4: after sign-out, the back button shows the login page, not the posts page', async ({
    page,
  }) => {
    await loginAsAdmin(page)
    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(page).toHaveURL(/\/login$/)

    await page.goBack()

    // The back navigation first commits /posts, then the layout redirects it.
    await expect.poll(() => new URL(page.url()).pathname).toBe('/login')
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Posts' })).toHaveCount(0)
  })

  // E2E-3 (AC4): protected responses send Cache-Control: no-store.
  test('E2E-3 / AC4: protected responses send Cache-Control no-store', async ({
    page,
  }) => {
    await loginAsAdmin(page)
    const signedIn = await page.request.get('/posts', { maxRedirects: 0 })
    expect(signedIn.headers()['cache-control']).toBe('no-store')

    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(page).toHaveURL(/\/login$/)
    const anonymous = await page.request.get('/posts/new', { maxRedirects: 0 })
    expect(anonymous.headers()['cache-control']).toBe('no-store')
  })

  // E2E-4 (AC5): five failures from one client IP block the sixth attempt, even with
  // correct credentials. The test uses its own IP, so no other spec is locked out.
  test('E2E-4 / AC5: blocks the 6th attempt after 5 failures from one IP, and the default client still signs in', async ({
    browser,
  }) => {
    const octet = () => Math.floor(Math.random() * 254) + 1
    const testIp = `10.99.${octet()}.${octet()}`
    const blockedContext = await newContext(browser, { 'X-Test-Client-Ip': testIp })
    const defaultContext = await newContext(browser)

    try {
      const blocked = await blockedContext.newPage()
      await blocked.goto('/login')
      for (let attempt = 1; attempt <= 5; attempt++) {
        await submitLogin(blocked, `${ADMIN_PASSWORD}-wrong-${attempt}`)
        await expect(blocked.getByTestId('login-error')).toHaveText(INVALID_MESSAGE)
      }

      await submitLogin(blocked, ADMIN_PASSWORD)
      await expect(blocked.getByTestId('login-error')).toHaveText(TOO_MANY_MESSAGE)
      expect(new URL(blocked.url()).pathname).toBe('/login')
      const session = (await blockedContext.cookies()).find(
        (c) => c.name === SESSION_COOKIE,
      )
      expect(session).toBeUndefined()

      // The default client (no test header) has its own counter and still signs in.
      const defaultPage = await defaultContext.newPage()
      await loginAsAdmin(defaultPage)
      await expect(defaultPage.getByRole('heading', { name: 'Posts' })).toBeVisible()
    } finally {
      await blockedContext.close()
      await defaultContext.close()
    }
  })

  // E2E-5 (AC6): / sends an anonymous visitor to /login and a signed-in admin to /posts.
  test('E2E-5 / AC6: opening / shows the login page when anonymous and the post list when signed in', async ({
    page,
  }) => {
    await page.goto('/')
    await expect(page).toHaveURL(/\/login$/)
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible()

    await submitLogin(page, ADMIN_PASSWORD)
    await expect(page.getByRole('heading', { name: 'Posts' })).toBeVisible()

    await page.goto('/')
    await expect(page).toHaveURL(/\/posts$/)
    await expect(page.getByRole('heading', { name: 'Posts' })).toBeVisible()
  })
})
