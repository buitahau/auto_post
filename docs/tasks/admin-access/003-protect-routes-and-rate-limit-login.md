# 003. Protect all routes and server functions, rate-limit login

- **Feature:** [admin-access](../../features/admin-access.md)
- **Status:** Done
- **Assignee:** Unassigned
- **Depends on:** 002
- **Branch / PR:** `feature/admin-access-003-protect-routes-rate-limit`

## Description
Make every page, server function and server route (`/api/*`) require the admin session, except `/login`, the `login` / `getSession` server functions, and `/api/health`. Support a safe redirect after login, and rate-limit failed logins per IP in a way the E2E suite can test without locking itself out.

## Acceptance criteria
- [x] AC1 (feature AC6): An anonymous visit to any route other than `/login` and `/api/health` redirects to `/login?redirect=<path>`; after login the admin lands on `<path>`.
- [x] AC2 (feature AC6): A `redirect` value that is absolute, protocol-relative (`//`), or not starting with `/` is ignored and the admin lands on `/posts`.
- [x] AC3 (feature AC7): Every server function and every server route returns HTTP 401 to an anonymous caller and performs no side effect. Two global guards enforce this, not per-handler checks: a function middleware whose allowlist is exactly `login` and `getSession`, and a request middleware for server routes whose allowlist is exactly `/api/health`. Any new server function or API route is therefore protected by default.
- [x] AC4 (feature AC5): After sign out, the back button to a protected page shows the login page (protected responses send `Cache-Control: no-store`).
- [x] AC5 (feature AC8): After 5 failed logins from one client IP within 15 minutes, the next attempt is rejected with "Too many attempts. Try again in 15 minutes." even with correct credentials; a successful login resets that IP's counter. Only when `ENABLE_TEST_HOOKS=true` (never in production), an `X-Test-Client-Ip` header overrides the limiter key, so the rate-limit E2E uses its own IP and never blocks other tests. Otherwise the header is ignored.
- [x] AC6 (feature AC6): `/` redirects a signed-in admin to `/posts` and an anonymous visitor to `/login`; the task 001 placeholder page is removed and the smoke E2E still passes.
- [x] AC7 (feature AC6): `/posts` and `/posts/new` exist as protected placeholder pages (heading only) under the `_authed` layout, so the redirect in AC1 can be tested before the real pages exist.

## Implementation notes
- Use a pathless authenticated layout route (for example `src/routes/_authed.tsx`) whose `beforeLoad` calls `getSession()` and throws a redirect; move protected routes under it.
- Create placeholder routes `src/routes/_authed/posts.index.tsx` (moving the `/posts` placeholder from task 002 under the layout) and `src/routes/_authed/posts.new.tsx`, each a heading only. ai-post-generation/004 replaces `posts.new.tsx` and post-review/001 replaces `posts.index.tsx`. Without them, `/posts/new` would be a not-found route and never reach the layout's `beforeLoad`.
- In TanStack Start, function middleware covers only server functions, not server routes, so register two global middlewares in the Start config:
  - `requireAdmin` as a **global function middleware**, with an allowlist of exactly `login` and `getSession`.
  - `requireAdminRequest` as a **global request middleware**, which also covers server routes under `/api/*`, with an allowlist of exactly `/api/health`. The startup-promise await from admin-access/001 can live in the same request middleware, ahead of the auth check.
  - Keep both allowlists as exported constants in `src/server/auth/allowlist.ts`, so tests can assert them.
  - Don't try to introspect compiled server functions or routes in a unit test. Unit-test the allowlists and the middleware logic, and cover enforcement with integration checks: an anonymous POST to one protected server function and an anonymous GET to one protected `/api/*` route both return 401.
- Rate limiter: an in-memory `Map<ip, timestamps[]>` in `src/server/auth/rate-limit.ts`. The key comes from `clientIp(request)`, which resolves in this order:
  1. `X-Test-Client-Ip`, only when `env.ENABLE_TEST_HOOKS` is true (the env loader from admin-access/001 rejects that flag in production).
  2. When `TRUST_PROXY=true`, the **right-most** `X-Forwarded-For` entry (the one Caddy appended), never the first, which the client can spoof.
  3. Otherwise, the socket address.
