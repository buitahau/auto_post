// The one place that registers startup steps. Both callers of runStartup() (the
// Nitro plugin and the request middleware) import this file first, e.g.
//   registerStartupStep('generating-sweep', sweepGeneratingPosts)
import { warnAboutApiCredentials } from './agent/claude-runner'
import { registerStartupStep } from './startup'

registerStartupStep('anthropic-credentials-warning', warnAboutApiCredentials)
