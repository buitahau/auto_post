# Facebook publishing

- **Slug:** `facebook-publishing`
- **Status:** Todo
- **Ticket:** N/A — ticket system not defined yet (CLAUDE.md §6 is TBD)
- **Tasks:** [docs/tasks/facebook-publishing/](../tasks/facebook-publishing/)
- **Related ADRs / architecture:** [post-lifecycle](../diagram/post-lifecycle.md). [ADR-0005](../adr/0005-manual-long-lived-facebook-page-token.md), [system-overview](../architecture/system-overview.md).

## Summary
After review, the admin publishes a draft as a text post to one configured Facebook Page through the Facebook Graph API, then sees a link to the live post. Failures (expired token, missing permission, rate limit, network) are shown in plain language and can be retried without creating duplicate posts.

## User stories
- As the admin, I want to publish a reviewed draft to our Facebook Page with one confirmed click so that I don't have to copy and paste into Facebook.
- As the admin, I want a link to the published post so that I can check how it looks on Facebook.
- As the admin, I want a clear reason and a Retry when publishing fails so that I can fix the problem (for example renew the token) and try again.
- As the Page owner, I want each draft published at most once so that followers never see duplicate posts from a double click.
- As the admin, I want to see which Page the app is connected to and whether the token works so that I find token problems before I publish.

## Requirements
### Functional
- FR1: Configuration via env: `FB_PAGE_ID`, `FB_PAGE_ACCESS_TOKEN` (long-lived Page token with `pages_manage_posts` and `pages_read_engagement`), `FB_GRAPH_API_VERSION` (pinned, for example the latest stable version at implementation time), `FB_TIMEOUT_MS` (default 30000), `FACEBOOK_CLIENT` (`graph` default, or `fake`).
- FR2: "Publish to Facebook" is shown for `draft` and `publish_failed` posts with non-empty content. It opens a confirm dialog naming the Page and showing the first 200 characters.
- FR3: On confirm the post moves atomically to `publishing`; the server calls `POST /<version>/<page-id>/feed` with `message = content`; on success it stores `facebook_post_id`, `facebook_permalink` and `published_at` and sets `published`.
- FR4: A second publish request while one is in flight, or after success, is rejected with 409 and does not call Facebook.
- FR5: Graph errors map to codes and messages (see AC4); the post moves to `publish_failed`, content is kept and stays editable.
- FR6: A timeout or network error after the request was sent maps to `publish_unknown_result` with a warning that the post may already be on the Page.
- FR7: On server start, every post in `publishing` becomes `publish_failed` with code `publish_interrupted` and the same "may already be on the Page" warning, regardless of age. When a post is loaded, it is marked `publish_interrupted` only if it is `publishing`, has no publish call in flight in this process, and was last updated more than 5 minutes ago.
- FR8: Published posts are read-only and show "View on Facebook" (opens the permalink in a new tab) and the published time.
- FR9: If `FB_PAGE_ID` or `FB_PAGE_ACCESS_TOKEN` is missing, the app still runs; Publish is disabled with "Facebook is not configured." and the server rejects publish calls.
- FR10 (Should): `/settings` shows the connected Page name and id when the token works, or the mapped error when it doesn't.
- FR11: A fake client (`FACEBOOK_CLIENT=fake`) supports tests and is refused when `NODE_ENV=production`. When `ENABLE_TEST_HOOKS=true` (non-production only), a test endpoint switches the fake's Page state between `ok`, `token_invalid` and `not_configured`, so E2E covers those states against one running server.
### Non-functional
- Security: the Page token is used only on the server, never sent to the browser, never logged (including in error objects and Graph URLs); requests send it in the `Authorization` header or POST body, not in a logged query string.
- Reliability: Graph calls time out after 30 seconds; no automatic retries for publish (avoids duplicate posts).
- Performance: the result is visible within 2 seconds after Facebook responds.
- Compliance: the post content is whatever the admin approved; the Meta app stays in Development mode for the POC (see Open question 3).

