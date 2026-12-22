# Backlog

Priority: M = Must, S = Should, C = Could. Size: S / M / L. Status: ✅ done, 🔄 in progress, ⏸ deferred, ⛔ set aside (not part of the current build), blank = open. Phases are described in `docs/IMPROVEMENT_PLAN.md`.

| ID | Item | Phase | Pri | Size | Status | Acceptance criteria |
|---|---|---|---|---|---|---|
| L-001 | `git init` + `.gitignore` + first commit | F0 | M | S | ✅ | Repo exists; `infra/.env`, `node_modules`, backups ignored; `git status` clean after commit |
| L-002 | OTP via `crypto.randomInt` | F0 | M | S | ✅ | No `Math.random` in the auth code; 6-digit code; E2E green |
| L-003 | OTP delivery (Telegram/SMS/WhatsApp), `DEV_SHOW_OTP=0` | F0 | M | Won't (now) | ⏸ Deferred by Ali 2026-12-07 | With `DEV_SHOW_OTP=0` the code reaches the user over a real channel and the API never returns it |
| L-004 | Encrypt AI key at rest | F0 | M | M | ✅ | `ai_settings` holds ciphertext only (AES-256-GCM, `AI_KEY_SECRET`); old plaintext rows migrated on start; Yoxla still works |
| L-005 | SSRF guard for AI `base_url` | F0 | M | S | ✅ | Private, loopback, link-local and metadata addresses are refused with a clear message, unless allowed by `AI_ALLOW_PRIVATE`; unit-tested |
| L-006 | Employee sees only own / branch tasks | F0 | M | M | ✅ | An employee's `GET /tasks` returns only tasks they created, are assigned to, or that belong to their branch; owner/manager see all; tested |
| L-007 | `parse.js` unit tests (az/tr/en/ru) | F0 | S | M | ✅ | `npm test` runs `node --test`; covers names, suffixes, ambiguity, times, reminders, detectProvider, explainError |
| L-008 | CI (test + syntax check) | F0 | S | M | ✅ | Workflow runs unit tests and the E2E against Postgres on push |
| L-009 | Enforce RLS or membership tests | F0 | S | L | ✅ | Test proves a user of company A cannot read or change company B's tasks, members, messages or AI settings |
| L-010 | Voice recording + STT | F1 | M | L | ✅ | Mic button records; the transcript appears in the composer (az/tr/ru/en) |
| L-011 | Transcript preview → edit → send | F1 | M | S | ✅ | The user can correct the transcript before sending; the sent text goes through the normal parser |
| L-012 | PWA manifest + service worker | F1 | M | M | ✅ | App is installable (manifest, icons, SW registered); Lighthouse installability passes |
| L-013 | `push_subscriptions` + VAPID + worker hook | F1 | M | L | 🔄 | After allowing notifications, a due reminder arrives as a push even with the tab closed |
| L-014 | Sent reminders visible in the day plan | F1 | S | S | | Delivered reminders stay on the timeline, marked as sent |
| L-020 | Several tasks from one message | F2 | M | M | ✅ | "Rəşad depo, Leyla vitrin, Nurlan hesabat" → 3 draft cards |
| L-021 | Preview list: Accept All / Edit / Discard / Regenerate | F2 | M | M | ✅ | 3-item message → 3 cards; Discard one; Accept All creates the other 2; test in chat.mjs |
| L-022 | AI edit/delete ("hamısını 1 saat sürüşdür") | F2 | M | L | ✅ | Command changes the matching tasks after a confirmation card; history records it |
| L-023 | Explicit dates + relative time (rule + AI) | F2 | M | M | 🔄 | "ayın 15-i", "20 dekabr", "dekabrın 20-si 10:00" parsed; unit tests |
| L-024 | Subtasks + notes from a list | F2 | S | M | ✅ | A bulleted message becomes one task with subtasks (rules + AI; card edits them; workers tick them in the task view) |
| L-025 | Existing-task context + conflict warning | F2 | S | M | ✅ | Draft warns when the assignee already has an open task within 60 min |
| L-026 | Photo/scan → task (vision) | F2 | C | L | ✅ | Uploaded photo of a list produces draft cards (needs a vision model; verified with the mock, not yet with a real key) |
| L-027 | Verify a real AI provider call | F2 | M | S | ✅ | Yoxla and a chat draft succeed with a real key (owner provides the key) |
| L-028 | Self-hosted Whisper speech-to-text (no key) | F1 | M | M | ✅ | iPhone voice note in Azerbaijani becomes text on our own server with no provider key; names of company members are spelled right |
| L-029 | Conversational AI: reply, one clarifying question, chat memory, same-name memory | F2 | M | M | ✅ | "Salam" → reply, no card; missing WHAT → question, answer → full task; last chosen of two same-name people preselected |
| L-081 | Visual task preview card (icon, chips, edit on demand) | F2 | M | M | ✅ | Card shows icon, title, person, day-time and reminder chips; Düzəlt opens the form; Əlavə et creates the task |
| L-082 | Faster AI answers (target < 5 s) | F2 | M | S | 🔄 | Hedged calls in place; needs a faster provider (direct API key) to reach the target |
| L-030 | Task fields: icon, colour, duration, subtasks, note | F3 | M | L | ✅ | Fields stored and editable; timeline blocks sized by duration |
| L-031 | Free-time gaps on the timeline | F3 | S | M | | Gaps between blocks labelled with their length |
| L-032 | Drag and drop (time, day, inbox↔timeline) | F3 | M | L | ✅ | Dragging changes `due_at` and logs a history event; works on touch |
| L-033 | Week / multi-day / month views | F3 | S | L | 🔄 day, week, month done; 3 days open | Switchable views show the right tasks |
| L-034 | Inbox (undated) + split pane + shortcut | F3 | M | M | | Undated tasks in Inbox; `I` toggles it; split pane ≥ 1100px |
| L-035 | Duplicate Day | F3 | C | S | 🔄 copy done, repeating tasks left out; preview open | Copies a day's tasks to another day |
| L-036 | Bulk edit | F3 | C | M | | Multi-select → change date/assignee/status |
| L-037 | Natural language in the title ("14:00 1 saat") | F3 | C | M | | Typing it sets time and duration |
| L-040 | Recurring rule model (daily/weekly/monthly, interval, start/end) | F4 | M | L | ✅ | Rule stored; instances appear on the right days; unit tests |
| L-041 | Edit this / future / all (detach) | F4 | M | M | ✅ | Each option changes only the intended instances |
| L-042 | Replan: four actions | F4 | S | L | ✅ | Past unfinished tasks offer inbox / reschedule (next day same time, or a picked time) / delete / complete, in chat ("gecikənlər") and in the day plan |
| L-043 | Replan prompt (evening/morning push) + badge after 3+ postponements | F4 | S | M | ✅ morning only | Card + push once a day at `REPLAN_HOUR` (09:00 Baku); badge shown after the 3rd postponement. Evening prompt open |
| L-050 | Branch on task + board filter | F5 | M | M | | Task stores branch (from assignee or message); board filters by branch |
| L-051 | Role-based views | F5 | S | M | | Owner, manager and employee see the screens meant for them |
| L-052 | Telegram bot (chat + notifications) | F5 | S | L | ⛔ Kənarda saxlanıb (Ali, 2026-12-08)
| L-053 | Leyla MCP server | F5 | C | L | ⛔ Kənarda saxlanıb (Ali, 2026-12-08)
| L-054 | Reports (KPI export) | F5 | C | M | | CSV export per branch/person/period |
| L-055 | WhatsApp Business | F5 | C | L | | Same as L-052 over WhatsApp |
| L-060 | Task search | F6 | S | M | | Search by title/assignee returns matches |
| L-061 | Inbox sort/filter/deadline | F6 | C | M | | Sort and filter options work |
| L-062 | Focus timer | F6 | C | M | 🔄 25/5 and 50/10 timer done; focused time is not saved | Timer on a task logs focus time |
| L-063 | Habit / completion statistics | F6 | C | M | | Weekly completion stats per person |
| L-064 | Error monitoring + feature flags | F6 | C | M | | Errors reported; flags toggle features without a deploy |
| L-070 | Sign in with Google | F7 | C | M | ⛔ Kənarda saxlanıb (Ali, 2026-12-08)
| L-071 | Google Calendar / Outlook sync | F7 | C | L | ⛔ Kənarda saxlanıb (Ali, 2026-12-08)
| L-072 | Microsoft Teams / Slack notifications | F7 | C | M | ⛔ Kənarda saxlanıb (Ali, 2026-12-08)
| L-044 | Task view: subtasks to tick, Replan when late, history | F3 | S | M | ✅ | Tap a task title on board, day plan or late list → detail with checkboxes and the last 12 history lines |
| L-045 | Change cards: "Göstər" per task + created/edited/deleted badges | F2 | C | S | 🔄 "Göstər" done; badges per row open | Each row on a change card opens the task; confirmed cards show what happened to each task |
| L-046 | Date-range change by chat ("15–21 dekabr məzuniyyətdəyəm, hamısını sil, səhər rutini qalsın") | F2 | C | M | ✅ AI path | Change card lists only tasks in the range, minus the named exceptions |
| L-047 | Evening Replan prompt + per-user prompt time | F4 | C | S | | User picks morning/evening; card arrives at that time |
| L-048 | Home-screen widget / watch view of today's tasks | F7 | C | L | | Today's tasks visible without opening the app |
| L-049 | Edit the request and regenerate; note on the card; 2000-character limit | F2 | S | S | ✅ | "✎ Sorğu" → edited text → new cards; "Qeyd" saved as description; >2000 characters refused |
| L-080 | Relative order in one message ("sonra", "ardınca") with durations | F3 | C | M | 🔄 AI path done; rule path open | "10:00 iclas, sonra hesabat" → hesabat starts when iclas ends (needs L-030 durations) |
| L-090 | Atomic subtask operations API + AI tool | F2 | M | M | 🔄 AI adds and suggests steps; rename, tick and reorder by chat open | "LT B-dən sonra süd əlavə et", "ikincisini işarələ" change only those subtasks; an invalid id rejects the whole batch with no change |
| L-091 | Per-task time zone (floating vs fixed) | F3 | S | M |  | A floating 09:00 task shows 09:00 in any zone; a fixed Asia/Baku task shows the converted time |
| L-092 | Energy level per task (−1…3), personal per assignee | F3 | C | S | 🔄 one value per task; own value per assignee open | Set by chat or form; shown as a chip; each assignee keeps their own value |
| L-093 | Limits endpoint for the AI (`/me/limits`) | F5 | C | S |  | The AI states a limit (e.g. max 5 alerts) before trying, and the API enforces it |
| L-094 | Multiple alerts per task (start, end, offset, hour-of-day, none), ≤5 | F1 | M | M |  | A task with "15 dəq əvvəl və başlayanda" fires two reminders; a 6th is rejected with a clear message |
| L-095 | Idempotent AI action results (`target`/`operation`/`status`) | F2 | S | S |  | Completing or deleting twice returns `already_*` without an error; the card shows the outcome |
| L-096 | Company week-start setting (needed for bi-weekly rules) | F4 | S | S |  | A bi-weekly rule asks for or uses the week start; without it the rule is refused, not guessed |
| L-097 | Company invite link with consent (role, branch, expiry, revoke) | F5 | S | M | ⛔ Kənarda saxlanıb (Ali, 2026-12-08) | The owner creates an invite; the invited person sees the role and branch and must tap accept; an expired or revoked link says so; the owner lists and revokes pending invites |
| L-098 | Unassign and leave a task (keeps history; the last assignee must hand off) | F2 | M | S |  | "Vüsaləni çıxar" removes her after a card, stops her reminders, and history shows it; the last assignee cannot leave without a handoff |
| L-099 | Partial-success results for multi-assign | F2 | S | S |  | "Əli və Vüsalə tapşır" with Vüsalə in another branch creates the task for Əli and says why Vüsalə was not added |

