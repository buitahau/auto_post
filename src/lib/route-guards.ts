import { redirect } from '@tanstack/react-router'
import { getSession } from '../server/auth/get-session'

/** `beforeLoad` of the `_authed` layout. */
export async function requireSession({ location }: { location: { href: string } }) {
  if (!(await getSession())) {
    throw redirect({ to: '/login', search: { redirect: location.href } })
  }
}

/** `beforeLoad` of `/`, which has no page of its own. */
export async function redirectHome() {
  throw redirect({ to: (await getSession()) ? '/posts' : '/login' })
}
