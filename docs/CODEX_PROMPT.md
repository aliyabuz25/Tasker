# Prompt for Codex: build the remaining Leyla backlog (phases P1–P7)

You are working in the Leyla repository (a git repo; work on a new branch `codex/backlog`). Do the whole job described here, phase by phase, without asking for approval between phases. Ask Ali only at the points marked "stop and ask".

## 1. What Leyla is
Leyla is an AI task-assignment app for multi-branch teams. A manager writes or speaks a request in chat ("Rəşad sabah 16:00-da depo sayımını etsin"), the AI turns it into task cards, the manager confirms, and workers get reminders (chat message, web push). Interface language is Azerbaijani (also understands Turkish, Russian, English). Code, comments, docs and commit messages are English. The product re-creates the useful behaviour of the Structured planner with Leyla's own design; never copy Structured's logo, images, texts, brand or code.

Stack (keep it small): Node 22, Fastify, `pg`, Postgres 16 in docker, one static page `apps/api/public/index.html` (vanilla JS, no build step), a `whisper` service for speech-to-text, PWA with web push (VAPID). AI per company: Anthropic format or any OpenAI-compatible endpoint (settings in `ai_settings`); a rule parser (`parse.js` `ruleParse`) is the fallback when the AI fails. Time zone is Asia/Baku (UTC+4).

## 2. Repository map
- `apps/api/src/server.js` routes and workers, `parse.js` AI and rule parser, `security.js`, `push.js`
- `apps/api/public/index.html` the whole UI
- `apps/api/test/` unit tests in `test/unit/*.test.mjs`, E2E suites `chat.mjs`, `isolation.mjs`, `structured.mjs`, `push.mjs`, `create.mjs`, `voice.mjs`, `smoke.mjs`, and `mock-ai.mjs` (a fake AI endpoint)
- `supabase/migrations/0001…0009` (next is `0010`), `services/whisper`, `infra/docker-compose.yml`
- Docs: `README.md`, `AGENTS.md` (rules, READ IT FIRST), `docs/ARCHITECTURE.md`, `SECURITY.md`, `TECHNICAL_DEBT.md`, `docs/BACKLOG.md` (scope, order, acceptance criteria: it wins if this prompt and it differ), `docs/PLAN.md`, `docs/decisions/`, `CHANGELOG.md`, `docs/STRUCTURED_GUIDE.md`, `docs/STRUCTURED_MCP.md` (research that explains the intent of each item)

## 3. Hard rules (also in AGENTS.md)
1. **Live system:** the live database is `leyla` and the live company is "Orbitson". You must NOT apply migrations to `leyla`, write to it, rebuild or restart `infra-api-1`, push to any remote, rewrite git history, send a real message (push/WhatsApp/email) to a real person, or edit `infra/.env`. These need Ali's explicit yes. When a phase is ready, print a `DEPLOY REQUEST` block (migrations to apply, rebuild command, what to check afterwards) and carry on with the next phase.
2. **Tests use a separate database** `leyla_test` (create it with `docker exec infra-db-1 psql -U leyla -d postgres -c "create database leyla_test"`, apply all migrations to it, start the test API on port 3100 with `DATABASE_URL` for `leyla_test`, `DEV_SHOW_OTP=1`, `REMINDER_POLL_MS=2000`, own `JWT_SECRET`/`AI_KEY_SECRET`, and `test/mock-ai.mjs` as the AI endpoint where needed). Details are in AGENTS.md.
3. **Secrets:** never write keys, passwords, tokens or `infra/.env` values into any file, commit, log or message. Only variable NAMES go into `infra/.env.example`.
4. **Honesty:** never mark an item ✅ or "done" unless its acceptance criteria were met and a test proves it. If something cannot be proven without Ali (real phone push, real AI speed with a direct key, Meta setup), leave it 🔄 and say exactly what is missing.
5. **Do not touch** `infra/.env`, `07-kanbo.zip`, Orbitson data. **Out of scope (do not build, do not add placeholders):** L-052 Telegram bot, L-053 Leyla MCP server, L-070 Google sign-in, L-071 calendar sync, L-072 Teams/Slack, L-097 invite link, and L-003 OTP delivery (`DEV_SHOW_OTP` behaviour stays).
6. **Authorization lives in the API** (`memberOf`, `requireRole`, `taskCompany`, `VISIBLE`), not in DB RLS. Every new route checks membership and role and gets a case in `test/isolation.mjs`. Never return `ai_settings.api_key` (only `mask()`).
7. **AI optional:** chat must keep working through `ruleParse` when the AI is down. A feature that works only with the AI is listed in `TECHNICAL_DEBT.md`.
8. **Migrations:** additive and idempotent (`if not exists`), never edit an applied one, never drop or rewrite data.
9. **UI:** Azerbaijani text; check every UI change in a real browser (Playwright is at `/opt/node-tools` if available, or Chrome) at desktop width and 390 px, with no sideways scroll at 390 px.
10. **Shortcuts** go into `TECHNICAL_DEBT.md` (shortcut | impact | workaround | why it can wait | closure condition). Remove a row when you close it.

