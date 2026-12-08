// The post lifecycle states (docs/diagram/post-lifecycle.md), shared by the
// server and the UI.
export const POST_STATUSES = [
  'generating',
  'generation_failed',
  'draft',
  'publishing',
  'publish_failed',
  'published',
  'discarded',
] as const

export type PostStatus = (typeof POST_STATUSES)[number]
