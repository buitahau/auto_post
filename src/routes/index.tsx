import { createFileRoute } from '@tanstack/react-router'
import { redirectHome } from '../lib/route-guards'

export const Route = createFileRoute('/')({ beforeLoad: redirectHome })
