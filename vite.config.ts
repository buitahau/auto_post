import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { nitro } from 'nitro/vite'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ command, mode }) => {
  // Dev server only: expose .env to server code. Variables already set in the
  // process (for example by Playwright from .env.test) win. The production
  // build reads its env from the host.
  if (command === 'serve') {
    for (const [key, value] of Object.entries(loadEnv(mode, process.cwd(), ''))) {
      process.env[key] ??= value
    }
  }

  return {
    server: { port: 3000, strictPort: true },
    plugins: [
      tanstackStart(),
      nitro({ plugins: ['./src/server/plugins/startup.ts'] }),
      viteReact(),
    ],
  }
})
