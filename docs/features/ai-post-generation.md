# AI post generation (Claude Code CLI on the subscription)

- **Slug:** `ai-post-generation`
- **Status:** Done
- **Ticket:** N/A — ticket system not defined yet (CLAUDE.md §6 is TBD)
- **Tasks:** [docs/tasks/ai-post-generation/](../tasks/ai-post-generation/)
- **Related ADRs / architecture:** [post-lifecycle](../diagram/post-lifecycle.md). [ADR-0001](../adr/0001-claude-code-cli-on-subscription.md), [ADR-0002](../adr/0002-in-process-generation-queue-with-polling.md), [system-overview](../architecture/system-overview.md).

## Summary
The admin types a topic or idea, and the server asks Claude to write a Facebook post about it. Claude runs through the Claude Code CLI in headless mode (`claude -p`) using the Claude subscription already logged in on the machine (local and VPS), not the paid Anthropic API. The result is saved to Neon as a draft, so the admin can review it later even after closing the browser.

## User stories
- As the admin, I want to type a topic or idea and get a ready-to-edit Facebook post so that I don't have to write it from scratch.
- As the admin, I want the draft saved automatically so that I can review it later even if I close the browser.
- As the admin, I want a clear message and a Retry button when generation fails (usage limit, timeout, CLI not logged in) so that I know what happened and what to do.
- As the Page owner, I want the agent to run on my existing Claude subscription through the logged-in CLI so that the POC has no extra API cost.

## Requirements
### Functional
- FR1: `/posts/new` has one required field, "Topic or idea" (3–1000 characters after trimming), and a "Generate post" button.
- FR2: Submitting creates a `posts` row with status `generating` and redirects at once to `/posts/<id>`, which shows "Generating post" and polls every 3 seconds until the status changes.
- FR3: The server runs the Claude Code CLI in print mode (`claude -p`) with a versioned prompt template (as the system prompt, replacing the default coding prompt), JSON output, no tools, no MCP servers, no user hooks or plugins, an empty temp working directory, an allowlisted environment (`HOME`, `PATH`, `LANG`/`LC_*`, `TMPDIR`, and `CLAUDE_CONFIG_DIR` if set; never `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN` or `ANTHROPIC_BASE_URL`, which would switch the CLI to paid API billing), and a 180-second timeout. `--bare` is never used because it can't read the subscription login. The model is the CLI default unless `CLAUDE_MODEL` is set. A CLI that has printed a complete result but does not exit is killed after a 3-second grace period and that result is used.
- FR4: At most one CLI process runs at a time per server process; extra requests wait in a FIFO in-memory queue.
- FR5: On success the trimmed text is saved as `content`, status becomes `draft`, and generation metadata (duration, model, attempt number) is stored.
- FR6: On failure status becomes `generation_failed` with an `error_code` and a human-readable `error_message`; the page shows the message and a Retry button that reruns generation for the same topic.
- FR7: On server start, every post in `generating` is marked `generation_failed` with code `generation_interrupted`, regardless of age (the queue is in memory, so nothing survives a restart). When a post is read, it is marked `generation_interrupted` only if it is `generating`, is not queued or running in this process, and was last updated more than 10 minutes ago. A post waiting in the queue is never marked interrupted.
- FR8: Prompt rules: write one Facebook post about the topic; plain text only (no Markdown headings, no preface like "Here is your post"); same language as the topic; at most 2,000 characters; at most 5 hashtags; do not invent statistics, quotes, prices, dates or URLs. The 2,000-character limit is guidance for Claude only: longer output (up to 63,206 characters) is still saved as a draft, and the admin edits it. Every length check (runner, editor, publish) counts Unicode code points with one shared helper.
- FR9: The `posts` table and a single status-transition guard (see [post-lifecycle](../diagram/post-lifecycle.md)) are shared by review and publishing; any transition not in the diagram is rejected with HTTP 409.
- FR10: A fake runner (`CLAUDE_RUNNER=fake`) returns deterministic text that includes the attempt number (`Fake post about <topic> (attempt <n>)`) or a chosen error for tests, and is refused at startup when `NODE_ENV=production`.
### Non-functional
- Security: the topic is passed to the CLI through stdin or an argv array via `spawn` with no shell; the CLI has all tools disabled, no MCP servers, and runs in an empty temp dir, so prompt injection in the topic can't read or change files on the host. The child process env is an allowlist (`HOME`, `PATH`, `LANG`/`LC_*`, `TMPDIR`, `CLAUDE_CONFIG_DIR`), so app secrets (`DATABASE_URL`, `SESSION_SECRET`, `FB_PAGE_ACCESS_TOKEN`, …) and Anthropic API credentials never reach the CLI.
- Cost: generation must use the subscription login only. If Anthropic API credentials are present in the server environment, startup logs a warning and they are still not passed to the CLI.
- Performance: the redirect to `/posts/<id>` happens within 1 second of submit; the draft appears within 5 seconds of the CLI finishing; generation times out after 180 seconds.
- Operability: the app process runs as the same OS user (same `HOME`) that ran `claude` login on that machine. Logs record post id, duration, exit code and error code, never the full CLI stdout on success.
- Compliance: see Open question 1 on Anthropic terms for subscription use.

