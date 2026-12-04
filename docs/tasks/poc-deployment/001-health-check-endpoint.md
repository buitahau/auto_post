# 001. Health check endpoint

- **Feature:** [poc-deployment](../../features/poc-deployment.md)
- **Status:** Todo
- **Assignee:** Unassigned
- **Depends on:** ai-post-generation/002, facebook-publishing/001, admin-access/003 (request-middleware allowlist that AC3 is verified against)
- **Branch / PR:** Not started

## Description
Add `GET /api/health`, an unauthenticated endpoint that reports whether the database and the Claude CLI binary are available and whether Facebook is configured.

## Acceptance criteria
- [ ] AC1 (feature AC1): All checks pass gives 200 with status `ok` and `checks` of `db: ok`, `claudeCli: ok`, `facebookConfigured: true|false`, within 2 seconds.
- [ ] AC2 (feature AC2): DB down or CLI missing gives 503 with status `degraded` and the failing check `error`; each check has a 1-second timeout.
- [ ] AC3 (feature AC3): No session needed; the body contains no secret values, connection strings, or paths; the route is exempt from the auth guard only through the request-middleware allowlist (the allowlist test from admin-access/003 asserts it contains exactly `/api/health`).
- [ ] AC4: Facebook not being configured does not make the status `degraded` (it is reported only).
- [ ] AC5 (feature AC7): Check results are cached in memory for 30 seconds; repeated calls within that window spawn no process and run no DB query. Concurrent calls while a check is running share the same in-flight check.
- [ ] AC6 (feature AC1): When `CLAUDE_RUNNER=fake` (never allowed in production), the CLI check is not run and `claudeCli` is reported as `skipped`, which does not count toward `degraded`; so the E2E suite gets `ok` on machines without the Claude CLI.

## Implementation notes
- Route `src/routes/api/health.ts` (TanStack Start server route).
- DB check reuses the `select 1` check from admin-access/001 (`src/server/startup.ts`); CLI check runs `CLAUDE_BIN --version` via `execFile` with a timeout (never through the agent queue, so it isn't blocked by a running generation).
- Set `Cache-Control: no-store` (the 30-second cache is server-side only).
- Cache: store `{ result, expiresAt }` plus the in-flight promise in module scope; the clock is injectable for tests.

## Unit tests
- AC1: all-ok response shape and 200.
- AC2: DB timeout and CLI `ENOENT` each give 503 with the right check marked.
- AC3: body serialised with a secret-looking env present contains none of it.
- AC4: missing Facebook config keeps status `ok`.
- AC5: with fake timers, two calls 10 s apart spawn `claude --version` and query the DB once; a call at 31 s runs both again; two concurrent calls share one check.
- AC6: with `CLAUDE_RUNNER=fake`, `execFile` is never called, `claudeCli` is `skipped`, and with the DB ok the status is `ok` / 200; with `CLAUDE_RUNNER=cli` and `ENOENT` it is `degraded`.

## E2E scenarios
- **E2E-1** (AC1, AC3, AC6): As an anonymous visitor, I want to open `/api/health` in the browser (E2E server runs with `CLAUDE_RUNNER=fake`), so that I see a JSON response with status `ok`, `db: ok`, `claudeCli: skipped`, and no secrets.

## Completion checklist
- [ ] [developer] Every acceptance criterion implemented and ticked in `## Acceptance criteria`
- [ ] [developer] Unit tests written for every AC and passing
- [ ] [developer] Lint, type-check, and build pass
- [ ] [tester] Every E2E scenario automated and passing in a real browser
- [ ] [reviewer] Reviewed; no unresolved 🔴 Must fix or 🟡 Should fix comments
