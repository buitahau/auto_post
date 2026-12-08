# 002. Claude CLI runner on the subscription login

- **Feature:** [ai-post-generation](../../features/ai-post-generation.md)
- **Status:** Done
- **Assignee:** Unassigned
- **Depends on:** 001
- **Branch / PR:** feature/ai-post-generation-002-claude-cli-runner

## Description
Implement the real runner behind the task 001 interface: spawn the Claude Code CLI headless (`claude -p`) so it uses the subscription login of the OS user, with no tools, no MCP, no user hooks or plugins, an allowlisted environment, a timeout, and mapping of CLI failures to error codes. This is where the "subscription, not API" requirement is enforced.

## Acceptance criteria
- [x] AC1 (feature AC4, FR3): `generatePost(topic, { attempt })` (interface from task 001; `attempt` is ignored here) spawns `CLAUDE_BIN` with `shell: false`, in print mode with JSON output, no built-in tools, no MCP servers, user/project setting sources excluded so user hooks and plugins don't run, the task 001 system prompt replacing the default prompt, session persistence off, in a fresh empty temp dir that is removed afterwards. The prompt is passed on stdin.
- [x] AC2 (feature AC4, FR3): The child env is an allowlist: only `HOME`, `PATH`, `LANG`, `LC_*`, `TMPDIR`, and `CLAUDE_CONFIG_DIR` (if set) are passed. `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_BASE_URL`, and every app secret (`DATABASE_URL`, `SESSION_SECRET`, `ADMIN_*`, `FB_*`) are never passed, even when set in `process.env`.
- [x] AC3 (feature AC4): At server start (a step registered with `registerStartupStep` from admin-access/001), if `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN` or `ANTHROPIC_BASE_URL` is set, a warning is logged ("Anthropic API credentials are set in the environment; they are NOT passed to the Claude CLI, which uses the subscription login."). The value is never logged.
- [x] AC4 (feature AC4, AC5): The process is killed after `CLAUDE_TIMEOUT_MS` (default 180000) and the call resolves to error `timeout`.
- [x] AC5 (feature AC5): Results map to `cli_not_found` (spawn `ENOENT`), `not_authenticated`, `usage_limit` (with reset time when present), `timeout`, `invalid_output` (empty or whitespace-only, over 63,206 characters by `countChars`, or unparsable JSON) and `unknown`; success returns `{ text, durationMs, model, promptVersion }`. Output over 2,000 but at most 63,206 characters is a success (the admin edits it).

## Implementation notes
- File: `src/server/agent/claude-runner.ts`, `errors.ts` (CLI output to code mapping); register it in `index.ts` for `CLAUDE_RUNNER=cli`.
- Flags verified against the installed CLI (2.1.336, `claude --help`): `-p`, `--output-format json`, `--tools ""`, `--strict-mcp-config` (with no `--mcp-config`), `--setting-sources` limited (for example `--setting-sources ""` or the narrowest value the CLI accepts that still reads the login), `--system-prompt <text>`, `--no-session-persistence`, and `--model` only when `CLAUDE_MODEL` is set. Re-check with `claude --help` at implementation time and record the final args in a comment.
- **Do NOT use `--bare`.** Its help text says auth under `--bare` is strictly `ANTHROPIC_API_KEY` or `apiKeyHelper` and OAuth/keychain are never read, so it can't use the subscription at all.
- The subscription login lives under the user's `HOME` (for example `~/.claude`), so `HOME` must be passed unchanged.
- JSON output has fields such as `result`, `is_error`, `duration_ms`; parse defensively (extra lines before the JSON, exit 0 with `is_error: true`, process hanging after output). Keep the "not logged in" and "usage limit" match strings in one place with comments, since CLI wording can change.
- Fixtures under `src/server/agent/__fixtures__/`: record real outputs where possible. The `usage_limit` (and if needed `not_authenticated`) fixture may be hand-written from documented CLI output when it can't be produced on demand; mark it with a comment saying so.
- Log a request id, duration, exit code and error code. Never log the topic at info level, the env, or the full stdout on success.
- **Decision (AC4), relevant to tasks 004 and 005:** a CLI that has printed a complete result object but does not exit is killed after a 3 s grace period (or at `CLAUDE_TIMEOUT_MS`, if sooner), and that result is used: a successful one returns success, not `timeout`. `timeout` is returned only when no complete result was printed. This keeps a hung CLI from blocking the one-at-a-time queue.
- `durationMs` is the wall-clock time of the call (the same figure as the log), not the CLI's `duration_ms`.
- stdout and stderr are capped at 1,000,000 characters each; beyond that the process is killed and the result is `invalid_output`.
- **Never run `claude logout`** or touch the real login on the dev machine; the agent workflow itself runs on that session. To simulate "not logged in", point `HOME` at an empty temp dir.

