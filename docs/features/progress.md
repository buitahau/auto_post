# Feature progress

_Last updated: 2026-12-08_

Statuses: `Todo` · `In progress` · `In review` · `Done` · `Blocked`

## Summary

| Feature | Status | Tasks done | Owner | Spec |
|---|---|---|---|---|
| admin-access | Done | 3 / 3 | Unassigned | [spec](admin-access.md) |
| ai-post-generation | In progress | 3 / 5 | Unassigned | [spec](ai-post-generation.md) |
| post-review | Todo | 0 / 4 | Unassigned | [spec](post-review.md) |
| facebook-publishing | Todo | 0 / 4 | Unassigned | [spec](facebook-publishing.md) |
| poc-deployment | Todo | 0 / 3 | Unassigned | [spec](poc-deployment.md) |

Priority (MoSCoW): all five features are **Must** for the POC. Should-level tasks: post-review/003 (feature ACs AC9–AC10) and post-review/004 (feature AC11), all marked Should, and facebook-publishing/004 (feature AC10 marked Should). No Must task depends on a Should task; the shared `ConfirmDialog` is built by whichever of facebook-publishing/002 and post-review/003 runs first. **MVP cut:** every Must task, ending with poc-deployment/003 (live on the VPS). Suggested build order: admin-access, ai-post-generation, post-review, facebook-publishing, poc-deployment, then the Should tasks.

## admin-access

| # | Task | Status | Assignee | Notes |
|---|---|---|---|---|
| 001 | [Project skeleton, Neon connection and test tooling](../tasks/admin-access/001-project-skeleton-and-database.md) | Done | | Must; no deps; start here; owns the startup hook, E2E DB fixtures and `ENABLE_TEST_HOOKS` |
| 002 | [Admin login and logout](../tasks/admin-access/002-admin-login-and-logout.md) | Done | | Must; after 001 |
| 003 | [Protect all routes and server functions, rate-limit login](../tasks/admin-access/003-protect-routes-and-rate-limit-login.md) | Done | | Must; after 002; adds protected placeholders for `/posts` and `/posts/new` |

## ai-post-generation

| # | Task | Status | Assignee | Notes |
|---|---|---|---|---|
| 001 | [Prompt template, fake runner and one-at-a-time queue](../tasks/ai-post-generation/001-prompt-template-fake-runner-and-queue.md) | Done | | Must; after admin-access/001 |
| 002 | [Claude CLI runner on the subscription login](../tasks/ai-post-generation/002-claude-cli-runner.md) | Done | | Must; after 001 |
| 003 | [Posts table and status-transition guard](../tasks/ai-post-generation/003-posts-table-and-status-transitions.md) | Done | | Must; after admin-access/001; parallel with 001–002 |
| 004 | [Topic form, background generation and draft view](../tasks/ai-post-generation/004-topic-form-and-draft-generation.md) | Todo | | Must; after 001, 002, 003, admin-access/003 |
| 005 | [Generation failure messages, retry and stale recovery](../tasks/ai-post-generation/005-generation-retry-and-stale-recovery.md) | Todo | | Must; after 004 |

## post-review

| # | Task | Status | Assignee | Notes |
|---|---|---|---|---|
| 001 | [Post list with status filter and paging](../tasks/post-review/001-post-list-with-filters.md) | Todo | | Must; after ai-post-generation/003, ai-post-generation/004, admin-access/003 (needs the `/posts/<id>` and `/posts/new` routes) |
| 002 | [Edit and save a draft](../tasks/post-review/002-edit-and-save-draft.md) | Todo | | Must; after 001, ai-post-generation/004 |
| 003 | [Discard and regenerate a post](../tasks/post-review/003-discard-and-regenerate.md) | Todo | | Should; after 002, ai-post-generation/005 |
| 004 | [Restore previous draft after a failed regenerate](../tasks/post-review/004-restore-previous-draft.md) | Todo | | Should; after 003 |

## facebook-publishing

| # | Task | Status | Assignee | Notes |
|---|---|---|---|---|
| 001 | [Facebook Graph client with error mapping](../tasks/facebook-publishing/001-facebook-graph-client.md) | Todo | | Must; after admin-access/003 |
| 002 | [Publish a draft to the Facebook Page](../tasks/facebook-publishing/002-publish-draft-to-page.md) | Todo | | Must; after 001, post-review/002 |
| 003 | [Publish failure messages, retry and stale recovery](../tasks/facebook-publishing/003-publish-failure-and-retry.md) | Todo | | Must; after 002, ai-post-generation/005 |
| 004 | [Facebook connection status on the settings page](../tasks/facebook-publishing/004-facebook-connection-settings.md) | Todo | | Should; after 001, admin-access/003 |

## poc-deployment

| # | Task | Status | Assignee | Notes |
|---|---|---|---|---|
| 001 | [Health check endpoint](../tasks/poc-deployment/001-health-check-endpoint.md) | Todo | | Must; after ai-post-generation/002, facebook-publishing/001, admin-access/003 |
| 002 | [VPS runbook, systemd service and complete env example](../tasks/poc-deployment/002-vps-runbook-and-service.md) | Todo | | Must; after 001; repo artefacts only |
| 003 | [First live deployment on the VPS](../tasks/poc-deployment/003-first-vps-deployment.md) | Blocked | | Must; after 002 and all other Must tasks; Blocked: waiting for VPS SSH access and a domain from the user |
