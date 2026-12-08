// Runs the Claude Code CLI headless on the OS user's subscription login (ADR-0001).
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  errorDetail,
  failure,
  mapCliOutput,
  parseCliResult,
  type CliResult,
} from './errors'
import { buildPrompt, PROMPT_VERSION } from './prompt'
import type { GenerateResult, Runner } from './types'

export type CliRunnerConfig = { bin: string; model?: string; timeoutMs: number }

// How long a CLI may stay alive after printing its result, so a hung one doesn't
// hold the generation queue until the timeout.
const RESULT_GRACE_MS = 3000
// Per stream. Far above the longest usable post, even fully JSON-escaped.
const MAX_STREAM_CHARS = 1_000_000

// Anything else (app secrets, API credentials) never reaches the child.
// HOME is where the subscription login lives.
const ENV_ALLOWLIST = new Set(['HOME', 'PATH', 'LANG', 'TMPDIR', 'CLAUDE_CONFIG_DIR'])

const API_CREDENTIALS = [
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_AUTH_TOKEN',
  'ANTHROPIC_BASE_URL',
]

function childEnv(): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) => ENV_ALLOWLIST.has(name) || name.startsWith('LC_'),
    ),
  ) as NodeJS.ProcessEnv
}

/** Startup step: names no values, only that API credentials are being ignored. */
export function warnAboutApiCredentials(): void {
  if (API_CREDENTIALS.some((name) => process.env[name])) {
    console.warn(
      'Anthropic API credentials are set in the environment; they are NOT passed to the Claude CLI, which uses the subscription login.',
    )
  }
}

// Final args, checked against `claude --help` of CLI 2.1.332:
//   -p --output-format json --tools "" --strict-mcp-config --setting-sources ""
//   --system-prompt <text> --no-session-persistence [--model <CLAUDE_MODEL>]
// No --mcp-config, so no MCP servers. An empty --setting-sources skips user,
// project and local settings (so their hooks and plugins) and keeps the login.
// Never add --bare: it can't read the subscription login.
function cliArgs(systemPrompt: string, model?: string): string[] {
  return [
    '-p',
    '--output-format',
    'json',
    '--tools',
    '',
    '--strict-mcp-config',
    '--setting-sources',
    '',
    '--system-prompt',
    systemPrompt,
    '--no-session-persistence',
    ...(model ? ['--model', model] : []),
  ]
}

type Exit =
  | { kind: 'spawn_error'; error: NodeJS.ErrnoException }
  | {
      kind: 'ended'
      /** Killed by us: at the timeout, or the grace period after the result. */
      killed: boolean
      overflowed: boolean
      exitCode: number | null
      stdout: string
      stderr: string
    }

function runProcess(
  { bin, model, timeoutMs }: CliRunnerConfig,
  prompt: { system: string; user: string },
  cwd: string,
): Promise<Exit> {
  return new Promise((resolve) => {
    const child = spawn(bin, cliArgs(prompt.system, model), {
      cwd,
      env: childEnv(),
      shell: false,
    })
    let stdout = ''
    let stderr = ''
    let overflowed = false
    let graceTimer: NodeJS.Timeout | undefined

    const settle = (exit: Exit) => {
      clearTimeout(timer)
      clearTimeout(graceTimer)
      resolve(exit)
    }
    const end = (exitCode: number | null, killed: boolean) =>
      settle({ kind: 'ended', killed, overflowed, exitCode, stdout, stderr })
    // Resolves without waiting for 'close', which may never come.
    const kill = () => {
      child.kill('SIGKILL')
      end(null, true)
    }
    const timer = setTimeout(kill, timeoutMs)
    const checkSize = (output: string) => {
      if (output.length <= MAX_STREAM_CHARS) return
      overflowed = true
      kill()
    }

    child.stdout.setEncoding('utf8').on('data', (chunk) => {
      if (overflowed) return
      stdout += chunk
      checkSize(stdout)
      if (!overflowed && !graceTimer && parseCliResult(stdout)) {
        graceTimer = setTimeout(kill, RESULT_GRACE_MS)
      }
    })
    child.stderr.setEncoding('utf8').on('data', (chunk) => {
      if (overflowed) return
      stderr += chunk
      checkSize(stderr)
    })
    child.on('error', (error) => settle({ kind: 'spawn_error', error }))
    child.on('close', (exitCode) => end(exitCode, false))
    // EPIPE when the CLI exits before reading; the exit itself reports the error.
    child.stdin.on('error', () => {})
    child.stdin.end(prompt.user)
  })
}

/** The model that wrote most of the answer. */
function modelName(parsed: CliResult | undefined, configured?: string): string {
  const usage = (parsed?.modelUsage ?? {}) as Record<string, { outputTokens?: number }>
  const [main] = Object.entries(usage).sort(
    ([, a], [, b]) => (b.outputTokens ?? 0) - (a.outputTokens ?? 0),
  )
  return main?.[0] ?? configured ?? 'default'
}

export function createCliRunner(config: CliRunnerConfig): Runner {
  // `attempt` is only meaningful to the fake runner.
  return async (topic) => {
    const requestId = randomUUID()
    const startedAt = Date.now()
    let exitCode: number | null = null

    const finish = (result: GenerateResult, detail?: string): GenerateResult => {
      const code = result.ok ? 'ok' : result.code
      console.info(
        `[claude] request=${requestId} durationMs=${Date.now() - startedAt} exit=${exitCode} code=${code}`,
      )
      if (detail) {
        console.error(`[claude] request=${requestId} detail: ${detail.slice(0, 500)}`)
      }
      return result
    }

    let cwd: string | undefined
    try {
      cwd = await mkdtemp(join(tmpdir(), 'auto-post-claude-'))
      const exit = await runProcess(config, buildPrompt(topic), cwd)

      if (exit.kind === 'spawn_error') {
        const code = exit.error.code === 'ENOENT' ? 'cli_not_found' : 'unknown'
        return finish(failure(code), exit.error.message)
      }

      exitCode = exit.exitCode
      if (exit.overflowed) {
        return finish(failure('invalid_output'), 'output exceeded the size limit')
      }
      const parsed = parseCliResult(exit.stdout)
      // A CLI that hangs after printing its result still produced an answer.
      if (exit.killed && !parsed) return finish(failure('timeout'))

      const mapped = mapCliOutput({
        ...exit,
        parsed,
        exitCode: exit.killed ? 0 : exit.exitCode,
      })
      if (!mapped.ok) {
        // "Details in server logs", for failures the code doesn't explain.
        let detail: string | undefined
        if (mapped.code === 'unknown') detail = errorDetail(parsed, exit.stderr)
        if (mapped.code === 'invalid_output') {
          // stdout may hold generated content, so only its size is logged.
          detail = `stdoutChars=${exit.stdout.length} stderr=${exit.stderr.slice(0, 200)}`
        }
        return finish(mapped, detail)
      }

      return finish({
        ok: true,
        text: mapped.text,
        durationMs: Date.now() - startedAt,
        model: modelName(parsed, config.model),
        promptVersion: PROMPT_VERSION,
      })
    } catch (error) {
      return finish(failure('unknown'), String(error))
    } finally {
      if (cwd) {
        await rm(cwd, { recursive: true, force: true }).catch((error: unknown) =>
          console.error(`[claude] request=${requestId} cleanup failed: ${String(error)}`),
        )
      }
    }
  }
}
