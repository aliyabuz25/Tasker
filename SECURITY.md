# Security

## Secrets
- Secrets live only in `infra/.env` (not committed) and in the DB. `infra/.env.example` lists names without values.
- Compose passes secrets to the api only via `env_file`. Shell variables are not interpolated (this avoids leaking a developer's own key into the app).
- AI keys entered in **AI ayarları** are encrypted at rest (AES-256-GCM) with `AI_KEY_SECRET` from `infra/.env`. Losing or changing that secret makes saved keys unreadable (chat then falls back to rules). The API returns only a masked key; only the owner can change it.

## Access control
- Login: phone + 6-digit code (`crypto.randomInt`) in `otp_codes`, valid 5 min, max 5 attempts, sent over WhatsApp, at most one message per number every 30 seconds. Session: JWT signed with `JWT_SECRET`, 30 days, or 12 hours without "stay signed in". A session cannot be ended from the server yet.
- `POST /auth/skip` is public while `ALLOW_SKIP_LOGIN` is not `0`: 20 per address and hour. It makes a new guest who owns only a new, empty company. Numbers a guest adds are stored apart (`guest-<id>:<number>`), so they never meet a real account; guests get no requests to join, no WhatsApp control and send nothing over WhatsApp once a real owner exists. If the server has an AI key in its environment, guests use it too. Set `0` before the address is widely known. `test/skip.mjs` proves the isolation.
- `POST /auth/join` is public: 10 requests per address and hour, 200 open requests at most, no message to the number, no company names in the answer. Every owner in the system sees the open requests. Only an owner decides, and approval never makes an owner.
- `DEV_SHOW_OTP=1` returns the code in the API response, so anyone could log in as any phone. Use it only locally, and set `0` before real users get access (there is no SMS sender yet).
- Authorization is checked in API code (`memberOf`, `requireRole`, `taskCompany` with employee visibility). The DB RLS policies are **not enforced** (the API connects as the DB owner); `test/isolation.mjs` proves cross-company and role isolation. Postgres is bound to 127.0.0.1.
- Employees see only tasks they created, are assigned to, or that someone in their branch works on. Only the owner can add managers or owners.
- The server calls the AI endpoint the owner typed. Private, loopback, link-local and metadata addresses are refused and redirects are not followed; `AI_ALLOW_PRIVATE=1` lifts this for a local Ollama. DNS rebinding is still open (see TECHNICAL_DEBT.md).
- Translation sends the texts of tasks and comments (no names of accounts, no numbers of members, no company name) to Google's public translate endpoint, without a key. `TRANSLATE_URL=off` stops that; then only the connected AI translates. Each person can switch translation off in the profile.
- Notification buttons: `POST /ring` needs no session but a token for one ring of one person, signed with a key derived from `JWT_SECRET`, valid one day. It can only answer that ring.
- Proofs of finished tasks (`task_proofs`): added by the people on the task, its author or a manager; the photo is served only to those who can see the task.

## Rules for the 2026-12-08 build (new endpoints and workers)
- Every new route checks membership and role; employees and managers get only what `VISIBLE` allows. `test/isolation.mjs` gets a case for each new data-returning route (reports, search, stats, flags, error log).
- Reports (L-054): CSV cells that start with `=`, `+`, `-` or `@` are escaped; an employee gets 403.
- WhatsApp (L-055): the webhook verifies `X-Hub-Signature-256` with the app secret before reading the body and rejects a bad signature with 401. Tokens and the app secret live only in `infra/.env`. An unknown phone number gets no data back. Off when its env names are unset.
- Error log (L-064): the client error route needs a login, is rate limited and size limited, stores no message bodies, tokens or phone numbers, and is cleaned after 30 days.
- Feature flags: only the owner changes them; the client receives only the flags it needs.
- Recurrence and bulk actions: every instance or task in a batch is permission-checked on its own; a skipped one is reported, never silently changed.
- Calendar, Telegram, MCP, Google/Microsoft sign-in and invite links are not built (set aside by Ali, 2026-12-08), so no OAuth client secrets or public invite endpoints exist.
- Agents working on the repo follow the live-system rules in `AGENTS.md`: no live database change, rebuild, push or real message without Ali's approval.

## Reporting
Report a vulnerability privately to the project owner (Ali). Don't open a public issue. Include steps to reproduce.
