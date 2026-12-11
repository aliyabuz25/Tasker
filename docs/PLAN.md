# Plan
MVP: 1) core data model + history  2) AI chat (text/voice, tr/az/en/ru, confirm card)  3) reminders + push  4) web panel (Telegram bot set aside 2026-12-08)
Final: WhatsApp Business API, branch dashboards/reports, files/photos, recurring tasks, roles, AI assistant queries, store release.
Stack now: Node/Fastify API + Postgres 16 in docker, one static web page (Kanbo look), AI via Anthropic or any OpenAI-compatible endpoint (incl. GhostCLI), set per company.

## Status 2026-12-08
Done since 2026-12-07: own Whisper speech-to-text, web push wiring, several tasks per message with Accept All / Discard / Regenerate, AI edit and delete by chat, conversational AI with memory, subtasks and notes from lists, task length, conflict warning, Replan (morning card), photo to tasks, edit request and regenerate, visual task cards, task view.
Next: the Codex build of all remaining open items in seven phases (see below).

## Status 2026-12-07
Done:
- Text chat → task draft → confirm → board.
- Rule + AI parser, reminders into chat.
- Gün planı, Komanda with branches.
- AI ayarları (4-step provider/key/endpoint/model with test).
- DB-stored login codes.

## Next: phases F0–F6
Full plan in `docs/IMPROVEMENT_PLAN.md`, items with acceptance criteria in `docs/BACKLOG.md`, research in `docs/STRUCTURED_RESEARCH.md`.

| Phase | Goal |
| --- | --- |
| F0 | Foundation and security: git, secure OTP + real channel, key encryption, SSRF guard, employee visibility, tests, CI |
| F1 | Voice messages + PWA/web push |
| F2 | AI parity: many tasks per message, Accept All/Discard/Regenerate, AI edit, explicit dates |
| F3 | Timeline UX: task fields, drag and drop, week/month, Inbox |
| F4 | Recurring tasks + Replan |
| F5 | Team: branch on task, role views, WhatsApp bot, reports (Telegram and MCP set aside) |
| F6 | Polish: search, focus timer, stats, monitoring |
| F7 | Widget view (calendar and sign-in integrations set aside) |

## Build plan from 2026-12-08 (decision by Ali, see `docs/decisions/0002-build-scope-for-codex.md`)
All open and in-progress backlog items are built by Codex, in this order. Items, acceptance criteria and the set-aside list are in `docs/BACKLOG.md`; the prompt is `docs/CODEX_PROMPT.md`.

| Phase | Theme | Items |
| --- | --- | --- |
| P1 | Close what is half done | L-023, L-080, L-082, L-014, L-043 + L-047, L-013 |
| P2 | Task data model | L-030, L-094, L-091, L-092, L-050 |
| P3 | Reliable chat actions | L-093, L-090, L-095, L-098, L-099, L-045 |
| P4 | Recurring tasks | L-096, L-040, L-041, L-046 |
| P5 | Timeline UX | L-034, L-031, L-033, L-032, L-035, L-036, L-037 |
| P6 | Team and reports | L-051, L-054, L-055 |
| P7 | Polish | L-060, L-061, L-062, L-063, L-064, L-048 |

Set aside by Ali (not built now): Telegram bot (L-052), Leyla MCP server (L-053), Sign in with Google (L-070), Google/Outlook calendar sync (L-071), Teams/Slack notifications (L-072), invite link (L-097). Still deferred: OTP delivery (L-003).

Each phase ends with green tests, updated docs and a commit on `codex/backlog`. Live database and live API change only after Ali approves a `DEPLOY REQUEST`.

## Deferred (won't this time)
- Expo mobile app: the web page works on the phone for now.
- Kanbo Next.js panel: Timeline view, drag and drop.
- Store release and a native mobile app (a real OS widget needs one).
- Telegram, MCP, Google and Microsoft integrations, invite links (set aside 2026-12-08).
- OTP delivery by SMS/Telegram/WhatsApp (L-003).
(Several tasks per message, API key encryption and the SSRF guard are done; recurring tasks, explicit dates, WhatsApp, photos and reports are in the build plan above.)
