# 003. Publish failure messages, retry and stale recovery

- **Feature:** [facebook-publishing](../../features/facebook-publishing.md)
- **Status:** Todo
- **Assignee:** Unassigned
- **Depends on:** 002, ai-post-generation/005
- **Branch / PR:** Not started

## Description
Show each publish failure in plain language, let the admin edit and retry from `publish_failed`, warn when the result is unknown, and recover posts stuck in `publishing`.

## Acceptance criteria
- [ ] AC1 (feature AC4): The page shows the exact feature AC4 message for `token_invalid`, `permission_denied`, `rate_limited`, `duplicate_post`, and `facebook_error` (with Facebook's message), plus a "Retry publish" button.
- [ ] AC2 (feature AC5, AC9): `publish_unknown_result` and `publish_interrupted` both show "We couldn't confirm the result. Check the Facebook Page before retrying, the post may already be live." and, for both codes, Retry requires ticking the "I checked the Page, publish again" checkbox in the confirm dialog.
- [ ] AC3 (feature AC6): From `publish_failed` the admin can edit and save, then "Retry publish" and confirm; success behaves as in task 002.
- [ ] AC4 (feature AC9): On server start, every post in `publishing` becomes `publish_failed` / `publish_interrupted` regardless of age. When a post is loaded, it is marked `publish_failed` / `publish_interrupted` only if it is `publishing`, `isPublishInFlight(id)` (task 002) is false, and `updated_at` is more than 5 minutes old. Both cases show the AC2 warning and require the AC2 checkbox before Retry.
- [ ] AC5: Each failed attempt is logged with post id, error code and `fbtrace_id`, without the token or the post text.

## Implementation notes
- Extend the shared error-message map (`src/shared/error-messages.ts`, from ai-post-generation/005) with the publish codes. Publish codes never reuse a generation code: the restart/stale code is `publish_interrupted`, distinct from `generation_interrupted`. Export a `REQUIRES_PAGE_CHECK = ['publish_unknown_result', 'publish_interrupted']` set that the UI uses to decide whether the checkbox is shown.
- Stale recovery: register a `publishing` sweep with `registerStartupStep` (admin-access/001), next to the generating sweep from ai-post-generation/005 (all rows, no age check), so it runs once per process before any request; the on-load check uses `STALE_PUBLISHING_MS = 5 * 60 * 1000` plus `isPublishInFlight`.
- The double-confirm for unknown results is a checkbox inside the confirm dialog.

## Unit tests
- AC1/AC2: message map covers every publish code; every code the Graph client and the `publishing` sweep can produce has an entry; no publish code collides with a generation code (keys unique across both sets); `publish_interrupted` maps to the "may already be live" text, not the generation text.
- AC2: the Retry dialog requires the checkbox for `publish_unknown_result` and `publish_interrupted`, and not for `token_invalid`.
- AC3: retry from `publish_failed` calls the client and clears old error fields.
- AC4: startup sweep marks every `publishing` row as `publish_interrupted` (1 minute and 1 hour old alike); on load, a 6-minute-old row with a call in flight is NOT marked, one without a call in flight is marked, a 3-minute-old one without a call is not.
- AC5: logger spy receives code and trace id but not the token or content.

## E2E scenarios
- **E2E-1** (AC1): As the admin, I want to publish while the fake client returns an expired-token error, so that I see the token message and a "Retry publish" button.
- **E2E-2** (AC2): As the admin, I want to publish while the fake client times out, so that I see the "Check the Facebook Page before retrying" warning and must tick the confirmation before retrying.
- **E2E-3** (AC3): As the admin, I want to edit a failed post and click "Retry publish", so that I see "Published" with the edited text.
- **E2E-4** (AC2, AC4): As the admin, I want to open a post seeded with `seedPost({ status: 'publishing', updatedAt: now - 6 min })` (admin-access/001 fixture) (no call in flight), so that I see the "may already be live" warning and the Retry dialog requires the "I checked the Page, publish again" checkbox.

## Completion checklist
- [ ] [developer] Every acceptance criterion implemented and ticked in `## Acceptance criteria`
- [ ] [developer] Unit tests written for every AC and passing
- [ ] [developer] Lint, type-check, and build pass
- [ ] [tester] Every E2E scenario automated and passing in a real browser
- [ ] [reviewer] Reviewed; no unresolved 🔴 Must fix or 🟡 Should fix comments
