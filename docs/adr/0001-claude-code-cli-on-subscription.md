# 0001. Run the post-writing agent via the Claude Code CLI on a Claude subscription

- **Status:** Accepted
- **Date:** 2026-12-04
- **Deciders:** Project owner
- **Related:** [ai-post-generation](../features/ai-post-generation.md) (Open question 1), [ai-post-generation/002](../tasks/ai-post-generation/002-claude-cli-runner.md), [system-overview](../architecture/system-overview.md), [ADR-0006](0006-long-running-node-process-on-vps.md)

## Context
The app needs an LLM to write Facebook posts. The owner already has a Claude subscription logged in to the Claude Code CLI on both the local machine and the VPS, and wants the POC to have no extra API cost. Subscription plans are meant for an individual's own use; products used by others are expected to use API keys.

## Options considered
1. **Claude Code CLI in headless mode (`claude -p`) on the subscription login**: no extra cost, already installed and logged in. Cons: ties the app to a host with a logged-in CLI and the same OS user; subject to subscription usage limits; login can expire and needs manual re-login; only acceptable for the subscriber's own use.
2. **Anthropic API (Messages API) with an API key**: standard for products, works from any host, clear billing and rate limits. Cons: pay-per-token cost for the POC.
3. **Claude Agent SDK with an API key**: richer agent features. Cons: same cost as option 2 and more than a single prompt-to-text call needs.

## Decision
Use option 1 for the single-owner POC: the server spawns `claude -p` with JSON output, no shell, all tools and MCP servers disabled, no user hooks or plugins, an empty temp working directory, an allowlisted environment, and a 180 s timeout. Never use `--bare` (it can't read the subscription login). `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN` and `ANTHROPIC_BASE_URL` are never passed to the CLI; if present on the server, startup logs a warning. A fake runner (`CLAUDE_RUNNER=fake`) is used in tests and refused in production.

Switch to an Anthropic API key (option 2 or 3) before anyone other than the subscriber uses the app.

## Consequences
- **Positive:** no API cost for the POC; generation works on the same machines the owner already uses.
- **Negative / trade-offs:** the app must run on a long-lived host as the OS user that ran `claude` login ([ADR-0006](0006-long-running-node-process-on-vps.md)), so serverless hosting is ruled out. Usage limits and expired logins surface as `usage_limit` and `not_authenticated` errors. Throughput is limited to one CLI process at a time ([ADR-0002](0002-in-process-generation-queue-with-polling.md)).
- **Follow-ups:** document CLI re-login in the VPS runbook (poc-deployment/002). Write a superseding ADR when moving to API-key billing; keep the runner interface so the swap is local to `src/server/agent/`.
