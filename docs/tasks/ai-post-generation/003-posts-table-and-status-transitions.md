# 003. Posts table and status-transition guard

- **Feature:** [ai-post-generation](../../features/ai-post-generation.md)
- **Status:** Done
- **Assignee:** Unassigned
- **Depends on:** admin-access/001
- **Branch / PR:** `feature/ai-post-generation-003-posts-table-transitions`

## Description
Add the `posts` table migration and a small repository with one function for every allowed status change, following [post-lifecycle](../../diagram/post-lifecycle.md). Generation, review and publishing all use this guard so invalid transitions are impossible. Split out as its own task because three features depend on it. Can run in parallel with tasks 001 and 002.

## Acceptance criteria
- [x] AC1: `npm run db:migrate` creates the `posts` table with the columns, check constraint on the 7 statuses, defaults, and `(status, created_at desc)` index listed in the feature's API / data changes.
- [x] AC2 (feature AC10): `transitionPost(id, from[], to, patch, opts?)` updates the row only when its current status is in `from` (and, when `opts.expectedAttempts` is given, only when `generation_attempts` equals it), using one conditional `UPDATE … WHERE id = $1 AND status = ANY($2) [AND generation_attempts = $n]`, and sets `updated_at = date_trunc('milliseconds', now())` so the value round-trips exactly through a JS `Date` (needed by the stale-save check in post-review/002).
- [x] AC3 (feature AC10): A disallowed or lost-race transition throws `InvalidTransitionError` carrying the current status; the row is unchanged. Server functions map it to HTTP 409 "This action isn't allowed while the post is <status>.".
- [x] AC4: An allowed-transitions table in code matches the lifecycle diagram exactly, including `generation_failed` to `draft` ("Restore previous draft", allowed only when `content` is non-empty); any pair not in it is rejected before touching the DB. The diagram's Edit + Save self-loops (`draft` to `draft`, `publish_failed` to `publish_failed`) are content updates handled by `updatePostContent` (post-review/002) and are deliberately not in the table.
- [x] AC5: Repository read functions exist: `getPostById`, `listPosts({ statuses, limit, offset })`, `insertGeneratingPost(topic)`, `listPostsInStatus(status)` (used by the startup sweeps).

## Implementation notes
- Files: `migrations/0001_posts.sql` (or drizzle-generated), `src/server/db/schema.ts`, `src/server/posts/repository.ts`, `src/server/posts/transitions.ts`, `src/server/posts/errors.ts`.
- Keep status values as a TypeScript union exported from one place and reused by UI badges later.
- Timestamps are millisecond-precise: the migration defaults `created_at` / `updated_at` to `date_trunc('milliseconds', now())`, and every repository write that touches `updated_at` (here `transitionPost`; later `updatePostContent` in post-review/002) uses the same expression. Postgres `timestamptz` otherwise keeps microseconds, which a JS `Date` drops.
- The `generation_failed` to `draft` rule needs the non-empty-content condition in the same `UPDATE` (`coalesce(content, '') ~ NON_BLANK_PATTERN`; blank means only whitespace as JS `trim()` defines it, so the UI check and the `UPDATE` agree).
- No UI in this task.

## Unit tests
- Repository tests (AC1–AC3, AC5) run against a real Postgres: a Neon test branch via `DATABASE_URL` in `.env.test`, or Docker Postgres. pg-mem or similar fakes are **not** allowed for these, because they can't prove the concurrency guarantee.
- AC2/AC3: allowed transition updates; disallowed transition throws and leaves the row; two concurrent transitions from `draft` to `publishing` result in exactly one success; a transition with a stale `expectedAttempts` throws.
- AC1/AC2 (real Postgres): after `insertGeneratingPost` and after `transitionPost`, `updated_at` read back and passed through `new Date(...).toISOString()` equals the stored value (no sub-millisecond part).
- AC4: table-driven test of every status pair against the diagram (pure function; a fake DB is fine here); `generation_failed` to `draft` rejected when `content` is empty.
- AC5: list returns newest first and honours status filter, limit and offset.

## E2E scenarios
N/A — data layer only with no user-facing flow; covered through the E2E scenarios of ai-post-generation/004 and the post-review and facebook-publishing tasks.

## Completion checklist
- [x] [developer] Every acceptance criterion implemented and ticked in `## Acceptance criteria` — AC1–AC5 ticked · 2026-12-08
- [x] [developer] Unit tests written for every AC and passing (repository tests against real Postgres) — 320/320 passed, repository tests on real Neon Postgres · `npm test` · 2026-12-08
- [x] [developer] Lint, type-check, and build pass — all passed · `npm run lint`, `npm run typecheck`, `npm run build` · 2026-12-08
- [x] [developer] Migration applied to the Neon dev branch and the test database — `0001_posts` applied · `npm run db:migrate`, `npm run db:migrate:test` · 2026-12-08 (note: `.env` and `.env.test` currently point to the same Neon database)
- [x] [tester] E2E — N/A — data layer only, no user-facing flow in this task (E2E scenarios section is N/A) · 2026-12-08
- [x] [reviewer] Reviewed; no unresolved 🔴 Must fix or 🟡 Should fix comments — approve, 0 🔴 / 0 🟡 · cycle 1
