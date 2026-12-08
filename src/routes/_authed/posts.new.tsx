import { createFileRoute } from '@tanstack/react-router'

// Placeholder: ai-post-generation/004 replaces it.
export const Route = createFileRoute('/_authed/posts/new')({
  component: NewPostPlaceholder,
})

function NewPostPlaceholder() {
  return (
    <main>
      <h1>New post</h1>
    </main>
  )
}
