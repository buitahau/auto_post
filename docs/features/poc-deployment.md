# POC deployment on the VPS

- **Slug:** `poc-deployment`
- **Status:** Todo
- **Ticket:** N/A — ticket system not defined yet (CLAUDE.md §6 is TBD)
- **Tasks:** [docs/tasks/poc-deployment/](../tasks/poc-deployment/)
- **Related ADRs / architecture:** Runbook to be written at `docs/architecture/vps-deployment.md` (task 002); live deployment in task 003. [ADR-0006](../adr/0006-long-running-node-process-on-vps.md), [system-overview](../architecture/system-overview.md).

## Summary
Runs the POC on the VPS where the Claude Code CLI is already logged in, as a long-running Node process under that same OS user, behind HTTPS, with a health check. This is needed because the agent depends on the CLI's local login, so the app can't run on serverless hosting.

## User stories
- As the admin, I want the app running on our VPS over HTTPS so that I can create and publish posts from any browser.
- As the operator, I want a health check that tells me whether the database and the Claude CLI are available so that I can spot a broken deployment quickly.
- As the operator, I want a step-by-step runbook so that I can deploy, update, and re-login Claude without guessing.

## Requirements
### Functional
- FR1: `GET /api/health` (no auth) returns 200 with status `ok` when the DB answers `select 1` within 1 second and the Claude CLI binary runs (`claude --version`); otherwise 503 with status `degraded` and per-check results (`db`, `claudeCli`, `facebookConfigured`). Results are cached for 30 seconds, so repeated calls (the endpoint is public) spawn no extra process and run no extra query. With `CLAUDE_RUNNER=fake` (tests only, refused in production) the CLI check reports `skipped` and does not count toward `degraded`.
- FR2: The health response contains no secrets, tokens, connection strings, or file paths.
- FR3: A systemd unit file in the repo (`deploy/auto-post.service`) runs the built app as the OS user that is logged in to Claude, with `HOME` set to that user's home, `Environment=NODE_ENV=production` (so the production safety checks for fake runners, test hooks and the `Secure` cookie always apply), `EnvironmentFile` for secrets, `Restart=on-failure`, and start on boot.
- FR4: A runbook `docs/architecture/vps-deployment.md` covers: prerequisites (Node 22, Claude CLI installed and logged in as the app user, Neon database, Meta app + Page token, domain), env vars, install/build/migrate/start, HTTPS reverse proxy example, updating to a new version, re-logging Claude when the subscription login expires, rotating the Facebook token, and rollback. The env section sets `TRUST_PROXY=true` (safe only because Node binds to 127.0.0.1 behind Caddy) and states that the EnvironmentFile must NOT contain `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN` or `ANTHROPIC_BASE_URL` (the app ignores them and logs a warning, but they signal a misconfiguration).
- FR5: `.env.example` lists every env var used by all features with a one-line description.
### Non-functional
- Security: only the reverse proxy is exposed publicly; the Node port binds to `127.0.0.1`; HTTPS only.
- Performance: the health check answers within 2 seconds even when the DB is down (1 s DB timeout, 1 s CLI timeout).
- Abuse resistance: the public health check is cached for 30 seconds, so it can't be used to spawn processes or burn Neon compute.
- Operability: logs go to journald; nothing logs secrets.

