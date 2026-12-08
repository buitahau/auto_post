import { spawn } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { text } from 'node:stream/consumers'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { warnAboutApiCredentials } from './claude-runner'
import { generatePost } from './index'
import { buildPrompt, PROMPT_VERSION } from './prompt'

vi.mock('node:child_process', () => ({ spawn: vi.fn() }))

const fixture = (name: string) =>
  JSON.stringify(
    JSON.parse(
      readFileSync(new URL(`./__fixtures__/${name}.json`, import.meta.url), 'utf8'),
    ),
  )

const result = (text: unknown, extra: object = {}) =>
  JSON.stringify({ type: 'result', is_error: false, result: text, ...extra })

type Script = {
  stdout?: string
  stderr?: string
  exitCode?: number
  hang?: boolean
  error?: string
}

let child: ReturnType<typeof fakeChild>
let cwdExistedAtSpawn: boolean

function fakeChild() {
  return Object.assign(new EventEmitter(), {
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    kill: vi.fn(),
  })
}

function script({ stdout = '', stderr = '', exitCode = 0, hang, error }: Script) {
  vi.mocked(spawn).mockImplementation(((
    _bin: string,
    _args: string[],
    options: never,
  ) => {
    child = fakeChild()
    cwdExistedAtSpawn = existsSync((options as { cwd: string }).cwd)
    const current = child
    setImmediate(() => {
      if (error) {
        current.emit('error', Object.assign(new Error(error), { code: error }))
        return
      }
      current.stderr.write(stderr)
      current.stdout.write(stdout)
      if (!hang) setImmediate(() => current.emit('close', exitCode))
    })
    return current
  }) as never)
}

const run = (topic = 'bread') => generatePost(topic, { attempt: 1 })
const spawnCall = () => {
  const [bin, args, options] = vi.mocked(spawn).mock.calls[0] as unknown as [
    string,
    string[],
    { cwd: string; shell: boolean; env: Record<string, string> },
  ]
  return { bin, args, options }
}

