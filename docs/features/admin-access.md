# Admin access

- **Slug:** `admin-access`
- **Status:** Done
- **Ticket:** N/A — ticket system not defined yet (CLAUDE.md §6 is TBD)
- **Tasks:** [docs/tasks/admin-access/](../tasks/admin-access/)
- **Related ADRs / architecture:** [ADR-0003](../adr/0003-drizzle-orm-with-neon.md), [ADR-0004](../adr/0004-single-admin-env-credentials-and-signed-cookie.md), [ADR-0007](../adr/0007-nitro-server-and-startup-plugin.md), [system-overview](../architecture/system-overview.md). Lifecycle: [post-lifecycle](../diagram/post-lifecycle.md)

## Summary
Sets up the application skeleton (TanStack Start, Neon, test tooling) and restricts the whole app to a single admin who signs in with credentials configured on the server. This matters because every action in the POC either spends the owner's Claude subscription quota or posts publicly to the Facebook Page, so no anonymous visitor may reach any page or server function.

## User stories
- As the admin, I want to sign in with a username and password so that only I can generate and publish posts to our Facebook Page.
- As the admin, I want to sign out so that someone else using the same browser can't publish posts.
- As the Page owner, I want anonymous visitors blocked from every page and server function so that nobody else can use up the Claude subscription quota or post to the Page.
- As a developer, I want a working project skeleton with database and test tooling so that every later task starts from the same base.

## Requirements
### Functional
- FR1: Project skeleton: TanStack Start + React + TypeScript app, Neon Postgres connection via `DATABASE_URL`, migration tooling, one server-startup hook that runs once per process (env validation, DB check, and the startup steps other features register), unit test runner, E2E runner running serially with DB seed/reset fixtures, lint, type-check, and a `.env.example`.
- FR2: Login page at `/login` with username and password fields.
- FR3: Credentials come from server env vars `ADMIN_USERNAME` and `ADMIN_PASSWORD_HASH` (a password hash, never a plain password). There is no sign-up and no in-app password change.
- FR4: Successful login creates a signed session cookie (httpOnly, `SameSite=Lax`, `Secure` in production) signed with `SESSION_SECRET`, valid for 7 days from login.
- FR5: Sign out clears the session and returns to `/login`.
- FR6: Every route except `/login` and `/api/health` redirects anonymous visitors to `/login?redirect=<path>`. After login the admin returns to that path. Only same-origin relative paths are accepted as `redirect`. `/` has no page of its own: it redirects a signed-in admin to `/posts` and an anonymous visitor to `/login`.
- FR7: Every server function and API route except `login`, `getSession` and health returns HTTP 401 for anonymous callers and performs no side effect. This is enforced by two global guards (function middleware for server functions, request middleware for server routes), so new endpoints are protected by default.
- FR8: Login is rate-limited: after 5 failed attempts from one IP within 15 minutes, further attempts are rejected until the window ends. Behind the reverse proxy the client IP is the right-most `X-Forwarded-For` entry (the one the proxy appended), used only when `TRUST_PROXY=true`. For E2E only, when `ENABLE_TEST_HOOKS=true` (rejected in production) an `X-Test-Client-Ip` header sets the limiter key, so the rate-limit test can't lock out the rest of the suite.
- FR9: The server refuses to start if `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH`, `SESSION_SECRET` or `DATABASE_URL` is missing, and names the missing variable.
### Non-functional
- Security: password comparison is constant-time via the hash verify function; the error message never reveals which field was wrong; no secret is ever included in the client bundle or logs.
- Security: `SESSION_SECRET` must be at least 32 characters; shorter values fail startup.
- Accessibility: the login form has visible labels, works with keyboard only, and announces errors to screen readers (`aria-live`). Assumption: basic WCAG 2.1 AA (CLAUDE.md §8 is TBD).
- Maintainability: the skeleton's commands are written into CLAUDE.md §3 so later tasks can run them.

