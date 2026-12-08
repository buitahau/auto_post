import { createServerFn } from '@tanstack/react-start'
import { getSession as readSession } from './service'

export const getSession = createServerFn({ method: 'GET' }).handler(() => readSession())
