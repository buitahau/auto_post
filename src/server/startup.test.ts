import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./db/check', () => ({ checkDatabase: vi.fn() }))
// The gate registers the real steps; this one would query the database.
vi.mock('./agent/recovery', () => ({ sweepGenerating: vi.fn() }))

const globals = globalThis as {
  __autoPostStartup?: unknown
  __autoPostStartupSteps?: unknown
}

// A fresh module instance each time, like an HMR re-evaluation.
async function importStartup() {
  vi.resetModules()
  const startup = await import('./startup')
  const { checkDatabase } = await import('./db/check')
  return { ...startup, checkDatabase: vi.mocked(checkDatabase) }
}

beforeEach(() => {
  delete globals.__autoPostStartup
  delete globals.__autoPostStartupSteps
  vi.stubEnv('DATABASE_URL', 'postgresql://u:p@host.example/db')
  vi.stubEnv('ENABLE_TEST_HOOKS', 'false')
  vi.stubEnv('ADMIN_USERNAME', 'owner')
  vi.stubEnv('ADMIN_PASSWORD_HASH', `scrypt:${'a'.repeat(22)}:${'b'.repeat(86)}`)
  vi.stubEnv('SESSION_SECRET', 's'.repeat(32))
  vi.stubEnv('NODE_ENV', 'test')
  vi.stubEnv('PROD', false)
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('runStartup', () => {
  it('runs once per process, across repeat calls and module re-evaluation', async () => {
    const first = await importStartup()
    first.checkDatabase.mockResolvedValue({ ok: true })
    const step = vi.fn()
    first.registerStartupStep('sweep', step)

    const promise = first.runStartup()
    expect(first.runStartup()).toBe(promise)
    await promise

    const second = await importStartup()
    expect(second.runStartup).not.toBe(first.runStartup)
    second.registerStartupStep('sweep', step)
    expect(second.runStartup()).toBe(promise)
    await second.runStartup()

    expect(step).toHaveBeenCalledTimes(1)
    expect(first.checkDatabase).toHaveBeenCalledTimes(1)
    expect(console.log).toHaveBeenCalledWith('[startup] database connection ok')
  })

  it('validates env, checks the database, then runs steps in registration order', async () => {
    const { runStartup, registerStartupStep, checkDatabase } = await importStartup()
    const order: string[] = []
    checkDatabase.mockImplementation(async () => {
      order.push('db')
      return { ok: true }
    })
    registerStartupStep('a', async (env) => {
      await Promise.resolve()
      order.push(`a:${env.DATABASE_URL.startsWith('postgresql')}`)
    })
    registerStartupStep('b', () => void order.push('b'))
    await runStartup()
    expect(order).toEqual(['db', 'a:true', 'b'])
  })

  it('rejects on invalid env before touching the database', async () => {
    vi.stubEnv('DATABASE_URL', '')
    const { runStartup, checkDatabase } = await importStartup()
    await expect(runStartup()).rejects.toThrow(/DATABASE_URL/)
    expect(checkDatabase).not.toHaveBeenCalled()
  })

  it.each(['ADMIN_USERNAME', 'ADMIN_PASSWORD_HASH', 'SESSION_SECRET'])(
    'fails startup naming %s when it is missing',
    async (name) => {
      vi.stubEnv(name, '')
      const { runStartup } = await importStartup()
      await expect(runStartup()).rejects.toThrow(`${name} is required`)
    },
  )

  it('rejects on a database failure and runs no step', async () => {
    const { runStartup, registerStartupStep, checkDatabase } = await importStartup()
    checkDatabase.mockResolvedValue({ ok: false, error: 'boom' })
    const step = vi.fn()
    registerStartupStep('a', step)
    await expect(runStartup()).rejects.toThrow('Database check failed: boom')
    expect(step).not.toHaveBeenCalled()
  })

  it('rejects when a step fails, skips later steps and does not exit in dev', async () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never)
    const { runStartup, registerStartupStep, checkDatabase } = await importStartup()
    checkDatabase.mockResolvedValue({ ok: true })
    const later = vi.fn()
    registerStartupStep('bad', () => {
      throw new Error('nope')
    })
    registerStartupStep('later', later)
    await expect(runStartup()).rejects.toThrow('Startup step "bad" failed: nope')
    expect(later).not.toHaveBeenCalled()
    expect(exit).not.toHaveBeenCalled()
  })

  it.each([
    ['NODE_ENV=production', 'NODE_ENV', 'production'],
    ['a production build', 'PROD', true],
  ] as const)('calls process.exit(1) on failure with %s', async (_label, key, value) => {
    vi.stubEnv(key as 'PROD', value as boolean)
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never)
    const { runStartup, checkDatabase } = await importStartup()
    checkDatabase.mockResolvedValue({ ok: false, error: 'boom' })
    await expect(runStartup()).rejects.toThrow()
    expect(exit).toHaveBeenCalledWith(1)
  })
})

describe('startupGate (request middleware)', () => {
  async function importGate() {
    const { checkDatabase, registerStartupStep } = await importStartup()
    const { startupGate } = await import('./gate')
    return { checkDatabase, registerStartupStep, startupGate }
  }

  it('waits for startup to finish before letting a request through', async () => {
    const { checkDatabase, registerStartupStep, startupGate } = await importGate()
    checkDatabase.mockResolvedValue({ ok: true })
    let release = () => {}
    registerStartupStep('slow', () => new Promise<void>((resolve) => (release = resolve)))
    let passed = false
    const gate = startupGate().then((response) => {
      passed = true
      return response
    })
    await vi.waitFor(() => expect(checkDatabase).toHaveBeenCalled())
    await new Promise(setImmediate)
    expect(passed).toBe(false)
    release()
    await expect(gate).resolves.toBeNull()
  })

  it('answers 503 for every request after a failed startup', async () => {
    const { checkDatabase, startupGate } = await importGate()
    checkDatabase.mockResolvedValue({ ok: false, error: 'boom' })
    for (const response of [await startupGate(), await startupGate()]) {
      expect(response?.status).toBe(503)
      expect(await response?.text()).toBe('Server failed to start; check the logs.')
    }
    expect(checkDatabase).toHaveBeenCalledTimes(1)
  })
})
