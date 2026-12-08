import { setResponseStatus } from '@tanstack/react-start/server'
import { describe, expect, it, vi } from 'vitest'
import { conflictResult } from './conflict'
import { InvalidTransitionError } from './errors'

vi.mock('@tanstack/react-start/server', () => ({ setResponseStatus: vi.fn() }))

describe('conflictResult', () => {
  it('answers 409 with the message naming the current status', () => {
    expect(conflictResult(new InvalidTransitionError('publishing'))).toEqual({
      ok: false,
      error: "This action isn't allowed while the post is publishing.",
      status: 'publishing',
    })
    expect(setResponseStatus).toHaveBeenCalledWith(409)
  })

  it('rethrows any other error', () => {
    const error = new Error('boom')
    expect(() => conflictResult(error)).toThrow(error)
  })
})