beforeEach(() => {
  vi.stubEnv('DATABASE_URL', 'postgresql://u:p@host.example/db')
  vi.stubEnv('ADMIN_USERNAME', 'owner')
  vi.stubEnv('ADMIN_PASSWORD_HASH', `scrypt:${'a'.repeat(22)}:${'b'.repeat(86)}`)
  vi.stubEnv('SESSION_SECRET', 's'.repeat(32))
  vi.stubEnv('ENABLE_TEST_HOOKS', 'false')
  vi.stubEnv('NODE_ENV', 'test')
  vi.stubEnv('CLAUDE_RUNNER', 'cli')
  vi.stubEnv('CLAUDE_BIN', '')
  vi.stubEnv('CLAUDE_MODEL', '')
  vi.stubEnv('CLAUDE_TIMEOUT_MS', '')
  vi.spyOn(console, 'info').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  vi.mocked(spawn).mockReset()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

describe('CLI invocation (AC1)', () => {
  it('spawns claude headless with no tools, MCP or settings, in a temp dir', async () => {
    script({ stdout: result('Post') })
    await run()

    const { bin, args, options } = spawnCall()
    expect(bin).toBe('claude')
    expect(args).toEqual([
      '-p',
      '--output-format',
      'json',
      '--tools',
      '',
      '--strict-mcp-config',
      '--setting-sources',
      '',
      '--system-prompt',
      buildPrompt('bread').system,
      '--no-session-persistence',
    ])
    expect(args).not.toContain('--bare')
    expect(options.shell).toBe(false)
    expect(options.cwd.startsWith(tmpdir())).toBe(true)
    expect(cwdExistedAtSpawn).toBe(true)
    await expect(text(child.stdin)).resolves.toBe(buildPrompt('bread').user)
  })

  it('uses CLAUDE_BIN and CLAUDE_MODEL when set', async () => {
    vi.stubEnv('CLAUDE_BIN', '/opt/claude')
    vi.stubEnv('CLAUDE_MODEL', 'sonnet')
    script({ stdout: result('Post') })
    await expect(run()).resolves.toMatchObject({ model: 'sonnet' })
    expect(spawnCall().bin).toBe('/opt/claude')
    expect(spawnCall().args.slice(-2)).toEqual(['--model', 'sonnet'])
  })

  it.each([
    ['success', { stdout: result('Post') }],
    ['failure', { exitCode: 1 }],
    ['spawn error', { error: 'ENOENT' }],
  ])('removes the temp dir after %s', async (_name, outcome) => {
    script(outcome)
    await run()
    expect(cwdExistedAtSpawn).toBe(true)
    expect(existsSync(spawnCall().options.cwd)).toBe(false)
  })

  it('removes the temp dir after a timeout', async () => {
    vi.stubEnv('CLAUDE_TIMEOUT_MS', '20')
    script({ hang: true })
    await expect(run()).resolves.toMatchObject({ code: 'timeout' })
    expect(cwdExistedAtSpawn).toBe(true)
    expect(existsSync(spawnCall().options.cwd)).toBe(false)
  })

  it('returns unknown and leaves no temp dir when spawn throws', async () => {
    const dirs = () =>
      readdirSync(tmpdir()).filter((name) => name.startsWith('auto-post-claude-'))
    const before = dirs()
    vi.mocked(spawn).mockImplementation(() => {
      throw new Error('boom')
    })
    await expect(run()).resolves.toMatchObject({ code: 'unknown' })
    expect(dirs()).toEqual(before)
  })
})

describe('child environment (AC2)', () => {
  it('passes only the allowlist', async () => {
    const secrets = [
      'ANTHROPIC_API_KEY',
      'ANTHROPIC_AUTH_TOKEN',
      'ANTHROPIC_BASE_URL',
      'DATABASE_URL',
      'SESSION_SECRET',
      'ADMIN_USERNAME',
      'FB_PAGE_ACCESS_TOKEN',
      'FOO',
    ]
    for (const name of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'FOO']) {
      vi.stubEnv(name, 'x')
    }
    vi.stubEnv('ANTHROPIC_BASE_URL', 'https://example.test')
    vi.stubEnv('FB_PAGE_ACCESS_TOKEN', 'x')
    vi.stubEnv('LC_ALL', 'C.UTF-8')
    vi.stubEnv('CLAUDE_CONFIG_DIR', '/config')
    script({ stdout: result('Post') })
    await run()

    const { env } = spawnCall().options
    for (const name of secrets) expect(env).not.toHaveProperty(name)
    expect(env).toMatchObject({
      HOME: process.env.HOME,
      PATH: process.env.PATH,
      LC_ALL: 'C.UTF-8',
      CLAUDE_CONFIG_DIR: '/config',
    })
    for (const name of Object.keys(env)) {
      expect(name).toMatch(/^(HOME|PATH|LANG|LC_\w+|TMPDIR|CLAUDE_CONFIG_DIR)$/)
    }
  })
})

describe('API credential warning (AC3)', () => {
  const names = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL']
  beforeEach(() => names.forEach((name) => vi.stubEnv(name, '')))

  it.each(names)('warns when %s is set, without the value', (name) => {
    vi.stubEnv(name, 'very-secret-value')
    warnAboutApiCredentials()
    expect(console.warn).toHaveBeenCalledExactlyOnceWith(
      'Anthropic API credentials are set in the environment; they are NOT passed to the Claude CLI, which uses the subscription login.',
    )
  })

  it('stays quiet when none is set', () => {
    warnAboutApiCredentials()
    expect(console.warn).not.toHaveBeenCalled()
  })

  it('is registered as a startup step', async () => {
    await import('../startup-steps')
    const { __autoPostStartupSteps: steps } = globalThis as {
      __autoPostStartupSteps?: Map<string, unknown>
    }
    expect([...(steps?.values() ?? [])]).toContain(warnAboutApiCredentials)
  })
})

describe('timeout (AC4)', () => {
  it.each([
    ['', 180_000],
    ['5000', 5000],
  ])('kills the process with CLAUDE_TIMEOUT_MS=%j', async (value, timeout) => {
    vi.stubEnv('CLAUDE_TIMEOUT_MS', value)
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    script({ hang: true })
    const settled = vi.fn()
    const promise = run().then((outcome) => {
      settled()
      return outcome
    })
    await vi.waitFor(() => expect(spawn).toHaveBeenCalled(), { interval: 0 })

    // waitFor may advance fake timers a little, so stay clear of the boundary.
    await vi.advanceTimersByTimeAsync(timeout - 100)
    expect(child.kill).not.toHaveBeenCalled()
    expect(settled).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(100)

    await expect(promise).resolves.toMatchObject({ ok: false, code: 'timeout' })
    expect(child.kill).toHaveBeenCalledWith('SIGKILL')
  })

  it('keeps a complete result from a CLI that hangs after printing it', async () => {
    vi.stubEnv('CLAUDE_TIMEOUT_MS', '50')
    script({ stdout: result('Post'), hang: true })
    await expect(run()).resolves.toMatchObject({ ok: true, text: 'Post' })
    expect(child.kill).toHaveBeenCalledWith('SIGKILL')
  })
})

describe('process that outlives its result', () => {
  it('is killed after a short grace period, well before the timeout', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    script({ stdout: result('Post'), hang: true })
    const promise = run()
    await vi.waitFor(() => expect(spawn).toHaveBeenCalled(), { interval: 0 })

    await vi.advanceTimersByTimeAsync(2900)
    expect(child.kill).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(200)

    await expect(promise).resolves.toMatchObject({ ok: true, text: 'Post' })
    expect(child.kill).toHaveBeenCalledExactlyOnceWith('SIGKILL')
  })

  it.each(['stdout', 'stderr'])('is killed when %s grows too large', async (stream) => {
    script({ [stream]: 'x'.repeat(1_000_001), hang: true })
    await expect(run()).resolves.toMatchObject({ code: 'invalid_output' })
    expect(child.kill).toHaveBeenCalledWith('SIGKILL')
  })
})

