import { definePlugin } from 'nitro'
import { startupGate } from '../gate'

// Starts the startup work at boot instead of on the first request.
export default definePlugin(() => {
  void startupGate()
})
