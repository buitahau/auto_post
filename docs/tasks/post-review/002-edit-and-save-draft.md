# 002. Edit and save a draft

- **Feature:** [post-review](../../features/post-review.md)
- **Status:** Todo
- **Assignee:** Unassigned
- **Depends on:** 001, ai-post-generation/004
- **Branch / PR:** Not started

## Description
Turn the read-only post page into an editor for `draft` and `publish_failed` posts: live counter, validation, save with stale-write protection, unsaved-changes warning, and read-only rendering for other statuses. (The "Post not found" page already exists from ai-post-generation/004.)

## Acceptance criteria
- [ ] AC1 (feature AC4): In `draft` / `publish_failed`, editing and clicking Save stores the text (line breaks intact), shows "Saved" with the time, and a reload shows the saved text.
- [ ] AC2 (feature AC5): Empty/whitespace content shows "Post content can't be empty"; over 63,206 characters shows "Post is too long (max 63,206 characters)"; the counter "n / 63,206" updates on every keystroke; server validates the same rules.
- [ ] AC3 (feature AC6): In `generating`, `generation_failed`, `publishing`, `published` and `discarded` the text is read-only with no Save button, and `updatePostContent` returns 409.
- [ ] AC4 (feature AC7): Save sends the loaded `updated_at`; if the row changed since, the server returns 409 and the page shows "This post changed in another tab. Reload to see the latest version." without overwriting.
- [ ] AC5 (feature AC8): With unsaved edits, in-app navigation asks for confirmation and closing the tab triggers the browser's leave prompt.

## Implementation notes
- Extend `src/routes/_authed/posts.$id.tsx`; editor component `PostEditor`.
- Server function `updatePostContent(id, content, expectedUpdatedAt)`: one conditional update `WHERE id = $1 AND status IN ('draft','publish_failed') AND updated_at = $expected`; distinguish "wrong status" from "stale" by re-reading the row when 0 rows update.
- Relies on ms-precision `updated_at` from ai-post-generation/003 (column default and `transitionPost`). `updatePostContent` writes `updated_at = date_trunc('milliseconds', now())` the same way and compares with plain equality against the loaded value. `seedPost({ updatedAt })` values are JS dates and are already ms-precise.
- Unsaved-changes: TanStack Router `useBlocker` plus a `beforeunload` listener while dirty.
- Count characters with the shared `countChars` helper (code points) from ai-post-generation/001, on client and server.

## Unit tests
- AC1/AC2: content validator (empty, whitespace, exactly 63,206, 63,207, multi-line, emoji counting).
- AC3: update rejected for each non-editable status.
- AC4: stale `expectedUpdatedAt` returns the stale error, current one succeeds.
- AC4 (against real Postgres, `.env.test` database): load a post through the same read path the page uses, save with the loaded `updated_at` → succeeds; save again with the old value → stale 409. This catches microsecond/millisecond mismatches that mocks would hide.
- AC5: dirty-state hook toggles the blocker.

## E2E scenarios
Setup: `resetDb()` in `beforeEach`; drafts and published posts are created with `seedPost()` from admin-access/001.
- **E2E-1** (AC1): As the admin, I want to edit a draft and click Save, so that I see "Saved" and my text is still there after reloading.
- **E2E-2** (AC2): As the admin, I want to clear the draft text and click Save, so that I see "Post content can't be empty".
- **E2E-3** (AC3): As the admin, I want to open a published post, so that I see its text read-only with no Save button.
- **E2E-4** (AC4): As the admin, I want to save the same draft from two tabs, so that the second tab says the post changed in another tab.
- **E2E-5** (AC5): As the admin, I want to click "Posts" with unsaved edits, so that I am asked to confirm leaving and can stay.

## Completion checklist
- [ ] [developer] Every acceptance criterion implemented and ticked in `## Acceptance criteria`
- [ ] [developer] Unit tests written for every AC and passing
- [ ] [developer] Lint, type-check, and build pass
- [ ] [tester] Every E2E scenario automated and passing in a real browser
- [ ] [reviewer] Reviewed; no unresolved 🔴 Must fix or 🟡 Should fix comments