describe('result mapping (AC5)', () => {
  it('parses text and metadata from a recorded success', async () => {
    script({ stdout: `Warning: something\n${fixture('success')}\n` })
    const recorded = JSON.parse(fixture('success'))
    await expect(run()).resolves.toEqual({
      ok: true,
      text: recorded.result.trim(),
      durationMs: expect.any(Number),
      model: 'claude-sonnet-5-5',
      promptVersion: PROMPT_VERSION,
    })
  })

  it.each([
    ['cli_not_found', { error: 'ENOENT' }],
    ['unknown', { error: 'EACCES' }],
    ['not_authenticated', { stdout: fixture('not-authenticated'), exitCode: 1 }],
    ['not_authenticated', { stdout: fixture('not-authenticated'), exitCode: 0 }],
    ['not_authenticated', { stderr: 'Please run /login', exitCode: 1 }],
    ['unknown', { stdout: fixture('unknown-error'), exitCode: 1 }],
    ['unknown', { stderr: 'segfault', exitCode: 139 }],
    ['unknown', { stdout: result('Post'), exitCode: 1 }],
    ['unknown', { stdout: 'garbage', exitCode: 2 }],
    ['invalid_output', { stdout: '' }],
    ['invalid_output', { stdout: '{"type":"result",' }],
    ['invalid_output', { stdout: result(' \n\t ') }],
    ['invalid_output', { stdout: result(undefined) }],
    ['invalid_output', { stdout: result('😀'.repeat(63_207)) }],
  ])('maps to %s (%#)', async (code, outcome) => {
    script(outcome)
    await expect(run()).resolves.toMatchObject({ ok: false, code })
  })

  it.each([
    [fixture('usage-limit'), new Date(1_796_742_000_000).toISOString()],
    [
      result("You've hit your session limit · resets 3pm (UTC)", { is_error: true }),
      '3pm (UTC)',
    ],
    [
      result("You've hit your usage limit · resets 3pm · /upgrade to increase it.", {
        is_error: true,
      }),
      '3pm',
    ],
  ])('maps a usage limit with its reset time (%#)', async (stdout, resetAt) => {
    script({ stdout, exitCode: 1 })
    await expect(run()).resolves.toMatchObject({ code: 'usage_limit', resetAt })
  })

  it('omits resetAt when the CLI reports none', async () => {
    script({ stdout: result('Claude AI usage limit reached', { is_error: true }) })
    const outcome = await run()
    expect(outcome).toMatchObject({ code: 'usage_limit' })
    expect(outcome).not.toHaveProperty('resetAt')
  })

  it.each([2500, 63_206])('accepts %i characters', async (length) => {
    script({ stdout: result('😀'.repeat(length)) })
    await expect(run()).resolves.toMatchObject({ ok: true })
  })

  it('does not read error wording in a successful post as an error', async () => {
    script({ stdout: result('Not logged in? Usage limit reached!') })
    await expect(run()).resolves.toMatchObject({ ok: true })
  })

  it('reports the wall-clock duration that it logs', async () => {
    vi.spyOn(Date, 'now').mockReturnValueOnce(1000).mockReturnValue(5000)
    script({ stdout: result('Post', { duration_ms: 12 }) })
    await expect(run()).resolves.toMatchObject({ durationMs: 4000 })
    expect(console.info).toHaveBeenCalledWith(expect.stringContaining('durationMs=4000 '))
  })

  it('logs stderr, not the post, when a successful result exits non-zero', async () => {
    script({ stdout: result('generated-text'), stderr: 'disk full', exitCode: 1 })
    await run()
    expect(console.error).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining('detail: disk full'),
    )
    expect(console.error).not.toHaveBeenCalledWith(
      expect.stringContaining('generated-text'),
    )
  })

  it('logs the output size and stderr, not stdout, for invalid output', async () => {
    script({ stdout: 'garbled-content', stderr: 'bad flag' })
    await run()
    expect(console.error).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining('stdoutChars=15 stderr=bad flag'),
    )
    expect(console.error).not.toHaveBeenCalledWith(
      expect.stringContaining('garbled-content'),
    )
  })

  it('logs id, duration, exit and code, never the topic or output', async () => {
    script({ stdout: result('generated-text') })
    await run('private-topic')
    expect(console.info).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(/request=\S+ durationMs=\d+ exit=0 code=ok$/),
    )
    expect(console.error).not.toHaveBeenCalled()
  })
})