## Build scope decided on 2026-12-08 (Ali)

Ali decided that **every open or in-progress item below is built**, except the six set aside. The work goes to Codex (`docs/CODEX_PROMPT.md`, rules in `AGENTS.md`).

- **Built (38):** L-013, 014, 023, 030, 031, 032, 033, 034, 035, 036, 037, 040, 041, 043, 045, 046, 047, 048, 050, 051, 054, 055, 060, 061, 062, 063, 064, 080, 082, 090, 091, 092, 093, 094, 095, 096, 098, 099.
- **⛔ Kənarda saxlanıb (6):** L-052 Telegram bot, L-053 Leyla MCP server, L-070 Sign in with Google, L-071 Google/Outlook calendar sync, L-072 Teams/Slack notifications, L-097 invite link with consent. Do not start them, do not add hooks for them. Ali will reopen them by name.
- **⏸ Still deferred:** L-003 OTP delivery (Ali, 2026-12-07). `DEV_SHOW_OTP` stays as it is.

### Execution order

Seven phases, in this order (later phases use the data model of earlier ones). A phase is finished only when every item in it meets its acceptance criteria, `npm run check`, `npm test` and `npm run test:e2e` are green, docs are updated and the phase is committed. An item that is only partly done keeps 🔄 and says what is missing.

