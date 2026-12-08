// The one place that registers startup steps. Both callers of runStartup() (the
// Nitro plugin and the request middleware) import this file first, e.g.
//   registerStartupStep('generating-sweep', sweepGeneratingPosts)
export {}
