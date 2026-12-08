import { useHydrated, useNavigate } from '@tanstack/react-router'
import { useServerFn } from '@tanstack/react-start'
import { useState, type FormEvent } from 'react'
import { createPostFromTopic } from '../server/posts/generate'
import { countChars } from '../shared/text-length'
import { TOPIC_MAX_CHARS, validateTopic } from '../shared/topic'

export function NewPostPage() {
  const navigate = useNavigate()
  const createPost = useServerFn(createPostFromTopic)
  // The button stays disabled until React can handle the submit.
  const hydrated = useHydrated()
  const [error, setError] = useState('')
  const [length, setLength] = useState(0)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    // Read from the form: it also has anything typed before hydration.
    const checked = validateTopic(new FormData(event.currentTarget).get('topic'))
    if (!checked.ok) {
      setError(checked.error)
      return
    }

    setError('')
    setSubmitting(true)
    try {
      const result = await createPost({ data: { topic: checked.topic } })
      if (result.ok) {
        await navigate({ to: '/posts/$id', params: { id: result.id } })
        return
      }
      setError(result.error)
    } catch {
      setError('Could not create the post. Please try again.')
    }
    setSubmitting(false)
  }

  return (
    <main>
      <h1>New post</h1>
      <form className="stack" method="post" noValidate onSubmit={handleSubmit}>
        <label htmlFor="topic">Topic or idea</label>
        <p id="topic-help" className="hint">
          Describe what the post should be about.
        </p>
        <textarea
          id="topic"
          name="topic"
          rows={6}
          required
          aria-describedby="topic-help topic-count topic-error"
          aria-invalid={error ? true : undefined}
          onChange={(event) => setLength(countChars(event.target.value.trim()))}
        />
        <p id="topic-count" className="hint">
          {length} / {TOPIC_MAX_CHARS}
        </p>
        <p
          id="topic-error"
          className="error"
          aria-live="polite"
          data-testid="topic-error"
        >
          {error}
        </p>
        <button type="submit" disabled={!hydrated || submitting}>
          Generate post
        </button>
      </form>
    </main>
  )
}