## Acceptance criteria
- [x] AC1: Given a signed-in admin on `/posts/new`, when they submit a valid topic, then within 1 second they are on `/posts/<id>` showing "Generating post", and a `posts` row exists with that topic and status `generating`.
- [x] AC2: Given generation succeeds, when the CLI returns valid text, then the row has status `draft` and the text in `content`, and the open page shows the draft within 5 seconds without a manual reload.
- [x] AC3: Given a topic that is empty, whitespace, or under 3 characters, when submitted, then "Topic must be at least 3 characters" is shown; given over 1000 characters, then "Topic must be 1000 characters or fewer" is shown; in both cases no row is created.
- [x] AC4: Given any generation, when the runner spawns the CLI, then it uses no shell, `-p` with JSON output, all tools and MCP servers disabled, no `--bare`, an empty temp cwd that is deleted afterwards, an allowlisted env that never contains app secrets or `ANTHROPIC_API_KEY` / `ANTHROPIC_AUTH_TOKEN` / `ANTHROPIC_BASE_URL` (even when they are set on the server), and kills the process after 180 seconds.
- [x] AC5: Given each failure, when it happens, then the post becomes `generation_failed` with this code and message shown on the page: CLI binary missing → `cli_not_found` "Claude CLI is not installed on the server."; CLI not logged in → `not_authenticated` "Claude CLI is not logged in on the server. Log in as the app's OS user and retry."; subscription limit → `usage_limit` "Claude usage limit reached. Try again later." (plus the reset time when the CLI reports one); over 180 s → `timeout` "Generation took too long and was stopped."; empty output or output over 63,206 characters (code points) → `invalid_output` "Claude returned an unusable result."; anything else → `unknown` "Generation failed." (details in server logs); server restart or orphaned job → `generation_interrupted` "Generation was interrupted (for example by a server restart).". Error codes are unique across generation and publishing (publishing uses `publish_interrupted`).
- [x] AC6: Given a post in `generation_failed`, when the admin clicks Retry, then the status returns to `generating`, `generation_attempts` increases by 1, and the flow continues as in AC2.
- [x] AC7: Given two topics submitted back to back, when both are generating, then only one CLI process runs at a time and both posts end in `draft` or `generation_failed`.
- [x] AC8: Given posts in `generating`, when the server starts (the shared startup hook from admin-access/001, once per process, before any request is handled), then all of them become `generation_failed` with code `generation_interrupted` and Retry is available. Given a `generating` post that is not queued or running in this process and was last updated more than 10 minutes ago, when it is loaded, then it becomes `generation_interrupted` too. Given a post still waiting in the queue, however long, when it is loaded, then it stays `generating`, and a queued run never runs twice for the same attempt.
- [x] AC9: Given a topic, when the prompt is built, then it contains the topic verbatim inside clear delimiters and every rule in FR8, and the template carries a version string stored with the post.
- [x] AC10: Given a status change not allowed by the lifecycle diagram (for example `generating` to `publishing`), when it is attempted, then the server rejects it with HTTP 409 "This action isn't allowed while the post is <status>." and the row is unchanged.
- [x] AC11: Given `CLAUDE_RUNNER=fake`, when not in production, then no CLI process is spawned and the fake result is used; when `NODE_ENV=production`, then startup fails with an error.
- [x] AC12: Given an id that doesn't exist or isn't a valid uuid, when `/posts/<id>` opens, then "Post not found" is shown with a link to `/posts` (malformed ids are rejected without a DB query).

