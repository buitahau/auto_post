# 0005. Publish to one Facebook Page with a manually managed long-lived Page token

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** Project owner (adopted defaults from facebook-publishing Open questions 1–3, 5)
- **Related:** [facebook-publishing](../features/facebook-publishing.md), [facebook-publishing/001](../tasks/facebook-publishing/001-facebook-graph-client.md), [facebook-publishing/002](../tasks/facebook-publishing/002-publish-draft-to-page.md), [system-overview](../architecture/system-overview.md)

## Context
The POC publishes text posts to a single Facebook Page owned by the admin. Publishing needs a Page access token with `pages_manage_posts` and `pages_read_engagement`. Building in-app OAuth and token refresh is a sizeable feature, and Meta App Review is not needed when an app admin posts to a Page they manage while the app is in Development mode.

## Options considered
1. **Manual long-lived Page token in env (`FB_PAGE_ID`, `FB_PAGE_ACCESS_TOKEN`)**: generated once via Graph API Explorer + token exchange and stored in the VPS EnvironmentFile. Cons: manual renewal; token can be invalidated by a password change or removed permission.
2. **In-app Facebook OAuth with stored, refreshed tokens**: self-service, supports several Pages. Cons: OAuth flow, token storage and encryption, more Meta setup.
3. **Third-party scheduler (Buffer, Hootsuite, etc.)**: no Graph integration to write. Cons: extra cost and dependency; loses control of error handling.

## Decision
Option 1, with the Meta app kept in Development mode and the Graph API version pinned via `FB_GRAPH_API_VERSION`. The token is used only on the server, sent in the `Authorization` header or POST body, and never logged. If either variable is missing, the app still runs and Publish is disabled with "Facebook is not configured." Publish never retries automatically; Graph errors map to `token_invalid`, `permission_denied`, `rate_limited`, `duplicate_post`, `facebook_error`, and a timeout after sending maps to `publish_unknown_result`.

## Consequences
- **Positive:** smallest possible integration; no token storage in the database.
- **Negative / trade-offs:** an expired token blocks publishing until the operator updates the env and restarts; only one Page.
- **Follow-ups:** document token creation and rotation in the VPS runbook (poc-deployment/002); `/settings` shows connection status (facebook-publishing/004). Revisit with option 2 when multiple Pages or Threads publishing are added.