## Acceptance criteria
- [ ] AC1: Given a `draft` with content, when the admin clicks "Publish to Facebook", then a dialog shows the Page name and the first 200 characters; clicking Cancel or pressing Escape changes nothing and calls no API.
- [ ] AC2: Given the dialog, when the admin confirms and Facebook returns a post id, then the post is `published` with `facebook_post_id`, `facebook_permalink` and `published_at` saved, the page shows "Published" with a working "View on Facebook" link, and the text is read-only with no Publish button.
- [ ] AC3: Given a publish in progress or completed, when another publish request arrives for the same post (double click, second tab, direct call), then it gets 409 "This post is already being published or was published." and Facebook is called exactly once.
- [ ] AC4: Given Facebook returns an error, when publishing, then the post is `publish_failed` and shows: OAuth error / code 190 → `token_invalid` "The Facebook Page token is invalid or expired. Update FB_PAGE_ACCESS_TOKEN on the server."; code 10 or 200–299 → `permission_denied` "The app doesn't have permission to post to this Page."; code 4, 17, 32 or 613 → `rate_limited` "Facebook rate limit reached. Try again later."; code 506 → `duplicate_post` "Facebook rejected this as a duplicate of a recent post."; any other → `facebook_error` with Facebook's message; a connection failure before the request is sent (DNS error, connection refused) → `facebook_error` "Couldn't reach Facebook.".
- [ ] AC5: Given a timeout (30 s) or a network failure after the request was sent, when publishing, then the post is `publish_failed` with `publish_unknown_result` and the warning "We couldn't confirm the result. Check the Facebook Page before retrying, the post may already be live."
- [ ] AC6: Given a `publish_failed` post, when the admin edits (optional) and clicks "Retry publish" and confirms, then the flow is as in AC2.
- [ ] AC7: Given a post in any status other than `draft` / `publish_failed`, or with empty content, when publish is called, then it returns 409 (or 400 for empty content) and Facebook is not called. Given unsaved edits in the editor, when the admin opens the Publish dialog, then it shows "Save your changes before publishing." and Publish is disabled.
- [ ] AC8: Given `FB_PAGE_ID` or `FB_PAGE_ACCESS_TOKEN` missing, when a draft is opened, then Publish is disabled with "Facebook is not configured." and a direct publish call returns 503; generation and review still work.
- [ ] AC9: Given posts in `publishing`, when the server starts (the shared startup hook from admin-access/001, once per process, before any request is handled), then all of them become `publish_failed` with code `publish_interrupted` and the AC5 warning. Given a `publishing` post with no publish call in flight in this process and last updated more than 5 minutes ago, when it is loaded, then it becomes `publish_interrupted` too; a post whose publish call is still in flight is never marked. For both `publish_unknown_result` and `publish_interrupted`, Retry requires ticking "I checked the Page, publish again".
- [ ] AC10 (Should): Given a valid token, when the admin opens `/settings`, then it shows "Connected to <Page name> (<page id>)"; given an invalid token, it shows the AC4 `token_invalid` message.
- [ ] AC11: Given `FACEBOOK_CLIENT=fake`, when not in production, then no network call is made and the fake result (success or a chosen error) is used; in production startup fails. Given `ENABLE_TEST_HOOKS=true`, when the fake mode is switched to `token_invalid` or `not_configured`, then publishing and `/settings` behave as for a real expired token or missing config; the switch endpoint returns 404 when test hooks are off.

