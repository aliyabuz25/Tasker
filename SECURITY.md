# Security

## Secrets
- Secrets live only in `infra/.env` (not committed) and in the DB. `infra/.env.example` lists names without values.
- Compose passes secrets to the api only via `env_file`. Shell variables are not interpolated (this avoids leaking a developer's own key into the app).
- AI keys entered in **AI ayarları** are encrypted at rest (AES-256-GCM) with `AI_KEY_SECRET` from `infra/.env`. Losing or changing that secret makes saved keys unreadable (chat then falls back to rules). The API returns only a masked key; only the owner can change it.

## Access control
- Login: phone + 6-digit code (`crypto.randomInt`) in `otp_codes`, valid 10 min, max 5 attempts. Codes are logged only when `DEV_SHOW_OTP=1`. Session: JWT (30 days) signed with `JWT_SECRET`.
- `DEV_SHOW_OTP=1` returns the code in the API response, so anyone could log in as any phone. Use it only locally, and set `0` before real users get access (there is no SMS sender yet).
- Authorization is checked in API code (`memberOf`, `requireRole`, `taskCompany` with employee visibility). The DB RLS policies are **not enforced** (the API connects as the DB owner); `test/isolation.mjs` proves cross-company and role isolation. Postgres is bound to 127.0.0.1.
- Employees see only tasks they created, are assigned to, or that someone in their branch works on. Only the owner can add managers or owners.
- The server calls the AI endpoint the owner typed. Private, loopback, link-local and metadata addresses are refused and redirects are not followed; `AI_ALLOW_PRIVATE=1` lifts this for a local Ollama. DNS rebinding is still open (see TECHNICAL_DEBT.md).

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
