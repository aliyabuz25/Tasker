# Changelog

## 2026-12-25 (programs of the team)
- **A shared goal with days and hours.** Everybody in the company sees it, people join by themselves, each ticks their own days and gets their own alarms; the progress of everyone stands side by side. New page "Proqramlar", on web and phone.
- API: `GET/POST /programs`, `PATCH/DELETE /programs/:id`, `PUT/DELETE /programs/:id/me` (join, alarms on or off, leave), `PUT /programs/:id/days/:day`. Three new tables, made at start. Only the author or a manager changes or deletes a program.
- Leyla prepares one from a message ("ekip için 30 günlük İngilizce programı kur, her gün 20:00-21:00"), with or without AI; it is saved by its button.

## 2026-12-25 (alarms that repeat within the day, on several days)
- **"Every day, 10 minutes apart, until next Friday" is one reminder.** A gap in minutes or hours can come back on several days or weekdays (`repeat.days`, at most 600 pings). If the AI only writes about it, its answer is sent back, and in the end the words of the message set it.
- Cards, the task and the Alarms page say how often, on how many days and how many in all; every hour can be opened, day by day. The forms offer 10 and 15 minutes and a number of days.
- An iPhone keeps 60 reminders ahead; the last one asks to open Tasker, which sets the next ones.

## 2026-12-25 (the phone app, the voice room)
- **Tasker for iPhone and Android** (`apps/mobile`, Capacitor): native speech recognition, reminders that ring with the app closed, links and widgets. The phone apps always use https://tasker.octotech.az. The Android app has not been built yet.
- **A calendar on the home screen:** the month with a dot on every busy day, the tasks of the tapped day, a circle to complete them.
- **The voice room:** Leyla, a 3D secretary, listens, answers aloud with moving lips and listens again without a button. "Yes" and "cancel" answer the plan on the table.
- Every language is read by a voice of its own, so languages no longer mix; the sound has twice the bit rate.
- A calmer chat on phones, and the message box stays above the keyboard.

## 2026-12-24 (translation without a key)
- Tasks and comments are translated by a free service that needs no key, so it works without a connected AI. If it refuses, the connected AI takes over for a minute. A text already in the reader's language stays word for word. `TRANSLATE_URL=off` turns the service off.

## 2026-12-24 (first visit, skip, notifications on a computer)
- **Sign-in can be skipped, for now.** "Skip" opens a space of one's own with every function (`POST /auth/skip`). It is kept on that device and sees no real company, no request to join and not the linked WhatsApp. `ALLOW_SKIP_LOGIN=0` turns it off.
- **A tour on the first visit,** step by step, on the real parts of the page. A hand writes a sample request, sends it and adds the card; a second scene shows how the AI is connected; at the end the sample can be sent for real. The first time it is gone through to the end (kept with the account, `profiles.tour_seen`); opened again from the profile it can be closed at any time.
- **Notifications on a computer** are asked for in a window on every opening, with a strip at the top until they are allowed. If the browser blocks them, it says how to allow them, and the page notices by itself.
- **Tasker AI is calmer:** one question, four short suggestions, a plain message box. Voice opens only from the microphone; answers are read aloud only then.
- Pages tidied: fewer double buttons, evenly high boxes in the matrix, a chart as wide as its card, one line for a repeating reminder, one look for fields. An error on the Alarms page is no longer green.

## 2026-12-24 (Tasker AI, tidied)
- **A long plan can be scrolled again.** The chat took its layout from a stylesheet on a CDN, which hid everything below the first screen. It is gone; the layout is our own, and the page policy no longer allows that host for styles.
- **Two quick taps send once,** also on "add", "confirm" and "create". A message that could not be sent comes back to the box with its photo; a cancel that failed says so.
- **A saved reminder can get more people or a repeat** ("bunu Ayşe'ye de hatırlat", "aynı saatte her gün olsun"). The new card takes the place of the old one, and the same words for the same person at the same minute are kept once.
- Code now checks that "sabah 8'de" is not set for 10:00 and that "koşu alarmı" really has an alarm.
- Cards have one clear main button; the plan editor shows the sign of the task and a readable date, and scrolling over the hours no longer changes them. Photos may come from the gallery and are made small before sending.

