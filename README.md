# auto-post

An AI agent that creates social media posts and publishes them to **Facebook** or **Threads**.

## Tech stack

- **Framework:** [TanStack Start](https://tanstack.com/start) (React, full-stack: routing + server functions)
- **UI:** React
- **Database:** [Neon](https://neon.tech) (serverless PostgreSQL)
- **Integrations:** Facebook Graph API (Pages), Threads API (Meta), an LLM provider for content generation

---

## Running the app

```bash
npm install
cp .env.example .env        # then fill it in (see below)
npm run dev                 # http://localhost:3000
```

### Admin sign-in

The server refuses to start (in dev, every request returns 503) until these are set in `.env`:

| Variable | Value |
|---|---|
| `ADMIN_USERNAME` | the name you sign in with |
| `ADMIN_PASSWORD_HASH` | the output of `npm run hash-password`, which prompts for your password |
| `SESSION_SECRET` | at least 32 random characters, e.g. `openssl rand -base64 48` |

`npm run hash-password` prints a `scrypt:...` value; paste it as is, without quotes. Changing the password means generating a new hash and restarting. Changing `SESSION_SECRET` signs out every session.

### Unit tests

`npm test` includes repository tests that run against the real database in `.env.test`, so create that file and run `npm run db:migrate:test` first. Use a Neon branch separate from your dev one: `npm run e2e` empties the `posts` table.

### E2E tests

`npm run e2e` reads `.env.test`. Besides the variables above (use throwaway values, never your real password), set `E2E_ADMIN_PASSWORD` to the plain password matching `ADMIN_PASSWORD_HASH`, so the specs can sign in.

---

## Project tooling

This project is built from a Claude project template: a starter template for running a project with [Claude Code](https://claude.com/claude-code). It comes with ready-made subagents, skills, and workflows. Together they take a raw requirement through analysis, implementation, review, E2E testing, and PR/merge, with all project docs kept in a fixed structure under `docs/`.

## What's inside

```
.
├── CLAUDE.md                     # Project instructions for Claude (fill in the TBD fields)
├── .claude/
│   ├── agents/                   # Subagents
│   │   ├── business-analyst.md           # requirement → features + tasks
│   │   ├── business-analyst-reviewer.md  # reviews the breakdown
│   │   ├── developer.md                  # implements a task + unit tests
│   │   ├── reviewer.md                   # reviews code against the task
│   │   └── tester.md                     # writes + runs E2E tests in a real browser
│   ├── skills/
│   │   ├── docs-placement/       # where/how docs are written, templates, checklist rules
│   │   ├── github-flow/          # branch → commit → PR → CI → merge
│   │   ├── requirement-breakdown/  # /requirement-breakdown command
│   │   └── implement-ticket/       # /implement-ticket command
│   └── workflows/
│       ├── requirement-breakdown.js  # BA ⇄ BA-reviewer loop (5 rounds) → docs → PR
│       └── implement-ticket.js       # dev ⇄ reviewer (3) → E2E (3 cycles) → docs → PR
└── docs/
    ├── adr/            # Architecture Decision Records
    ├── architecture/   # System architecture
    ├── diagram/        # Diagrams (Mermaid preferred)
    ├── features/       # Feature specs + progress.md (status of everything)
    └── tasks/          # One folder per feature, one file per task
```

## Getting started

### 1. Create your project from this template
Copy or clone this repo (or use **Use this template** on GitHub), then push it to your own repository. The workflows need a git remote and the GitHub CLI:

```bash
gh auth login
git remote -v   # must show your origin
```

### 2. Start Claude and fill in the project information
Run `claude` in the project folder. `CLAUDE.md` still has `TBD` fields, so Claude will ask you to fill them in first. If it doesn't, say:

> Please fill in the TBD fields in CLAUDE.md.

Have this information ready:

| Section | What to tell Claude |
|---|---|
| §1 Project overview | Project name, purpose/description, target users, key features, what's out of scope |
| §2 Tech stack | Frontend, backend, database, language & version, package manager, hosting, external APIs |
| §3 Commands | install, dev server, unit tests, single test, E2E, lint, type-check, format, build, DB migrate |
| §4 Testing | Unit test framework & location, coverage target, **whether you want an E2E test suite** (yes/no), E2E framework (e.g. Playwright) and scope |
| §5 Git workflow | Base branch (`main` / `develop`), branch naming, commit convention, PR rules, merge method |
| §6 Tickets | Ticket system (GitHub Issues / Jira / Linear / text), ticket ID format, definition of done |
| §7 Code conventions | Folder structure, lint/style rules, naming, error handling, API style |
| §8 UI / design | Component library, visual style, accessibility target, supported browsers/devices |
| §9 Environments | Environments and env file setup |

For anything that doesn't apply, answer `N/A` so Claude won't ask again. When every field is filled in, Claude deletes the setup block at the top of `CLAUDE.md`.

### 3. Have Claude adapt the agents and skills to your project
The agents and skills are written to be generic. Once `CLAUDE.md` is filled in, ask Claude to tailor them:

> CLAUDE.md is filled in. Please update the agents in `.claude/agents/` and the skills in `.claude/skills/` to match this project: the tech stack, commands, test frameworks, whether E2E is enabled, branch/commit conventions, and ticket format.

Typical results:
- **No E2E suite:** the `tester` agent and the E2E steps are marked not applicable, and checklists use `[tester] E2E — N/A`.
- **E2E enabled:** the `tester` agent gets your framework, base URL, and run command (e.g. Playwright + `pnpm e2e`).
- **`developer`** gets your stack's patterns, folder layout, and check commands.
- **`github-flow`** uses your base branch, branch naming, commit convention, and merge method.
- **`docs-placement` templates** use your ticket ID format and definition of done.

Review the diff, then commit it as your project's baseline.

## Day-to-day usage

### New requirement → features and tasks
```
/requirement-breakdown <requirement text, or path to a PRD file>
```
This runs `business-analyst` ⇄ `business-analyst-reviewer` for 5 rounds, checks the docs structure with `docs-placement`, then opens and merges a docs PR with `github-flow`. Afterwards, answer the open questions Claude lists.

### Implement a task end to end
```
/implement-ticket docs/tasks/<feature>/001-<task>.md
```
With no argument, it picks the next `Todo` task from `docs/features/progress.md`.

The workflow runs these steps:
1. **`github-flow start`** creates the task branch.
2. **`developer` ⇄ `reviewer`**, up to 3 rounds.
3. **`tester`** writes and runs the E2E tests from the task's `## E2E scenarios` in a real browser and reports pass/fail with evidence. Failures go back to step 2, up to 3 cycles.
4. **Docs sync:** the docs are updated through `docs-placement`.
5. **`github-flow finish`**: PR, CI, and merge.

### When is a ticket done?
Every feature and task file has a `## Completion checklist`. Each item has an owner (`[developer]`, `[tester]`, `[reviewer]`). **A ticket is `Done` only when every item is ticked**, each with evidence. The developer and tester tick their own items after verifying them, and whoever ticks the last one sets `Status: Done`. `github-flow finish` won't merge while any item is unticked.

### Using the agents directly
You can also ask for any agent by name, for example "use the reviewer agent to review my changes", or run `/github-flow start <task>` and `/github-flow finish` by hand.

## Notes
- The workflows spawn many agents (`implement-ticket` can use about 30 in the worst case), so they cost more tokens than a single chat. Lower the loop counts with `rounds=N`, `reviewRounds=N`, or `testCycles=N`.
- Never commit secrets or `.env` files.
