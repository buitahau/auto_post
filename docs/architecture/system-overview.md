# System overview architecture

- **Last updated:** 2026-12-08
- **Related ADRs:** [ADR-0001](../adr/0001-claude-code-cli-on-subscription.md) · [ADR-0002](../adr/0002-in-process-generation-queue-with-polling.md) · [ADR-0003](../adr/0003-drizzle-orm-with-neon.md) · [ADR-0004](../adr/0004-single-admin-env-credentials-and-signed-cookie.md) · [ADR-0005](../adr/0005-manual-long-lived-facebook-page-token.md) · [ADR-0006](../adr/0006-long-running-node-process-on-vps.md) · [ADR-0007](../adr/0007-nitro-server-and-startup-plugin.md)

## Overview
auto-post is a single-admin POC that turns a topic into a Facebook post. The admin types a topic, the server asks Claude to write the post through the Claude Code CLI on the owner's subscription, the admin reviews and edits the draft, and then publishes it to one Facebook Page through the Graph API. It is one TanStack Start app (UI and server in the same Node process) backed by a Neon Postgres database, running on a VPS where the Claude CLI is already logged in. Threads publishing is planned but not part of the POC.

Diagrams: [system context and request flow](../diagram/system-context.md) · [post lifecycle](../diagram/post-lifecycle.md)

## Components
| Component | Responsibility | Tech |
|---|---|---|
| Web UI | `/login`, `/posts`, `/posts/new`, `/posts/<id>`, `/settings`; polls a generating post every 3 s | TanStack Start routes, React, TanStack Query (polling) |
| Auth middleware | Global guards: function middleware for server functions, request middleware for server routes. Anonymous → redirect to `/login` or HTTP 401. Server routes must live under `/api/` and protected pages under `src/routes/_authed/`; allowlists are in `src/server/auth/allowlist.ts`. Login rate limit (5 failures / 15 min / IP) | Signed httpOnly cookie, `crypto.scrypt` hash, in-memory counter |
| Server functions | `login`, `logout`, `getSession`, `createPostFromTopic`, `getPost`, `retryGeneration`, `listPosts`, `updatePostContent`, `discardPost`, `regeneratePost`, `restorePreviousDraft`, `publishPost`, `getFacebookConnection` | TanStack Start server functions |
| Post lifecycle guard | Single `transitionPost` table of allowed status changes; anything else → HTTP 409. Conditional `UPDATE … WHERE status = …` so concurrent requests can't double-transition | `src/server/posts/` (status union in `src/shared/post-status.ts`), Drizzle, Postgres |
| Startup hook | Runs once per process before any request: env validation, `select 1`, mark orphaned `generating` / `publishing` posts as interrupted, refuse fake clients and test hooks in production, warn if Anthropic API credentials are set | `src/server/startup.ts`, started by a Nitro plugin (`src/server/plugins/startup.ts`) and awaited by a request middleware (`src/start.ts`) |
| Agent (`src/server/agent/`) | Versioned prompt template, FIFO queue (1 concurrent run), runner selection (`CLAUDE_RUNNER=cli|fake`), CLI error mapping | Node `child_process.spawn` |
| Claude Code CLI | Writes the post text | `claude -p --output-format json`, tools/MCP disabled, empty temp cwd |
| Facebook client | Publish to Page feed, read permalink, read Page name; maps Graph errors to app codes (`FACEBOOK_CLIENT=graph|fake`) | `fetch`, pinned Graph API version, 30 s timeout |
| Health endpoint | `GET /api/health` (public): DB, CLI binary, Facebook configured; cached 30 s | Server route |
| Database | Stores posts and their status | Neon serverless Postgres |
| Reverse proxy | Public HTTPS termination; Node binds to `127.0.0.1` | Caddy |
| Process manager | Runs the app as the Claude-logged-in OS user, restarts on failure and on boot | systemd (`deploy/auto-post.service`) |

## Data flow
1. **Sign in.** The admin posts credentials to `login`. On success the server sets a signed, stateless session cookie (7 days). Every later request passes through the global auth guards.
2. **Generate.** `createPostFromTopic` inserts a `posts` row with status `generating`, enqueues the post id, and redirects the browser to `/posts/<id>`, which polls `getPost` every 3 seconds. The queue runs one CLI process at a time: the runner spawns `claude -p` with no shell, passes the prompt on stdin, and waits up to 180 s (`CLAUDE_TIMEOUT_MS`). A CLI that has printed its result but not exited is killed after a 3 s grace period and the result is used. On success the trimmed text is saved and status becomes `draft`; on failure the status becomes `generation_failed` with an `error_code` (`cli_not_found`, `not_authenticated`, `usage_limit`, `timeout`, `invalid_output`, `unknown`, `generation_interrupted`).
3. **Review.** `listPosts` pages through posts by status. `updatePostContent` saves edits with optimistic concurrency: the client sends the `updated_at` it loaded and a stale save is rejected. Discard, regenerate and restore move the post through the lifecycle guard.
4. **Publish.** After a confirm dialog, `publishPost` atomically moves `draft`/`publish_failed` → `publishing` (a second request gets 409, so Facebook is called at most once), calls `POST /<version>/<page-id>/feed`, then stores `facebook_post_id`, `facebook_permalink`, `published_at` and sets `published`. Errors set `publish_failed` with a mapped code; a timeout after sending becomes `publish_unknown_result` and retry requires the admin to confirm they checked the Page. Publishing never retries automatically.
5. **Recovery.** The queue and in-flight publish calls live in memory. On startup, every `generating` post becomes `generation_interrupted` and every `publishing` post becomes `publish_interrupted`. On load, a post not queued or in flight in this process is marked interrupted after 10 min (`generating`) or 5 min (`publishing`).

