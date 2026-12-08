import { createFileRoute } from '@tanstack/react-router'
import { PostPage } from '../../components/PostPage'

export const Route = createFileRoute('/_authed/posts/$id')({ component: PostRoute })

function PostRoute() {
  const { id } = Route.useParams()
  // A new id starts from a clean page.
  return <PostPage key={id} id={id} />
}
