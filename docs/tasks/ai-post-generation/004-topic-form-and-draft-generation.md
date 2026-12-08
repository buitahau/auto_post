# 004. Topic form, background generation and draft view

- **Feature:** [ai-post-generation](../../features/ai-post-generation.md)
- **Status:** Done
- **Assignee:** Unassigned
- **Depends on:** 001, 002, 003, admin-access/003
- **Branch / PR:** `feature/ai-post-generation-004-topic-form`

## Description
The happy path end to end: the admin enters a topic on `/posts/new`, a `generating` post is saved, the runner works in the background, and `/posts/<id>` polls until the draft text appears. This task creates the `/posts/<id>` route, including its "Post not found" state.

## Acceptance criteria
- [x] AC1 (feature AC1): Submitting a valid topic creates a `generating` row and redirects to `/posts/<id>` within 1 second, before the runner finishes.
- [x] AC2 (feature AC2): When the runner succeeds the row becomes `draft` with `content`, `prompt_version`, `generation_meta` and `generation_attempts = 1`; the open page shows the text within 5 seconds without reload (polling every 3 s, stopping once the status is no longer `generating`).
- [x] AC3 (feature AC3): Topic validation on client and server: under 3 characters after trim shows "Topic must be at least 3 characters", over 1000 shows "Topic must be 1000 characters or fewer"; no row is created.
- [x] AC4 (feature AC5): When the runner returns an error, the row becomes `generation_failed` with `error_code` and `error_message`, and the page shows the message (Retry comes in task 005).
- [x] AC5 (feature AC12): `createPostFromTopic` and `getPost` are admin-guarded; `/posts/<id>` for an unknown id, or a malformed id (rejected without a DB query), shows "Post not found" with a link to `/posts`.
- [x] AC6 (feature AC7, AC8): Just before the runner starts, `runGeneration(postId, attempt)` re-reads the post and skips the run if it is no longer `generating` or `generation_attempts` no longer equals `attempt`; the result is written with `transitionPost(…, { expectedAttempts: attempt })`, so a stale run never overwrites a newer one.

## Implementation notes
- Routes: `src/routes/_authed/posts.new.tsx` (replaces the admin-access/003 placeholder), `src/routes/_authed/posts.$id.tsx` (read-only content for now; editing is post-review/002).
- Server functions in `src/server/posts/generate.ts`: insert row (attempts = 1), then enqueue `runGeneration(postId, 1)` on the task 001 queue without awaiting it (fire-and-forget with a top-level `catch` that records `unknown`), and return the id.
- `runGeneration` loads the topic, calls the runner with `generatePost(topic, { attempt })`, then uses `transitionPost` (task 003) `generating` to `draft` or to `generation_failed`. A lost race (`InvalidTransitionError`) is logged and ignored.
- Polling: TanStack Query `refetchInterval` while status is `generating`.
- Requires a long-running Node server (not serverless) so the background promise survives the request; note this in the PR.
- E2E uses `CLAUDE_RUNNER=fake`.

## Unit tests
- AC1: `createPostFromTopic` inserts `generating`, returns the id, and does not await the runner (runner mock never resolves; call still returns).
- AC2: `runGeneration` with a successful mock runner stores content and metadata and sets `draft`.
- AC3: validator for empty, whitespace, 2, 3, 1000, 1001 characters.
- AC4: `runGeneration` with an error result stores code and message; an unexpected throw stores `unknown`.
- AC5: guard rejects anonymous calls; unknown id returns not-found; malformed id returns not-found without calling the repository.
- AC6: `runGeneration` with a post already `generation_failed`, or with a higher attempt number, does not call the runner; a result write with stale `expectedAttempts` is dropped.

## E2E scenarios
- **E2E-1** (AC1, AC2): As the admin, I want to enter a topic and click "Generate post", so that I see "Generating post" and then the draft text on the same page without reloading.
- **E2E-2** (AC3): As the admin, I want to submit an empty topic, so that I see "Topic must be at least 3 characters" and stay on the form.
- **E2E-3** (AC3): As the admin, I want to submit a 1001-character topic, so that I see "Topic must be 1000 characters or fewer".
- **E2E-4** (AC4): As the admin, I want to generate a post while the fake runner simulates a usage limit, so that I see "Claude usage limit reached. Try again later.".
- **E2E-5** (AC5): As the admin, I want to open `/posts/<unknown id>` and `/posts/not-a-uuid`, so that I see "Post not found" with a link back to the list.

## Completion checklist
- [x] [developer] Every acceptance criterion implemented and ticked in `## Acceptance criteria` — AC1–AC6 implemented and covered by unit tests · 2026-12-08
- [x] [developer] Unit tests written for every AC and passing — 367/367 passed (26 files) · `npm test` · 2026-12-08 (re-verified, cycle 1)
- [x] [developer] Lint, type-check, and build pass — all passed · `npm run lint`, `npm run typecheck`, `npm run build` · 2026-12-08 (re-verified, cycle 1)
- [x] [developer] Manual run with `CLAUDE_RUNNER=cli` locally produced a draft through the UI (post id noted as evidence) — post `4196e4b4-43c0-4fd7-8108-edefc2af9630` reached `draft`, CLI 4.7 s, driven through the UI with headless Chromium on `npm run dev` · 2026-12-08
- [x] [tester] Every E2E scenario automated and passing in a real browser — 11/11 passed · `npx playwright test e2e/ai-post-generation.spec.ts` · 2026-12-08
- [x] [reviewer] Reviewed; no unresolved 🔴 Must fix or 🟡 Should fix comments — approve, 0 🔴 / 0 🟡 · cycle 1
