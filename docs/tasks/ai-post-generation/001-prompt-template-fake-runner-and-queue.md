# 001. Prompt template, fake runner and one-at-a-time queue

- **Feature:** [ai-post-generation](../../features/ai-post-generation.md)
- **Status:** Done
- **Assignee:** Unassigned
- **Depends on:** admin-access/001
- **Branch / PR:** `feature/ai-post-generation-001-prompt-runner-queue`

## Description
Build the parts of the server-only agent module that don't touch the real Claude CLI: the versioned prompt template, the runner interface and its result/error types, the FIFO queue that allows one run at a time, the fake runner used by tests and E2E, and the shared character counter used by every length check. Task 002 plugs the real CLI runner into this interface. No UI and no database in this task.

## Acceptance criteria
- [x] AC1 (feature AC9): `buildPrompt(topic)` returns a system prompt and a user prompt; the user prompt contains the topic verbatim between clear delimiters, the template contains every FR8 rule, and the module exports a `PROMPT_VERSION` string.
- [x] AC2 (feature AC7): A module-level queue lets only one run execute at a time; queued calls run FIFO, and a failure or throw in one call doesn't block the next.
- [x] AC3 (feature AC7): The queue exposes `isQueuedOrRunning(postId)` so stale recovery (task 005) can tell a waiting post from an orphaned one.
- [x] AC4 (feature AC11): The runner interface is `generatePost(topic, { attempt })`. With `CLAUDE_RUNNER=fake`, it returns deterministic text that includes the attempt number, exactly `Fake post about <topic> (attempt <n>)`, so a regenerate or retry produces visibly different text; or the error named by a `fake-fail:<code>` prefix in the topic, without spawning any process; with `NODE_ENV=production` the env loader rejects `fake` at startup.
- [x] AC5 (feature AC5, FR8): A shared helper `countChars(text)` counts Unicode code points and is the only length counter used by the runner (task 002), the editor (post-review/002) and publish (facebook-publishing/002).

## Implementation notes
- Files: `src/server/agent/prompt.ts`, `types.ts` (`GenerateResult = { ok: true, text, durationMs, model, promptVersion } | { ok: false, code, message, resetAt? }`), `queue.ts`, `fake-runner.ts`, `index.ts` (picks the runner from env; until task 002 lands, `cli` may throw "not implemented"), and `src/shared/text-length.ts` for `countChars` (shared by server and client).
- The system prompt replaces Claude Code's default coding prompt (task 002 passes it with `--system-prompt`); it states the FR8 rules. The user prompt wraps the topic in delimiters such as `<topic>…</topic>`; neutralise any delimiter text inside the topic.
- The queue keys jobs by post id; `isQueuedOrRunning` checks both the waiting list and the in-flight job.
- Keep the queue state on `globalThis` (`globalThis.__autoPostQueue ??= createQueue()`), like the startup once-guard, so a dev HMR re-evaluation of `queue.ts` can't lose track of a running or waiting job and let stale recovery mark it interrupted.
- Fake runner: a fixed delay (default 300 ms for unit tests, overridable with `FAKE_RUNNER_DELAY_MS`). `.env.test` sets `FAKE_RUNNER_DELAY_MS=1500` (see admin-access/001 E2E setup) so the "Generating post" state stays visible long enough for E2E assertions after a redirect or mutation, even with the 3 s polling interval.
- The real CLI runner (task 002) accepts the same `{ attempt }` option and ignores it.

## Unit tests
- AC1: prompt snapshot contains the topic, the delimiters, each FR8 rule and `PROMPT_VERSION`; a topic containing the closing delimiter is escaped or neutralised.
- AC2: three jobs with controllable promises: max concurrency 1, FIFO order, a rejected job doesn't stall the queue.
- AC3: `isQueuedOrRunning` is true for waiting and in-flight ids, false after completion and for unknown ids.
- AC4: fake runner returns `Fake post about <topic> (attempt 1)` for attempt 1 and `(attempt 2)` for attempt 2; `fake-fail:usage_limit` and `fake-fail:not_authenticated` return those codes; production env with `fake` throws; `child_process.spawn` is never called.
- AC5: `countChars` for ASCII, multi-line, emoji and combined characters (code points, not UTF-16 units).

## E2E scenarios
N/A — server-only module with no UI; its behaviour is covered end to end by the E2E scenarios in tasks 004 and 005.

## Completion checklist
- [x] [developer] Every acceptance criterion implemented and ticked in `## Acceptance criteria` — AC1–AC5 implemented and covered by tests (AC5: helper in place; its callers arrive in later tasks) · `npm test` · 2026-12-08
- [x] [developer] Unit tests written for every AC and passing — 190/190 passed (17 files) · `npm test` · 2026-12-08
- [x] [developer] Lint, type-check, and build pass — all passed · `npm run lint && npm run typecheck && npm run build` · 2026-12-08
- [x] [developer] `CLAUDE_RUNNER` and `FAKE_RUNNER_DELAY_MS` added to the env schema and `.env.example` with comments — added to `src/server/env.ts` and `.env.example`; `.env.example` tests passed · `npm test` · 2026-12-08
- [x] [tester] E2E — N/A — server-only module with no user-facing flow; the `## E2E scenarios` section is N/A · 2026-12-08
- [x] [reviewer] Reviewed; no unresolved 🔴 Must fix or 🟡 Should fix comments — approve, 0 🔴 / 0 🟡 · cycle 1
