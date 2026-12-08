import { createServerFn } from '@tanstack/react-start'
import { signIn } from './service'

export const login = createServerFn({ method: 'POST' })
  // Never throws: a validation error could echo the password into a log.
  .validator((data: { username: string; password: string }) => data)
  .handler(({ data }) => signIn(data?.username, data?.password))