## Acceptance criteria
- [x] AC1: Given a fresh clone with `.env` filled from `.env.example`, when the install, dev, unit-test and E2E commands are run, then the app starts, connects to Neon (a `select 1` succeeds at startup), and the sample unit test and E2E smoke test pass. — startup `select 1` logged, 145/145 unit and 14/14 E2E on the existing install (fresh-install steps verified in task 001) · `npm test`, `npm run e2e` · 2026-12-08
- [x] AC2: Given valid credentials, when the admin submits the login form, then they land on `/posts` and the response sets a session cookie that is httpOnly, `SameSite=Lax`, and `Secure` when `NODE_ENV=production`. — cookie flag tests (incl. Secure in production) and E2E sign-in pass · `npm test`, `npm run e2e` · 2026-12-08
- [x] AC3: Given a wrong username or wrong password, when the form is submitted, then the page shows "Invalid username or password", stays on `/login`, and sets no session cookie. — unit and E2E pass · `npm test`, `npm run e2e` · 2026-12-08
- [x] AC4: Given an empty username or password, when the form is submitted, then the page shows "Username and password are required" and no login request reaches the credential check. — unit and E2E pass · `npm test`, `npm run e2e` · 2026-12-08
- [x] AC5: Given a signed-in admin, when they click "Sign out", then the session cookie is cleared, they land on `/login`, and opening `/posts` again (including via the browser back button) redirects to `/login`. — E2E sign-out passes; back button showed `/login` in a browser check · task 003 · 2026-12-08
- [x] AC6: Given an anonymous visitor, when they open any app route other than `/login` and `/api/health`, then they are redirected to `/login?redirect=<path>`, and after a successful login they land on `<path>`. An absolute or external `redirect` value is ignored and the admin lands on `/posts`. Opening `/` sends a signed-in admin to `/posts` and an anonymous visitor to `/login`. — route and redirect tests pass; confirmed in a browser check · `npm test` · 2026-12-08
- [x] AC7: Given an anonymous caller, when any server function or API route other than login and health is called directly, then it returns HTTP 401 and makes no database write, no Claude CLI call and no Facebook call. — guard integration tests pass; built server answers an anonymous server-function call with 401 (no Claude or Facebook code exists yet; the guards cover it by default) · `npm test`, curl · 2026-12-08
- [x] AC8: Given 5 failed login attempts from one IP within 15 minutes, when a 6th attempt is made (even with correct credentials), then it is rejected with "Too many attempts. Try again in 15 minutes." and no session is created. Other IPs are unaffected; an `X-Test-Client-Ip` header is honoured only when `ENABLE_TEST_HOOKS=true` and never in production. — limiter tests pass; 6th attempt rejected in a browser, other IP unaffected on the built server · `npm test` · 2026-12-08
- [x] AC9: Given a session created more than 7 days ago, or a cookie with an invalid signature, when any protected route is opened, then the request is treated as anonymous. — expired and tampered session tests pass; bad cookie on `/posts` redirects to `/login` · `npm test`, curl · 2026-12-08
- [x] AC10: Given any of `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH`, `SESSION_SECRET`, `DATABASE_URL` missing (or `SESSION_SECRET` shorter than 32 characters), when the server starts, then it exits with a non-zero code and an error naming the variable (in dev, every request returns 503 until fixed), and there is no default password fallback. — built server exits 1 naming the variable for each of the four and for a short secret · `node .output/server/index.mjs` · 2026-12-08

## E2E scenarios
- **E2E-1** (AC1, AC6): As a developer, I want to run the E2E smoke test against a freshly started app, so that I see `/` load without console errors (the placeholder page before task 003; the login page or `/posts` after it).
- **E2E-2** (AC2): As the admin, I want to sign in with the correct username and password, so that I see the post list page.
- **E2E-3** (AC3): As the admin, I want to sign in with a wrong password, so that I see "Invalid username or password" and stay on the login page.
- **E2E-4** (AC4): As the admin, I want to submit the login form with an empty password, so that I see "Username and password are required".
- **E2E-5** (AC5): As the admin, I want to sign out and then press the browser back button, so that I see the login page instead of the post list.
- **E2E-6** (AC6): As an anonymous visitor, I want to open `/posts/new` directly, so that I am sent to the login page and, after signing in, land on the new-post form.
- **E2E-7** (AC6): As an anonymous visitor, I want to open `/login?redirect=https://example.com`, so that after signing in I land on `/posts`, not the external site.
- **E2E-8** (AC8): As someone guessing the password from a unique test client IP, I want to fail 5 times and then try a 6th time, so that I see "Too many attempts. Try again in 15 minutes." while the admin can still sign in from the default client.
- **E2E-9** (AC6): As an anonymous visitor, I want to open `/`, so that I see the login page; after signing in, opening `/` shows the post list.

