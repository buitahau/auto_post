# 002. Publish a draft to the Facebook Page

- **Feature:** [facebook-publishing](../../features/facebook-publishing.md)
- **Status:** Todo
- **Assignee:** Unassigned
- **Depends on:** 001, post-review/002
- **Branch / PR:** Not started

## Description
Add the "Publish to Facebook" button, confirm dialog and `publishPost` server function for the happy path: atomic move to `publishing`, one Graph call, save the result, show the published state.

## Acceptance criteria
- [ ] AC1 (feature AC1): "Publish to Facebook" on a `draft` with content opens a dialog with the Page name and first 200 characters; Cancel / Escape changes nothing.
- [ ] AC2 (feature AC2): Confirming publishes; the post becomes `published` with `facebook_post_id`, `facebook_permalink`, `published_at`; the page shows "Published", the time and "View on Facebook" (new tab), and the text is read-only.
- [ ] AC3 (feature AC3): The `draft`/`publish_failed` to `publishing` transition is a single conditional update; concurrent or repeated calls get 409 and the client is called exactly once.
- [ ] AC4 (feature AC7): Publish from any other status returns 409; publish with empty content returns 400; neither calls Facebook. Unsaved edits must be saved first (the dialog says "Save your changes before publishing." and disables Publish while dirty).
- [ ] AC5 (feature AC8): When Facebook isn't configured, the button is disabled with "Facebook is not configured." and `publishPost` returns 503.

## Implementation notes
- Server function `publishPost(id)` in `src/server/posts/publish.ts`: `transitionPost(id, ['draft','publish_failed'], 'publishing', { error_code: null, error_message: null })`, call client, then `transitionPost(id, ['publishing'], 'published', { facebook_post_id, facebook_permalink, published_at })`. Error handling to `publish_failed` is completed in task 003; here, map any client error to `publish_failed` with the code and message so no post is left in `publishing`.
- The Page name for the dialog comes from `getPage()` (cache it in memory for 10 minutes); if that call fails, the dialog shows the Page id.
- Shared `ConfirmDialog` at `src/components/confirm-dialog.tsx` (accessible: focus trap, Escape closes, labelled title). This task owns it: build it here unless post-review/003 was implemented first, in which case reuse it. Neither task waits for the other.
- Track in-flight publishes in a module-level `Set<postId>` (`isPublishInFlight(id)`), added before the Graph call and removed in `finally`; task 003 uses it for stale recovery. Keep the Set on `globalThis` (`globalThis.__autoPostPublishInFlight ??= new Set()`) so a dev HMR re-evaluation can't empty it while a publish is still running.
- Server-side content checks use the shared `countChars` helper (ai-post-generation/001): empty gives 400, over 63,206 code points gives 400.
- E2E uses `FACEBOOK_CLIENT=fake`. E2E-5 switches the fake to `not_configured` with `setFakeFacebook('not_configured')` (facebook-publishing/001 AC7) and resets it to `ok` afterwards. Drafts are seeded with `resetDb()` / `seedPost()` from admin-access/001.

## Unit tests
- AC2: success path stores id, permalink, time and sets `published`.
- AC3: two concurrent `publishPost` calls: one succeeds, one gets 409, client mock called once.
- AC4: 409 for each non-publishable status; 400 for empty content; client not called. The publish dialog with `isDirty=true` shows "Save your changes before publishing." and the Publish button is disabled; with `isDirty=false` it is enabled.
- AC5: 503 when not configured.
- AC1: dialog preview truncation to 200 characters; `ConfirmDialog` calls nothing on Cancel or Escape.
- AC3: `isPublishInFlight` is true during the call and false after success and after failure.

## E2E scenarios
- **E2E-1** (AC1): As the admin, I want to click "Publish to Facebook" and then Cancel, so that the post is still a draft.
- **E2E-2** (AC2): As the admin, I want to publish a draft and confirm, so that I see "Published", the time, and a "View on Facebook" link, and the text is read-only.
- **E2E-3** (AC3): As the admin, I want to double-click the confirm button, so that the post is published once.
- **E2E-4** (AC4): As the admin, I want to try publishing with unsaved edits, so that I am told to save my changes first.
- **E2E-5** (AC5): As the admin, I want to open a draft while the fake Facebook client is switched to `not_configured`, so that I see the Publish button disabled with "Facebook is not configured.".

## Completion checklist
- [ ] [developer] Every acceptance criterion implemented and ticked in `## Acceptance criteria`
- [ ] [developer] Unit tests written for every AC and passing
- [ ] [developer] Lint, type-check, and build pass
- [ ] [developer] Manual publish of one real post to the test Page with `FACEBOOK_CLIENT=graph` succeeded (post id noted)
- [ ] [tester] Every E2E scenario automated and passing in a real browser
- [ ] [reviewer] Reviewed; no unresolved 🔴 Must fix or 🟡 Should fix comments
