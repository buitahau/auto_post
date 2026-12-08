import { createFileRoute } from '@tanstack/react-router'
import { LoginPage } from '../components/LoginPage'

export const Route = createFileRoute('/login')({
  validateSearch: (search: Record<string, unknown>): { redirect?: string } =>
    typeof search.redirect === 'string' ? { redirect: search.redirect } : {},
  component: LoginRoute,
})

function LoginRoute() {
  return <LoginPage redirect={Route.useSearch().redirect} />
}
