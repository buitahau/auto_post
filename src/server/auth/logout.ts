import { createServerFn } from '@tanstack/react-start'
import { signOut } from './service'

export const logout = createServerFn({ method: 'POST' }).handler(() => signOut())
