// The allowed status changes, exactly as in docs/diagram/post-lifecycle.md.
// The Edit + Save self-loops are content updates, not transitions.
import type { PostStatus } from '../../shared/post-status'

export const ALLOWED_TRANSITIONS: Record<PostStatus, readonly PostStatus[]> = {
  generating: ['draft', 'generation_failed'],
  // `draft` is "Restore previous draft": only when the post still has content.
  generation_failed: ['generating', 'draft', 'discarded'],
  draft: ['generating', 'discarded', 'publishing'],
  publishing: ['published', 'publish_failed'],
  publish_failed: ['publishing', 'discarded'],
  published: [],
  discarded: [],
}

/** True when the change needs the post to already have non-blank content. */
export const requiresContent = (from: PostStatus, to: PostStatus) =>
  from === 'generation_failed' && to === 'draft'

/**
 * A character that makes content non-blank: anything outside what JS `trim()`
 * strips. Listed explicitly, and valid in both JS and Postgres regexes, so the
 * UI check and the UPDATE agree whatever the database locale is.
 */
export const NON_BLANK_PATTERN = String.raw`[^\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]`
const NON_BLANK = new RegExp(NON_BLANK_PATTERN)

/** The status pair alone; `isTransitionAllowed` also applies the content rule. */
export const isPairAllowed = (from: PostStatus, to: PostStatus) =>
  ALLOWED_TRANSITIONS[from].includes(to)

export function isTransitionAllowed(
  from: PostStatus,
  to: PostStatus,
  content?: string | null,
): boolean {
  if (!isPairAllowed(from, to)) return false
  return !requiresContent(from, to) || NON_BLANK.test(content ?? '')
}
