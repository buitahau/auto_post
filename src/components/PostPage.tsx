import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useServerFn } from '@tanstack/react-start'
import { useEffect } from 'react'
import { getPost, retryGeneration } from '../server/posts/generate'
import { RETRY_FAILED_MESSAGE } from '../shared/error-messages'

export const POLL_INTERVAL_MS = 3000

export function PostPage({ id }: Readonly<{ id: string }>) {
  const fetchPost = useServerFn(getPost)
  const {
    data: post,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['post', id],
    queryFn: () => fetchPost({ data: { id } }),
    refetchInterval: (query) =>
      query.state.data?.status === 'generating' ? POLL_INTERVAL_MS : false,
    // The draft is there when the admin comes back to the tab.
    refetchIntervalInBackground: true,
  })

  const queryClient = useQueryClient()
  const requestRetry = useServerFn(retryGeneration)
  const retry = useMutation({
    mutationFn: () => requestRetry({ data: { id } }),
    onSuccess: async (result) => {
      // A refused retry means the page is out of date, so load the real state.
      if (!result.ok) return void (await refetch())
      // Shows "Generating post" at once, which also restarts the polling.
      await queryClient.cancelQueries({ queryKey: ['post', id] })
      queryClient.setQueryData<typeof post>(
        ['post', id],
        (old) => old && { ...old, status: 'generating', errorMessage: null },
      )
    },
  })
  // A retry error belongs to the failure it was clicked on. Drop it once the post
  // moves on, so that it never shows under a later failure.
  const resetRetry = retry.reset
  const status = post?.status
  useEffect(() => {
    if (status && status !== 'generation_failed') resetRetry()
  }, [status, resetRetry])
  const retryError = retry.isError
    ? RETRY_FAILED_MESSAGE
    : retry.data && !retry.data.ok
      ? retry.data.error
      : ''

  if (post === null) {
    return (
      <main>
        <h1>Post not found</h1>
        <Link to="/posts">Back to posts</Link>
      </main>
    )
  }

  return (
    <main>
      <h1>Post</h1>
      {/* Stays mounted so that screen readers hear each change. */}
      <div aria-live="polite" data-testid="post-state">
        {!post && !isError && <p>Loading post</p>}
        {!post && isError && <p className="error">Could not load the post.</p>}
        {post?.status === 'generating' && (
          <>
            <p className="generating">
              <span className="spinner" aria-hidden="true" />
              Generating post
            </p>
            <p>
              This usually takes under a minute. You can leave this page; the draft is
              saved automatically.
            </p>
          </>
        )}
        {post?.status === 'draft' && <p>Draft ready</p>}
        {post?.status === 'generation_failed' && (
          <p className="error">{post.errorMessage}</p>
        )}
      </div>
      {!post && isError && (
        <button type="button" onClick={() => void refetch()}>
          Try again
        </button>
      )}
      {post?.status === 'generation_failed' && (
        <>
          <button type="button" disabled={retry.isPending} onClick={() => retry.mutate()}>
            Retry
          </button>
          <p className="error" role="alert">
            {retryError}
          </p>
        </>
      )}
      {post && (
        <>
          <h2>Topic</h2>
          <p className="post-text">{post.topic}</p>
          {post.content && post.status !== 'generating' && (
            <>
              <h2>Post text</h2>
              <p className="post-text" data-testid="post-content">
                {post.content}
              </p>
            </>
          )}
          <Link to="/posts">Back to posts</Link>
        </>
      )}
    </main>
  )
}
