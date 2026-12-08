# CLAUDE.md

## 1. Project overview

- **Project name:** auto-post
- **Purpose:** An AI agent that creates social media posts and publishes them to Facebook or Threads.
- **Target users:** Single owner (POC)
- **Key features / scope:** AI-assisted post creation (drafting content), publishing posts to Facebook and/or Threads
- **Out of scope:** Multiple users, Threads, scheduling, media

## 2. Tech stack

- **Frontend:** TanStack Start + React
- **Backend:** TanStack Start server functions / API routes
- **Database / storage:** Neon (serverless PostgreSQL)
- **Language & version:** TypeScript 5 / Node 22
- **Package manager:** npm
- **Hosting / infra:** VPS with systemd and Caddy (ADR-0006)
- **External services / APIs:** Facebook Graph API (Pages), Threads API (Meta); Claude Code CLI on a Claude subscription for content generation (ADR-0001)

## 3. Commands

| Task | Command |
|---|---|
| Install deps | `npm install` |
| Run dev server | `npm run dev` (http://localhost:3000) |
| Unit tests | `npm test` |
| Single test file | `npm test -- src/server/env.test.ts` |
| E2E tests | `npm run e2e` (needs `.env.test`; port 3000 free) |
| Lint | `npm run lint` |
| Type-check | `npm run typecheck` |
| Format | `npm run format` (check: `npm run format:check`) |
| Build | `npm run build` (run: `npm start`) |
| DB migrate | `npm run db:migrate` (new migration: `npm run db:generate`; `.env.test` database: `npm run db:migrate:test`) |

## 4. Testing

- **Unit test framework:** Vitest
- **Unit test location / naming:** colocated `*.test.ts`
- **Coverage target:** N/A
- **E2E test suite needed:** yes
- **E2E framework:** Playwright (Chromium, run serially)
- **E2E scope:** Per task `## E2E scenarios` (user-facing flows)
- **E2E conventions:** specs in `e2e/`; `workers: 1`, `fullyParallel: false`; Playwright starts the dev server with env from `.env.test`. Specs that depend on DB state call `resetDb()` (`e2e/fixtures/db.ts`, also `seedPost()`) in `beforeEach`. `e2e/fixtures/auth.ts` is a stub until admin-access/002.

Rules:
- Every ticket ships with unit tests covering its acceptance criteria.
- If E2E is enabled, user-facing flow changes must add or update E2E tests.
- Never skip, weaken, or delete a test just to make it pass.

## 5. Git workflow

- **Base branch:** `develop` (PRs target this branch)
- **Branch naming:** `feature/<feature>-<NNN>-<desc>`
- **Commit convention:** Conventional Commits: `feat(scope): ...`
- **PR rules:** PR to `develop`; no CI or branch protection yet
- **Merge method:** Squash, delete branch after merge

## 6. Tickets

- **Ticket system:** Task files under `docs/tasks/`, tracked in `docs/features/progress.md`
- **Ticket ID format:** `<feature>/<NNN>`, e.g. `admin-access/001`
- **Definition of done:** Every item in the task's `## Completion checklist` is ticked

## 7. Code conventions

- **Folder structure:** `src/routes/` (file-based routes), `src/components/`, `src/server/` (server-only: env, startup, gate, `plugins/`, `db/`), `e2e/` (specs, `fixtures/`), `migrations/`, `docs/`
- **Style / lint rules:** ESLint (`eslint.config.js`) + Prettier (`.prettierrc.json`)
- **Naming:** Standard TypeScript naming
- **Error handling / logging:** Server functions return typed error results; log to the console, never secrets
- **API style:** TanStack Start server functions, plus `/api` server routes

## 8. UI / design

- **Design system / component library:** N/A (plain CSS)
- **Visual style:** Minimal plain CSS
- **Accessibility target:** WCAG 2.1 AA
- **Supported devices / browsers:** Latest desktop and mobile browsers

## 9. Environments & secrets

- **Environments:** local, test, VPS
- **Env file:** copy `.env.example` to `.env` (local) and `.env.test` (E2E)
- Never commit secrets or `.env` files.

---

## Documentation

All docs live under `docs/`: `adr/`, `architecture/`, `diagram/`, `features/` (feature specs + `progress.md`), `tasks/{feature-name}/`.
**Always use the `docs-placement` skill** when creating, moving, or updating docs, or when a feature or task status changes.

---

## Agent workflow

This project ships five subagents in `.claude/agents/`:

1. **`business-analyst`** (Opus): analyzes a raw requirement, finds gaps and open questions, and breaks it into features and small tasks with acceptance criteria. It writes them to `docs/features/`, `docs/tasks/`, and `progress.md`. It does not write code.
2. **`business-analyst-reviewer`** (Opus): reviews the requirement analysis, feature specs, tasks, and `progress.md` for gaps, testability, sizing, and traceability, and returns prioritized comments. It does not edit files.
3. **`developer`**: implements one task end to end (backend + frontend), writes unit tests, and runs the checks in §3. E2E tests belong to `tester`.
4. **`tester`** (Haiku): writes or updates the E2E suite for a task, runs it in a real browser, and reports which tests passed or failed. It edits test files only.
5. **`reviewer`** (Opus): reviews the changes against the task's acceptance criteria and returns prioritized comments. It does not edit code.

Typical flow:
1. **New requirement:** run **`/requirement-breakdown <requirement>`** (workflow in `.claude/workflows/requirement-breakdown.js`). It creates a `docs/` branch with `github-flow start`, loops `business-analyst` → `business-analyst-reviewer` 5 times (each round the analyst addresses the 🔴 Must fix and 🟡 Should fix comments), runs a final analyst pass and a `docs-placement` structure check, then commits, opens a PR, and merges it with `github-flow finish`. The user answers the open questions, then the docs are updated.
2. **Implement a task:** pick the next `Todo` task from `docs/features/progress.md` and run **`/implement-ticket <task file>`** (workflow in `.claude/workflows/implement-ticket.js`). It runs these steps:
   1. **`github-flow start`**: sync the base branch (§5), create the task branch, and set the task `In progress`.
   2. **Implement and review, up to 3 rounds:** `developer` implements, `reviewer` comments, and `developer` fixes the 🔴 Must fix and 🟡 Should fix comments.
   3. **E2E, up to 3 cycles:** `tester` writes or updates the E2E suite from the task's `## E2E scenarios` and runs it in a real browser (if E2E is enabled in §4). Each case is reported as passed or failed, with evidence. Failures go back to step 2.
   4. **Completion checklist:** every feature and task has a `## Completion checklist`, and a ticket is `Done` only when every item is ticked. Each item has an owner (`[developer]`, `[tester]`, `[reviewer]`). The developer ticks its own items after verifying them, plus the `[reviewer]` items once a review is clean. The tester ticks the `[tester]` items when every E2E case passes. Whoever ticks the last item sets `Done`. `docs-placement` then syncs the feature and `progress.md`.
   5. **`github-flow finish`**: gate on a fully ticked checklist, tests, and CI, then commit, PR to the base branch, and merge. If any checklist item is unticked, E2E still fails, a 🔴 comment is unresolved, or a check fails, the workflow stops before the PR and leaves the branch for follow-up.
