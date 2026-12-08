// Server functions for creating, reading and retrying posts. All are admin-only
// through the global `requireAdmin` middleware.
import { createServerFn } from '@tanstack/react-start'
import { createPost, readPost, retryResult } from './generation'

export const createPostFromTopic = createServerFn({ method: 'POST' })
  // `createPost` validates, so a bad value gets a typed error result.
  .validator((data: { topic: string }) => data)
  .handler(({ data }) => createPost(data?.topic))

export const getPost = createServerFn({ method: 'GET' })
  .validator((data: { id: string }) => data)
  .handler(({ data }) => readPost(data?.id))

export const retryGeneration = createServerFn({ method: 'POST' })
  .validator((data: { id: string }) => data)
  .handler(({ data }) => retryResult(data?.id))
