import { afterEach, describe, expect, it, vi } from 'vitest'
import { createQueue } from './queue'

function controllable() {
  let resolve!: (value: string) => void
  let reject!: (error: Error) => void
  const promise = new Promise<string>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const flush = () => new Promise(setImmediate)

describe('createQueue', () => {
  it('runs one job at a time in FIFO order, even after a rejection', async () => {
    const queue = createQueue()
    const started: string[] = []
    let running = 0
    let maxRunning = 0
    const jobs = ['a', 'b', 'c'].map((id) => {
      const control = controllable()
      const result = queue.enqueue(id, async () => {
        started.push(id)
        maxRunning = Math.max(maxRunning, ++running)
        try {
          return await control.promise
        } finally {
          running--
        }
      })
      return { ...control, result }
    })
    const [a, b, c] = jobs as [(typeof jobs)[0], (typeof jobs)[0], (typeof jobs)[0]]
    const failed = expect(a.result).rejects.toThrow('boom')

    await flush()
    expect(started).toEqual(['a'])
    a.reject(new Error('boom'))
    await failed
    await flush()
    expect(started).toEqual(['a', 'b'])
    b.resolve('B')
    await expect(b.result).resolves.toBe('B')
    await flush()
    c.resolve('C')
    await expect(c.result).resolves.toBe('C')
    expect(started).toEqual(['a', 'b', 'c'])
    expect(maxRunning).toBe(1)
  })

  it('carries on after a job that throws synchronously', async () => {
    const queue = createQueue()
    const bad = queue.enqueue('a', () => {
      throw new Error('sync')
    })
    const next = queue.enqueue('b', async () => 'ok')
    await expect(bad).rejects.toThrow('sync')
    await expect(next).resolves.toBe('ok')
    expect(queue.isQueuedOrRunning('a')).toBe(false)
  })

  it('reports waiting and in-flight ids until they complete', async () => {
    const queue = createQueue()
    const first = controllable()
    const second = controllable()
    const a = queue.enqueue('a', () => first.promise)
    const b = queue.enqueue('b', () => second.promise)
    await flush()

    expect(queue.isQueuedOrRunning('a')).toBe(true)
    expect(queue.isQueuedOrRunning('b')).toBe(true)
    expect(queue.isQueuedOrRunning('unknown')).toBe(false)

    first.resolve('A')
    await a
    expect(queue.isQueuedOrRunning('a')).toBe(false)
    expect(queue.isQueuedOrRunning('b')).toBe(true)

    second.resolve('B')
    await b
    expect(queue.isQueuedOrRunning('b')).toBe(false)
  })

  it('keeps an id while a second job for it is still waiting', async () => {
    const queue = createQueue()
    const second = controllable()
    const first = queue.enqueue('a', async () => 'one')
    const again = queue.enqueue('a', () => second.promise)
    await first
    expect(queue.isQueuedOrRunning('a')).toBe(true)
    second.resolve('two')
    await again
    expect(queue.isQueuedOrRunning('a')).toBe(false)
  })
})

describe('generationQueue', () => {
  afterEach(() => vi.resetModules())

  it('survives a module re-evaluation with its jobs', async () => {
    const first = (await import('./queue')).generationQueue
    const control = controllable()
    const job = first.enqueue('a', () => control.promise)

    vi.resetModules()
    const second = (await import('./queue')).generationQueue
    expect(second).toBe(first)
    expect(second.isQueuedOrRunning('a')).toBe(true)

    control.resolve('done')
    await job
  })
})