## E2E scenarios
E2E runs with `CLAUDE_RUNNER=fake`; stale and failed posts are created with the admin-access/001 DB fixtures (`resetDb`, `seedPost`). The real CLI is verified manually (see completion checklist).
- **E2E-1** (AC1, AC2): As the admin, I want to enter a topic and click "Generate post", so that I see "Generating post" and then the draft text appear on the same page without reloading.
- **E2E-2** (AC3): As the admin, I want to submit an empty topic, so that I see "Topic must be at least 3 characters" and stay on the form.
- **E2E-3** (AC3): As the admin, I want to submit a 1001-character topic, so that I see "Topic must be 1000 characters or fewer".
- **E2E-4** (AC5): As the admin, I want to generate a post while the fake runner simulates a usage limit, so that I see "Claude usage limit reached. Try again later." and a Retry button.
- **E2E-5** (AC5): As the admin, I want to generate a post while the fake runner simulates "not logged in", so that I see the instruction to log in the CLI as the app's OS user.
- **E2E-6** (AC6): As the admin, I want to click Retry on a failed post, so that I see "Generating post" and then the draft text.
- **E2E-7** (AC8): As the admin, I want to open a post that was seeded as generating 11 minutes ago and isn't in the queue, so that I see it marked as interrupted with a Retry button.
- **E2E-8** (AC12): As the admin, I want to open a post URL that doesn't exist, so that I see "Post not found" and a link back to the list.

## Out of scope
- Images, video, link previews or any media generation.
- Multiple variants per topic, tone/audience/CTA fields, brand-voice profiles.
- Web search or any tool use by the agent; fact checking.
- Scheduling, Threads, other networks.
- Using the Anthropic API or Agent SDK with an API key (possible later migration, see Open question 1).
- Durable job queue (Redis/BullMQ); in-memory queue only.

## UI / UX notes
- `/posts/new`: textarea "Topic or idea" with a live counter "n / 1000", helper text "Describe what the post should be about.", button "Generate post" (disabled while submitting).
- `/posts/<id>` in `generating`: spinner, "Generating post", note "This usually takes under a minute. You can leave this page; the draft is saved automatically."
- `/posts/<id>` in `draft`: topic shown above the post text (editing comes in post-review/002).
- `/posts/<id>` in `generation_failed`: error panel with the AC5 message, "Retry" and a link back to the list.
- States are announced via `aria-live` so screen-reader users hear the change.

## API / data changes
- Migration: `posts` table: `id` uuid pk, `topic` text not null, `content` text null, `status` text not null (check constraint on the 7 lifecycle values), `error_code` text null, `error_message` text null, `generation_attempts` int not null default 0, `prompt_version` text null, `generation_meta` jsonb null, `facebook_post_id` text null, `facebook_permalink` text null, `published_at` timestamptz null, `created_at` / `updated_at` timestamptz not null default `date_trunc('milliseconds', now())` (millisecond precision so values round-trip through a JS `Date`; every write of `updated_at` uses the same expression). Index on `(status, created_at desc)`.
- Server functions: `createPostFromTopic(topic)`, `getPost(id)`, `retryGeneration(id)`.
- New env vars: `CLAUDE_BIN` (default `claude`), `CLAUDE_MODEL` (optional), `CLAUDE_TIMEOUT_MS` (default 180000), `CLAUDE_RUNNER` (`cli` default, or `fake`), `FAKE_RUNNER_DELAY_MS` (fake runner only, default 300).
- New module: `src/server/agent/` (prompt template, queue and fake runner in task 001; CLI runner and error mapping in task 002); shared `src/shared/text-length.ts` (`countChars`) and `src/shared/error-messages.ts` (error codes and messages). Task 003 adds `src/server/posts/` (repository, transition table, errors, HTTP 409 mapping) and `src/shared/post-status.ts` (status union).

