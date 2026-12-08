// The one place that registers startup steps. Both callers of runStartup() (the
// Nitro plugin and the request middleware) import this file first, e.g.
//   registerStartupStep('sweep-generating', sweepGenerating)
import { warnAboutApiCredentials } from './agent/claude-runner'
import { sweepGenerating } from './agent/recovery'
import { registerStartupStep } from './startup'

registerStartupStep('anthropic-credentials-warning', warnAboutApiCredentials)
registerStartupStep('sweep-generating', sweepGenerating)
