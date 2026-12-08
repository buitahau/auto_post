# 0007. Build the server with Nitro and start the startup hook from a Nitro plugin

- **Status:** Accepted
- **Date:** 2026-12-08
- **Deciders:** developer (admin-access/001 implementation notes)
- **Related:** [admin-access/001](../tasks/admin-access/001-project-skeleton-and-database.md), [ADR-0006](0006-long-running-node-process-on-vps.md), [system-overview](../architecture/system-overview.md)

## Context
Startup work must run once per process, at boot, before any request, and a failure in production must exit the process. The app runs as `node .output/server/index.mjs`.

## Options considered
1. **Nitro (`nitro/vite`) with a server plugin, plus a global request middleware**: produces the `.output` Node server; the plugin runs at boot. Cons: Nitro 3 is a release candidate.
2. **Custom server entry `src/server.ts` only**: no plugin. Cons: it is not guaranteed to be evaluated before the first request.

## Decision
Option 1. `src/server/plugins/startup.ts` starts `runStartup()` at boot and the request middleware in `src/start.ts` awaits it. The once-guard and step registry live on `globalThis`. Steps are registered in `src/server/startup-steps.ts`. The `nitro` version is pinned exactly.

## Consequences
- **Positive:** startup failures surface at boot; requests never run ahead of startup.
- **Negative / trade-offs:** upgrading the pinned Nitro release candidate is a manual step.
- **Follow-ups:** the VPS unit (poc-deployment/002) must set `HOST=127.0.0.1`, because the server listens on all interfaces by default.
