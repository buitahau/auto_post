# Post lifecycle (state model)

Shared by [ai-post-generation](../features/ai-post-generation.md), [post-review](../features/post-review.md) and [facebook-publishing](../features/facebook-publishing.md). The `posts.status` column holds one of these values. Any transition not drawn here is rejected by the server with HTTP 409.

```mermaid
stateDiagram-v2
    [*] --> generating: admin submits topic
    generating --> draft: Claude CLI returns valid text
    generating --> generation_failed: CLI error / timeout / invalid output / generation_interrupted (server restart, or not queued and idle > 10 min)
    generation_failed --> generating: Retry
    generation_failed --> draft: Restore previous draft (only if content is non-empty)
    draft --> draft: Edit + Save
    draft --> generating: Regenerate (confirm)
    draft --> discarded: Discard (confirm)
    draft --> publishing: Publish (confirm)
    publishing --> published: Graph API returns post id
    publishing --> publish_failed: Graph API error / timeout / publish_interrupted (server restart, or not in flight and idle > 5 min)
    publish_failed --> publish_failed: Edit + Save
    publish_failed --> publishing: Retry publish (confirm)
    publish_failed --> discarded: Discard (confirm)
    generation_failed --> discarded: Discard (confirm)
    published --> [*]
    discarded --> [*]
```

| Status | Editable content | Actions available |
|---|---|---|
| `generating` | No | none (page polls) |
| `generation_failed` | No | Retry, Restore previous draft (only when the post still has text from an earlier draft), Discard |
| `draft` | Yes | Save, Regenerate, Discard, Publish |
| `publishing` | No | none (in flight) |
| `publish_failed` | Yes | Save, Retry publish, Discard |
| `published` | No | View on Facebook |
| `discarded` | No | none (terminal) |

The self-loops `draft --> draft` and `publish_failed --> publish_failed` (Edit + Save) are content updates done by `updatePostContent` (post-review/002) with its own conditional `UPDATE`; they are not status transitions and are not in the `transitionPost` table (ai-post-generation/003).

Interrupted-state rules (single Node process, in-memory queue):
- On server start (the shared startup hook, once per process, before any request is handled), every `generating` post becomes `generation_failed/generation_interrupted` and every `publishing` post becomes `publish_failed/publish_interrupted`, regardless of age.
- When a post is loaded, it is marked interrupted only if it is not queued or in flight in this process and its `updated_at` is older than 10 minutes (`generating`) or 5 minutes (`publishing`). A post waiting in the generation queue is never marked interrupted.