## Acceptance criteria
- [ ] AC1: Given the DB is reachable and the CLI is installed, when `GET /api/health` is called, then it returns 200 with status `ok` and each check `ok`, within 2 seconds. Given `CLAUDE_RUNNER=fake`, then `claudeCli` is `skipped` and the status is still `ok` when the DB is reachable.
- [ ] AC2: Given the DB is unreachable or the CLI is missing, when `GET /api/health` is called, then it returns 503 with status `degraded` and the failing check marked `error`, within 2 seconds.
- [ ] AC3: Given an anonymous caller, when `GET /api/health` is called, then it answers without a session and the body contains no secret values, connection strings or file paths.
- [ ] AC4: Given the runbook and a VPS that meets its prerequisites, when the operator follows it, then the app is reachable over HTTPS, `/api/health` returns `ok`, and a real post can be generated with the subscription CLI on that VPS.
- [ ] AC5: Given the systemd unit, when the Node process is killed or the VPS reboots, then the app is running again within 30 seconds as the Claude-logged-in user.
- [ ] AC6: Given `.env.example`, when compared with the env loader schema, then every variable in the schema appears in `.env.example` (checked by a unit test).
- [ ] AC7: Given `/api/health` was called less than 30 seconds ago, when it is called again, then the cached result is returned and no process is spawned and no DB query runs.
- [ ] AC8: Given the runbook, when the operator reads its env section, then it sets `TRUST_PROXY=true`, explains why that is safe only behind Caddy with Node on 127.0.0.1, and forbids `ANTHROPIC_API_KEY` / `ANTHROPIC_AUTH_TOKEN` / `ANTHROPIC_BASE_URL` in the EnvironmentFile.

## E2E scenarios
- **E2E-1** (AC1, AC3): As an anonymous visitor, I want to open `/api/health` in the browser (E2E server runs with `CLAUDE_RUNNER=fake`, so `claudeCli` is `skipped`), so that I see a JSON response with status `ok` and no secrets. The real-CLI `ok` path is covered by unit tests and the VPS run in task 003.
- **E2E-2** (AC4): As the admin, I want to sign in on the deployed VPS URL and generate a post, so that I see a draft created by the subscription CLI on the VPS (manual acceptance run in task 003, done by whoever has VPS access, recorded as evidence; not part of the automated suite).

## Out of scope
- CI/CD pipelines, containers, multiple environments beyond local and the VPS.
- Monitoring/alerting services, log shipping, backups beyond what Neon provides.
- Horizontal scaling (the in-memory queue and rate limiter assume a single process).

## UI / UX notes
N/A — no UI beyond the JSON health endpoint; the runbook is a document for the operator.

## API / data changes
- New endpoint `GET /api/health` (unauthenticated) returning `status` and `checks` fields.
- New files: `deploy/auto-post.service`, `docs/architecture/vps-deployment.md`, completed `.env.example`.
- No schema changes.

## Open questions
1. Which reverse proxy and domain? Recommended default: Caddy with automatic HTTPS on a subdomain the user owns. Assumption: Caddy.
2. Process manager? Recommended default: systemd. Assumption: systemd.
3. How are updates deployed? Recommended default: manual `git pull`, install, build, migrate, restart, as in the runbook. Assumption: manual.
4. Separate Neon branches for dev, test and the VPS? Recommended default: yes, one each. Assumption: three branches.
5. Should the health check verify the Claude login (which may use quota) rather than just the binary? Recommended default: binary only; login problems show up as `not_authenticated` on generation. Assumption: binary only.
6. Is the OS user that is logged in to Claude on the VPS a dedicated user or a personal account? Recommended default: a dedicated non-root user (for example `autopost`) that runs both `claude` login and the app. Assumption: dedicated user; the user may need to log in to Claude again as that user.
7. Live deployment needs SSH (sudo) access to the VPS and a domain/DNS record, which the agents may not have. Recommended default: the user (or a developer they give access to) performs task 003 by following the runbook and pastes the evidence; the task is `Blocked` until then. **Decision (confirmed by the user, 2026-12-04):** VPS access and a domain are not available yet; task 003 stays `Blocked` and local development goes first. The user performs task 003 when access is ready.

## Completion checklist
- [ ] [developer] All tasks in [docs/tasks/poc-deployment/](../tasks/poc-deployment/) are `Done`
- [ ] [developer] Every acceptance criterion (AC1–AC8) is met and ticked
- [ ] [tester] E2E-1 passes in a real browser
- [ ] [developer] E2E-2 recorded as a manual acceptance run on the VPS with evidence (task 003; performed by the user or a developer with VPS access)
- [ ] [developer] App deployed on the VPS and `/api/health` returns `ok` over HTTPS (evidence noted)
- [ ] [developer] Open questions resolved; adopted defaults recorded as `Assumption:`
- [ ] [developer] `progress.md`, related ADRs, and architecture docs are up to date
