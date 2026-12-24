# Architecture

```
Phone / desktop browser
   │  HTTPS (Cloudflare tunnel → 127.0.0.1:3000)
   ▼
apps/api (Node 22, Fastify)          ──► AI provider (optional, per company)
   ├─ GET /  → public/index.html          Anthropic /v1/messages  or
   ├─ REST API (JWT bearer)               OpenAI-compatible /chat/completions
   ├─ parse.js: AI parser → rule parser fallback
   ├─ reminder worker + Replan worker (setInterval)
   └─ whisper service (own speech-to-text, internal to compose)
   │
   ▼
Postgres 16 (docker, 127.0.0.1:5434)
```

## Main flow: message → task
1. `POST /messages {body}` stores the user's message.
2. Config: `aiConfig(company)` (row in `ai_settings`) or `envConfig()` (`ANTHROPIC_API_KEY`). Without either, rules only.
3. `parseMessage()` asks the model for a forced tool call `create_task_draft` (title, assignee_ids, ambiguous_ids, due_at, remind_at, priority). On any error it uses `ruleParse()` and returns `ai_error`.
4. The reply message stores the draft in `messages.proposal` with `proposal_state='pending'`.
5. `POST /messages/:id/confirm` (the card's edits override the draft) creates the task in project "Ümumi", plus `task_assignees`, `reminders` (owner and assignees) and `task_events`. `…/reject` cancels it.
6. The worker (every `REMINDER_POLL_MS`, default 5 s) takes due reminders, posts "⏰ Xatırlatma" chat messages and sets `sent_at` in one transaction, then sends socket, push and WhatsApp. A reminder stays open until `acked_at` is set; with `nag` it rings again at `ring_at`, six times at most.

## Data (supabase/migrations)
- `companies`, `branches`, `profiles` (users, by phone), `members` (company role: owner/manager/employee, branch).
- `projects`, `tasks` (with `parent_task_id` for subtasks), `task_assignees`, `task_events` (history, partly written by triggers), `reminders`.
- `messages` (chat + draft proposal), `otp_codes` (login), `ai_settings` (per company: provider, base_url, api_key, model).
- RLS policies exist in 0001, but the API connects as the DB owner, so they are not enforced. Access control lives in the API.

## AI providers (parse.js)
- `detectProvider()`:
  - Picks the format: `anthropic` or `openai`.
  - Uses the key prefix when the endpoint is empty (`gcli_` → GhostCLI, `sk-ant-` → Anthropic, `sk-or-` → OpenRouter, `gsk_` → Groq, `sk-` → OpenAI).
  - Normalises the URL: Anthropic base without `/v1`, OpenAI base with `/v1`.
- `explainError()` maps HTTP status and network errors to Azerbaijani hints.
- `testModel()` sends a sample message. `listModels()` calls `/v1/models` or `/models`.

## Frontend (public/index.html)
- One page, vanilla JS, Kanbo design tokens.
- Views: Leyla AI (chat), Gün planı, Lövhə, Komanda, AI ayarları (owner only).
- Popups via `ask()`. The token is kept in `localStorage.leyla_token`.

## Added since the first version (2026-12-07 → 2026-12-08)
- **Chat answers:** greetings and questions get a reply; one clarifying question when the task is unclear; the last 2 hours of chat go to the AI.
- **Several tasks per message:** the draft is a list; Accept All, Discard, Regenerate; edit and delete by chat produce a change card. The model call is hedged (`AI_HEDGE_MS`).
- **Photos:** `POST /messages` takes an image (≤ 10 MB body, shrunk to ≤ 1600 px in the browser), stored in `message_images`; `parse.js` builds the image block per provider.
- **Subtasks and conflicts:** a list becomes one task with subtasks; `conflictsOf` warns when a person has an open task within 60 minutes or an overlapping length.
- **Replan:** `POST /tasks/:id/replan` (inbox, reschedule, delete, complete); `replanPrompts` worker posts a card and a push at `REPLAN_HOUR`; `tasks.postponed` feeds the badge.
- **Voice:** own `whisper` service (faster-whisper) is the default speech-to-text, a company key or the browser engine are fallbacks.
- **Push:** VAPID keys, `push_subscriptions`, `push.js`, service worker.
- Migrations 0001–0009 (0007 postponed, 0008 message images, 0009 task duration).

## Planned design for the Codex build (keep these shapes unless a decision record says otherwise)
- **Alerts (L-094):** stay in `reminders` with new columns (`kind`, `offset_min`); the worker is unchanged. Changing a task's time recalculates offset alerts. At most 5 per task.
- **Recurrence (L-040/L-041/L-096):** a `recurrence_rules` table plus real task rows for the next 60 days, kept filled by a worker. Instances have `series_id`, `occurrence_date`, `detached`. "This and later" splits the series. `companies.week_start` drives week views and bi-weekly rules.
- **Task fields:** `color`, `tz` (null = floating), `branch_id`, `deadline_at` on `tasks`; `energy` on `task_assignees`. All additive.
- **Chat actions:** change-card items carry a result `status`; subtask operations are one transactional batch route; `GET /me/limits` is the single source for limits, used by the server checks and the AI prompt.
- **Timeline:** all views, drag and drop, Inbox and bulk edit call the existing edit routes, so permissions and history stay in one place.
- **Reports and stats:** read-only queries filtered by the same visibility rules (`VISIBLE`), CSV with formula escaping.
- **WhatsApp (L-055):** an adapter module with a verified webhook that feeds the normal `POST /messages` pipeline for linked phones; off unless its env names are set.
- **Observability (L-064):** `error_log` and `feature_flags` tables inside Postgres, no external service.
- Not planned: any Telegram, MCP, Google or Microsoft integration, invite links (set aside 2026-12-08).
