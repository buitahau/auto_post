import { expect, test } from '@playwright/test'
import { ADMIN_PASSWORD, ADMIN_USERNAME, loginAsAdmin } from './fixtures/auth'

const SESSION_COOKIE = 'session'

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