| Phase | Theme | Items |
|---|---|---|
| P1 | Close what is half done | L-023, L-080, L-082, L-014, L-043 + L-047, L-013 |
| P2 | Task data model | L-030, L-094, L-091, L-092, L-050 |
| P3 | Reliable chat actions | L-093, L-090, L-095, L-098, L-099, L-045 |
| P4 | Recurring tasks | L-096, L-040, L-041, L-046 |
| P5 | Timeline UX | L-034, L-031, L-033, L-032, L-035, L-036, L-037 |
| P6 | Team and reports | L-051, L-054, L-055 |
| P7 | Polish | L-060, L-061, L-062, L-063, L-064, L-048 |

### Acceptance criteria per item (these add to the table above)

Every item also needs: unit or E2E tests that fail without the change, Azerbaijani UI text, a desktop and a 390 px browser check, additive and idempotent migrations (`if not exists`), and a CHANGELOG line.

**P1**
- **L-023** The rule parser reads "ayın 15-i", "20 dekabr", "dekabrın 20-si 10:00", Turkish "15 Aralık", Russian "15 декабря", English "Dec 20" and "on the 20th". A date that has passed this month or year moves to the next one. At least 20 unit cases over az/tr/ru/en. Remove the matching row in TECHNICAL_DEBT.
- **L-080** In the rule path, "10:00 iclas, sonra hesabat" and "…ardınca…" start the second task when the first ends. A first task without a length counts as 60 minutes; the card shows the length as an estimate and it stays editable. "Sonra" with no earlier time asks one question.
- **L-082** Each reply logs `ai_ms` and `total_ms`. The system prompt is at least 30 % shorter in tokens with the E2E parse results unchanged. Leyla's own overhead (everything except the model call) stays under 300 ms with the mock AI. The 5 s target with a real provider is checked by Ali with a direct key; mark that part "waiting for Ali's key", not done.
- **L-014** `GET /reminders` can include delivered reminders for tasks the user may see. The day plan shows them with a ✓ and the delivery time.
- **L-043 + L-047** `profiles.replan_hour` (null = company default, `off` = never). A profile setting offers Səhər / Axşam / Söndür. The worker sends the card and push once a day at each person's hour (Asia/Baku). The evening card lists what is still open today. The badge after 3 postponements stays.
- **L-013** Code is complete (VAPID, subscriptions, worker hook). Add a "Test bildirişi" button and a status line (subscribed or not, last send result). Delivery on a real phone is verified by Ali, so the item stays 🔄 "waiting for Ali's phone" until he confirms.