## 2026-12-24 (alarms, finished tasks with proof)
- **Alarms stay open until they are answered.** Seen, later (10 min, 1 hour, 9:00) or done: on any device, which closes it on the others (`POST /reminders/:id/answer`). What rang while the app was closed is there on opening (`GET /reminders/ringing`, one day back). Several at once stand in a list instead of covering each other.
- **"Until answered":** such a reminder rings every 5 minutes, six times; then whoever set it is told that nobody answered. WhatsApp gets the first and the third ring only. Sound and insistence are now saved with the reminder (`sound`, `nag`), not in one browser; `PUT /tasks/:id/alarm-style` changes them for a task.
- **Notifications with the app closed:** the new interface never subscribed to them. It does now, asks only on a click, and shows on the Alarms page whether this device rings. The notification has buttons for later and done. Signing out ends it for that device.
- The worker looks every 5 s instead of 30 s and sends only after saving. After a pause of the server a series rings once, not once per missed hour. Other people's tasks no longer ring on the owner's screen. Hourly repeats can be set by hand.
- **Finished tasks:** whoever gave a task is told in the app, by push and on WhatsApp when somebody else finishes it, however it was ticked off. The task window takes a note and a photo as proof (`POST /tasks/:id/complete`), also afterwards.
- **Planning,** after an exam with a real GPT model (225 hard requests in six languages): fewer needless questions, "13e 10 kala", "every weekday" and "every month" without a number, "all of tomorrow's jobs" leaves other days alone, "until I answer" and "silent" are read by code, and a reply no longer says "prepared" without a card.

## 2026-12-24 (sign-in and sign-up)
- **Sign-in:** six boxes for the code, a countdown until it expires, "send again" after 30 seconds, tries left after a wrong code, and "stay signed in" (30 days; without it 12 hours and only until the browser is closed). The number is remembered on the device.
- **Asking to join:** somebody without an account leaves a name, number and note (`POST /auth/join`). Owners are told at once and approve or decline on the Team page, with role and team. Nothing is sent to the number before that. Without WhatsApp the owner gets the sign-in link to pass on.
- **First setup:** teams can be named at once, and a last page shows everything before the account is made.
- A person who is in no company sees that and can ask to join, instead of a company form that always failed.

## 2026-12-23 (sign-in link for admins)
- Owners and managers can make a sign-in link for their own account on the Team page, to open it on another device without a code. It works once and for one hour. Links for other people are as before (7 days; a manager only for employees).

## 2026-12-23 (calmer cards)
- **Board:** a card no longer shows its number (it is in the tooltip) nor the general green tick, which looked like "done". A card without a label, priority or sign has no empty top row.
- **Plan card:** the length is not repeated beside the time range; "add a reminder" is a plus once the task has reminders.

## 2026-12-23 (company-size requests)
- **Planning:** code now also finds "3 days before" that no task got, the second hour of "at 9 and 18", an hourly series that stops before the task, and a series that stands in the reply only. The AI then plans again.
- **Repeating tasks:** a reminder that is too late for the first occurrence ("3 days before" of a monthly job due tomorrow) is kept for all later ones; the card says so. Reminders of a repeating task may come up to 31 days before it. "Every 25th" begins this month when the 25th is still to come.
- **Translation:** a text that is already in the reader's language is no longer reworded.
- "araşdır" no longer gets the telephone sign, "göndər" gets a letter instead of a truck.

## 2026-12-23 (who is reminded, less on the screen)
- **"Remind her"** reaches her alone. A task given to somebody else used to remind its author as well, and the card did not say so. With several people in one message each pronoun goes to the person named before it; the card shows "Kimə" whenever somebody else is involved.
- An hour that was asked for and is missing from the plan is found by code and planned again; a daily series may end on the day the user names; hourly pings stop before the event itself.
- **Interface:** the counters in the header, the second "add task" button of every column, the chart under the finished tasks and the second way to the alarms are gone: each stood somewhere else already. A regular series on a card is one line that opens to all its times.

## 2026-12-23 (voice, speed, plain wordmark)
- **Voice chat:** misheard words are mended by the connected AI from everything the recogniser heard, the names of the team and the open tasks (`POST /transcribe/fix`). On a computer the server's own speech-to-text, when connected, listens along as a second opinion. The corrected text can be undone, and a text that does not match what was heard is never used.
- The planner now knows that a message was spoken. The last words are no longer cut off when the microphone is stopped; a failed recording is kept and can be sent again; silence no longer turns into made-up sentences; ordinary words such as "anbar" no longer become names.
- **Planning:** "every day until the exam, every hour on the day" begins today when today's hour is still to come, never rings at the very moment of asking, and the reply names the same times as the card. The first day and the number of weekly reminders are checked too; "am I free at 10" is looked up by code.
- Without an AI answer the built-in reader now plans the same request correctly in Azerbaijani, Turkish, English and Russian ("31 dekabrda" was read as today).
- **Speed:** nothing on the page moves by itself any more: the backdrop is painted once, the orb rests after a few seconds and wakes under the mouse, cards fly in only when the app opens. Searching no longer restarts the counters or changes the totals.
- The logo is the word "Tasker", without the sign.

