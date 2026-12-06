# Pre-flight checklist

- **Last updated:** 2026-12-07
- **Related ADRs:** [ADR-0001](../adr/0001-claude-code-cli-on-subscription.md) · [ADR-0003](../adr/0003-drizzle-orm-with-neon.md) · [ADR-0004](../adr/0004-single-admin-env-credentials-and-signed-cookie.md) · [ADR-0005](../adr/0005-manual-long-lived-facebook-page-token.md) · [ADR-0006](../adr/0006-long-running-node-process-on-vps.md)

## Overview
This page lists everything you need to prepare before and during implementation of the POC, taken from every feature spec and task in [progress.md](../features/progress.md). Each item says **which task first needs it**, so you don't have to prepare everything on day one. Items marked ✅ were checked on the dev machine on 2026-12-06.

Readiness at a glance:

| Area | Needed by | State |
|---|---|---|
| [1. Decisions](#1-decisions-to-make) | admin-access/001 | ✅ Done (suggestions accepted 2026-12-07) |
| [2. Local dev machine](#2-local-dev-machine) | admin-access/001 | ✅ Mostly ready |
| [3. GitHub](#3-github) | admin-access/001 | ✅ Ready (1 optional upgrade) |
| [4. Neon database](#4-neon-database) | admin-access/001 | ⏳ To do |
| [5. Admin credentials](#5-admin-credentials) | admin-access/002 | ⏳ To do |
| [6. Claude subscription login](#6-claude-subscription-login) | ai-post-generation/002 | ✅ Ready locally |
| [7. Facebook Page and Meta app](#7-facebook-page-and-meta-app) | facebook-publishing/002 (manual check) | ⏳ To do |
| [8. VPS and domain](#8-vps-and-domain) | poc-deployment/003 | ⏳ Blocked: not available yet |

## 1. Decisions to make
Needed by **admin-access/001**. `CLAUDE.md` still has `TBD` fields, and the `developer` agent and `github-flow` read them. Answer each one, or write `N/A`.

- [x] **§1 Target users and out of scope.** Suggested: "single owner (POC)"; out of scope: multiple users, Threads, scheduling, media.
- [x] **§2 Language, package manager, hosting.** The specs assume TypeScript 5 on Node 22, npm, a VPS with systemd and Caddy, and the Claude Code CLI as the LLM provider.
- [ ] **§3 Commands.** admin-access/001 fills these in once the skeleton exists. Nothing to prepare.
- [x] **§4 Testing.** The specs assume Vitest (colocated `*.test.ts`), **E2E enabled** with Playwright on Chromium, run serially. Choose a coverage target, or `N/A`.
- [x] **§5 Git workflow.** Branch naming (suggested `feature/<feature>-<NNN>-<desc>`), commit convention (Conventional Commits, already in use), PR rules, and merge method (squash with branch deletion, already in use).
- [x] **§6 Tickets.** Ticket system and ID format. The tasks use `<feature>/<NNN>`, for example `admin-access/001`.
- [x] **§7–§9 Conventions, UI, and environments.** Component library (or plain CSS), accessibility target (the specs assume WCAG 2.1 AA), supported browsers, and environments (local, test, VPS).
- [x] **Accept or change ADR-0002 to ADR-0006.** They are `Proposed`: in-process queue, Drizzle, single-admin auth, manual Facebook token, and VPS hosting. The tasks are written against them.

## 2. Local dev machine
Needed by **admin-access/001**.

- [x] ✅ Node 22 (`v22.23.5`, via nvm)
- [x] ✅ npm (`10.9.9`)
- [x] ✅ git
- [x] ✅ `openssl`, for generating `SESSION_SECRET`
- [x] ✅ Playwright Chromium in `~/.cache/ms-playwright`. If the Playwright version pinned by the skeleton needs a newer build, run `npx playwright install chromium`.
- [ ] Port **3000** is free. The Playwright `webServer` and the dev server use `http://localhost:3000`.

## 3. GitHub
Needed by **admin-access/001**. Every task goes through `github-flow`.

- [x] ✅ Remote `origin` is set to `github.com/buitahau/auto_post`
- [x] ✅ `gh` is logged in
- [x] ✅ The `develop` branch exists and is the PR base
- [ ] Optional: upgrade `gh`. The installed version is `2.4.0` (2022), which predates `gh pr checks --watch`. `github-flow` falls back to polling, but a current `gh` is smoother.
- [ ] Optional: CI and branch protection. Neither is set up today, so `github-flow finish` merges as soon as the PR is mergeable. A CI workflow (lint, type-check, unit tests) would gate merges. If you want one, add it as a separate task.

## 4. Neon database
Needed by **admin-access/001**. Its checklist requires `npm run db:migrate` to succeed against a Neon dev branch. Migrations are applied to dev and test from ai-post-generation/003.

- [ ] Create a Neon account and one project (choose a region close to the VPS).
- [ ] Create **three branches** (poc-deployment Open question 4):

  | Branch | Used by | Env file | Notes |
  |---|---|---|---|
  | `dev` | `npm run dev`, manual testing | `.env` | Your working data |
  | `test` | Playwright E2E and DB-backed unit tests | `.env.test` | **Gets `TRUNCATE posts` before every E2E spec.** Never point it at real data. |
  | `vps` (or `main`) | The deployed app | VPS EnvironmentFile | Production data |

- [ ] Copy each branch's **connection string** (`postgresql://…?sslmode=require`) for `DATABASE_URL`. Keep both the pooled and the direct (unpooled) string. drizzle-kit migrations generally work best on the direct one, and admin-access/001 decides which to use.
- [ ] Never commit these strings. They go only in `.env`, `.env.test` and the VPS EnvironmentFile.

## 5. Admin credentials
Needed by **admin-access/002**.

- [ ] Choose the admin **username** (`ADMIN_USERNAME`).
- [ ] Choose a strong **password**. You don't store it anywhere: once task 002 lands, `npm run hash-password` prints the value for `ADMIN_PASSWORD_HASH` (scrypt).
- [ ] Generate `SESSION_SECRET` (at least 32 characters): `openssl rand -base64 48`. Use a **different** secret on the VPS.
- [ ] For `.env.test`, use throwaway credentials. The E2E fixtures sign in with them.

## 6. Claude subscription login
Needed by **ai-post-generation/002**. Its manual checks run the real CLI. ai-post-generation/004 needs it for a manual draft run.

- [x] ✅ Claude Code CLI installed locally (`2.1.336`), with a login present under `~/.claude`
- [x] ✅ `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN` and `ANTHROPIC_BASE_URL` are **not** set in your shell. Keep it that way: they would switch the CLI to paid API billing ([ADR-0001](../adr/0001-claude-code-cli-on-subscription.md)).
- [ ] Confirm the login is your **subscription** (Pro or Max), not an API-key console login. Run `/status` inside `claude`.
- [ ] Be aware of subscription usage limits. The agent workflows (`/implement-ticket`) and the app's own generations share the same quota.
- [ ] **Never run `claude logout`** on the dev machine or the VPS. The agent workflow itself runs on this login. To test "not logged in", the tasks point `HOME` at an empty temp dir.

## 7. Facebook Page and Meta app
facebook-publishing/001 works entirely with the fake client. The real token is first needed for the **manual publish in facebook-publishing/002**, which publishes **one real post**. You need these before that task can be `Done`.

- [ ] A **Facebook Page** you are an admin of. Use a **test Page**, not the real brand Page, for development: the manual checks post publicly.
- [ ] A **Meta developer account** at developers.facebook.com.
- [ ] A **Meta app** (Business type), left in **Development mode**. No App Review is needed while an app admin posts to a Page they manage ([ADR-0005](../adr/0005-manual-long-lived-facebook-page-token.md)).
- [ ] A **long-lived Page access token** with `pages_manage_posts` and `pages_read_engagement`:
  1. In Graph API Explorer, select your app and generate a **user** token with those two permissions (plus `pages_show_list`).
  2. Exchange it for a **long-lived user token** (`GET /oauth/access_token?grant_type=fb_exchange_token&client_id=<app-id>&client_secret=<app-secret>&fb_exchange_token=<short-token>`).
  3. Call `GET /me/accounts` with the long-lived user token, and copy your Page's `id` and `access_token`.
  4. Paste it into the Access Token Debugger and check that **Expires** is `Never` and the scopes are listed.
- [ ] Record the values for the env files:
  - `FB_PAGE_ID`: the Page id
  - `FB_PAGE_ACCESS_TOKEN`: the Page token (secret)
  - `FB_GRAPH_API_VERSION`: the latest stable version on the day you implement facebook-publishing/001, for example `v2X.0`
- [ ] Keep the app secret and the tokens out of git and chat. Changing your Facebook password or removing the app's permissions invalidates the token, and you then repeat the steps above.

## 8. VPS and domain
Needed by **poc-deployment/003**, which is `Blocked` until these exist. poc-deployment/002 (runbook and unit file) doesn't need them.

- [ ] A VPS with **SSH access and sudo**, running a recent Linux (for example Ubuntu 22.04+), with ports **80 and 443** open.
- [ ] A **domain or subdomain** with a DNS `A` (or `AAAA`) record pointing to the VPS. Caddy needs it to get the HTTPS certificate.
- [ ] A **dedicated non-root OS user** (for example `autopost`) that runs both `claude` login and the app ([ADR-0006](../adr/0006-long-running-node-process-on-vps.md)).
- [ ] As that user: Node 22, the Claude Code CLI, and a **subscription login** (`claude`, then `/login`; open the printed URL in your own browser). Check that `claude -p "hi"` answers without any `ANTHROPIC_*` vars set.
- [ ] Caddy installed on the VPS (the runbook from poc-deployment/002 gives the Caddyfile).
- [ ] The Neon **`vps` branch** connection string, a **new** `SESSION_SECRET`, the admin credentials, and the Facebook values, ready for the EnvironmentFile.

## Environment variables by environment
The full list is in `.env.example` once the tasks land. This table shows what you have to supply yourself.

| Variable | `.env` (local dev) | `.env.test` (E2E) | VPS EnvironmentFile | Source |
|---|---|---|---|---|
| `DATABASE_URL` | Neon `dev` | Neon `test` | Neon `vps` | §4 |
| `ADMIN_USERNAME` | yours | throwaway | yours | §5 |
| `ADMIN_PASSWORD_HASH` | `npm run hash-password` | `npm run hash-password` | `npm run hash-password` | §5 |
| `SESSION_SECRET` | random | random | **different** random | §5 |
| `CLAUDE_RUNNER` | `cli` (or `fake`) | `fake` | `cli` (fake refused in production) | §6 |
| `FAKE_RUNNER_DELAY_MS` | – | `1500` | – | task 001 |
| `CLAUDE_BIN` | default `claude` | – | absolute path if nvm (`/home/autopost/.nvm/.../bin/claude`) | §6, §8 |
| `FACEBOOK_CLIENT` | `fake` until §7 is done, then `graph` | `fake` | `graph` | §7 |
| `FB_PAGE_ID`, `FB_PAGE_ACCESS_TOKEN`, `FB_GRAPH_API_VERSION` | test Page | – (fake) | real or test Page | §7 |
| `ENABLE_TEST_HOOKS` | `false` | `true` | **unset** (rejected in production) | – |
| `TRUST_PROXY` | `false` | `false` | `true` (Node on 127.0.0.1 behind Caddy) | §8 |
| `NODE_ENV` | `development` | `development` | `production` (set in the systemd unit) | – |
| `ANTHROPIC_API_KEY` / `_AUTH_TOKEN` / `_BASE_URL` | **never** | **never** | **never** | ADR-0001 |

Optional, with defaults: `CLAUDE_MODEL`, `CLAUDE_TIMEOUT_MS` (180000), `FB_TIMEOUT_MS` (30000), `HOST` (127.0.0.1), `PORT`.

## Minimum to start today
To run `/implement-ticket` on **admin-access/001**, you only need:
1. §1 decisions answered in `CLAUDE.md` (at least §2, §4 and §5).
2. A Neon project with `dev` and `test` branches and their connection strings (§4).

Everything else can be prepared in parallel before the task that first needs it.
