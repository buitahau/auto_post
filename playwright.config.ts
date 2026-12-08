import { existsSync, readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { defineConfig, devices } from '@playwright/test'

const baseURL = 'http://localhost:3000'
const readEnv = (file: string) =>
  parseEnv(readFileSync(file, 'utf8')) as Record<string, string>
const testEnv = readEnv('.env.test')

// The dev server also loads .env. Variables that are already set win, so blank
// every .env key first: E2E must never inherit a value that .env.test omits.
const blankedDevEnv = Object.fromEntries(
  Object.keys(existsSync('.env') ? readEnv('.env') : {}).map((key) => [key, '']),
)

export default defineConfig({
  testDir: './e2e',
  // Every spec shares one server and one database.
  workers: 1,
  fullyParallel: false,
  reporter: 'list',
  use: { baseURL, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run dev',
    url: baseURL,
    env: { ...blankedDevEnv, ...testEnv },
    // A reused server could be running against .env instead of .env.test.
    reuseExistingServer: false,
    stdout: 'pipe',
  },
})
