# Structured AI guide, in our own words

Source pages (read 2026-12-08). They are plain HTML text, so no OCR was needed:
- What is Structured AI? https://help.structured.app/en/articles/1782402
- How to create tasks with Structured AI: https://help.structured.app/en/articles/331074
- How to edit and delete tasks with Structured AI: https://help.structured.app/en/articles/3320002

This is a paraphrased summary for Leyla's roadmap, not a copy of the articles. No text, images or branding are reused.

## 1. What it is
- An assistant inside a personal day planner. The user types or speaks a plan, and it creates timeline tasks or changes existing ones.
- It can also read a photo or scan of a paper to-do list or planner page.
- Mobile only (iOS/Android), paid tier only. The web app does not have it.
- Works in most languages the underlying model supports. For voice, the app language should match the spoken language.
- Limits it states: quality depends on how specific the request is; old prompts are not kept or exportable; it needs a working connection to an external AI service; the AI tab can be hidden (Apple only).
- Privacy: requests and an anonymous user id go to the vendor and the AI provider, may be kept up to 30 days, are not used for training. Thumbs up/down feedback is optional.

## 2. Creating tasks
| Step | Behaviour |
|---|---|
| Open | AI tab in the tab bar (phone) or a button in the top corner (tablet/desktop). |
| Input: text | Field at the bottom, up to 2000 characters, then "Generate". |
| Input: voice | Mic button, speak (same 2000-character limit), stop, check the recording, then "Generate". Android can also use the keyboard mic. |
| Input: scan | Camera, auto or manual capture, adjust the corners, save, add instructions, then "Generate". |
| Input: photo | Pick an existing photo (needs photo access). |
| Review | Suggestions appear as cards: accept all, edit one (colour, subtasks, …), discard one, or add one. |
| Revise | Open the original request, change it, "Regenerate". |

Tips it gives: say exact times and relative order ("after that"), say the day, list items to get subtasks, put details in notes, add time ranges to a scanned page.
Limits: long requests are slow and may need splitting; a task cannot run past midnight; vague text or unannotated scans give weak results; the service can be overloaded; without permission to read existing tasks it ignores them.

### 2.1 Pro tips and use cases (sections 4.2 and 4.3 of the creation article)
Tips, paraphrased, and how Leyla answers each:
| Tip | Leyla |
|---|---|
| Give exact times, link tasks with "afterward" | ✅ exact times; "afterward" works through the AI (next start = previous start + length); the rule parser does not chain tasks |
| Say the day ("tomorrow 9") | ✅ the model gets the current Baku date and time |
| List several things → subtasks (morning routine) | ✅ L-024 |
| More detail → note | ✅ details go to "Qeyd" (AI rule + card field); rules keep them in the title |
| Scans need time ranges ("3-4 PM dance class") | ✅ "15:00-16:00" gives start + length (new, L-030 part) |

Use cases it lists, tried with Azerbaijani rule-parser sentences on 2026-12-08:
| Use case | Result |
|---|---|
| Weekly class, Thursdays 5-6 pm | ✅ weekly repeat, Thursday, 60 min |
| Household chores as subtasks in the inbox | ✅ one undated task with steps |
| Shopping list + separate cooking task tonight 18:00 | ✅ list → steps; second task from a second sentence/line |
| 4-week beginner running plan with growing durations | 🟡 AI path only: up to 20 tasks, each with its own length; no rule fallback |
| Vacation schedule of sights | 🟡 AI path only, same as above |
| Daily affirmation at 8 am | ✅ daily repeat 08:00 (7 days, or "30 gün" up to 60) |
Restaurant-style details ("at the Italian place downtown") stay in the title on the rule path and move to the note on the AI path.

## 3. Editing and deleting tasks
- Same input box. The answer is a list of proposed changes; each has **Update** (apply; for a recurring task choose this one / all future / all), **Edit** (adjust first), **Discard**, and **Show** (jump to the task on the timeline).
- Badges mark each proposal as created, edited, deleted or dismissed.
- Typical uses it describes:
  - **Shift the rest of the day** after an appointment or oversleeping ("doctor at 14:30 for 30 min on Friday, push everything after it").
  - **Move today's unfinished tasks** to tomorrow or to the inbox, with exceptions.
  - **Clear a date range** (holiday), keeping some routines.
- It cannot change tasks imported from external calendars or to-do apps.

## 4. Mapping to Leyla
Creation steps from section 2, checked one by one on 2026-12-08:
| Structured step | Leyla |
|---|---|
| Text, up to 2000 characters | ✅ same limit, counter from 1500 |
| Voice, check before sending | ✅ |
| Scan with the camera / pick a photo | ✅ one camera button (the phone offers camera or gallery); no corner adjustment, the AI reads the whole photo |
| Accept all / edit (colour, subtasks) / discard / add | ✅ edit has title, people, time, reminder, repeat, note, subtasks; no colour (L-030) |
| Change the original request → regenerate | ✅ "✎ Sorğu" |
| Tip: list items → subtasks; details → notes | ✅ both |
| Tip: relative order ("afterward") | 🟡 AI path only, using the new task length |

| Structured AI | Leyla today | Note |
|---|---|---|
| Text + voice input, edit before sending | ✅ L-010/L-011, own Whisper L-028 | Leyla keeps the whole chat; Structured keeps no prompt history. |
| Preview cards: accept all / edit / discard / regenerate | ✅ L-020/L-021/L-030 | |
| Edit/delete/complete existing tasks by chat, confirm card | ✅ L-022 | |
| List items → subtasks | ✅ L-024 (2026-12-08) | Rules and AI. Subtasks get the parent's people, so workers can tick them. |
| Knows existing tasks | ✅ open tasks go to the AI; ✅ conflict warning L-025 (2026-12-08) | Team version: warns when the same person already has a task within an hour. |
| Move unfinished tasks to tomorrow / inbox | ✅ Replan L-042/L-043 (2026-12-08) | Chat card + day plan, four actions, morning card at 09:00, badge after 3 postponements. |
| "Show" on a proposal | 🟡 task detail opens from board/day/late list; not yet from a change card | L-045 |
| Created/edited/deleted badges on proposals | ⬜ | L-045 |
| Recurring: this / future / all | ⬜ | L-041 (needs L-040 series model) |
| Scan / photo → tasks | ✅ L-026 (2026-12-08) | Needs a model that reads images. |
| Day-range clear ("vacation") | 🟡 chat delete works on matched tasks; no date-range filter yet | L-046 |
| Tasks cannot cross midnight | n/a | Leyla tasks have a due time, not a span. |

Leyla's own edge stays: several people, roles, branches, handoff, reminders that land in each worker's chat.
