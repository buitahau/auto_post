# 0002. In-process background generation with an in-memory queue and polling

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** Project owner (adopted default from ai-post-generation Open question 8)
- **Related:** [ai-post-generation](../features/ai-post-generation.md), [ai-post-generation/001](../tasks/ai-post-generation/001-prompt-template-fake-runner-and-queue.md), [ai-post-generation/005](../tasks/ai-post-generation/005-generation-retry-and-stale-recovery.md), [post-lifecycle](../diagram/post-lifecycle.md), [ADR-0001](0001-claude-code-cli-on-subscription.md)

## Context
A CLI generation can take up to 180 s. Holding an HTTP request open that long is fragile behind a proxy, and the admin should be able to close the browser and come back to a saved draft. Running several CLI processes at once would burn subscription quota faster and compete for the same login. The POC runs as a single Node process.

## Options considered
1. **Synchronous request**: simplest. Cons: long-held requests, lost work if the tab closes, proxy timeouts.
2. **In-process background job + FIFO in-memory queue + client polling**: no extra infrastructure, survives tab closes, easy to cap concurrency at 1. Cons: queue is lost on restart; single process only.
3. **Durable queue (Redis/BullMQ or a Postgres job table) + worker**: survives restarts, scales out. Cons: more infrastructure and code than the POC needs.

## Decision
Option 2. `createPostFromTopic` inserts the post as `generating`, enqueues it, and returns at once; `/posts/<id>` polls every 3 s. One CLI process runs at a time. Because the queue is in memory, the startup hook marks every `generating` post `generation_interrupted`, and a post read while `generating`, not queued or running in this process, and idle more than 10 min is marked the same way. A queued post is never marked interrupted.

## Consequences
- **Positive:** no new infrastructure; predictable quota use; the draft is in Neon as soon as it's ready.
- **Negative / trade-offs:** a restart drops queued work (the admin retries); the app can't run more than one process; polling adds light DB load while a post is generating.
- **Follow-ups:** move to option 3 if the app needs more than one process or unattended generation.
