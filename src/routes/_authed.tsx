import { createFileRoute, Outlet } from '@tanstack/react-router'
import { AppHeader } from '../components/AppHeader'
import { requireSession } from '../lib/route-guards'

// Every protected page lives under src/routes/_authed/.
export const Route = createFileRoute('/_authed')({
  beforeLoad: requireSession,
  component: AuthedLayout,
})

function AuthedLayout() {
  return (
    <>
      <AppHeader />
      <Outlet />
    </>
  )
}
