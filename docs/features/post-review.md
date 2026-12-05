# Post review

- **Slug:** `post-review`
- **Status:** Todo
- **Ticket:** N/A — ticket system not defined yet (CLAUDE.md §6 is TBD)
- **Tasks:** [docs/tasks/post-review/](../tasks/post-review/)
- **Related ADRs / architecture:** [post-lifecycle](../diagram/post-lifecycle.md), [system-overview](../architecture/system-overview.md)

## Summary
Gives the admin a list of all generated posts and a detail page where they read, edit and save a draft, or discard or regenerate it. This is the human check between the AI draft and the public Facebook Page; nothing is published without the admin acting on this page.

## User stories
- As the admin, I want to see all posts with their status so that I know what is waiting for review, what failed and what is live.
- As the admin, I want to edit and save the draft text so that the published post says exactly what I want.
- As the admin, I want to discard a draft I don't like so that it no longer clutters my list.
- As the admin, I want to regenerate a draft from the same topic so that I get a fresh version without retyping the idea.

## Requirements
### Functional
- FR1: `/posts` lists posts newest first, 20 per page with Previous / Next, showing topic (first 80 characters), status badge, content preview (first 120 characters), and created time. Each row links to `/posts/<id>`.
- FR2: Status filter: "Active" (default: every status except `discarded`), "Drafts" (`draft`), "Failed" (`generation_failed`, `publish_failed`), "Published", "Discarded". The filter is kept in the URL query.
- FR3: Empty state per filter, for example "No posts yet." with a "Create your first post" link to `/posts/new`.
- FR4: `/posts/<id>` in `draft` or `publish_failed` shows an editable textarea with a live counter "n / 63,206", a Save button, and the last-saved time.
- FR5: Save requires non-empty trimmed content of at most 63,206 characters (Facebook's text limit; counted as Unicode code points with the shared `countChars` helper) and sends the `updated_at` it loaded; if the row changed since (another tab), the save is rejected.
- FR6: In every other status the content is read-only and the server rejects edits with 409.
- FR7: Leaving the page with unsaved edits asks for confirmation.
- FR8 (Should): Discard (from `draft`, `generation_failed`, `publish_failed`) asks for confirmation and sets `discarded`; discarded posts are read-only and hidden from the default list.
- FR9 (Should): Regenerate (from `draft`) asks for confirmation ("This replaces the current text.") and moves the post to `generating`, reusing the generation pipeline; the new text replaces the old. The old text is kept until the new text arrives.
- FR10 (Should): If a regenerate fails, the post is `generation_failed` but still holds the previous text; "Restore previous draft" returns it to `draft` with that text, so a reviewed draft is never lost. (The "Post not found" page is owned by ai-post-generation AC12.)
### Non-functional
- Performance: the list page loads in under 1 second with 1,000 posts (uses the status/created_at index and paging). Verified by the 1,000-row integration test and `EXPLAIN` check in post-review/001.
- Accessibility: badges have text, not colour only; dialogs trap focus and close with Escape; the counter is announced politely.
- Data: content is stored exactly as typed (line breaks kept); no HTML is rendered from content (text only, to prevent XSS).

## Acceptance criteria
- [ ] AC1: Given 25 non-discarded posts, when the admin opens `/posts`, then they see the 20 newest with topic, status, preview and created time, and "Next" shows the remaining 5.
- [ ] AC2: Given no posts for the current filter, when the list loads, then it shows the empty-state message and a "Create your first post" link.
- [ ] AC3: Given posts in several statuses, when the admin picks a filter, then only matching posts are shown, the URL contains the filter, and `discarded` posts appear only under "Discarded".
- [ ] AC4: Given a `draft`, when the admin edits the text and clicks Save, then "Saved" appears, the new text is stored with line breaks intact, and reloading the page shows it.
- [ ] AC5: Given the editor, when the content is empty or whitespace, then Save shows "Post content can't be empty"; when over 63,206 characters, then Save shows "Post is too long (max 63,206 characters)"; the counter updates as the admin types; nothing is saved.
- [ ] AC6: Given a post in `generating`, `generation_failed`, `publishing`, `published` or `discarded`, when the page loads, then the text is read-only with no Save button, and a direct save call returns 409.
- [ ] AC7: Given the same draft open in two tabs, when tab B saves after tab A saved, then tab B sees "This post changed in another tab. Reload to see the latest version." and tab A's text is kept.
- [ ] AC8: Given unsaved edits, when the admin navigates away (link or tab close), then the browser asks for confirmation; cancelling keeps them on the page.
- [ ] AC9 (Should): Given a `draft`, `generation_failed` or `publish_failed` post, when the admin clicks Discard and confirms, then the status is `discarded`, the page is read-only, and the post is gone from the "Active" list; when they cancel, nothing changes.
- [ ] AC10 (Should): Given a `draft`, when the admin clicks Regenerate and confirms, then the page shows "Generating post" and later the new text; when they cancel, nothing changes.
- [ ] AC11 (Should): Given a draft whose regenerate failed (`generation_failed` with the previous text still stored), when the admin clicks "Restore previous draft", then the post is `draft` again with the previous text and editable; given a `generation_failed` post with no text (first generation failed), then the button is not shown and a direct call returns 409.

## E2E scenarios
Posts are created with the admin-access/001 DB fixtures (`resetDb` in `beforeEach`, `seedPost`); Playwright runs serially (`workers: 1`).
- **E2E-1** (AC1): As the admin, I want to open the posts page with 25 seeded posts, so that I see the 20 newest and can click Next to see the other 5.
- **E2E-2** (AC2): As the admin, I want to open the posts page with no posts, so that I see "No posts yet." and a link to create one.
- **E2E-3** (AC3): As the admin, I want to choose the "Failed" filter, so that I only see failed posts and the URL keeps the filter after reload.
- **E2E-4** (AC4): As the admin, I want to edit a draft and click Save, so that I see "Saved" and my text is still there after reloading.
- **E2E-5** (AC5): As the admin, I want to clear the draft text and click Save, so that I see "Post content can't be empty".
- **E2E-6** (AC6): As the admin, I want to open a published post, so that I see its text read-only with no Save button.
- **E2E-7** (AC7): As the admin, I want to save the same draft from two tabs, so that the second tab tells me the post changed in another tab.
- **E2E-8** (AC8): As the admin, I want to click "Posts" with unsaved edits, so that I am asked to confirm leaving.
- **E2E-9** (AC9, Should): As the admin, I want to discard a draft and confirm, so that it shows as discarded and disappears from the Active list.
- **E2E-10** (AC10, Should): As the admin, I want to regenerate a draft and confirm, so that I see "Generating post" and then new text (with the fake runner, ending in "(attempt 2)").
- **E2E-11** (AC11, Should): As the admin, I want to click "Restore previous draft" on a post seeded as a failed regenerate (`generation_failed` with previous text), so that I see my previous text editable again as a draft.
- **E2E-12** (AC11, Should): As the admin, I want to open a post seeded as a failed first generation (no text), so that I see Retry and Discard but no "Restore previous draft" button.

## Out of scope
- A separate "Approve" status or a second reviewer (publishing is the approval, see Open question 1).
- Edit history / version diffs; only the latest text is kept.
- Hard delete, restore from discarded, search, bulk actions.
- A pixel-accurate Facebook preview.

## UI / UX notes
- List: table on desktop, stacked cards under 640 px; status badges with text labels; filter as a tab bar.
- Detail: topic (read-only) at the top, status badge, editor or read-only text, then the action row: Save, Regenerate, Discard (and Publish from facebook-publishing/002). Destructive actions use a confirm dialog.
- Times (list and detail) are shown in the browser's local timezone as relative time ("5 min ago") with the absolute local date and time in a tooltip; the server sends ISO 8601 UTC.
- See [post-lifecycle](../diagram/post-lifecycle.md) for which actions show in which status.

## API / data changes
- Server functions: `listPosts({ filter, page })`, `updatePostContent(id, content, expectedUpdatedAt)`, `discardPost(id)`, `regeneratePost(id)`, `restorePreviousDraft(id)`.
- New lifecycle transition `generation_failed` to `draft` (only with non-empty content), added to the guard in ai-post-generation/003.
- No new columns; uses the `posts` table from ai-post-generation/003.

## Open questions
1. Is a separate "Approve" step needed before publishing? Recommended default: no; with one admin, the confirmed Publish click is the approval. Assumption: no approve status.
2. Keep edit history? Recommended default: no, latest text only. Assumption: no history.
3. Concurrent edits: last write wins or reject? Recommended default: reject the stale save using `updated_at`. Assumption: reject stale save.
4. Can discarded posts be restored or hard-deleted? Recommended default: neither in the POC. Assumption: discard is final and soft.
5. Page size? Recommended default: 20. Assumption: 20.
6. If a regenerate fails, can the admin get the previous draft back? Recommended default: yes, "Restore previous draft" (no extra quota, no copy-paste). Assumption: restore allowed.
7. MVP cut: Discard, Regenerate (task 003) and Restore (task 004) (FR8–FR10, AC9–AC11) are Should. Recommended default: build them right after the Must tasks; the feature is `Done` only when they are done too. Assumption: Should, but inside this feature's definition of done.

## Completion checklist
- [ ] [developer] All tasks in [docs/tasks/post-review/](../tasks/post-review/) are `Done`
- [ ] [developer] Every acceptance criterion (AC1–AC11) is met and ticked
- [ ] [tester] All E2E scenarios (E2E-1 to E2E-12) pass in a real browser
- [ ] [developer] Performance NFR verified: the 1,000-row `listPosts` test in post-review/001 passes and `EXPLAIN` shows an index scan
- [ ] [developer] Open questions resolved; adopted defaults recorded as `Assumption:`
- [ ] [developer] `progress.md`, related ADRs, and architecture docs are up to date
