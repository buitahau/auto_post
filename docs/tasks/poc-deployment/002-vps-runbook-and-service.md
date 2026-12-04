# 002. VPS runbook, systemd service and complete env example

- **Feature:** [poc-deployment](../../features/poc-deployment.md)
- **Status:** Todo
- **Assignee:** Unassigned
- **Depends on:** 001
- **Branch / PR:** Not started

## Description
Write the repo artefacts needed to deploy: the runbook, the systemd unit, a Caddy example, and a complete `.env.example`. Everything here can be written and verified in the repo without access to the VPS. The live deployment and its checks are task 003.

## Acceptance criteria
- [ ] AC1 (feature AC4, AC8): `docs/architecture/vps-deployment.md` covers every FR4 topic, including the exact steps to log in to Claude Code as the app's OS user on the VPS (without `--bare` and without any API key) and how to tell that the login expired (`not_authenticated` errors). Its env section sets `TRUST_PROXY=true`, explains that this is safe only because Node binds to 127.0.0.1 behind Caddy, and says the EnvironmentFile must not contain `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN` or `ANTHROPIC_BASE_URL`.
- [ ] AC2 (feature AC5): `deploy/auto-post.service` runs as the Claude-logged-in user with `HOME` set, `Environment=NODE_ENV=production` (in the unit itself, not only in the EnvironmentFile, so the production safety checks always apply), `EnvironmentFile`, `Restart=on-failure`, `WantedBy=multi-user.target`; the app binds to `127.0.0.1` (`HOST=127.0.0.1`).
- [ ] AC3: `deploy/Caddyfile.example` reverse-proxies the domain to `127.0.0.1:<PORT>` with automatic HTTPS.
- [ ] AC4 (feature AC6): A unit test fails if any key in the env schema is missing from `.env.example`.
- [ ] AC5 (feature AC8): A unit test fails if `.env.example` or `deploy/` contains `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN` or `ANTHROPIC_BASE_URL` as a set variable.

## Implementation notes
- Files: `docs/architecture/vps-deployment.md` (use the docs-placement architecture template), `deploy/auto-post.service`, `deploy/Caddyfile.example`, `.env.example`, README link to the runbook.
- Claude Code stores its login under the user's home (for example `~/.claude`); the service must use the same user and `HOME`, otherwise the CLI looks unauthenticated.
- `PATH` in the unit must include the directory of the `claude` binary (nvm installs are per-user), or set `CLAUDE_BIN` to an absolute path.
- Add `HOST` (default `127.0.0.1`) and `PORT` to the env schema.
- The runbook ends with a "First deployment checklist" that task 003 follows step by step. It includes the step: `systemctl show auto-post -p Environment` includes `NODE_ENV=production`.
- `NODE_ENV=production` turns on the production safety checks: refusing `CLAUDE_RUNNER=fake` and `FACEBOOK_CLIENT=fake`, rejecting `ENABLE_TEST_HOOKS`, and the `Secure` session cookie. The runbook explains this.

## Unit tests
- AC2: a test parses the unit file and asserts `User`, `Environment=HOME`, `Environment=NODE_ENV=production`, `EnvironmentFile`, `Restart=on-failure` and `WantedBy=multi-user.target` are present.
- AC4: env schema keys vs `.env.example` keys.
- AC5: no Anthropic API variables set in `.env.example` or `deploy/*`.

## E2E scenarios
N/A — documentation and config files only; no user-facing flow. The deployed app is checked manually in task 003.

## Completion checklist
- [ ] [developer] Every acceptance criterion implemented and ticked in `## Acceptance criteria`
- [ ] [developer] Unit tests written for every AC and passing
- [ ] [developer] Lint, type-check, and build pass
- [ ] [developer] Runbook linked from README and from the feature spec
- [ ] [developer] Unit file sets `Environment=NODE_ENV=production` and the runbook checklist verifies it
- [ ] [tester] E2E — N/A: no user-facing flow in this task (confirmed)
- [ ] [reviewer] Reviewed; no unresolved 🔴 Must fix or 🟡 Should fix comments
