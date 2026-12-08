import { createFileRoute } from '@tanstack/react-router'
import { AppHeader } from '../components/AppHeader'

// Placeholder: admin-access/003 protects it, post-review/001 replaces it.
export const Route = createFileRoute('/posts/')({ component: PostsPlaceholder })

function PostsPlaceholder() {
  return (
    <>
      <AppHeader />
      <main>
        <h1>Posts</h1>
      </main>
    </>
  )
}