## Out of scope
- Multiple admin accounts, roles, or user management.
- Sign-up, password reset, password change in the UI, 2FA, OAuth / "Log in with Facebook".
- Persistent audit log of logins.

## UI / UX notes
- `/login`: centered card with app name, Username, Password, "Sign in" button; inline error area above the button (`aria-live="polite"`); button disabled while submitting.
- A header on every protected page shows the app name, links "Posts" and "New post", and a "Sign out" button.
- Assumption: plain, minimal styling; component library is TBD (CLAUDE.md §8), so tasks must not depend on a specific library.

## API / data changes
- New env vars: `DATABASE_URL`, `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH`, `SESSION_SECRET`, `TRUST_PROXY`, `ENABLE_TEST_HOOKS` (non-production only) (all listed in `.env.example`).
- New modules: `src/server/startup.ts` (`runStartup`, `registerStartupStep`), `src/server/auth/allowlist.ts`, E2E fixtures `e2e/fixtures/db.ts` (`resetDb`, `seedPost`) and `e2e/fixtures/auth.ts`.
- Server functions: `login(username, password)`, `logout()`, `getSession()`.
- No database tables: the session is a signed, stateless cookie; the rate-limit counter is in memory (resets on restart, acceptable for a single-process POC).
- A small script (for example `npm run hash-password`) prints a hash for `ADMIN_PASSWORD_HASH`.

## Open questions
1. One admin or several? Recommended default: one admin configured by env vars. Assumption: single admin.
2. How should the admin sign in: app password, Facebook login, or only VPS-level protection (VPN / SSH tunnel / reverse-proxy basic auth)? Recommended default: app password plus HTTPS. Assumption: app password.
3. Session length? Recommended default: 7 days absolute, no sliding renewal. Assumption: 7 days.
4. Is the app reachable from the public internet? Recommended default: yes, over HTTPS behind a reverse proxy; that is why auth is mandatory. Assumption: public over HTTPS.
5. Language/runtime, package manager, test frameworks (CLAUDE.md §2–§4 are TBD). Recommended default: TypeScript 5 on Node 22, npm, Vitest for unit tests (colocated `*.test.ts`), Playwright for E2E. Assumption: these defaults, E2E enabled.
6. DB access and migration library. Recommended default: Drizzle ORM + drizzle-kit with the `@neondatabase/serverless` driver. Assumption: Drizzle. Suggest an ADR.
7. Password hash algorithm. Recommended default: Node's built-in `crypto.scrypt` (no native dependency). Assumption: scrypt.

## Completion checklist
- [x] [developer] All tasks in [docs/tasks/admin-access/](../tasks/admin-access/) are `Done` — 001, 002, 003 all `Done` · 2026-12-08
- [x] [developer] Every acceptance criterion (AC1–AC10) is met and ticked — AC1–AC10 ticked above · 2026-12-08
- [x] [tester] All E2E scenarios (E2E-1 to E2E-9) pass in a real browser — 14/14 tests passed: E2E-1 is the smoke spec `e2e/project-skeleton.spec.ts`, E2E-2 to E2E-9 are covered in `e2e/admin-access.spec.ts` (E2E-6 lands on the `/posts/new` placeholder until ai-post-generation/004 adds the form) · `npx playwright test` · 2026-12-08
- [x] [developer] Open questions resolved; adopted defaults recorded as `Assumption:` — questions 1–7 each record an `Assumption:` · checked in this spec · 2026-12-08
- [x] [developer] CLAUDE.md §2–§4 commands and tooling filled in from the skeleton (task 001) — §3 and §4 filled · admin-access/001 · 2026-12-08
- [x] [developer] `progress.md`, related ADRs, and architecture docs are up to date — progress.md and system-overview updated; ADR-0004 already covers the decisions · 2026-12-08
