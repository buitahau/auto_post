# 003. First live deployment on the VPS

- **Feature:** [poc-deployment](../../features/poc-deployment.md)
- **Status:** Blocked — Waiting for VPS access and domain (user decision 2026-12-04)
- **Assignee:** Unassigned (the user, or a developer the user gives VPS access to)
- **Depends on:** 002, and all Must tasks of admin-access, ai-post-generation, post-review and facebook-publishing
- **Branch / PR:** Not started

## Description
Deploy the app on the VPS by following the task 002 runbook, then prove it works: HTTPS, health `ok`, restart behaviour, and a real post generated with the subscription-logged-in Claude CLI. **Precondition:** this needs SSH access with sudo to the VPS and a domain with a DNS record pointing to it. The agents may not have these. If they are unavailable, set Status `Blocked` with the note "Waiting for VPS access and domain" and hand the runbook checklist to the user, who performs the steps and pastes the evidence.

## Acceptance criteria
- [ ] AC1 (feature AC4): Following the runbook, the app is reachable over HTTPS on the chosen domain and `/api/health` returns `ok`.
- [ ] AC2 (feature AC5): `systemctl kill` of the process, and separately a VPS reboot, bring the app back within 30 seconds as the Claude-logged-in user.
- [ ] AC3 (feature AC4): Signed in on the VPS URL, the admin generates one post with `CLAUDE_RUNNER=cli` and gets a draft from the subscription CLI; the service's EnvironmentFile has no `ANTHROPIC_*` credentials and the startup log has no API-credential warning.
- [ ] AC4 (feature AC8, admin-access AC8): With `TRUST_PROXY=true`, 5 failed logins from one client don't block a sign-in from a different client IP.
- [ ] AC5: Any gap found in the runbook while deploying is fixed in `docs/architecture/vps-deployment.md` in the same PR.

## Implementation notes
- Follow the runbook's "First deployment checklist" exactly; don't improvise steps that aren't in it (fix the runbook instead, AC5).
- Evidence to paste into the checklist: `curl -sS https://<domain>/api/health` output, `systemctl status` before and after the kill/reboot with timestamps, the post id and `generation_meta.durationMs` of the generated draft, and a screenshot of the draft page.
- Never run `claude logout`. If the CLI on the VPS reports `not_authenticated`, log in again as the app's OS user per the runbook.

## Unit tests
N/A — operational task; no new code. Code-level checks live in tasks 001 and 002.

## E2E scenarios
N/A — manual acceptance, see checklist. Feature E2E-2 is performed here by hand on the VPS URL; the automated suite targets local only.

## Completion checklist
- [ ] [developer] Precondition met (VPS SSH access with sudo and a domain), or Status set to `Blocked` with a note
- [ ] [developer] AC1: HTTPS and `/api/health` `ok` on the VPS (evidence: curl output, `systemctl show auto-post -p Environment` showing `NODE_ENV=production`, date) — performed by the user or a developer with access
- [ ] [developer] AC2: kill and reboot tests passed within 30 seconds (evidence: `systemctl status` timestamps)
- [ ] [developer] AC3 / feature E2E-2: real draft generated on the VPS with the subscription CLI (evidence: post id, duration, screenshot)
- [ ] [developer] AC4: rate limiter keyed on the real client IP behind Caddy (evidence noted)
- [ ] [developer] AC5: runbook updated for any gaps found (or "none found" noted)
- [ ] [developer] Lint, type-check, and build pass on the deployed commit
- [ ] [tester] E2E — N/A: manual acceptance only (confirmed)
- [ ] [reviewer] Reviewed (runbook changes and evidence); no unresolved 🔴 Must fix or 🟡 Should fix comments
