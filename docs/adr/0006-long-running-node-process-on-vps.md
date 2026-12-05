# 0006. Host the POC as a long-running Node process on the VPS (systemd + Caddy)

- **Status:** Proposed
- **Date:** 2026-12-06
- **Deciders:** Project owner (adopted defaults from poc-deployment Open questions 1–3, 6)
- **Related:** [poc-deployment](../features/poc-deployment.md), [poc-deployment/002](../tasks/poc-deployment/002-vps-runbook-and-service.md), [poc-deployment/003](../tasks/poc-deployment/003-first-vps-deployment.md), [ADR-0001](0001-claude-code-cli-on-subscription.md), [ADR-0002](0002-in-process-generation-queue-with-polling.md)

## Context
Generation depends on the Claude Code CLI's local login ([ADR-0001](0001-claude-code-cli-on-subscription.md)) and an in-memory queue ([ADR-0002](0002-in-process-generation-queue-with-polling.md)). The app must therefore run on a machine with the CLI installed and logged in, as the same OS user, in one long-lived process. The owner already has a VPS.

## Options considered
1. **Long-running Node process on the VPS under systemd, behind Caddy**: matches the CLI-login and single-process constraints; automatic HTTPS. Cons: manual ops (updates, OS patches, re-login).
2. **Serverless (Vercel, Netlify, Cloudflare)**: no server to manage. Cons: no persistent logged-in CLI, no long-lived in-memory queue; incompatible with ADR-0001 and ADR-0002.
3. **Docker container on the VPS**: reproducible builds. Cons: CLI login must be mounted into the container and kept in sync; extra layer for a POC.

## Decision
Option 1. A dedicated non-root OS user (for example `autopost`) runs both `claude` login and the app. `deploy/auto-post.service` runs the built app with `HOME` set to that user's home, `NODE_ENV=production`, an `EnvironmentFile` for secrets, `Restart=on-failure`, and start on boot. Node binds to `127.0.0.1`; Caddy terminates HTTPS on a subdomain and is the only public listener, which is why `TRUST_PROXY=true` is safe. Updates are manual (`git pull`, install, build, migrate, restart) as described in the runbook. Logs go to journald.

## Consequences
- **Positive:** satisfies the CLI and single-process constraints with standard, well-known tools; HTTPS with no manual certificates.
- **Negative / trade-offs:** no CI/CD, no horizontal scaling, single point of failure; operator must re-login Claude over SSH when the login expires.
- **Follow-ups:** write the runbook at `docs/architecture/vps-deployment.md` (poc-deployment/002). Live deployment (poc-deployment/003) is blocked until VPS access and a domain are available.
