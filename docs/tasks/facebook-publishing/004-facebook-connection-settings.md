# 004. Facebook connection status on the settings page

- **Feature:** [facebook-publishing](../../features/facebook-publishing.md)
- **Status:** Todo
- **Assignee:** Unassigned
- **Depends on:** 001, admin-access/003
- **Branch / PR:** Not started

## Description
Add a read-only `/settings` page that shows whether Facebook is configured and which Page the token can post to, so the admin catches token problems before publishing. Priority: Should.

## Acceptance criteria
- [ ] AC1 (feature AC10): With a valid token, `/settings` shows "Connected to <Page name> (<page id>)" and the Graph API version in use.
- [ ] AC2 (feature AC10): With an invalid or expired token, it shows the `token_invalid` message from feature AC4.
- [ ] AC3 (feature AC8): With missing config, it shows "Facebook is not configured." and lists which env vars are missing (names only).
- [ ] AC4: The page never shows the token or any part of it, and `getFacebookConnection` is admin-guarded.
- [ ] AC5: A "Check again" button re-runs the check, bypassing the 10-minute Page-name cache.

## Implementation notes
- Route `src/routes/_authed/settings.tsx`; server function `getFacebookConnection()` using `getPage()` from task 001.
- Add "Settings" to the header nav.
- E2E drives the states with `setFakeFacebook(mode)` from facebook-publishing/001 AC7 (`ok`, `token_invalid`, `not_configured`) and resets to `ok` in `afterEach`; no server restart or second webServer is needed.

## Unit tests
- AC1/AC2/AC3: `getFacebookConnection` returns connected / error / not-configured states with mocked client.
- AC4: response object contains no token field; guard rejects anonymous calls.
- AC5: force-refresh bypasses the cache.

## E2E scenarios
- **E2E-1** (AC1): As the admin, I want to open Settings with the fake client configured, so that I see "Connected to" with the Page name.
- **E2E-2** (AC2, AC5): As the admin, I want to open Settings while the fake client is switched to `token_invalid`, so that I see the token message; after switching back to `ok` and clicking "Check again", I see "Connected to".
- **E2E-3** (AC3): As the admin, I want to open Settings while the fake client is switched to `not_configured`, so that I see "Facebook is not configured." and the missing variable names.

## Completion checklist
- [ ] [developer] Every acceptance criterion implemented and ticked in `## Acceptance criteria`
- [ ] [developer] Unit tests written for every AC and passing
- [ ] [developer] Lint, type-check, and build pass
- [ ] [tester] Every E2E scenario automated and passing in a real browser
- [ ] [reviewer] Reviewed; no unresolved 🔴 Must fix or 🟡 Should fix comments
