// Recovers posts left in `generating` when their run was lost (ADR-0002). The
// queue is in memory and there is one process per database.
import { ERROR_MESSAGES } from '../../shared/error-messages'
import type { Post } from '../db/schema'
import { InvalidTransitionError, PostNotFoundError } from '../posts/errors'
import { getPostById, listPostsInStatus, transitionPost } from '../posts/repository'
import { generationQueue } from './queue'

/** Applies to the on-load check only; the startup sweep ignores age. */
export const STALE_GENERATING_MS = 10 * 60 * 1000

/** Null when the post moved on before it could be marked. */
async function markInterrupted(post: Post): Promise<Post | null> {
  try {
    const marked = await transitionPost(
      post.id,
      ['generating'],
      'generation_failed',
      {
        errorCode: 'generation_interrupted',
        errorMessage: ERROR_MESSAGES.generation_interrupted,
      },
      { expectedAttempts: post.generationAttempts },
    )
    console.warn(`[recovery] post=${post.id} marked generation_interrupted`)
    return marked
  } catch (error) {
    if (error instanceof InvalidTransitionError || error instanceof PostNotFoundError) {
      return null
    }
    throw error
  }
}

/** Startup step: nothing queued survives a restart, so every run is lost. */
export async function sweepGenerating(): Promise<void> {
  for (const post of await listPostsInStatus('generating')) {
    await markInterrupted(post)
  }
}

/** The post as it should be shown, marking it first if its run was lost. */
export async function recoverIfStale(post: Post): Promise<Post | null> {
  const stale =
    post.status === 'generating' &&
    !generationQueue.isQueuedOrRunning(post.id) &&
    Date.now() - post.updatedAt.getTime() > STALE_GENERATING_MS
  if (!stale) return post
  // The run may have finished since `post` was read, so read it again then.
  return (await markInterrupted(post)) ?? getPostById(post.id)
}
