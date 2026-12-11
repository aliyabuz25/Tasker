# AGENTS.md: rules for AI assistants working on Leyla (Codex, Claude, others)

Read first, in this order: `README.md` (what exists, how to run), `docs/ARCHITECTURE.md`, `SECURITY.md`, `TECHNICAL_DEBT.md`, `docs/BACKLOG.md` (scope and acceptance criteria). The full task for the current build is `docs/CODEX_PROMPT.md`.

## Commands
- Run: `cd infra && env -u ANTHROPIC_API_KEY docker compose up -d --build`. After any change in `apps/api/src` or `apps/api/public`, rebuild `api` (files are baked into the image).
- Never let a shell `ANTHROPIC_API_KEY` reach the container. The api service reads only `infra/.env`.
- Syntax check: `cd apps/api && npm run check`. Unit tests: `npm test`. E2E: `npm run test:e2e`. Mock-AI task-creation test: `npm run test:create`.
- Syntax of the front end: it is one inline script in `public/index.html`; check it in a real browser (see Rules).

## Test environment (use this, not the live database)
- The live database is `leyla`. Never point a test at it. Create a separate one once: `docker exec infra-db-1 psql -U leyla -d postgres -c "create database leyla_test"`.
- Apply every migration to it in order: `for f in supabase/migrations/*.sql; do docker exec -i infra-db-1 psql -U leyla -d leyla_test -v ON_ERROR_STOP=1 < $f; done`. Drop and recreate it when a migration changes.
- Start a test API on port 3100 with `DATABASE_URL` pointing at `leyla_test`, `DEV_SHOW_OTP=1`, `REMINDER_POLL_MS=2000`, its own `JWT_SECRET` and `AI_KEY_SECRET`, and (for the creation tests) `ANTHROPIC_BASE_URL` pointing at `test/mock-ai.mjs`. Read the DB password from the environment or `infra/.env` at run time; never copy it into a file.
- Then `cd apps/api && API=http://localhost:3100 npm run test:e2e`. Every suite must print `ALL PASSED` (or pass its assertions).
- Stop the test server by its pid (`ss -ltnp | grep 3100`), not with `pkill -f`.
- Known failure on a fresh checkout: `push.mjs` "/icon-192.png served without login" (png icons are not in git). Do not hide it; note it in the phase report.

## Rules
- UI text is in Azerbaijani. Code, comments, docs and commit messages are in English.
- Keep the stack small: Fastify + `pg` + one static `public/index.html` (vanilla JS). No framework, bundler or new runtime dependency without a written reason in `docs/decisions/`.
- Authorization is enforced in the API (`memberOf`, `requireRole`, `taskCompany`, `VISIBLE`), not by DB RLS (see SECURITY.md). Every new company-scoped route checks membership and role, and gets a test in `test/isolation.mjs`.
- Never return `ai_settings.api_key` to the client, only `mask()`. Only the owner may change AI settings.
- If the AI call fails, chat must still work through `ruleParse`. A feature that only works with AI must say so in `TECHNICAL_DEBT.md`.
- Migrations are additive and idempotent (`if not exists`), numbered `supabase/migrations/00NN_name.sql` after the last one (the next is `0010`). Never edit an applied migration. Never drop or rewrite existing data.
- Don't test in a real company (the live one is "Orbitson"). The E2E suites create their own company.
- Never write keys, passwords, tokens or `infra/.env` values into files, commits, logs or chat. Only variable names go into `infra/.env.example`.
- Verify UI changes in a real browser at desktop width and 390 px (no sideways scroll at 390 px). Record every shortcut in `TECHNICAL_DEBT.md` (shortcut | impact | workaround | why it can wait | closure condition).
- Do not mark anything ✅ or "hazır" unless its acceptance criteria in `docs/BACKLOG.md` were met and tested. Partly done stays 🔄 and says what is missing.
- Do not copy Structured's logo, images, texts, brand or code. Leyla re-creates behaviour with its own design.

## Live system: what needs Ali's approval
Without Ali's explicit yes in the conversation, an agent must not:
- apply a migration to the live database `leyla`, or run any write against it;
- rebuild or restart the live `api` container (`infra-api-1`) or touch `infra-db-1` data;
- push to a remote, force-push, rewrite history, or delete a branch;
- send a real message (push, WhatsApp, email, chat) to a real person;
- change `infra/.env` or any secret.
When a phase is ready, print a `DEPLOY REQUEST` block (migrations to apply, rebuild command, what to check afterwards) and stop. Ali approves it, then the apply and rebuild are done.

## Do not touch
- `infra/.env`, `07-kanbo.zip`, `apps/api/node_modules/`, the Orbitson company's data.
- Out of scope by Ali's decision of 2026-12-08: Telegram bot (L-052), Leyla MCP server (L-053), Google sign-in (L-070), Google/Outlook calendar sync (L-071), Teams/Slack (L-072), invite link (L-097). No code, tables, routes or placeholders for them.
- OTP delivery (L-003) stays deferred; `DEV_SHOW_OTP` behaviour does not change.

## Git
- Work on the branch `codex/backlog` (create it from the current branch). One commit per item or small group, never a giant commit. Message: first line imperative with the item id (`L-023: read explicit dates in the rule parser`), body says what and why.
- Never push. Never commit `infra/.env`, backups, `node_modules`, or keys.
- Before each commit: `npm run check`, `npm test`, and the affected E2E suites.

## Where things live
`apps/api/src/server.js` (routes, workers), `parse.js` (AI and rule parser, providers), `security.js`, `push.js`; `apps/api/public/index.html` (the whole UI); `apps/api/test/` (unit in `test/unit`, E2E `*.mjs`, `mock-ai.mjs`); `services/whisper`; `supabase/migrations`; `infra/docker-compose.yml`; `docs/`.
