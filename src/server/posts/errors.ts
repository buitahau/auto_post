import type { PostStatus } from '../../shared/post-status'

/** A status change that isn't allowed, or that lost a race. */
export class InvalidTransitionError extends Error {
  readonly currentStatus: PostStatus

  constructor(currentStatus: PostStatus) {
    super(`This action isn't allowed while the post is ${currentStatus}.`)
    this.name = 'InvalidTransitionError'
    this.currentStatus = currentStatus
  }
}

export class PostNotFoundError extends Error {
  constructor() {
    super('Post not found')
    this.name = 'PostNotFoundError'
  }
}