## E2E scenarios
E2E runs with `FACEBOOK_CLIENT=fake` and `ENABLE_TEST_HOOKS=true`; "expired token" and "not configured" states are set with the fake-mode endpoint (task 001 AC7), and posts are seeded with the admin-access/001 DB fixtures. A real Page post is verified manually (see completion checklist).
- **E2E-1** (AC1): As the admin, I want to click "Publish to Facebook" and then Cancel, so that the post is still a draft.
- **E2E-2** (AC2): As the admin, I want to publish a draft and confirm, so that I see "Published", the published time, and a "View on Facebook" link, and the text is read-only.
- **E2E-3** (AC3): As the admin, I want to double-click the confirm button, so that the post is published once and no error about a duplicate appears.
- **E2E-4** (AC4): As the admin, I want to publish while the fake client returns an expired-token error, so that I see the token message and a "Retry publish" button.
- **E2E-5** (AC5): As the admin, I want to publish while the fake client times out, so that I see the "Check the Facebook Page before retrying" warning, and "Retry publish" stays disabled until I tick "I checked the Page, publish again".
- **E2E-6** (AC6): As the admin, I want to edit a failed post and click "Retry publish", so that I see "Published" with the edited text.
- **E2E-7** (AC8, AC11): As the admin, I want to open a draft while the fake client is switched to `not_configured`, so that I see the Publish button disabled with "Facebook is not configured.".
- **E2E-8** (AC9): As the admin, I want to open a post seeded as publishing 6 minutes ago (no call in flight), so that I see it marked interrupted with the "may already be live" warning, and the Retry dialog requires ticking "I checked the Page, publish again".
- **E2E-9** (AC10): As the admin, I want to open Settings, so that I see the connected Page name.
- **E2E-10** (AC7): As the admin, I want to edit a draft without saving and click "Publish to Facebook", so that I see "Save your changes before publishing." and the Publish button is disabled.

## Out of scope
- Images, video, link attachments as separate fields (URLs inside the text are allowed; Facebook builds its own preview).
- Scheduled posts, multiple Pages, Page picker, in-app Facebook OAuth / token refresh.
- Editing or deleting a post on Facebook after publishing; comments, likes or insights.
- Threads publishing (listed in CLAUDE.md, but not part of this POC requirement).
- Meta App Review / Live mode.

## UI / UX notes
- Publish button is the primary action on the draft page; dialog title "Publish to Facebook?", body shows Page name and preview, buttons "Publish" and "Cancel".
- While publishing: button shows a spinner and all actions are disabled.
- Published: green "Published" badge, time, "View on Facebook" (external-link icon with text, `rel="noopener noreferrer"`).
- Failed: red panel with message, "Retry publish", editable text, Discard.
- `/settings` page linked from the header (read-only).

## API / data changes
- No new columns: reuses `error_code` / `error_message` (cleared on each new attempt), `facebook_post_id`, `facebook_permalink` and `published_at` from the `posts` table in ai-post-generation/003.
- Server functions: `publishPost(id)`, `getFacebookConnection()`.
- Test-only endpoint `POST /api/test/fake-facebook` (exists only with `ENABLE_TEST_HOOKS=true` and `FACEBOOK_CLIENT=fake`; admin-guarded).
- Graph calls: `POST /<version>/<page-id>/feed` (field `message`), `GET /<version>/<post-id>?fields=permalink_url`, `GET /<version>/<page-id>?fields=name`.
- New env vars from FR1, documented in `.env.example`.

## Open questions
1. Which Facebook Page, and only one? Recommended default: one Page set by `FB_PAGE_ID`. Assumption: single Page.
2. How is the Page token obtained and renewed? Recommended default: the admin creates a Meta app, generates a long-lived Page token once (Graph API Explorer + token exchange) and puts it in the VPS env; renewal is manual. Assumption: manual env token; suggest an ADR. Note: such tokens can be invalidated by a password change or permission removal.
3. Does the Meta app need App Review? Recommended default: no; in Development mode an app admin who also manages the Page can post to it. Assumption: Development mode.
4. Text only, or also images/links? Recommended default: text only (URLs inside text allowed). Assumption: text only.
5. Should publish retry automatically on failure? Recommended default: no, manual retry only, to avoid duplicates. Assumption: manual.
6. What should happen after `publish_unknown_result`? Recommended default: show the warning and let the admin decide to retry or discard; no automatic check of the Page feed. Assumption: manual check.

## Completion checklist
- [ ] [developer] All tasks in [docs/tasks/facebook-publishing/](../tasks/facebook-publishing/) are `Done`
- [ ] [developer] Every acceptance criterion (AC1–AC11) is met and ticked
- [ ] [tester] All E2E scenarios (E2E-1 to E2E-10) pass in a real browser
- [ ] [developer] Manual test published one real post to the test Facebook Page with `FACEBOOK_CLIENT=graph` (post id noted as evidence)
- [ ] [developer] Open questions resolved; adopted defaults recorded as `Assumption:`
- [ ] [developer] `progress.md`, related ADRs, and architecture docs are up to date
