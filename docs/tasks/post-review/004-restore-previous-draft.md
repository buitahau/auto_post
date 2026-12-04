# 004. Restore previous draft after a failed regenerate

- **Feature:** [post-review](../../features/post-review.md)
- **Status:** Todo
- **Assignee:** Unassigned
- **Depends on:** 003
- **Branch / PR:** Not started

## Description
Add "Restore previous draft" to `generation_failed` posts that still hold text from an earlier draft (a failed regenerate), so a reviewed draft is never lost when regeneration fails. One server function and one button, with no confirmation, because nothing is destroyed. Priority: Should.

## Acceptance criteria
- [ ] AC1 (feature AC11): On a `generation_failed` post with non-empty `content`, "Restore previous draft" is shown next to Retry and Discard; clicking it moves the post to `draft` with that text, clears `error_code` / `error_message`, and the editor is shown.
- [ ] AC2 (feature AC11): On a `generation_failed` post with empty or null `content` (the first generation failed), the button is hidden and a direct `restorePreviousDraft` call returns 409.
- [ ] AC3: `restorePreviousDraft` is admin-guarded and returns 409 from any status other than `generation_failed`; the row is unchanged.
- [ ] AC4: The button is disabled while the request is in flight; a second click (or a second tab) after a successful restore gets 409 and the page reloads the current state.

## Implementation notes
- Server function `restorePreviousDraft(id)` in `src/server/posts/restore.ts` calls `transitionPost(id, ['generation_failed'], 'draft', { error_code: null, error_message: null })`. The non-empty-content condition lives in the same conditional `UPDATE` (ai-post-generation/003 AC4), so no separate read is needed.
- The page decides whether to show the button from `status === 'generation_failed'` and `countChars(content.trim()) > 0` (shared helper from ai-post-generation/001).
- No confirmation dialog is needed.

## Unit tests
- AC1: restore from `generation_failed` with content sets `draft`, keeps the content, and clears the error fields.
- AC2: restore with empty, whitespace-only or null content throws `InvalidTransitionError` (409); the button-visibility helper returns false.
- AC3: restore from `draft`, `generating`, `published`, `discarded` returns 409; anonymous call returns 401.
- AC4: two concurrent restores: one succeeds, one gets 409.

## E2E scenarios
Setup: `resetDb()` in `beforeEach`; posts are created with `seedPost()` from admin-access/001.
- **E2E-1** (AC1): As the admin, I want to open a post seeded as a failed regenerate (`generation_failed` with previous text) and click "Restore previous draft", so that I see my previous text editable again as a draft.
- **E2E-2** (AC2): As the admin, I want to open a post seeded as a failed first generation (`generation_failed`, no text), so that I see Retry and Discard but no "Restore previous draft" button.

## Completion checklist
- [ ] [developer] Every acceptance criterion implemented and ticked in `## Acceptance criteria`
- [ ] [developer] Unit tests written for every AC and passing
- [ ] [developer] Lint, type-check, and build pass
- [ ] [tester] Every E2E scenario automated and passing in a real browser
- [ ] [reviewer] Reviewed; no unresolved 🔴 Must fix or 🟡 Should fix comments
