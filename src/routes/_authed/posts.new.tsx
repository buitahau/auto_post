import { createFileRoute } from '@tanstack/react-router'
import { NewPostPage } from '../../components/NewPostPage'

export const Route = createFileRoute('/_authed/posts/new')({ component: NewPostPage })