## 2026-12-22 (new look, 3D emojis, timeline, translated tasks)
- **Look:** pastel glow behind a floating page, raised cards, tinted columns, tabs with a sliding line, a sidebar with every team's real progress. Light, dark, desktop and phone. Every number on the screen is counted from real tasks. No decorative status badges.
- **3D emojis:** task signs, the picker (66 signs), comments and chat show Microsoft Fluent 3D emojis from jsDelivr; without the network the plain sign is shown.
- **Timeline:** two or four weeks, person by person; with a mouse, dragging a bar moves the due date.
- **Tasks in the reader's language:** `POST /translate` turns titles, notes, steps and comments into the language of the profile with the AI connected in Settings. Each text is translated once and kept in the `translations` table; the original never changes. It can be switched off in the profile.
- Every message of the server is now readable in all six languages.
- Finishing a task sends up a few emojis and offers "undo" for six seconds; cards show how many comments they have.
- The team page counts a repeating task once, like the other pages.

## 2026-12-22 (sidebar)
- The desktop sidebar is light pink and flush left; its two right corners curve inwards around the page, which sits on it like a raised tab, in the light and the dark theme.

## 2026-12-22 (start over)
- `POST /auth/reset` empties the system so that the first setup opens again. The token is `RESET_TOKEN` (32+ characters) on the server, or the one whose SHA-256 is in `server.js`; the same token works every time, and the old database is kept as a backup file. See `infra/README.md`.

## 2026-12-22 (Azerbaijani dates)
- Dates in Azerbaijani read "Cümə axşamı, 31 dekabr" instead of "Thu, M12 31": Chrome has no Azerbaijani month and day names, so the app brings its own (`dateText` in `lib/ui.ts`).

## 2026-12-22 (first setup with WhatsApp, and a way back in)
- With no owner yet, the site asks for the company, name and phone, then shows the **WhatsApp QR**. It comes back for an owner until a phone is linked or "later" is chosen.
- `docker exec leyla-api node src/owner-link.js [+phone "Name"]`: a one-hour, one-time sign-in link for an owner who is locked out because WhatsApp is not linked; it can also add an owner.
- WhatsApp: only one connection at a time, so pressing "connect" again no longer replaces the QR on the screen.

## 2026-12-22 (no public sample secrets)
- The API stops at start when `JWT_SECRET` or `AI_KEY_SECRET` still has the sample `change-me…` value, and says which one. `infra/portainer-stack.yml` has no default for them any more. **Set both in Portainer before the next deploy.**

## 2026-12-22 (closing the gaps to Structured: tasks and AI)
- **Repeating tasks (L-040, L-041):** day, weekday, week, month, year, with an interval and an end. Rows are made 60 days ahead (`task_series`). Changes and deletion ask: this one, this and later, all.
- **Day plan (L-032, L-033, L-035):** day, week and month views; drag to another hour, day, "all day" or the undated list (arrow keys move by 15 minutes); push the rest of the day; copy a day (repeating tasks are left out).
- **Tasks (L-030, L-092):** colour, icon, all-day, effort with a daily limit; earlier titles are offered; duplicate a task.
- **Focus timer (L-062):** 25/5 and 50/10. Focused time is not saved.
- **AI:** repeating and all-day tasks, colour, effort and steps by chat; one day of a series or the whole series; a date range with exceptions (L-046); "break into steps" in the task window (`POST /ai/steps`); change cards with items to untick and "Göstər" (L-045).
- **AI reliability:** the model gets short codes instead of long ids (a miscopied letter used to lose the change). New checks: a clash that does not exist, a needless rename, a wrong first day, a colleague's work told as the sender's own ("bende ne var?").

## 2026-12-08 (planning: build scope and Codex hand-off)
- Ali decided that all open and in-progress backlog items are built, in phases P1–P7. Set aside: L-052 Telegram bot, L-053 Leyla MCP, L-070 Google sign-in, L-071 calendar sync, L-072 Teams/Slack, L-097 invite link. L-003 stays deferred.
- `docs/BACKLOG.md`: statuses, build scope, execution order and acceptance criteria per item; L-030/L-031 duplicate ids fixed (L-081, L-082); L-090…L-099 added from the Structured MCP research.
- New: `docs/CODEX_PROMPT.md` (self-contained prompt), `docs/decisions/0002-build-scope-for-codex.md`. Updated: `AGENTS.md` (test database, live-system rules, git), `docs/PLAN.md`, `docs/ARCHITECTURE.md`, `SECURITY.md`, `TECHNICAL_DEBT.md`.

