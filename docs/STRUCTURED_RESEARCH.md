# Structured research (input for Leyla's roadmap)

Source plan: `docs/IMPROVEMENT_PLAN.md`. Evidence levels: **observed** (REA capture) and **documented** (official help center).

## Observed (REA, controlled replay, Chromium; Evidence `ev_7f942d21…8a7e`)
- `https://web.structured.app/timeline/day` redirects to `/auth/login` without a session. The authenticated UI and cloud API were **not observed**, because no credentials were entered.
- Stack: Next.js (Turbopack, RSC prefetch) on Vercel, PWA (`manifest.webmanifest`), Sentry tunnel (`/monitoring`), ConfigCat feature flags, Stripe web billing, Material Icons Rounded.
- Limitation: one event capture was dropped because of the capture budget. The shape of the authenticated API is unknown.

## Documented (help.structured.app, structured.app)
- **Timeline:**
  - Day, week, multi-day and month views, with free-time gaps shown.
  - Inbox for undated tasks: split pane on large screens, shortcut `I`.
  - Drag and drop, Duplicate Day, bulk edit.
- **Task:**
  - Icon, colour, default duration of 15 min with presets, time picker.
  - Subtasks and notes, "smart subtasks", alerts.
  - Natural language in the title ("14:00 1 saat").
- **Recurring (Pro):**
  - Daily, weekly (pick the days) or monthly, with an interval and a start and end date.
  - Edits apply to this one, all future ones, or all.
  - Hourly repeats and "last Thursday of the month" are not supported.
- **Replan (Pro):**
  - Past unfinished tasks offer four actions: move to inbox, reschedule, delete, complete.
  - Evening and morning prompts and notifications.
  - A badge after 3 or more postponements. Recurring tasks are excluded by default.
- **Structured AI:**
  - Input as text, voice, document scan or photo, up to 2000 characters. It knows the current date and time and can read existing tasks with permission.
  - Results come as preview cards with Accept All, Edit, Discard and Regenerate.
  - It can create, edit and delete tasks. A list of items becomes subtasks.
- **MCP server:** `mcp.structured.app/mcp` (OAuth + email OTP). It reads the schedule and can create, update, complete and delete tasks, including recurring ones.
- **Free and Pro:** recurring tasks, calendar import, Replan, AI and custom notifications are Pro.

## What Leyla takes from it
- Voice input with a transcript the user can edit before it is processed.
- PWA with web push.
- Multi-task previews with Accept All, Discard and Regenerate.
- Inbox, drag and drop, durations and colours.
- Recurring tasks with "this / future / all" edits.
- Replan.
- An MCP server.

Leyla keeps what Structured lacks: teams, roles, assignees, handoff and branches. The full gap table is in `docs/IMPROVEMENT_PLAN.md`.

## Gap list (2026-12-08)
Full guide summary and mapping: `docs/STRUCTURED_GUIDE.md`. The "Reverse Engineering Anything" skill was not available in this session (no such skill in the account), so this round used the public pages only; nothing behind the login was opened.

Done in this round: list → subtasks (L-024), conflict warning (L-025), Replan with four actions, morning card and postponement badge (L-042/L-043), task view (L-044).

Still missing, most useful first:
1. Recurring series with this / future / all edits (L-040/L-041).
2. Durations and free-time gaps on the timeline (L-030/L-031), drag and drop (L-032).
3. Scan / photo → tasks (L-026).
4. "Göstər" and result badges on change cards (L-045); date-range changes (L-046).
5. Calendar import (L-071), focus timer (L-062), habits (L-063), widgets / watch (L-048), MCP server (L-053).

## Sources
- https://structured.app/
- https://help.structured.app/en/articles/1782402
- https://help.structured.app/en/articles/331074
- https://help.structured.app/en/articles/3320002
- https://web.structured.app/timeline/day (observed, login wall only)
- Structured MCP endpoint `https://mcp.structured.app/mcp` (documented)
