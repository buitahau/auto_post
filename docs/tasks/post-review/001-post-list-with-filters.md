# 001. Post list with status filter and paging

- **Feature:** [post-review](../../features/post-review.md)
- **Status:** Todo
- **Assignee:** Unassigned
- **Depends on:** ai-post-generation/003, ai-post-generation/004, admin-access/003
- **Branch / PR:** Not started

## Description
Replace the `/posts` placeholder with the real list: newest first, 20 per page, status filter in the URL, empty states, and links to each post.

## Acceptance criteria
- [ ] AC1 (feature AC1): `/posts` shows the 20 newest non-discarded posts with topic (80 chars), status badge, preview (120 chars) and created time (browser-local relative time such as "5 min ago", absolute local time in a tooltip); Previous / Next paging works and is reflected in the URL (`?page=`).
- [ ] AC2 (feature AC2): Each filter has an empty state; "Active" with no posts shows "No posts yet." and a "Create your first post" link to `/posts/new`.
- [ ] AC3 (feature AC3): The filter (`?filter=active|drafts|failed|published|discarded`) shows only matching statuses; an unknown filter value falls back to `active`.
- [ ] AC4: Each row links to `/posts/<id>`; a "New post" button links to `/posts/new`.
- [ ] AC5: `listPosts` is admin-guarded and caps `page` to valid values (negative or non-numeric becomes 1).

## Implementation notes
- Route `src/routes/_authed/posts.index.tsx` (replaces the admin-access/003 placeholder) with `validateSearch` (zod) for `filter` and `page`.
- Server function `listPosts` in `src/server/posts/list.ts` using `repository.listPosts` with the filter-to-statuses map; return `{ items, total }`.
- Shared `StatusBadge` component reading the status union from ai-post-generation/003.
- Render content previews as text only.
- Shared `RelativeTime` component: server sends ISO 8601 UTC; the component formats in the browser's timezone (`Intl.RelativeTimeFormat` + `Intl.DateTimeFormat`), rendered client-side to avoid a server/client timezone mismatch. Reused by the detail page.

## Unit tests
- AC1: truncation helpers (80 / 120 chars, no cut surrogate pairs); paging math; `RelativeTime` output for a fixed clock and timezone.
- AC3: filter-to-statuses map; unknown filter falls back.
- AC5: guard and page sanitising.
- Performance (feature NFR): integration test against the test database seeds 1,000 posts, asserts `EXPLAIN` for the Active-filter query uses the `(status, created_at desc)` index (no sequential scan on `posts` once statistics are analysed), and that `listPosts` for page 1 returns in under 1 second.

## E2E scenarios
Setup: `resetDb()` in `beforeEach`, then `seedPost()` from admin-access/001 for the 25-post and mixed-status cases; E2E-2 relies on the empty DB after reset.
- **E2E-1** (AC1): As the admin, I want to open the posts page with 25 seeded posts, so that I see the 20 newest and can click Next to see the other 5.
- **E2E-2** (AC2): As the admin, I want to open the posts page with no posts, so that I see "No posts yet." and a link to create one.
- **E2E-3** (AC3): As the admin, I want to choose the "Failed" filter and reload, so that I still see only failed posts.
- **E2E-4** (AC4): As the admin, I want to click a post in the list, so that the URL changes to `/posts/<id>` and I see its detail page (route from ai-post-generation/004).

## Completion checklist
- [ ] [developer] Every acceptance criterion implemented and ticked in `## Acceptance criteria`
- [ ] [developer] Unit tests written for every AC and passing
- [ ] [developer] Lint, type-check, and build pass
- [ ] [developer] 1,000-row performance test passes and `EXPLAIN` shows an index scan for the Active filter (plan noted)
- [ ] [tester] Every E2E scenario automated and passing in a real browser
- [ ] [reviewer] Reviewed; no unresolved 🔴 Must fix or 🟡 Should fix comments
