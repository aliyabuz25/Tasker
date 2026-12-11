# ADR 0002: Build scope for the Codex run
Date: 2026-12-08 · Status: accepted

## Decision
Ali decided that all open and in-progress backlog items are built, in seven phases (P1–P7, see `docs/BACKLOG.md`), by Codex. Six items are set aside: L-052 Telegram bot, L-053 Leyla MCP server, L-070 Sign in with Google, L-071 Google/Outlook calendar sync, L-072 Teams/Slack notifications, L-097 invite link with consent. L-003 (OTP delivery) stays deferred.

## Why
The Structured research (`docs/STRUCTURED_RESEARCH.md`, `docs/STRUCTURED_MCP.md`) showed the gaps. Items that need an outside account or OAuth app (Telegram, Google, Microsoft, MCP clients, invite links) are separate decisions for Ali.

## Consequences
- Tests run against a separate database `leyla_test`; the live database changes only with Ali's approval.
- Items that cannot be proven without Ali (real phone push L-013, real AI speed L-082, Meta setup for L-055) stay 🔄 with the missing part named.
- Reopening a set-aside item needs Ali's message naming it.
