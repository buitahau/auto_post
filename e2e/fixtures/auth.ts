import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { expect, type Page } from '@playwright/test'

// Throwaway admin values from .env.test (see README "E2E tests").
// The username comes from the same file the dev server reads, so they match.
const testEnv = parseEnv(readFileSync('.env.test', 'utf8'))

export const ADMIN_USERNAME = testEnv.ADMIN_USERNAME ?? ''
export const ADMIN_PASSWORD = testEnv.E2E_ADMIN_PASSWORD ?? ''

if (!ADMIN_USERNAME || !ADMIN_PASSWORD) {
  throw new Error('ADMIN_USERNAME and E2E_ADMIN_PASSWORD must be set in .env.test')
}

/** Signs in through the /login form and waits for the posts page. */
export async function loginAsAdmin(page: Page): Promise<void> {
  await page.goto('/login')
  await page.getByLabel('Username').fill(ADMIN_USERNAME)
  await page.getByLabel('Password').fill(ADMIN_PASSWORD)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/posts$/)
}
