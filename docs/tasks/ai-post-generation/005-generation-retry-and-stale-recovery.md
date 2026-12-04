# 005. Generation failure messages, retry and stale recovery

- **Feature:** [ai-post-generation](../../features/ai-post-generation.md)
- **Status:** Todo
- **Assignee:** Unassigned
- **Depends on:** 004
- **Branch / PR:** Not started

## Description
Make failures recoverable: show the right message for every error code, add a Retry button for `generation_failed`, and recover posts orphaned in `generating` after a crash or restart, without ever marking a post that is legitimately waiting in the queue.

## Acceptance criteria
- [ ] AC1 (feature AC5): The page shows the exact feature AC5 message for each of `cli_not_found`, `not_authenticated`, `usage_limit` (with reset time when known), `timeout`, `invalid_output`, `unknown`, and `generation_interrupted` ("Generation was interrupted (for example by a server restart).").
- [ ] AC2 (feature AC6): Clicking Retry on a `generation_failed` post moves it to `generating`, clears `error_code` / `error_message`, increments `generation_attempts`, enqueues `runGeneration(id, newAttempt)`, and the page resumes polling.
- [ ] AC3 (feature AC6, AC10): Retry on a post that is not `generation_failed` (for example two tabs both clicking Retry) returns 409 and starts no second run.
- [ ] AC4 (feature AC8): On server start (a step registered with `registerStartupStep` in the shared startup hook from admin-access/001, so it runs exactly once per process and before any request is handled, and HMR doesn't re-run it), every post in `generating` becomes `generation_failed` / `generation_interrupted` regardless of age, because the queue is in memory and single-process.
- [ ] AC5 (feature AC8): When a post is loaded, it is marked `generation_failed` / `generation_interrupted` only if it is `generating`, is NOT queued or running in this process (`isQueuedOrRunning` from task 001), and its `updated_at` is more than 10 minutes old.
- [ ] AC6: The Retry button is disabled while the request is in flight.

## Implementation notes
- Server function `retryGeneration(id)` uses `transitionPost(id, ['generation_failed'], 'generating', { error_code: null, error_message: null, generation_attempts: attempts + 1 })`, then enqueues the same `runGeneration` as task 004 with the new attempt number (task 004 AC6 makes an older queued run skip itself).
- Error-code-to-message map lives in one shared module (`src/shared/error-messages.ts`) used by server and UI; facebook-publishing/003 extends it. Codes are globally unique across generation and publishing: the restart/stale code here is `generation_interrupted` (publishing uses `publish_interrupted`). Type the map as `Record<ErrorCode, string>` over a union of all codes so a missing or duplicate key is a type error.
- Startup hook: `registerStartupStep('sweep-generating', sweepGenerating)` in `src/server/agent/recovery.ts`, imported by `src/server/startup.ts`. The shared hook already guarantees once per process, ordering after the DB check, and requests waiting for it. Don't add a separate plugin or a module side effect. Constant `STALE_GENERATING_MS = 10 * 60 * 1000` applies to the on-load check only.
- Assumption: a single Node process per database (no horizontal scaling, see poc-deployment out of scope). Running two app instances against one database would break the startup sweep.

## Unit tests
- AC1: message map covers every code the runner and the `generating` sweeps can produce (test fails if a code has no message); `generation_interrupted` maps to "Generation was interrupted (for example by a server restart).".
- AC2: retry transitions, clears errors, increments attempts, enqueues `runGeneration` with the new attempt.
- AC3: retry from `draft` / `generating` throws `InvalidTransitionError`; runner not called.
- AC4: startup sweep marks every `generating` row (1 minute old and 1 hour old alike) as `generation_interrupted`; other statuses untouched; the step is registered once, and running `runStartup()` twice sweeps once.
- AC5: on load, a post queued behind 4 others for more than 10 minutes (fake clock, `isQueuedOrRunning` true) is NOT marked; a `generating` post not in the queue and older than 10 minutes is marked; one not in the queue but 5 minutes old is not.
- AC6: button disabled state while pending.

## E2E scenarios
Setup: `resetDb()` in `beforeEach`; failed and stale posts are created with `seedPost()` from admin-access/001 (for example `seedPost({ status: 'generating', updatedAt: now - 11 min })`).
- **E2E-1** (AC1): As the admin, I want to generate a post while the fake runner simulates "not logged in", so that I see "Claude CLI is not logged in on the server. Log in as the app's OS user and retry.".
- **E2E-2** (AC2): As the admin, I want to click Retry on a failed post, so that I see "Generating post" and then the draft text.
- **E2E-3** (AC5): As the admin, I want to open a post that was seeded as generating 11 minutes ago (not in the queue), so that I see "Generation was interrupted" and a Retry button.
- **E2E-4** (AC6): As the admin, I want to double-click Retry, so that the button is disabled after the first click and the draft appears once. (The 409 path of AC3 is covered by its unit test.)

## Completion checklist
- [ ] [developer] Every acceptance criterion implemented and ticked in `## Acceptance criteria`
- [ ] [developer] Unit tests written for every AC and passing
- [ ] [developer] Lint, type-check, and build pass
- [ ] [tester] Every E2E scenario automated and passing in a real browser
- [ ] [reviewer] Reviewed; no unresolved 🔴 Must fix or 🟡 Should fix comments