The allowed status changes are defined in [post-lifecycle](../diagram/post-lifecycle.md).

## Data model
One table, `posts` (created in ai-post-generation/003):

| Column | Type | Notes |
|---|---|---|
| `id` | uuid pk | |
| `topic` | text not null | 3–1000 chars |
| `content` | text null | Draft/published text, ≤ 63,206 code points; kept during regenerate so it can be restored |
| `status` | text not null | Check constraint: `generating`, `generation_failed`, `draft`, `publishing`, `publish_failed`, `published`, `discarded` |
| `error_code`, `error_message` | text null | Cleared on each new attempt |
| `generation_attempts` | int not null default 0 | |
| `prompt_version` | text null | Version of the prompt template used |
| `generation_meta` | jsonb null | Duration, model, attempt |
| `facebook_post_id`, `facebook_permalink` | text null | Set on publish |
| `published_at` | timestamptz null | |
| `created_at`, `updated_at` | timestamptz not null | `date_trunc('milliseconds', now())` so values round-trip through a JS `Date`; `updated_at` is the optimistic-concurrency token |

Index: `(status, created_at desc)` for the filtered, paged list.

No session, user, or rate-limit tables: the session is a signed cookie and the login rate-limit counter is in memory.

## Integrations
- **Claude Code CLI** ([ADR-0001](../adr/0001-claude-code-cli-on-subscription.md)): headless `claude -p` using the subscription login of the app's OS user. Never `--bare`. The child env is an allowlist (`HOME`, `PATH`, `LANG`/`LC_*`, `TMPDIR`, `CLAUDE_CONFIG_DIR`); `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN` and `ANTHROPIC_BASE_URL` are never passed, so usage can't switch to paid API billing. Model is the CLI default unless `CLAUDE_MODEL` is set.
- **Facebook Graph API** ([ADR-0005](../adr/0005-manual-long-lived-facebook-page-token.md)): one Page (`FB_PAGE_ID`) with a long-lived Page token (`pages_manage_posts`, `pages_read_engagement`). Calls: `POST /<v>/<page-id>/feed`, `GET /<v>/<post-id>?fields=permalink_url`, `GET /<v>/<page-id>?fields=name`. The Meta app stays in Development mode.
- **Neon** ([ADR-0003](../adr/0003-drizzle-orm-with-neon.md)): Postgres via `DATABASE_URL`; separate branches for dev, test and the VPS.
- **Threads API:** not in the POC.

### Environment variables
| Group | Variables |
|---|---|
| Core | `DATABASE_URL`, `NODE_ENV`, `TRUST_PROXY`, `ENABLE_TEST_HOOKS` (non-production only) |
| Auth | `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH`, `SESSION_SECRET` (≥ 32 chars) |
| Agent | `CLAUDE_BIN`, `CLAUDE_MODEL`, `CLAUDE_TIMEOUT_MS`, `CLAUDE_RUNNER`, `FAKE_RUNNER_DELAY_MS` (fake runner only) |
| Facebook | `FB_PAGE_ID`, `FB_PAGE_ACCESS_TOKEN`, `FB_GRAPH_API_VERSION`, `FB_TIMEOUT_MS`, `FACEBOOK_CLIENT` |

All are listed in `.env.example`, which a unit test checks against the env loader schema.

## Non-functional concerns
- **Security.** Every route and server function except `/login`, `login`, `getSession` and `/api/health` requires a session, enforced globally so new endpoints are protected by default. The topic reaches the CLI only via stdin with tools and MCP disabled in an empty temp dir, so prompt injection can't touch the host. Secrets (Page token, session secret, DB URL) stay server-side and are never logged or passed to the CLI. Content is rendered as text, never HTML. Fake runners, fake Facebook clients and test hooks are refused when `NODE_ENV=production`.
- **Reliability.** One process, so the generation queue, in-flight publish set and rate limiter are in memory and lost on restart; the startup hook and stale-on-load rules move orphaned posts to a retryable failed state. Publish is at-most-once from the app's side (atomic status transition, no automatic retry); uncertain outcomes are surfaced to the admin.
- **Performance.** Redirect after submit < 1 s; draft visible < 5 s after the CLI finishes; CLI timeout 180 s; Graph timeout 30 s; post list < 1 s with 1,000 rows; health check < 2 s and cached 30 s.
- **Scalability.** Deliberately single-process and single-admin ([ADR-0002](../adr/0002-in-process-generation-queue-with-polling.md), [ADR-0006](../adr/0006-long-running-node-process-on-vps.md)). Horizontal scaling would need a durable queue, shared rate limiting, and API-key billing.
- **Observability.** Logs to journald. Generation logs post id, duration, exit code and error code, never full CLI output on success. `/api/health` reports `db`, `claudeCli` and `facebookConfigured` with no secrets or paths.
- **Compliance.** Using a personal Claude subscription is acceptable only while the subscriber is the only user ([ADR-0001](../adr/0001-claude-code-cli-on-subscription.md)).
