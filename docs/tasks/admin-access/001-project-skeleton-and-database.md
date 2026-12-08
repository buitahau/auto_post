# 001. Project skeleton, Neon connection and test tooling

- **Feature:** [admin-access](../../features/admin-access.md)
- **Status:** Done
- **Assignee:** Unassigned
- **Depends on:** none
- **Branch / PR:** `feature/admin-access-001-project-skeleton`

## Description
Create the TanStack Start + React + TypeScript app with a Neon Postgres connection, migration tooling, a single server-startup hook, Vitest, Playwright (with DB seed/reset fixtures), lint, type-check and format scripts, and a `.env.example`. This is the base every other task builds on. It adds no business features beyond a placeholder home page.

## Acceptance criteria
- [x] AC1: `npm install` then `npm run dev` starts the app, and `/` renders a placeholder page.
- [x] AC2: All startup work runs in one server-startup hook `runStartup()` (`src/server/startup.ts`) that runs exactly once per process, even when dev-mode HMR re-evaluates server modules. It validates env first, then runs `select 1` against `DATABASE_URL` (logging success, or a clear error without the connection string), then runs every step registered with `registerStartupStep(name, fn)` in registration order. Requests wait for it to finish. In production (`node .output/server/index.mjs`), an env-validation or `select 1` failure makes the process exit non-zero.
- [x] AC3: `npm run db:migrate` applies migrations from a `migrations/` folder (an empty initial migration is fine) and is safe to run twice.
- [x] AC4: `npm test` runs a sample Vitest unit test, and `npm run e2e` runs a Playwright smoke test that loads `/`; both pass. Playwright runs with `workers: 1`, and `e2e/fixtures/db.ts` exports `resetDb()` and `seedPost({ status, topic, content, updatedAt, generationAttempts, ... })`, which write directly to the `.env.test` database (`seedPost` becomes usable once the `posts` table exists, ai-post-generation/003).
- [x] AC5: `npm run lint`, `npm run typecheck`, and `npm run build` pass on the clean skeleton.
- [x] AC6: `.env.example` lists `DATABASE_URL` and `ENABLE_TEST_HOOKS` with comments and no real values; `.env` is git-ignored. `ENABLE_TEST_HOOKS=true` with `NODE_ENV=production` fails env validation.

## Implementation notes
- Scaffold with the official TanStack Start template (React, file-based routes under `src/routes/`).
- Assumption: Node 22, TypeScript 5 strict mode, npm, Drizzle ORM + drizzle-kit with `@neondatabase/serverless` (see feature open questions 5 and 6).
- Put DB access in `src/server/db/` (client + schema); server-only modules must never be imported by client code.
- Add a typed env loader `src/server/env.ts` (for example with zod) that later tasks extend; `runStartup()` calls it first.
- **Startup hook.** Use the server-startup mechanism the scaffolded TanStack Start version supports (for example a Nitro server plugin `src/server/plugins/startup.ts`, or the custom server entry `src/server.ts`), and keep all logic in `src/server/startup.ts`:
  - Keep the once-guard on `globalThis` (for example `globalThis.__autoPostStartup ??= runSteps()`), not in a module-level variable. HMR re-evaluates modules, but `globalThis` survives, so a later sweep can't mark a live in-flight post `generation_interrupted` or `publish_interrupted`.
  - Store the resulting promise. A global request middleware (and the root `beforeLoad`, if needed) awaits it, so no request is handled before the startup steps finish, in dev and in production alike.
  - In production, a rejected startup promise logs the error and calls `process.exit(1)`. In dev, it logs the error and every request returns 503 "Server failed to start; check the logs."
  - Later tasks plug in here instead of adding their own hooks: admin-access/002 adds the auth env vars, ai-post-generation/002 adds the Anthropic-credentials warning, ai-post-generation/005 adds the generating sweep, and facebook-publishing/003 adds the publishing sweep.
