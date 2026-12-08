// Post creation and background generation (ADR-0002). Server-only: the client
// reaches it through the server functions in `generate.ts`.
import { isPostId } from '../../shared/post-id'
import type { PostStatus } from '../../shared/post-status'
import { validateTopic } from '../../shared/topic'
import { generatePost, type GenerateResult } from '../agent'
import { failure } from '../agent/errors'
import { generationQueue } from '../agent/queue'
import { InvalidTransitionError, PostNotFoundError } from './errors'
import { getPostById, insertGeneratingPost, transitionPost } from './repository'

export const CREATE_FAILED_MESSAGE = 'Could not create the post. Please try again.'

export type CreatePostResult = { ok: true; id: string } | { ok: false; error: string }

/** What the post page needs. */
export type PostView = {
  id: string
  topic: string
  content: string | null
  status: PostStatus
  errorMessage: string | null
}

/** Saves a `generating` post and queues its first run without waiting for it. */
export async function createPost(input: unknown): Promise<CreatePostResult> {
  const checked = validateTopic(input)
  if (!checked.ok) return checked

  try {
    const { id } = await insertGeneratingPost(checked.topic)
    startGeneration(id, 1)
    return { ok: true, id }
  } catch (error) {
    console.error(`[generation] create failed: ${String(error)}`)
    return { ok: false, error: CREATE_FAILED_MESSAGE }
  }
}

export async function readPost(id: unknown): Promise<PostView | null> {
  if (!isPostId(id)) return null
  const post = await getPostById(id)
  if (!post) return null
  const { topic, content, status, errorMessage } = post
  return { id: post.id, topic, content, status, errorMessage }
}

/** Fire and forget: nothing awaits the run, so every error ends here. */
export function startGeneration(postId: string, attempt: number): void {
  void generationQueue
    .enqueue(postId, () => runGeneration(postId, attempt))
    .catch(async (error: unknown) => {
      console.error(`[generation] post=${postId} failed: ${String(error)}`)
      await saveResult(postId, attempt, failure('unknown'))
    })
    .catch((error: unknown) => {
      console.error(`[generation] post=${postId} not saved: ${String(error)}`)
    })
}

/**
 * Generates one attempt of a post. Does nothing if the post has moved on, either
 * before the run or while it was running.
 */
export async function runGeneration(postId: string, attempt: number): Promise<void> {
  const label = `[generation] post=${postId} attempt=${attempt}`
  const post = await getPostById(postId)
  if (post?.status !== 'generating' || post.generationAttempts !== attempt) {
    console.info(`${label} skipped`)
    return
  }

  // The runner logs only its own request id. One run happens at a time, so the
  // lines between these two belong to this post.
  console.info(`${label} started`)
  const startedAt = Date.now()
  let result: GenerateResult
  try {
    result = await generatePost(post.topic, { attempt })
  } catch (error) {
    console.error(`${label} runner threw: ${String(error)}`)
    result = failure('unknown')
  }
  console.info(
    `${label} finished durationMs=${Date.now() - startedAt} code=${result.ok ? 'ok' : result.code}`,
  )

  await saveResult(postId, attempt, result)
}

async function saveResult(
  postId: string,
  attempt: number,
  result: GenerateResult,
): Promise<void> {
  const to = result.ok ? 'draft' : 'generation_failed'
  const patch = result.ok
    ? {
        content: result.text,
        promptVersion: result.promptVersion,
        generationMeta: {
          durationMs: result.durationMs,
          model: result.model,
          attempt,
        },
        errorCode: null,
        errorMessage: null,
      }
    : { errorCode: result.code, errorMessage: result.message }

  try {
    await transitionPost(postId, ['generating'], to, patch, { expectedAttempts: attempt })
  } catch (error) {
    const lostRace =
      error instanceof InvalidTransitionError || error instanceof PostNotFoundError
    if (!lostRace) throw error
    console.warn(
      `[generation] post=${postId} attempt=${attempt} result dropped: ${error.message}`,
    )
  }
}