## 4. Workflow for each phase
1. Read the phase's items in `docs/BACKLOG.md` ("Acceptance criteria per item").
2. For each item: write the failing test first (unit in `test/unit`, or an E2E file `test/pN-name.mjs` added to the `test:e2e` script), implement, make it pass, check the UI in a browser if it has one.
3. Run `cd apps/api && npm run check && npm test`, then the E2E suites against the test API on `leyla_test`. All must pass (known failure on a fresh checkout: `push.mjs` "/icon-192.png served without login"; report it, do not hide it).
4. Update docs for the phase: `docs/BACKLOG.md` statuses, `CHANGELOG.md` (one entry per phase, newest first), `docs/ARCHITECTURE.md` if the design changed, `SECURITY.md` if there is a new route or secret, `README.md` if run steps or features changed, `TECHNICAL_DEBT.md`.
5. Commit on `codex/backlog`: one commit per item or small group, message `L-0NN: <imperative summary>` plus a short body. Never push.
6. After the phase, print a short **phase report**: items done (with the tests that prove them), items left 🔄 and why, test counts, the `DEPLOY REQUEST` block, anything Ali must check by hand.

If a test fails and you cannot fix it after three honest attempts, stop that item, record it as 🔄 in BACKLOG and TECHNICAL_DEBT, and continue with the next item. Re-run only the failing tests while fixing; run the whole suite at the end of a phase.

## 5. The work (order matters; later phases use earlier data models)

### P1 Close what is half done
- **L-023** Rule parser reads explicit dates: "ayın 15-i", "20 dekabr", "dekabrın 20-si 10:00", Turkish "15 Aralık", Russian "15 декабря", English "Dec 20", "on the 20th". A date already past moves to the next month or year. At least 20 unit cases over az/tr/ru/en.
- **L-080** Rule path ordering: "10:00 iclas, sonra hesabat" starts the second task when the first ends (a first task without length counts as 60 min, shown as an estimate, editable). "Sonra" with no earlier time asks one question.
- **L-082** Log `ai_ms` and `total_ms` per reply. Cut the system prompt by at least 30 % of tokens with unchanged E2E parse results. Leyla's own overhead under 300 ms with the mock AI. The "< 5 s with a real provider" part is for Ali to check with a direct key: leave that part 🔄.
- **L-014** `GET /reminders` can include delivered reminders for visible tasks; the day plan shows them with ✓ and the delivery time.
- **L-043 + L-047** `profiles.replan_hour` (null = company default, `off` = never). Profile setting Səhər / Axşam / Söndür. The worker sends the Replan card and push once a day at each person's hour (Asia/Baku); the evening card lists what is still open today. Badge after 3 postponements stays.
- **L-013** Code is complete; add a "Test bildirişi" button and a status line (subscribed or not, last send result). Delivery on a real phone is Ali's check: leave 🔄 "waiting for Ali's phone".

### P2 Task data model
- **L-030** `tasks.color` (fixed palette of 8 names, not free CSS), editable on card and task view. Day-plan blocks are as tall as `duration_min` (min one row); chat moves keep the length. Close the matching TECHNICAL_DEBT rows.
- **L-094** Up to 5 alerts per task: at start, at end, N minutes before start, at an hour of a day, or none. AI tool and rule parser fill them ("15 dəq əvvəl və başlayanda" = two). A 6th is refused clearly. Changing the task time recalculates offset alerts. Existing repeat rows keep working.
- **L-091** `tasks.tz` (null = floating: same clock time anywhere; a name like `Europe/Berlin` = fixed). Chat: "Berlin vaxtı ilə 10:00". The card shows the zone when it is not Asia/Baku. Invalid names refused.
- **L-092** `task_assignees.energy` (−1…3, null = unset), personal per assignee, set by chat or form, shown as a chip.
- **L-050** `tasks.branch_id`: from the assignees when they share one branch, or named in the message. Board and day plan filter by branch. Employee visibility is unchanged and `isolation.mjs` stays green.

### P3 Reliable chat actions
- **L-093** `GET /me/limits` (message length, tasks per message, alerts per task, subtasks per task, image size). The server enforces the same numbers and the AI prompt reads them from this one place.
- **L-090** `POST /tasks/:id/subtasks/ops`: batch of add / rename / toggle / delete / reorder by id or position, all-or-nothing in one transaction. The AI change tool uses it ("ikincisini işarələ").
- **L-095** Each change-card item has a `status`: `done`, `already_done`, `already_deleted`, `not_found`, `forbidden`. Repeating an action returns `already_*`, never an error. The card shows each outcome.
- **L-098** `POST /tasks/:id/unassign {user_id}` after a confirmation card: removes the person, stops their pending reminders, writes history. The last assignee cannot leave; the answer says a handoff is needed.
- **L-099** Multi-assign returns `added[]` and `skipped[{user_id, reason}]`; the card shows both.
- **L-045** Each row of a change card opens the task view; confirmed cards show Yaradıldı / Dəyişdi / Silindi per row.

