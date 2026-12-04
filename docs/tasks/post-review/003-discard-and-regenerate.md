# 003. Discard and regenerate a post

- **Feature:** [post-review](../../features/post-review.md)
- **Status:** Todo
- **Assignee:** Unassigned
- **Depends on:** 002, ai-post-generation/005
- **Branch / PR:** Not started

## Description
Add the Discard action and the Regenerate action (each with confirmation) to the post page. Uses the shared transition guard and generation pipeline. "Restore previous draft" after a failed regenerate is task 004. Priority: Should.

## Acceptance criteria
- [ ] AC1 (feature AC9): Discard is shown for `draft`, `generation_failed` and `publish_failed`; confirming sets `discarded`, the page becomes read-only, and the post disappears from the "Active" list but appears under "Discarded".
- [ ] AC2 (feature AC9): Cancelling the Discard dialog (button or Escape) changes nothing.
- [ ] AC3 (feature AC10): Regenerate is shown only for `draft`; confirming moves the post to `generating`, increments `generation_attempts`, enqueues generation with the new attempt, keeps the old text in `content` until the new text arrives, and the page polls until the new text replaces the old.
- [ ] AC4 (feature AC10): Cancelling the Regenerate dialog changes nothing.
- [ ] AC5: Both server functions are admin-guarded and return 409 from any status they don't allow (for example discarding a `published` post).

## Implementation notes
- Server functions `discardPost(id)` and `regeneratePost(id)` in `src/server/posts/`; regenerate reuses `runGeneration` from ai-post-generation/004 and must keep `content` untouched, so task 004 can restore it after a failure.
- Shared `ConfirmDialog` at `src/components/confirm-dialog.tsx` (accessible: focus trap, Escape closes, labelled title). It is built by whichever of this task and facebook-publishing/002 is implemented first; the other reuses it. Neither task waits for the other.
- If the draft has unsaved edits, the Regenerate dialog warns "Your unsaved edits will be lost.".

## Unit tests
- AC1/AC5: discard allowed from the three statuses, rejected from the others.
- AC3/AC5: regenerate allowed only from `draft`, increments attempts, enqueues `runGeneration`; old content kept on failure.
- AC2/AC4: dialog component calls nothing on cancel or Escape.
- AC5 is covered at the unit level only: `discardPost` on a `published` post and `regeneratePost` on a non-`draft` post return 409 and change nothing.

## E2E scenarios
Setup: `resetDb()` in `beforeEach`; drafts and published posts are created with `seedPost()` from admin-access/001.
- **E2E-1** (AC1): As the admin, I want to discard a draft and confirm, so that it shows as discarded and is gone from the Active list.
- **E2E-2** (AC2): As the admin, I want to open the Discard dialog and press Escape, so that the post is still a draft.
- **E2E-3** (AC3): As the admin, I want to regenerate a draft generated once by the fake runner (create it through `/posts/new`, or `seedPost({ status: 'draft', content: 'Fake post about X (attempt 1)', generationAttempts: 1 })`) and confirm, so that I see "Generating post" and then text ending in "(attempt 2)".
- **E2E-4** (AC1, AC3): As the admin, I want to open a published post, so that I see no Discard or Regenerate buttons. (AC5, the 409 response, is covered by unit tests.)

## Completion checklist
- [ ] [developer] Every acceptance criterion implemented and ticked in `## Acceptance criteria`
- [ ] [developer] Unit tests written for every AC and passing
- [ ] [developer] Lint, type-check, and build pass
- [ ] [tester] Every E2E scenario automated and passing in a real browser
- [ ] [reviewer] Reviewed; no unresolved 🔴 Must fix or 🟡 Should fix comments
