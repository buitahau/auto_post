# 0003. Use Drizzle ORM and drizzle-kit with the Neon serverless driver

- **Status:** Proposed
- **Date:** 2026-12-06
- **Deciders:** Project owner (adopted default from admin-access Open question 6)
- **Related:** [admin-access](../features/admin-access.md), [admin-access/001](../tasks/admin-access/001-project-skeleton-and-database.md), [ai-post-generation/003](../tasks/ai-post-generation/003-posts-table-and-status-transitions.md), [system-overview](../architecture/system-overview.md)

## Context
The database is Neon Postgres (fixed in CLAUDE.md). The app needs typed queries, versioned migrations, and conditional updates for the status-transition guard and optimistic concurrency (`WHERE status = … AND updated_at = …`). The stack is TypeScript with TanStack Start.

## Options considered
1. **Drizzle ORM + drizzle-kit + `@neondatabase/serverless`**: SQL-like, fully typed, lightweight, first-class Neon support, SQL migration files. Cons: younger ecosystem than Prisma.
2. **Prisma**: mature, good tooling. Cons: separate schema language and generated client, heavier runtime, conditional `UPDATE … RETURNING` patterns are less direct.
3. **Raw SQL (`postgres`/`pg`) + a migration tool**: full control. Cons: no type safety for rows; more hand-written mapping.

## Decision
Option 1. Schema is defined in TypeScript, migrations are generated with drizzle-kit and committed, and the connection uses `DATABASE_URL`. Use separate Neon branches for dev, test and the VPS.

## Consequences
- **Positive:** typed rows and queries; transition guard and optimistic concurrency are plain conditional updates.
- **Negative / trade-offs:** team must learn Drizzle's API; some advanced SQL needs the `sql` template escape hatch.
- **Follow-ups:** record the migrate command in CLAUDE.md §3 (admin-access/001).