## 2026-12-08 (task creation like Structured's guide)
- **Photo / scan → tasks (L-026):** camera button in the composer (camera or gallery on the phone). The browser shrinks the picture to ≤1600 px JPEG; the text is the instruction ("Rəşad etsin, sabaha"), or "Şəkildəki tapşırıqları yarat" when empty. The AI gets the image (Anthropic image block / OpenAI image_url) and a rule for paper lists: one item = one task, ticked items skipped, indented lines = subtasks, the text wins over the picture. Cards say "📷 şəkildən". No model or a model without vision → a clear reply, no rule-made card. The image is kept (`0008_message_images.sql`) so "↻ Yenidən" reads it again.
- **Edit the request → regenerate:** "✎ Sorğu" on a card or on the "N tapşırıq hazırdır" bar puts the original message into the composer; sending replaces the message text and makes the cards again (`POST /messages/batch/:batch/regenerate {body}`).
- **Note on the card:** "Qeyd" field in the card form; the AI's details show on the card (📝) and are saved as the task description.
- **2000-character limit** per message (server 400, `maxlength`, counter from 1500).
- Mobile: buttons on cards and the batch bar no longer push the chat wider than the screen at 390 px.
- **Task length (L-030, first slice), from the guide's tips:** `tasks.duration_min` (`0009_task_duration.sql`). Rules read "yarım saat", "30 dəqiqə", "2 saat", "for 2 hours", "на 2 часа" and ranges "14:00-15:30", "17:00-dan 18:00-dək" (start = first time, length = difference; "30 dəqiqə əvvəl" and "1 saat sonra" are not lengths). The AI has a `duration_min` field. Cards show "⏱ 30 dəq" and "08:00–08:30", the form has "Müddət (dəq)", the day plan shows start and end, the task view shows both. Conflict warning also fires when two lengths overlap.
- **AI prompt:** details (place, what to bring) go to the note, the title stays short; tasks in sequence ("ondan sonra") start when the previous one ends; up to 20 tasks per message (a multi-week plan becomes one task per session).
- Tests: `test/create.mjs` (14, needs the mock AI: `npm run test:create`), unit test for the image block format.

## 2026-12-08 (Structured: subtasks, Replan, conflicts)
- **List → subtasks (L-024):** "Rəşad sabah 16:00 açılışa hazırlaşsın:\n- vitrini sil\n- kassanı aç" or "…bunları alsın: un, şəkər və yağ" → one card with steps. Lines that name people stay separate tasks. The AI gets a `subtasks` field. The card shows the steps and edits them ("Alt tapşırıqlar", one per line). Subtasks are child tasks with the parent's people, kept in order; board and day plan show ☑ 2/3.
- **Task view (L-044):** tap a task title on the board, day plan or late list: status, time, people, subtasks to tick, Replan buttons when late, last 12 history lines.
- **Conflict warning (L-025):** a draft warns when the same person already has an open task within 60 minutes ("⚠ Rəşad həmin vaxt məşğuldur: Sabah 16:00 · …").
- **Replan (L-042/L-043):** `POST /tasks/:id/replan {action: inbox|reschedule|delete|complete, due_at?, message_id?}`. Reschedule without a time = same time on the next day that is still ahead; unsent reminders move with it. "gecikənlər" in chat (or the worker at 09:00 Baku, `REPLAN_HOUR`, -1 = off) posts a card with every overdue task and four buttons; the card closes when each has a decision; a push goes with the morning card. The day plan's "Gecikənlər" list has the same buttons. `tasks.postponed` counts moves later or to the inbox; a "3× təxirə salınıb" badge shows from 3 (`0007_replan.sql`). Chat shifts to a later time count too.
- Fix: "açılış" no longer marks a task urgent (it matched the Turkish "acil").
- Tests: `test/unit/subtasks.test.mjs` (7), `test/structured.mjs` (24 E2E, part of `npm run test:e2e`).

