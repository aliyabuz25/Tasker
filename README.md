# Leyla: AI task assignment for multi-branch teams

The owner writes a message in the chat ("Rəşad sabah saat 15:00-a qədər depo sayımını bitirsin, 30 dəqiqə əvvəl xatırlat"). Leyla turns it into a task draft (title, assignees, due time, reminder), the owner confirms it, and the task shows up on the board and in the day plan. Reminders come back into the same chat.

## What works now (2026-12-07)
- **Login:** phone + one-time code. Codes are stored in the DB (`otp_codes`), expire in 10 minutes and allow 5 attempts. No SMS sender yet: with `DEV_SHOW_OTP=1` the code is shown in the app. Token is a JWT valid for 30 days.
- **Company setup:** owner creates the company, adds branches and workers (name, phone, branch). Roles: `owner`, `manager`, `employee`.
- **Chat → task:** message → draft card. Card fields can be edited before **Təsdiqlə** or the draft can be cancelled. Confirm creates the task (project "Ümumi"), its assignees, and reminders for the owner and the assignees.
- **Parsing:**
  - AI parser when a model is configured (forced tool call, returns title, assignee ids, due time, reminder, priority, unclear names).
  - Rule parser (az/tr) as fallback, or when there is no key: names with suffixes, "sabah", "birigün", weekdays, "N gün/həftə sonra", "saat 15:00", "N dəqiqə əvvəl xatırlat", urgency words.
  - Two people with the same first name → the card asks which one.
  - The card shows "AI ilə hazırlandı · model" or "Qayda ilə oxundu".
- **Reminders:** a worker checks every 5 s (`REMINDER_POLL_MS`), posts "⏰ Xatırlatma: …" into the person's chat and sends a web push to their subscribed devices.
- **Voice:** mic button next to the composer, language chip AZ/TR/RU/EN. The browser's speech recognition fills the text live; if the browser lacks it, the recording is sent to `POST /transcribe` (needs an OpenAI/Groq key in AI ayarları or `STT_BASE_URL`). The user checks the text, then sends it.
- **PWA + push:** installable (manifest, service worker). The chat shows a "Bildirişləri aç" banner; on iPhone the app must be added to the home screen first.
- **Gün planı:** week strip, hourly timeline with a "now" line, reminders, check to mark done, overdue and undated lists.
- **Lövhə:** three columns (Gözləyir / İcrada / Bitdi); the arrow moves a card forward.
- **Subtasks (Structured-style):** a list in the message ("…:\n- un\n- şəkər") becomes one task with steps; workers tick them in the task view (tap a title). Board and day plan show ☑ 2/3.
- **Conflict warning:** the draft warns when the same person already has a task within an hour.
- **Photo → tasks:** 📷 in the composer; a photo of a paper list becomes cards (needs a model that reads images). "✎ Sorğu" edits the sent request and makes the cards again. Cards have a "Qeyd" field. Messages are limited to 2000 characters.
- **Task length:** "yarım saat", "14:00-15:30" → ⏱ chip, start–end in the day plan.
- **Replan:** overdue tasks get four choices (tarixsizə at, sabaha / seçilmiş vaxta, sil, tamamla) in the day plan, in the task view, and on a chat card ("gecikənlər", or automatically at 09:00 with a push). A badge shows after 3 postponements.
- **Komanda:** KPIs, worker cards with workload, add worker or branch.
- **AI ayarları** (owner only), four steps:
  1. Pick a provider: GhostCLI, Anthropic, OpenRouter, Groq, OpenAI, Ollama, or other. Each has a link to create a key.
  2. Paste the key. The prefix picks the provider (`gcli_`, `sk-ant-`, `sk-or-`, `gsk_`, `sk-`) and spaces are removed.
  3. The endpoint fills in by itself. Anthropic format: no `/v1` at the end (removed automatically). OpenAI format: ends with `/v1`.
  4. **Yoxla** sends a real sample request and loads the models this key can use. Then **Yadda saxla**.
  - Errors (401/402/403/404/429/timeout/no connection) are explained in Azerbaijani.
  - Settings are stored per company in `ai_settings`. The key is never sent back to the browser, only a masked form.
  - Priority: company settings, then `ANTHROPIC_API_KEY` from `infra/.env`, then the rule parser.
- **UI:** one static page `apps/api/public/index.html` (vanilla JS, Kanbo look from `07-kanbo.zip`), works in a phone browser.