- **Test hooks flag.** `ENABLE_TEST_HOOKS` (boolean, default false) is the single switch for non-production test controls: the rate-limit client-IP override (admin-access/003) and the fake-Facebook mode endpoint (facebook-publishing/001). Env validation rejects it in production.
- **E2E setup.**
  - The Playwright config starts the dev server through `webServer`, with base URL `http://localhost:3000` and env from `.env.test`: a separate Neon branch/database, `CLAUDE_RUNNER=fake`, `FAKE_RUNNER_DELAY_MS=1500`, `FACEBOOK_CLIENT=fake`, `ENABLE_TEST_HOOKS=true`, `TRUST_PROXY=false`. (`CLAUDE_RUNNER` and `FAKE_RUNNER_DELAY_MS` are only read once ai-post-generation/001 lands; set them here so the file is complete.)
  - `workers: 1` and `fullyParallel: false`, because every spec shares one server and one DB.
  - `e2e/fixtures/db.ts`: `resetDb()` runs `TRUNCATE posts` (it is a no-op until the table exists), and `seedPost()` inserts a row with any status, content, `updated_at` and `generation_attempts` (default 0), so specs can create stale `generating` or `publishing` rows or a failed regenerate that still holds its text.
  - Every spec that depends on DB state calls `resetDb()` in `beforeEach`.
  - `e2e/fixtures/auth.ts` provides a signed-in `page` fixture once admin-access/002 exists. Leave a TODO stub here.
- Land this task as two commits in the one PR: (1) skeleton, DB, env loader and tooling (AC1, AC3–AC6); (2) the startup hook (AC2). This keeps the review manageable without renumbering tasks.
- Fill in CLAUDE.md §2–§4 (language, package manager, commands, test frameworks, E2E fixtures and serial mode) with what was actually set up.

## Unit tests
- AC2: the env loader rejects a missing `DATABASE_URL` with an error naming it. The DB check returns ok or error with a mocked driver, and its message never includes the URL. Calling `runStartup()` twice, and simulating module re-evaluation by re-importing the module with the `globalThis` guard set, runs every registered step exactly once. Steps run in registration order. A failing step rejects the startup promise, and the production path calls a mocked `process.exit(1)`.
- AC4: one sample test proving Vitest runs.
- AC6: `ENABLE_TEST_HOOKS=true` with `NODE_ENV=production` is rejected by the env loader.

## E2E scenarios
- **E2E-1** (AC1, AC4): As a developer, I want to run the Playwright smoke test against the freshly started app, so that I see `/` load with no console errors. Write the assertion so it stays valid after admin-access/003: it accepts the placeholder page, the login page, or `/posts`.

## Completion checklist
- [x] [developer] Every acceptance criterion implemented and ticked in `## Acceptance criteria` — AC1–AC6 ticked; AC4: unit 25/25, E2E 1/1 with 1 worker · `npm test`, `npm run e2e` · 2026-12-08
- [x] [developer] Unit tests written for every AC and passing, including the "startup runs once per process" test — 25/25 passed · `npm test` · 2026-12-08
- [x] [developer] Lint, type-check, and build pass — all exit 0 · `npm run lint && npm run typecheck && npm run build` · 2026-12-08
- [x] [developer] `npm run db:migrate` run against a Neon dev branch and succeeded twice in a row — exit 0 twice, on the database in `.env` (currently the same one `.env.test` uses) · `npm run db:migrate`, `npm run db:migrate:test` · 2026-12-08
- [x] [developer] Production build started with `DATABASE_URL` unset exits non-zero with an error naming the variable (command and exit code noted) — exit 1, "Invalid environment: DATABASE_URL is required" · `env -u DATABASE_URL node .output/server/index.mjs` · 2026-12-08
- [x] [developer] Playwright config has `workers: 1`, and `e2e/fixtures/db.ts` (`resetDb`, `seedPost`) exists — verified with a temporary spec (1/1 passed, then removed) · `npm run e2e` · 2026-12-08
- [x] [developer] CLAUDE.md §2–§4 updated with the real commands, frameworks and E2E conventions — §3 commands and §4 E2E conventions filled · 2026-12-08
- [x] [tester] Every E2E scenario automated and passing in a real browser — 1/1 passed · `npm run e2e` · 2026-12-08
- [x] [reviewer] Reviewed; no unresolved 🔴 Must fix or 🟡 Should fix comments — approve, 0 🔴 / 0 🟡 · cycle 1
