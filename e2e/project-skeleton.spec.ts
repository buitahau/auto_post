import { expect, test } from '@playwright/test'

test.describe('project skeleton smoke', () => {
  // E2E-1 (AC1, AC4): the app starts and `/` loads with no console errors.
  // Accepts the placeholder page, or the login or posts pages once admin-access/003 lands.
  test('E2E-1 / AC1, AC4: loads / with no console errors', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`))
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(`console: ${message.text()}`)
    })

    const response = await page.goto('/')
    expect(response?.ok()).toBe(true)

    const path = new URL(page.url()).pathname
    expect(['/', '/login', '/posts']).toContain(path)
    await expect(page.getByRole('main')).toBeVisible()
    if (path === '/') {
      await expect(page.getByRole('heading', { name: 'auto-post' })).toBeVisible()
    }

    expect(errors).toEqual([])
  })
})
