# 002. Admin login and logout

- **Feature:** [admin-access](../../features/admin-access.md)
- **Status:** Done
- **Assignee:** Unassigned
- **Depends on:** 001
- **Branch / PR:** feature/admin-access-002-login-and-logout

## Description
Add the `/login` page, the login and logout server functions, the signed session cookie, and startup validation of the admin env vars. Route protection for the rest of the app is task 003.

## Acceptance criteria
- [x] AC1 (feature AC2): Valid credentials redirect to `/posts` (a placeholder page is fine until post-review/001) and set a session cookie that is httpOnly, `SameSite=Lax`, and `Secure` when `NODE_ENV=production`.
- [x] AC2 (feature AC3): A wrong username or password shows "Invalid username or password", sets no cookie, and stays on `/login`.
- [x] AC3 (feature AC4): Empty username or password shows "Username and password are required" without calling the credential check.
- [x] AC4 (feature AC5): "Sign out" in the header clears the cookie and redirects to `/login`.
- [x] AC5 (feature AC9): A cookie older than 7 days or with a bad signature is treated as no session by `getSession()`.
- [x] AC6 (feature AC10): Startup fails with a message naming the variable when `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH` or `SESSION_SECRET` is missing, or `SESSION_SECRET` is shorter than 32 characters.

## Implementation notes
- Modules: `src/routes/login.tsx`, `src/server/auth/` (`password.ts` hash/verify with `crypto.scrypt` + `timingSafeEqual`, `session.ts` sign/verify cookie with HMAC-SHA256 or TanStack Start's session helper, `login.ts` / `logout.ts` server functions), header component with "Sign out".
- `src/routes/posts.index.tsx`: heading-only `/posts` placeholder so the AC1 redirect lands on a real page (admin-access/003 moves it under `_authed`, post-review/001 replaces it).
- Add `scripts/hash-password.ts` and an `npm run hash-password` script that prints a value for `ADMIN_PASSWORD_HASH`.
- Session payload: `{ sub: "admin", iat }`; expiry checked server-side from `iat`, not only from the cookie's Max-Age.
- Extend `src/server/env.ts` and `.env.example` with the three new vars.
- Never log the submitted password or the hash.

## Unit tests
- AC1/AC2: `verifyPassword` true for the right password and false for a wrong one; login function returns success only for matching username and password.
- AC3: validation rejects empty fields before verify is called (spy on verify).
- AC4: logout returns a cookie with an expiry in the past.
- AC5: `getSession` returns null for a tampered signature and for `iat` older than 7 days (fake timers).
- AC6: env loader errors name each missing var and reject a 31-character secret.

## E2E scenarios
- **E2E-1** (AC1): As the admin, I want to sign in with the correct username and password, so that I see the posts page.
- **E2E-2** (AC2): As the admin, I want to sign in with a wrong password, so that I see "Invalid username or password" and stay on the login page.
- **E2E-3** (AC3): As the admin, I want to submit the login form with an empty password, so that I see "Username and password are required".
- **E2E-4** (AC4): As the admin, I want to click "Sign out", so that I land on the login page.

## Completion checklist
- [x] [developer] Every acceptance criterion implemented and ticked in `## Acceptance criteria` — AC1–AC6 ticked; 79/79 unit tests · `npm test` · 2026-12-08
- [x] [developer] Unit tests written for every AC and passing — 79/79 passed · `npm test` · 2026-12-08
- [x] [developer] Lint, type-check, and build pass — all exit 0 · `npm run lint && npm run typecheck && npm run build` · 2026-12-08
- [x] [developer] `.env.example` lists `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH`, `SESSION_SECRET` with comments and no real values; `npm run hash-password` documented in README — both done; `.env.example` tests pass and the script prints a `scrypt:` value · `npm test`, `npm run hash-password` · 2026-12-08
- [x] [tester] Every E2E scenario automated and passing in a real browser — 5/5 passed (E2E-1–4 in e2e/admin-access.spec.ts, plus project-skeleton smoke) · `npx playwright test` · 2026-12-08
- [x] [reviewer] Reviewed; no unresolved 🔴 Must fix or 🟡 Should fix comments — approve, 0 🔴 / 0 🟡 · cycle 1