## Unit tests
- AC1: mocked `child_process.spawn` receives the expected binary, args array (including `--tools ""`, `--strict-mcp-config`, `--system-prompt`, and not `--bare`), `shell: false`, temp cwd; prompt written to stdin; temp dir removed after success and failure.
- AC2: with `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_BASE_URL`, `DATABASE_URL`, `FB_PAGE_ACCESS_TOKEN` and an unrelated `FOO` set in `process.env`, the child env contains none of them and contains `HOME` and `PATH`.
- AC3: logger spy gets the warning when `ANTHROPIC_API_KEY` is set, without the value; no warning when unset.
- AC4: fake timers: process killed at the timeout and result is `timeout`.
- AC5: one test per error code from the fixtures; success parses text and metadata; whitespace-only maps to `invalid_output`; 2,500-character output is a success; 63,207 code points is `invalid_output`.

## E2E scenarios
N/A — server-only module with no UI; E2E uses the fake runner (task 001), and the real CLI is verified by the manual checks in the completion checklist.

## Completion checklist
- [x] [developer] Every acceptance criterion implemented and ticked in `## Acceptance criteria` — AC1–AC5 covered by `claude-runner.test.ts` · `npm test` · 2026-12-08
- [x] [developer] Unit tests written for every AC and passing — 237/237 passed · `npm test` · re-verified cycle 1 · 2026-12-08
- [x] [developer] Lint, type-check, and build pass — all passed · `npm run lint`, `npm run typecheck`, `npm run build` · re-verified cycle 1 · 2026-12-08
- [x] [developer] Manual run of `generatePost` with the real CLI on the dev machine returned text using the subscription login, with `ANTHROPIC_API_KEY` unset in the child env (evidence: duration, model) — ok, durationMs 4928 (wall), model claude-sonnet-5-5, CLI 2.1.332; a dummy `ANTHROPIC_API_KEY` in the parent did not reach the CLI · scratch script calling `generatePost` · 2026-12-08
- [x] [developer] Manual run with `HOME` pointed at an empty temp dir (so the CLI sees no login) returned `not_authenticated`; the real login was never touched and `claude logout` was never run (evidence noted) — `not_authenticated`, exit 1; real login untouched, no `claude logout` · same script with empty `HOME` · 2026-12-08
- [x] [developer] `CLAUDE_BIN`, `CLAUDE_MODEL`, `CLAUDE_TIMEOUT_MS` added to the env schema and `.env.example` with comments; `.env.example` notes that `ANTHROPIC_API_KEY` must not be set — `env.ts`, `.env.example`; `env.test.ts` passed · `npm test` · 2026-12-08
- [x] [tester] E2E — N/A — no user-facing flow in this task (server-only module; E2E scenarios section is N/A) · tester run · 2026-12-08
- [x] [reviewer] Reviewed; no unresolved 🔴 Must fix or 🟡 Should fix comments — approve, 0 🔴 / 0 🟡 · cycle 1