## 2026-12-08 (closer to Structured AI)
- Leyla talks: greetings and questions get a reply instead of a task ("Salam" no longer makes a task "Salam"); greetings and thanks are answered at once without the AI.
- Missing WHAT → one question ("Nurlana nəyi xatırladım?"); the last 2 h of the chat go to the AI, so the answer is read together with the request.
- Cleaner titles (no names, times, "tapşır/yarat", "-malı" endings; spelling fixed): "Test tapşırıq yarat" → "Test tapşırığı", "ambar hesabatı hazırlamalı" → "Anbar hesabatını hazırla" (checked on GhostCLI).
- Two people with the same name: the one this sender assigned last is preselected; the card still lets them switch.
- Hedged AI call: if the provider has not answered in 8 s (`AI_HEDGE_MS`), a second identical call starts and the first good answer wins. GhostCLI measured at 10–33 s (median 17 s) for claude-sonnet-5-5.
- Visual task cards: icon (AI-chosen emoji, keyword fallback; `0006_task_icon.sql`), title, chips for person, "Bu gün / Sabah / Cümə 15:00", reminder with repeat, priority; "✎ Düzəlt" opens the full form (opened by itself when a person must be picked); bubble above the card keeps only the question.

## 2026-12-08 (own Whisper, no key)
- New `whisper` service (`services/whisper`, faster-whisper large-v3 on the RTX 3070, float16; falls back to CPU int8). OpenAI-compatible `/v1/audio/transcriptions`, internal to compose. The API uses it by default (`STT_BASE_URL=http://whisper:8000/v1`); a company's own "Səs" key is the fallback if it fails.
- The prompt carries the company's member names and task words, so names and verbs are spelled the company's way; Azerbaijani "xatırladı/tapışır" are turned back into "xatırlat/tapşır".
- Verified live in a test company: 6–7.5 s Azerbaijani voice notes → correct text in about 1 s through https://leyla.octotech.az.
- Backlog: L-028 done; Google sign-in, Calendar/Outlook sync and Teams/Slack added at the end (L-070…L-072).

## 2026-12-08 (voice on iPhone)
- Separate "Səs → mətn" settings in AI ayarları (Groq / OpenAI / own endpoint, key encrypted, owner only, Yoxla sends 1 s of silence). Needed because GhostCLI/Anthropic have no transcription endpoint, and iPhone browsers have no built-in speech recognition (live log showed three 501s).
- `0005_stt_settings.sql` (stt_base_url, stt_api_key, stt_model on ai_settings).
- The mic asks `GET /transcribe/status` before recording; without a speech service it explains at once and points to the keyboard 🎤 instead of recording and failing.

## 2026-12-07 (dates in chat lines)
- Each draft line and the "yaradıldı" list now show every task with its person, due date-time (🗓) and reminder (⏰, with repeat).

## 2026-12-07 (weekly and monthly repeats)
- "hər bazar ertəsi və cümə saat 9-da xatırlat", "hər həftə", "hər ayın 1-i", "hər ay 6 ay", "3 dəfə", "every Friday at 17:00", "каждый день" → repeating reminders. Defaults: daily 7, weekly 4 weeks, monthly 3; at most 60 reminders. The 31st falls on the last day of shorter months.
- Card: Təkrar = Bir dəfə / Hər gün / Hər həftə / Hər ay plus a count; weekdays and day of month kept.
- AI returns `repeat {every, count, weekdays, month_day}`; a missing first time is filled (next matching day, 10:00 or the due hour).

## 2026-12-07 (change tasks from chat, L-022)
- "hamısını 1 saat sürüşdür", "Rəşadın bugünkü tapşırıqlarını sabaha keçir", "depo tapşırığını sil", "vitrin tapşırığı tamamlandı" → a change card listing the matching open tasks (from → to); untick any, then Təsdiqlə. Shifts move unsent reminders too; delete = status cancelled (kept in history); history records the change.
- AI gets the sender's open tasks (up to 80) and answers with `edits`; rules handle the same phrases when AI is down. A change needs a task word ("tapşırıq", "hamısı") plus a verb, so "vitrini silsin" stays a new task.
- Employees can target only tasks they created or hold.

## 2026-12-07 (daily repeat reminders)
- "Nurlana 3 gün xatırlatma yarat", "hər gün saat 9-da xatırlat", "every day for 5 days" → one reminder per day (first slice of L-040). No time said → 10:00 Baku, today if still ahead, else tomorrow; the task is due on the last day; "hər gün" without a number = 7 days; at most 31. "3 gün sonra" stays a one-off.
- AI returns `repeat_days`; the card has a "Təkrar" selector (Bir dəfə / Hər gün, N gün).
- Reminder-only titles no longer become "Yarat"; `chat.mjs` takes `REMINDER_WAIT_MS` to run against the live server.