## Open questions
1. Is running the app's agent on a Claude subscription through the Claude Code CLI acceptable under Anthropic's terms, and for how long? Subscription plans are meant for an individual's own use, and Anthropic says products built for others should use API keys. Recommended default: acceptable only as a single-owner POC where the subscriber is the only admin; switch to an API key (or the Agent SDK with an API key) before any other users, customers or production traffic. **Decision (confirmed by the user, 2026-12-04):** use the subscription-logged-in Claude Code CLI for this single-owner POC only; switch to an Anthropic API key before anyone else uses the app. Suggest an ADR.
2. Which model? Recommended default: the CLI's default model, overridable with `CLAUDE_MODEL`. Assumption: CLI default.
3. Post language? Recommended default: same language as the topic. Assumption: match the topic.
4. Style and length? Recommended default: friendly-professional, at most 2,000 characters, at most 5 hashtags, emojis allowed sparingly. Assumption: these defaults until a brand voice guide exists.
5. Extra inputs beyond the topic (tone, audience, call to action, link)? Recommended default: topic only for the POC. Assumption: topic only.
6. One draft or several variants per topic? Recommended default: one. Assumption: one.
7. Should the agent browse the web or use tools? Recommended default: no tools (security and predictability). Assumption: no tools.
8. Generation model: in-process background job with polling vs a synchronous request vs a durable queue. Recommended default: in-process background job, 1 concurrent CLI process, FIFO queue, 180 s timeout; on restart every `generating` post is marked interrupted; on load only posts not in the queue and older than 10 minutes. Assumption: this; suggest an ADR.
9. How long are topics and drafts kept? Recommended default: indefinitely for the POC (no personal data expected). Assumption: no retention job.
10. What happens when the CLI's login on the VPS expires? Recommended default: generation fails with `not_authenticated`, and the admin logs in again over SSH as the app's OS user (documented in the runbook, poc-deployment/002). Assumption: manual re-login.
11. Is a single prompt-to-text CLI call (no tools, no multi-step reasoning) enough for what the requirement calls an "agent"? Recommended default: yes for the POC; tools such as web search can be added later with their own security review. Assumption: single call.

## Completion checklist
- [x] [developer] All tasks in [docs/tasks/ai-post-generation/](../tasks/ai-post-generation/) are `Done` — tasks 001–005 each have `Status: Done` · checked 2026-12-08
- [x] [developer] Every acceptance criterion (AC1–AC12) is met and ticked — AC1–AC12 covered by passing unit tests, 402/402 · `npm test` · 2026-12-08 (the real-database behaviour of AC6 and AC8 was confirmed by the tester's E2E-6/E2E-7, see the next item); the AC1/AC2 timings were measured by the task 004 E2E run, 11/11 · 2026-12-08
- [x] [tester] All E2E scenarios (E2E-1 to E2E-8) pass in a real browser — 34/34 passed in the full run (feature E2E-1 to E2E-8 all passed; E2E-6 Retry, E2E-7 stale recovery and E2E-5 not-logged-in included) · `npm run e2e` · 2026-12-08
- [x] [developer] Manual smoke test with the real Claude CLI (`CLAUDE_RUNNER=cli`) produced a draft locally on the subscription login, with evidence (post id, duration) — post `4196e4b4-43c0-4fd7-8108-edefc2af9630`, CLI duration 4695 ms · 2026-12-08
- [x] [developer] Open questions resolved; adopted defaults recorded as `Assumption:` (Open question 1 confirmed by the user) — Q1 decision confirmed 2026-12-04, Q2–Q11 each recorded as `Assumption:` · checked 2026-12-08
- [x] [developer] `progress.md`, related ADRs, and architecture docs are up to date — `progress.md` synced; ADR-0002, system-overview and post-lifecycle checked against the implementation · 2026-12-08