## Layout
- `apps/api/src/server.js`: Fastify API, auth, chat, tasks, AI settings, reminder worker
- `apps/api/src/parse.js`: rule parser, AI providers (Anthropic Messages / OpenAI chat completions), key and endpoint detection, error explanations
- `apps/api/public/index.html`: the whole web app
- `apps/api/src/security.js`: OTP codes, AI key encryption, SSRF guard
- `apps/api/test/`: `unit/*.test.mjs` (`npm test`), `chat.mjs` and `isolation.mjs` (`npm run test:e2e`)
- `supabase/migrations/`: Postgres schema. `0001` core, `0002` OTP codes, `0003` AI settings, `0004` push subscriptions, `0005` STT settings, `0006` task icon, `0007` Replan counter, `0008` message photos, `0009` task length
- `infra/`: docker compose (Postgres 16 + API), see `infra/README.md`
- `docs/PLAN.md`: plan and what is deferred. `TECHNICAL_DEBT.md`: known shortcuts

## Run
1. `cd infra && cp .env.example .env`, then set `DB_PASSWORD`, `JWT_SECRET` and `AI_KEY_SECRET` (`openssl rand -hex 32`). Leave `ANTHROPIC_API_KEY` empty and set the key in the app's **AI ayarları** instead. `DEV_SHOW_OTP=1` is for testing only.
2. `docker compose up -d --build`. Open http://localhost:3000, or through a Cloudflare tunnel on the phone.
3. Log in with a phone number → create the company → **Komanda**: branches and workers → **Leyla AI**: write a task → **Təsdiqlə**.

Every change to `public/` or `src/` needs `docker compose up -d --build api` (files are copied into the image).
A new migration on an existing DB is not applied automatically: `docker exec -i infra-db-1 psql -U leyla -d leyla < supabase/migrations/000X_….sql`.

## API (Bearer token except auth)
| Area | Endpoints |
| --- | --- |
| Auth | `POST /auth/request {phone}` → `{dev_code?}`, `POST /auth/verify {phone, code, full_name?}` → `{token, user}`, `GET/PATCH /me` |
| Joining | `POST /auth/join {full_name, phone, note?}` (public), `GET /companies/:id/join-requests`, `POST /companies/:id/join-requests/:requestId {approve, role?, branch_id?}` (owner) |
| Company | `POST /companies`, `GET/POST /companies/:id/branches`, `GET/POST /companies/:id/members` |
| Tasks | `GET/POST /tasks` (`?mine=1`, with `sub_total`/`sub_done`), `GET/PATCH /tasks/:id`, `POST /tasks/:id/replan`, `POST /tasks/:id/assign`, `POST /tasks/:id/handoff`, `GET /tasks/:id/events`, `GET/POST /projects` |
| Chat | `GET/POST /messages`, `POST /messages/:id/confirm` (card overrides: title, assignee_ids, due_at, remind_at), `POST /messages/:id/reject` |
| Reminders | `GET/POST /reminders`, `GET /reminders/ringing`, `POST /reminders/:id/answer {action: ok, snooze, done; minutes, until}`, `POST /ring` (buttons of a notification), `PUT /tasks/:id/alarm-style {sound, nag, scope}` |
| Finished tasks | `POST /tasks/:id/complete {note, image}`, `GET /tasks/:id/proofs/:proof` |
| Voice / push | `POST /transcribe {audio(base64), mime, lang}`, `GET /push/key` (public), `POST /push/subscribe`, `POST /push/unsubscribe`, `POST /push/test` |
| AI settings | `GET /companies/:id/ai` (owner/manager), `PUT …/ai`, `POST …/ai/test`, `POST …/ai/models` (owner) |

## Verified
- `apps/api/test/chat.mjs` passes 17/17: draft, assignee, due 15:00 Baku, reminder, confirm, double confirm rejected, two assignees, card edit, cancel, board, status change, worker's "mine", reminder delivered into chat, history.
- In the browser (agent-browser):
  - Login, chat, board, day plan, team, desktop and mobile layouts.
  - AI settings with an OpenAI-compatible mock server: Yoxla, model list, save, chat draft "AI ilə hazırlandı".
  - Real 401 answers from api.anthropic.com and ghostcli.cloud with fake keys, shown as clear messages.
- Not verified: a successful call with a real Anthropic, OpenAI or GhostCLI key.

Run the test against a separate instance:

```bash
PORT=3100 DEV_SHOW_OTP=1 REMINDER_POLL_MS=2000 DATABASE_URL=postgres://leyla:<DB_PASSWORD>@127.0.0.1:5434/leyla JWT_SECRET=x node apps/api/src/server.js
```

```bash
cd apps/api && npm test && API=http://localhost:3100 npm run test:e2e
```

The test API must use the same `AI_KEY_SECRET` as the live container, because they share the DB.

The test creates a fresh company each run. Don't test inside the live company.