## 2026-12-07 (F2 several tasks + AI retries)
- One message → several draft cards (L-020): rule parser splits at new lines, ";", bullets, or ", / və / and" before another person's name; a time said once at the end applies to every card. The AI answers with a list of tasks (old single answers still accepted).
- Card list actions (L-021): "Hamısını qəbul et" (keeps edits on each card), "Sil" per card, "↻ Yenidən" re-reads the message. Routes: `POST /messages/batch/:id/confirm`, `POST /messages/batch/:id/regenerate`.
- AI calls: 40 s per attempt, up to 3 attempts with backoff (1 s, 3 s) on timeout, network errors, 429 and 5xx, never on 400/401/403/404; whole call under 85 s (`AI_TIMEOUT_MS`, `AI_RETRIES`, `AI_DEADLINE_MS`). If every attempt fails the card is read by rules and says "AI cavab vermədi, qayda ilə oxundu" with "↻ AI ilə yenidən".
- Real GhostCLI key verified (L-027): model list and a chat draft work with claude-fable-5.2 and claude-sonnet-5-5.
- Rule parser: bare hours with a suffix ("sabah 10-da", "15-ə qədər").
- Fixed: the card's cancel button and "Test bildirişi" failed in the browser (JSON header sent with an empty body).
- Telegram login codes (L-003) deferred by Ali.
- Tests: `test/unit/split.test.mjs`, `test/unit/retry.test.mjs` (fake slow/failing server), new checks in `chat.mjs` and `voice.mjs`.

## 2026-12-07 (F1 voice + push)
- Voice: mic button with language chip (AZ/TR/RU/EN). Browser speech recognition fills the composer live; otherwise the recording goes to `POST /transcribe` (OpenAI-compatible Whisper: OpenAI, Groq, or `STT_BASE_URL`). The transcript is checked and edited before sending; voice messages are marked 🎙.
- PWA: manifest, icons, service worker (installable, no offline cache).
- Web push: "Bildirişləri aç" banner, `push_subscriptions` (`0004_push.sql`), VAPID keys generated once and kept in `app_kv`, reminders also sent as push; push endpoints limited to real push services.
- Tests: `test/voice.mjs`, `test/push.mjs`, `test/mock-ai.mjs` (OpenAI-compatible mock incl. transcription).

## 2026-12-07 (F0 security)
- Git repository with `.gitignore`; CI workflow (`.github/workflows/ci.yml`): syntax check, unit tests, migrations, both E2E suites.
- Login codes from `crypto.randomInt`; codes are logged only in dev mode.
- AI keys encrypted at rest (AES-256-GCM, `AI_KEY_SECRET`); existing keys migrated on start.
- SSRF guard: AI endpoints on private/loopback/metadata addresses are refused (`AI_ALLOW_PRIVATE=1` for a local Ollama); redirects not followed.
- Employees see only their own tasks and tasks of people in their branch; managers/owners see all.
- Role checks: only the owner adds managers/owners; foreign branch ids refused.
- Rule parser: English and Russian phrases, Turkish spelling drift (Reşat → Rəşad), "xatırlat ki …" titles.
- Tests: `npm test` (15 unit tests), `test/isolation.mjs` (18 checks).

## 2026-12-07
- Roadmap: `docs/IMPROVEMENT_PLAN.md`, `docs/BACKLOG.md` (items L-001…L-064 with acceptance criteria) and `docs/STRUCTURED_RESEARCH.md`; PLAN.md now lists phases F0–F6.
- AI settings rebuilt as a 4-step flow (provider → key → endpoint → test and model), modelled on the GhostCLI docs. GhostCLI preset, key prefix detection, automatic `/v1` fix, Azerbaijani error hints, and a model list after a successful test.
- AI settings per company (`0003_ai_settings.sql`): Anthropic or any OpenAI-compatible endpoint, masked key, owner only, Yoxla/test and model list.
- Compose reads secrets only from `infra/.env` (fixes a shell key leaking into the container).
- Gün planı (day timeline), inspired by Structured. Parser fixes: "N gün sonra", title cleanup, same-name ambiguity on the card.
- Kanbo design ported to the web page (copilot orb, clay cards, blob tabs, mobile layout).
- Login codes stored in the DB (`0002_otp_codes.sql`), plus popups for login and setup fields.
- First slice: chat → AI/rule task draft → confirm → board, reminders into chat, E2E test.