**P2**
- **L-030** `tasks.color` (a fixed palette of 8 names, not free CSS), editable on the card and in the task view. Day-plan blocks are as tall as `duration_min` (minimum one row); chat moves keep the length. Close the matching TECHNICAL_DEBT rows.
- **L-094** Alerts per task, at most 5: at start, at end, N minutes before start, at an hour of a day, or none. The AI tool and the rule parser fill them ("15 dəq əvvəl və başlayanda" gives two). A 6th is refused with a clear message. Changing the task time recalculates the offset ones. Existing repeat rows keep working.
- **L-091** `tasks.tz` (null = floating: shows the same clock time wherever the viewer is; a name like `Europe/Berlin` = fixed). Chat: "Berlin vaxtı ilə 10:00". The card shows the zone when it is not Asia/Baku. Invalid zone names are refused.
- **L-092** `task_assignees.energy` (−1…3, null = unset), personal to each assignee, set by chat or form, shown as a chip.
- **L-050** `tasks.branch_id`: taken from the assignees when they share one branch, or named in the message ("Nərimanov filialı"). The board and the day plan filter by branch. Employee visibility rules do not change (`test/isolation.mjs` stays green).

**P3**
- **L-093** `GET /me/limits` returns the real limits (message length, tasks per message, alerts per task, subtasks per task, image size). The server enforces the same numbers, and the AI prompt reads them from this one place.
- **L-090** `POST /tasks/:id/subtasks/ops` takes a batch of add / rename / toggle / delete / reorder operations by id or position. It is all-or-nothing in one transaction: one invalid id rejects the batch with no change. The AI change tool uses it ("ikincisini işarələ").
- **L-095** Every item of a change card has a `status`: `done`, `already_done`, `already_deleted`, `not_found` or `forbidden`. Doing the same action twice returns `already_*`, never an error. The card shows the outcome per item.
- **L-098** `POST /tasks/:id/unassign {user_id}` after a confirmation card removes the person, stops their pending reminders and writes history. The last assignee cannot leave: the answer says a handoff is needed.
- **L-099** Multi-assign returns `added[]` and `skipped[{user_id, reason}]` and the card shows both ("Vüsalə başqa filialdadır").
- **L-045** Each row of a change card opens the task view. After confirming, each row shows Yaradıldı / Dəyişdi / Silindi.

