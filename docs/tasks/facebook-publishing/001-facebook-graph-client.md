# 001. Facebook Graph client with error mapping

- **Feature:** [facebook-publishing](../../features/facebook-publishing.md)
- **Status:** Todo
- **Assignee:** Unassigned
- **Depends on:** admin-access/001, admin-access/003 (global `/api/*` guard and login needed for the AC7 test endpoint and its 401 test)
- **Branch / PR:** Not started

## Description
A server-only client for the three Graph calls the POC needs (publish to Page feed, read permalink, read Page name), with config validation, a 30-second timeout, error-code mapping, and a fake client for tests whose Page state E2E can switch at runtime. No user-facing UI.

## Acceptance criteria
- [ ] AC1 (feature AC2): `publishToPage(message)` posts to `/<version>/<page-id>/feed` and returns `{ postId, permalink }`; if the permalink lookup fails, permalink falls back to `https://www.facebook.com/<postId>`.
- [ ] AC2 (feature AC4): Graph error responses map to `token_invalid`, `permission_denied`, `rate_limited`, `duplicate_post`, `facebook_error` exactly as in feature AC4, keeping Facebook's message and `fbtrace_id` for logs.
- [ ] AC3 (feature AC4, AC5): A request exceeding `FB_TIMEOUT_MS` (default 30000) or a network error after sending maps to `publish_unknown_result`; a DNS/connection-refused error before sending maps to `facebook_error` "Couldn't reach Facebook.".
- [ ] AC4 (feature AC8): `isFacebookConfigured()` is false when `FB_PAGE_ID` or `FB_PAGE_ACCESS_TOKEN` is missing; the app starts anyway, and client calls throw `not_configured`.
- [ ] AC5 (feature AC11): `FACEBOOK_CLIENT=fake` returns a fake post id, or the error named by a `fake-fb-fail:<code>` marker in the message; production with `fake` fails startup.
- [ ] AC6: The token never appears in logs, thrown error messages or URLs (sent in the `Authorization: Bearer` header).
- [ ] AC7 (feature AC11): The fake has a Page-state mode, `ok` (default), `token_invalid`, or `not_configured`, switched by `POST /api/test/fake-facebook { mode }`. In `token_invalid`, `getPage()` and `publishToPage()` throw `token_invalid`. In `not_configured`, `isFacebookConfigured()` is false and reports both FB vars as missing. Switching the mode clears the Page-name cache. The endpoint exists only when `ENABLE_TEST_HOOKS=true` and `FACEBOOK_CLIENT=fake`; otherwise it returns 404, and it is admin-guarded like every `/api/*` route.

## Implementation notes
- Files: `src/server/facebook/client.ts`, `errors.ts`, `fake-client.ts`, `index.ts`; extend `src/server/env.ts` and `.env.example` (FR1 vars).
- Use `fetch` with `AbortSignal.timeout`.
- Graph error body shape: `error.code`, `error.error_subcode`, `error.type`, `error.message`, `error.fbtrace_id`.
- `getPage()` for `/settings` (task 004) lives here too.
- Do not add retries.
- Fake mode is read and written through `setFakeMode` / `getFakeMode` in `fake-client.ts` and resets to `ok` on process start. Keep it on `globalThis` (`globalThis.__autoPostFakeFbMode ??= 'ok'`), like the generation queue and the in-flight publish set, so a dev hot reload can't reset it during an E2E run. Route `src/routes/api/test/fake-facebook.ts` validates `mode` with zod and returns 400 for unknown values. One server serves the whole suite, so "not configured" scenarios don't need a second webServer with the FB vars unset.
- E2E fixture `e2e/fixtures/fake-facebook.ts` exports `setFakeFacebook(mode)` (a signed-in API request). Specs that change the mode reset it to `ok` in `afterEach`.
- The fake `getPage()` returns `{ id: FB_PAGE_ID ?? 'fake-page', name: 'Fake Test Page' }` in `ok` mode.

## Unit tests
- AC1: mocked fetch success; permalink fallback when the second call fails.
- AC2: one fixture per error class (190, 10, 200, 4, 17, 32, 613, 506, unknown).
- AC3: timeout via fake timers; network error kinds.
- AC4: config check with each var missing.
- AC5: fake success and each fake error; production refusal.
- AC6: logger spy and thrown errors never contain the token string.
- AC7: each mode changes `getPage()`, `publishToPage()` and `isFacebookConfigured()` as specified; switching clears the cache; the endpoint returns 404 when `ENABLE_TEST_HOOKS` is false or `FACEBOOK_CLIENT=graph`, 400 for an unknown mode, and 401 when anonymous.

## E2E scenarios
N/A — server-only module and a test-only endpoint with no user-facing flow; the fake modes are exercised end to end by task 002 E2E-5 and task 004 E2E-2/E2E-3.

## Completion checklist
- [ ] [developer] Every acceptance criterion implemented and ticked in `## Acceptance criteria`
- [ ] [developer] Unit tests written for every AC and passing
- [ ] [developer] Lint, type-check, and build pass
- [ ] [developer] FR1 env vars added to `.env.example` with comments and no real values
- [ ] [tester] E2E — N/A: no user-facing flow in this task (confirmed)
- [ ] [reviewer] Reviewed; no unresolved 🔴 Must fix or 🟡 Should fix comments
