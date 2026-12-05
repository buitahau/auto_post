# 0004. Single admin with env-configured credentials and a signed stateless session cookie

- **Status:** Proposed
- **Date:** 2026-12-06
- **Deciders:** Project owner (adopted defaults from admin-access Open questions 1–3, 7)
- **Related:** [admin-access](../features/admin-access.md), [admin-access/002](../tasks/admin-access/002-admin-login-and-logout.md), [admin-access/003](../tasks/admin-access/003-protect-routes-and-rate-limit-login.md), [system-overview](../architecture/system-overview.md)

## Context
Every action in the app either spends the owner's Claude subscription quota or posts publicly to the Facebook Page, and the app is reachable from the public internet. Only one person (the owner) uses it during the POC.

## Options considered
1. **Single admin, `ADMIN_USERNAME` + `ADMIN_PASSWORD_HASH` env vars, signed httpOnly cookie**: no user table, no sign-up flow, minimal code. Cons: password change needs a server env change and restart; one account only.
2. **Users table with sessions in the DB**: supports many users and server-side revocation. Cons: more tables, screens and code than a single-owner POC needs.
3. **Facebook login (OAuth)**: no password to manage. Cons: Meta app setup and review, more moving parts.
4. **Only network-level protection (VPN, SSH tunnel, proxy basic auth)**: no app code. Cons: weaker UX, easy to misconfigure, no in-app sign-out.

## Decision
Option 1. Password hash with Node's built-in `crypto.scrypt` (no native dependency). Session is a stateless cookie signed with `SESSION_SECRET` (≥ 32 chars): httpOnly, `SameSite=Lax`, `Secure` in production, 7 days absolute, no sliding renewal. Protection is enforced by two global guards (function middleware and request middleware) so new endpoints are protected by default. Login is rate-limited in memory to 5 failures per IP per 15 min; the client IP comes from the right-most `X-Forwarded-For` entry only when `TRUST_PROXY=true`. The server refuses to start if any auth variable is missing.

## Consequences
- **Positive:** no auth tables; small attack surface; secure by default for new routes.
- **Negative / trade-offs:** sessions can't be revoked individually before expiry (rotating `SESSION_SECRET` signs everyone out); the rate limiter resets on restart and assumes one process.
- **Follow-ups:** provide a `hash-password` script. Revisit with option 2 if more users are added (which also triggers the API-key switch in [ADR-0001](0001-claude-code-cli-on-subscription.md)).