**P4**
- **L-096** `companies.week_start` (0–6, default 1 = Monday), set by the owner. Week and month views and bi-weekly rules use it. A bi-weekly rule is refused until it is set; it is never guessed.
- **L-040** A recurrence rule table (frequency daily / weekly with weekdays / monthly by day number, interval ≥ 1, start, optional end, zone). A worker creates real task rows for the next 60 days and keeps them filled. Instances carry `series_id`, `occurrence_date` and `detached`. Chat and rules read "hər gün 9-da", "hər həftə bazar ertəsi və cümə", "ayın 1-i", "2 həftədən bir". Hourly rules and "last Thursday of the month" are refused with a clear message. Old repeat reminders keep working. Close the matching TECHNICAL_DEBT row.
- **L-041** Edit and delete ask: this one / this and later / all. "This one" detaches the instance. "This and later" ends the old series the day before and starts a new one. "All" changes the template and every instance that is not detached. History records each option.
- **L-046** A message like "15–21 dekabr məzuniyyətdəyəm, hamısını sil, səhər rutini qalsın" gives a change card that lists only tasks in the range minus the named exceptions. Recurring tasks are handled per instance. Without an AI key the rule path handles "X–Y tarixində hamısını sil" without exceptions.

**P5**
- **L-034** Undated tasks form the Inbox. `I` opens it, a split pane shows on screens ≥ 1100 px, a sheet on mobile.
- **L-031** Free gaps of 15 minutes or more between blocks are labelled with their length ("1 saat 30 dəq boşdur").
- **L-033** Day, 3 days, week and month views, using `week_start`. Tapping a day opens it.
- **L-032** Drag and drop (mouse, touch long-press, and a keyboard alternative): change time (snap 15 min), change day, move between Inbox and timeline. It calls the normal edit route, so permissions and history apply. A refused move snaps back with a message.
- **L-035** "Günü təkrarla" copies a day's tasks to another day, with a preview and without the recurring instances.
- **L-036** Multi-select on the board and the plan, then change date, assignee or status in one step. Each task is permission-checked, and the result lists successes and skips like L-099.
- **L-037** Typing "14:00 1 saat" in the title field of the card or task view sets time and length.

**P6**
- **L-051** Owner: everything, AI settings, reports. Manager: own branch, reports for it. Employee: own tasks, day plan, chat. Hidden screens are also refused by the API (extend `test/isolation.mjs`).
- **L-054** `GET /reports/tasks.csv?from&to&branch&user` (UTF-8 with BOM) plus a small summary (done on time %, postponed count, late count). Owner sees all, manager only their branch, employee gets 403. Cells starting with `=`, `+`, `-` or `@` are escaped against CSV injection.
- **L-055** WhatsApp Business Cloud API adapter: webhook verification (`hub.challenge`), `X-Hub-Signature-256` check, incoming text from a linked phone goes through the normal message pipeline, reminders go out through the adapter. Settings come from env names listed in `infra/.env.example` (no values). It is off when they are unset. Tested against a mock server. A real number and Meta approval are Ali's step, so the item stays 🔄 "waiting for Meta setup".

**P7**
- **L-060** `GET /tasks/search?q=` over title, note and assignee, respecting visibility; a search box and Ctrl+K in the UI.
- **L-061** `tasks.deadline_at` for Inbox items; sort (created / deadline / priority) and filter (person, branch, priority) in the Inbox.
- **L-062** `focus_sessions` (start, stop, task, user). Start and stop on a task; the task view shows total focused time.
- **L-063** `GET /stats/weekly` per person (done, late, postponed, streak) and a card in the UI. A manager sees their branch, an employee only themselves.
- **L-064** A self-hosted `error_log` table fed by API errors and a rate-limited client error route, cleaned after 30 days, plus a `feature_flags` table (key, enabled, optional company) with an owner toggle. No external service is required; an optional DSN may be added later.
- **L-048** A very light `GET /today` page (today's tasks, auto refresh, no chat) and a PWA shortcut to it. A real OS widget needs a native app and is out of scope; say so in the README.