### P4 Recurring tasks
- **L-096** `companies.week_start` (0–6, default 1), owner sets it. Week/month views and bi-weekly rules use it. A bi-weekly rule is refused until it is set, never guessed.
- **L-040** A recurrence rule table (daily, weekly with weekdays, monthly by day number, interval ≥ 1, start, optional end, zone). A worker keeps real task rows filled for the next 60 days. Instances have `series_id`, `occurrence_date`, `detached`. Chat and rules read "hər gün 9-da", "hər həftə bazar ertəsi və cümə", "ayın 1-i", "2 həftədən bir". Hourly and "last Thursday of the month" are refused clearly. Old repeat reminders keep working. Close the matching TECHNICAL_DEBT row.
- **L-041** Edit and delete ask: this one / this and later / all. "This one" detaches the instance; "this and later" ends the old series the day before and starts a new one; "all" changes the template and every non-detached instance. History records each choice.
- **L-046** "15–21 dekabr məzuniyyətdəyəm, hamısını sil, səhər rutini qalsın" gives a change card listing only tasks in the range minus the named exceptions; recurring tasks per instance. Without an AI key the rule path handles "X–Y tarixində hamısını sil" without exceptions.

### P5 Timeline UX
- **L-034** Undated tasks form the Inbox. `I` opens it; split pane on screens ≥ 1100 px, a sheet on mobile.
- **L-031** Free gaps ≥ 15 min between blocks labelled with their length.
- **L-033** Day, 3 days, week, month views using `week_start`; tapping a day opens it.
- **L-032** Drag and drop (mouse, touch long-press, keyboard alternative): time (snap 15 min), day, Inbox ↔ timeline. It calls the normal edit route, so permissions and history apply; a refused move snaps back with a message.
- **L-035** "Günü təkrarla": copy a day's tasks to another day with a preview, without recurring instances.
- **L-036** Multi-select on board and plan; change date, assignee or status in one step; each task permission-checked; result lists successes and skips like L-099.
- **L-037** Typing "14:00 1 saat" in the title field sets time and length.

### P6 Team and reports
- **L-051** Owner: everything, AI settings, reports. Manager: own branch and its reports. Employee: own tasks, day plan, chat. Hidden screens are also refused by the API (extend `isolation.mjs`).
- **L-054** `GET /reports/tasks.csv?from&to&branch&user` (UTF-8 with BOM) plus a summary (done on time %, postponed, late). Owner all, manager own branch, employee 403. Escape cells starting with `=`, `+`, `-`, `@`.
- **L-055** WhatsApp Business Cloud API adapter: webhook verification (`hub.challenge`), `X-Hub-Signature-256` check before reading the body (401 on mismatch), incoming text from a linked phone goes through the normal message pipeline, reminders go out through the adapter. Env NAMES (`WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`) go in `infra/.env.example`; the adapter is off when unset. Test against a mock server only. A real number and Meta approval are Ali's step: leave 🔄 "waiting for Meta setup".

### P7 Polish
- **L-060** `GET /tasks/search?q=` over title, note, assignee, respecting visibility; search box and Ctrl+K.
- **L-061** `tasks.deadline_at` for Inbox items; sort (created / deadline / priority) and filter (person, branch, priority).
- **L-062** `focus_sessions`; start/stop on a task; task view shows total focused time.
- **L-063** `GET /stats/weekly` per person (done, late, postponed, streak) and a card; manager sees their branch, employee only themselves.
- **L-064** Self-hosted `error_log` (API errors and a login-protected, rate-limited, size-limited client error route; no message bodies, tokens or phone numbers; cleaned after 30 days) and `feature_flags` (key, enabled, optional company; owner toggle). No external service.
- **L-048** A very light `GET /today` page (today's tasks, auto refresh, no chat) and a PWA shortcut. A real OS widget needs a native app: say so in the README.

## 6. Stop and ask Ali only when
- a change would touch the live database, the live API container, a remote, or a real person's phone;
- an item needs an account, key or number you do not have (say which);
- two acceptance criteria conflict, or an item would force a new dependency or a framework.
Otherwise decide, record the decision in `docs/decisions/00NN-*.md` if it is architectural, and keep going.

## 7. Done means
All 38 items are either ✅ with passing tests, or 🔄 with the missing part named. `npm run check`, `npm test` and `npm run test:e2e` pass on `leyla_test`. Docs match the code. The working tree is clean on `codex/backlog`. Print a final report: per phase, items done, items left 🔄, test counts, the combined `DEPLOY REQUEST` for Ali, and a list of what Ali must verify by hand (phone push, real AI speed, Meta setup, 09:00 Replan on the live app).