- Add `TRUST_PROXY` to `.env.example` with a comment that it is safe only when Node binds to 127.0.0.1 behind the proxy.
- E2E for AC5 sends `X-Test-Client-Ip: 10.99.<random>.<random>` on every request in that spec (Playwright `extraHTTPHeaders` on a dedicated browser context). All other specs send no header and keep the socket IP.
- As built: Start's built and dev servers send a `Response` thrown from function middleware with status 200, so `requireAdmin` also calls `setResponseStatus(401)`. The Vitest integration test can't reproduce this; check the status against a running server.
- As built: the CSRF check runs first and answers an anonymous caller 401 (a signed-in, cross-site call still gets 403).
- As built: the request guard recognises server routes by the `/api/` prefix, so every server route must live there.
- As built: the function allowlist maps each name to its source file, and both must match, so a `login` or `getSession` declared elsewhere is protected. Moving either file means updating `allowlist.ts` (a unit test fails otherwise).
- Edge cases: multiple tabs; a session that expires mid-use (the next server call returns 401 and the UI redirects to `/login`).

## Unit tests
- AC1/AC2: `safeRedirect()` accepts `/posts/new`, rejects `https://x.com`, `//x.com`, `javascript:` and empty values.
- AC3:
  - `requireAdmin` and `requireAdminRequest` return 401 without a session and call the handler with one.
  - The function allowlist equals exactly `['login', 'getSession']`, and the request allowlist equals exactly `['/api/health']`.
  - Integration: an anonymous POST to one protected server function (for example a `listPosts` stub) gets 401 with no side effect, and an anonymous GET to a protected test server route (for example `/api/_guard-probe`, compiled only in tests, or the first real `/api/*` route) gets 401.
- AC4: protected responses carry `Cache-Control: no-store`.
- AC5:
  - The limiter allows 5 failures, blocks the 6th, unblocks after 15 minutes (fake timers), and resets on success.
  - With `TRUST_PROXY=true` and `X-Forwarded-For: 1.1.1.1, 2.2.2.2`, the key is `2.2.2.2`. With `TRUST_PROXY` unset, the header is ignored.
  - With `ENABLE_TEST_HOOKS=true`, `X-Test-Client-Ip: 9.9.9.9` becomes the key. With the flag false, the header is ignored.
- AC6: root route redirect for signed-in and anonymous requests.
- AC7: anonymous request to `/posts` and `/posts/new` redirects to `/login?redirect=<path>`; signed-in request renders the placeholder heading.

## E2E scenarios
Setup: AC5 runs in its own browser context with a unique `X-Test-Client-Ip` (see notes); no other spec is affected by its lockout.
- **E2E-1** (AC1, AC7): As an anonymous visitor, I want to open `/posts/new` directly, so that I am sent to the login page and, after signing in, land on `/posts/new`.
- **E2E-2** (AC2): As an anonymous visitor, I want to open `/login?redirect=https://example.com` and sign in, so that I land on `/posts`, not the external site.
- **E2E-3** (AC4): As the admin, I want to sign out and then press the browser back button, so that I see the login page instead of the posts page.
- **E2E-4** (AC5): As someone guessing the password from a unique test client IP, I want to fail 5 times and try a 6th time, so that I see "Too many attempts. Try again in 15 minutes." while a login from the default client still works afterwards.
- **E2E-5** (AC6): As an anonymous visitor, I want to open `/`, so that I see the login page; after signing in, opening `/` shows the post list.

## Completion checklist
- [x] [developer] Every acceptance criterion implemented and ticked in `## Acceptance criteria` — AC1–AC7 ticked; 145/145 unit tests, plus a throwaway check that anonymous login works on the built and dev servers · `npm test` · 2026-12-08
- [x] [developer] Unit tests written for every AC and passing, including both allowlist tests, the two anonymous-401 integration checks, and the `X-Test-Client-Ip` on/off tests — 145/145 passed, incl. allowlists, anonymous-401 integration checks (`src/server/auth/guards.integration.test.ts`) and header on/off · `npm test` · 2026-12-08
- [x] [developer] Lint, type-check, and build pass — all exit 0 · `npm run lint && npm run typecheck && npm run build` · 2026-12-08
- [x] [developer] `TRUST_PROXY` added to `.env.example` with a comment — added with the 127.0.0.1 warning; `.env.example` tests pass · `npm test` · 2026-12-08
- [x] [tester] Every E2E scenario automated and passing in a real browser; the full suite passes when E2E-4 runs first — 14/14 passed (E2E-1 to E2E-5, all 5 scenarios); E2E-4 also passed run alone first · `npx playwright test` · 2026-12-08
- [x] [reviewer] Reviewed; no unresolved 🔴 Must fix or 🟡 Should fix comments — approve, 0 🔴 / 0 🟡 · cycle 1
