import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const startEntries = fileURLToPath(
  new URL('./src/test/start-entries.ts', import.meta.url),
)

// Separate from vite.config.ts so unit tests don't load the Start/Nitro plugins.
export default defineConfig({
  // Lets the guard integration test run the real Start request handler.
  resolve: {
    alias: Object.fromEntries(
      [
        '#tanstack-start-entry',
        '#tanstack-router-entry',
        '#tanstack-start-plugin-adapters',
        '#tanstack-start-server-fn-resolver',
      ].map((id) => [id, startEntries]),
    ),
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    server: { deps: { inline: [/@tanstack\/(react-)?start/] } },
  },
})
