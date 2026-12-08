import { createFileRoute } from '@tanstack/react-router'

// Placeholder: post-review/001 replaces it.
export const Route = createFileRoute('/_authed/posts/')({ component: PostsPlaceholder })

function PostsPlaceholder() {
  return (
    <main>
      <h1>Posts</h1>
    </main>
  )
}
