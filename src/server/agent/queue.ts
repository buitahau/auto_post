export type Queue = {
  /** Runs `job` after every earlier job has settled. */
  enqueue<T>(postId: string, job: () => Promise<T>): Promise<T>
  isQueuedOrRunning(postId: string): boolean
}

export function createQueue(): Queue {
  // Ids of waiting and running jobs; one id can appear more than once.
  const ids: string[] = []
  let tail: Promise<unknown> = Promise.resolve()

  return {
    enqueue(postId, job) {
      ids.push(postId)
      const result = tail.then(job).finally(() => ids.splice(ids.indexOf(postId), 1))
      tail = result.catch(() => {})
      return result
    },
    isQueuedOrRunning: (postId) => ids.includes(postId),
  }
}

// On globalThis so a dev HMR re-evaluation keeps track of running and waiting jobs.
const globals = globalThis as typeof globalThis & { __autoPostQueue?: Queue }

export const generationQueue = (globals.__autoPostQueue ??= createQueue())
