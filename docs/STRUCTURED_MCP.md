# Structured MCP server: observed behaviour, and what it means for Leyla

How Structured's planner behaves when an AI agent drives it through its MCP server. Everything here comes from **real tool calls** made on 2026-12-08, with Ali's permission, against his own account. The goal is to copy the **functionality** (data model, rules, behaviour) into Leyla in our own design. We copy none of Structured's code, text or brand.

- Endpoint: `https://mcp.structured.app/mcp` (streamable HTTP). OAuth 2.1 + PKCE through a Supabase auth server, scope `email`, a pre-registered public client, redirect to a localhost callback.
- Server `structured` v3.1.6. Capabilities: `tools` and `resources` (both `listChanged`). No prompts.
- **Method.** A local Node client (`@modelcontextprotocol/sdk`) held one session open. The token stayed in process memory and was never written to a file. Responses went through an anonymiser before anyone read them: titles, notes, names and emails became `<title>` and similar, and every id not created by this test became a hash placeholder.
- **Scope.** All 9 read tools were called on the real account. The 6 task write tools were called **only on temporary tasks titled `LEYLA TEST …`** (subtasks titled `LT …`). All of them were deleted at the end, and a check confirmed that none remain (§7). The 7 sharing and connection write tools were exercised in a second pass, as far as one account allows: every error path, on `LEYLA TEST` tasks and made-up ids only. Their happy paths need a second Structured account, which Ali does not have, so those are marked **not exercised** (§5).
- REA (reverse-engineer-anything) is installed in this environment. It has no route for a remote MCP API: it works on shipped artifacts, binaries, bundles and browser or runtime captures. Direct protocol calls were the right evidence source here.

Notation: `field*` = required. "Observed" = seen in a real response. "Declared" = read from the tool schema only.

---

## 1. Conventions that apply to every tool

| Topic | Observed behaviour |
|---|---|
| Result format | Every result has `content[0].text` (human-readable) **and** `structuredContent` (typed JSON). The text is either identical JSON, a sentence (`"Task created."`), or a sentence plus pretty-printed JSON (`"Tasks for 2026-12-08 (Asia/Baku):\n[…]"`). |
| Errors, two kinds | **Schema errors** (wrong type, out-of-range number, unknown enum, too many items) return `isError: true` with `MCP error -32602: Input validation error: …` and a Zod issue list (`code`, `path`, `minimum`/`maximum`, `message`). **Business errors** return `isError: true` with one plain English sentence that tells the agent what to do next. |
| Error wording style | Errors teach the agent: `"…Call list_connections for current IDs."`, `"…Read the user's tasks again to find its current id."`, `"…Ask the user which they prefer."`, `"…No changes were made."` |
| Ids | UUID v1–v8, schema-checked by regex (the nil and max UUIDs are also allowed). A wrongly formatted id fails schema validation. A well-formed but unknown id gets a business error: `Task not found (id: …)`. |
| Dates | `YYYY-MM-DD`, checked against the real calendar: `2026-02-30` → `Invalid day format: '2026-02-30'. Use YYYY-MM-DD.` Words like `tomorrow` are rejected the same way, so the agent resolves relative dates itself. |
| Time zones | IANA names, validated: `Baku` and `Mars/Base` → `Invalid timezone: '…'. Use an IANA timezone like 'America/New_York'.` Read views require a time zone, and there is no server default. |
| Time of day | `start_time` is **hours as a float** (9.5 = 09:30, 23.75 = 23:45). The range is −12…36, so `25` = 01:00 the next morning while the task stays on its own day. |
| Idempotency | Completing twice → `status: "already_completed"`, no error. Deleting twice → `"was already deleted"`, no error (soft delete). Deleting an unknown series → error. |
| Annotations | Every tool sets `readOnlyHint`, `destructiveHint` and `openWorldHint: false`. `update_task` and `delete_task` are `destructiveHint: true`. |

---

## 2. Read tools (all called)

### 2.1 `get_account`
Input: none.
```json
{"email":"<email>","plan":"pro",
 "limits":{"max_alerts":5,"alert_sounds":null,"alert_types":null,"recurring_tasks":true,"all_symbols":true},
 "default_color":"day",
 "color_palette":["day","dawn","sunshine","nature","night","forest","twilight","midnight","classic"]}
```
On Pro, `null` in `limits` means no restriction. Plan limits come back as data, so the agent can tell the user what is possible before trying it.

### 2.2 `get_supported_symbols`
Input: `category*` ∈ Bathroom, Clothes, Household, School, Office, Transport, Activities, Animals, Digital & Apps, Food & Drinks, Health, Human, Leisure, Music, Nature, Objects & Things, Symbols.
```json
{"category":"Office","symbols":[
  {"code":"phone.fill","alias":"call, telephone, contact, communication, handset","emojis":"📞☎📱"}, …]}
```
- 651 icons in all. Per category: Bathroom 22, Clothes 34, Household 49, School 17, Office 29, Transport 35, Activities 90, Animals 27, Digital & Apps 56, Food & Drinks 31, Health 23, Human 27, Leisure 37, Music 18, Nature 51, Objects & Things 71, Symbols 34.
- Codes are SF Symbol names plus `custom.*` icons. `alias` is a list of search words, and `emojis` gives emoji hints.
- The text form begins with an instruction to the agent: use only the listed codes and never invent icon names.
- Missing or unknown category → schema error listing the 17 allowed values.

### 2.3 `get_today`, `get_tasks_for_day`
Input: `timezone*` (plus `day*` for the second). Output:
```json
{"view":"today"|"day","day":"2026-12-08","timezone":"Asia/Baku","tasks":[<task>…]}
```
Every recurring occurrence in the range is included. Missing `timezone` → schema error.

### 2.4 `get_inbox`
Input: none. Output: `{"view":"inbox","accent_color":"nature","tasks":[…]}`. Inbox tasks have `day: null`, `start_time: null`, `is_in_inbox: true`, and keep a `duration` (15 by default, or 1 for an instant task).

### 2.5 `list_tasks`
Input (all optional): `day_from`, `day_to`, `timezone`, `is_completed`, `is_imported`, `title_contains`, `limit` 1–200 (default 50).
```json
{"tasks":[…],"truncated":true,"recurring_range":{"day_from":"2026-12-08","day_to":"2036-12-15"}}
```
- With no dates it lists **from today onward**, and recurring series are expanded about 10 years ahead (`recurring_range` reports the window). It never returns inbox tasks.
- Results are sorted by `day`. There is **no cursor**: `truncated: true` is the only signal, and the agent narrows the range or raises `limit`.
- `title_contains` is case-insensitive and also matches series.
- `is_completed: true` over a past range returned materialised completed occurrences: rows with both `id` and `recurring_id`.
- Empty result: the text explains what was searched: `No tasks found matching: from 2026-12-08 (default), title contains '…'. Recurring tasks were checked from 2026-12-08 through 2036-12-15.`
- Errors observed:
  - `day_from (2026-12-10) must be before day_to (2026-12-01).`
  - Range over 3660 days → a long hint that ends: *"To find a scheduled task or recurring series by name, pass title_contains with only day_from (or no dates, for today onward)."*
  - `limit: 500` → schema error, maximum 200.

### 2.6 `list_connections`
Output: `{"connections":[],"non_connected_participants":[]}`, with the text `You have no connections in Structured.`. This account has no connections, so the shape of a connection row was not observed.

### 2.7 `get_shared_timeline`
Input: `connection_id*` (uuid), `day*`, `timezone*`. Unknown id → `This connection_id is not one of your active connections; the connection may have been removed. Call list_connections for current IDs.` Not called with a real connection, because none exists.

### 2.8 `get_task_participants`
Input: `task_id` or `recurring_id` (for a recurring series, a `scope` field is accepted as well).
```json
{"task_id":"<id>","title":"<title>","is_shared":false,"participants":[]}
```
The text form is `'<title>' is not shared. {…}`. Calling it with no target → `Pass task_id for a one-off task, or recurring_id with scope for a recurring task. No changes were made.`

### 2.9 The task object, as returned

| Field | Stored task | Virtual recurring occurrence |
|---|---|---|
| `id` | uuid | **null** (it becomes a uuid once the occurrence is materialised by a tick or completion) |
| `recurring_id`, `is_recurring` | absent | series uuid, `true` |
| `title`, `note` | string | from the series template |
| `day` | `YYYY-MM-DD` or null (inbox) | occurrence day |
| `start_time` | float hours or null | template |
| `duration` | minutes: 0 = all-day, 1 = instant, default 15 | template |
| `is_all_day`, `is_in_inbox`, `is_hidden` | bool | bool |
| `completed_at` | ISO date-time or null | per occurrence |
| `energy_level` | −1…3 | template |
| `color`, `symbol` | palette name or hex; icon code | template |
| `subtasks` | `[{id,title,completed_at}]` | template subtasks, ticked per occurrence |
| `order_index` | int or null | null |
| `timezone` | IANA or null (floating) | template |
| `external_calendar_id` | null unless imported | null |
| `metadata` | `{}` | `{}` |
| `created_at`, `alerts`, `alert_sound` | present | **absent**: occurrences do not carry alerts in read views |

Series objects (from create, update and split) use another shape: `recurring_type` as an **integer** (1 = daily, 2 = weekly, 3 = monthly), `interval`, `start_day`, `end_day`, seven weekday booleans (`monday` … `sunday`), plus the template fields.

---

## 3. Creating tasks (exercised)

### 3.1 `create_task`
The kind of task is decided by which fields are present:

| Request (abridged) | Result |
|---|---|
| `{"title":"LEYLA TEST 1 timed","symbol":"desktopcomputer","note":"…","color":"sunshine","day":"2026-12-20","start_time":9.5,"duration":45,"timezone":"Asia/Baku","energy_level":2,"subtasks":[{"title":"LT sub A"},…],"alerts":[{"type":"start"},{"type":"offset","offset":-15}],"alert_sound":"default"}` | Timed task. Subtask ids are generated, and `created_at` is set. Text: `Task created.` |
| `{"day":"2026-12-21","is_all_day":true,"alerts":[{"type":"time","time":9}],"color":"#FF8800"}` | All-day task: `duration: 0`, `start_time: null`, alert at 09:00 on the day. Hex colour accepted. |
| `{"title":…,"symbol":"tag.fill"}` (no day) | Inbox task: `duration: 15`, `color: "day"`, `energy_level: 0`. |
| `{"day":…,"start_time":14,"duration":1,"energy_level":-1}` | Instant task (duration 1), energy "rest". |
| `{"day":…,"start_time":23.75}` | `duration` defaults to 15. Without `timezone` the task is floating (`timezone: null`). |
| `{"day":…,"start_time":25,"duration":60}` | Accepted: 01:00 the next morning, still listed on the given day. |
| `{"alerts":[{"type":"offset","offset":-180}],"alert_sound":"chime"}` | Accepted: −180 is the earliest allowed offset. A Pro sound was accepted. |
| `{"alerts":[{"type":"none"}]}` | Accepted and stored as `[{"type":"none"}]`: an explicit "no alert". |

Validation observed:

| Input | Outcome |
|---|---|
| `symbol` missing | Schema error (required) |
| **`symbol: "briefcase"` (not in the catalog)** | **Accepted without warning; the icon silently became `text.badge.checkmark`**. The text said only `Task created.` |
| `title: ""` | Schema error (min 1) |
| 6 alerts | Schema error (max 5) |
| `offset: -181` | Schema error (≥ −180) |
| `offset: 10` (or 0) | Schema error (`< 0`, exclusive). "At start" is written as `type: "start"` |
| `start_time: 37` | Schema error (≤ 36) |
| `duration: 1440` | Schema error (≤ 1439) |
| `energy_level: 4` | Schema error (≤ 3) |
| `color: "pink"` | `Unsupported color 'pink'. Use a color from the user's palette (…), one of … standard colors (…), or a hex color like '#FF8800' or '#F80'.` |
| `is_all_day` without `day` | `'is_all_day' requires 'day'. Omit both to create an inbox task.` |
| `start_time` without `day` | `'start_time' requires 'day'. Omit both to create an inbox task.` |
| `day` without `start_time` or `is_all_day` | `Must provide a start_time for scheduled tasks (unless is_all_day is true).` |
| **`is_all_day: true` + `start_time: 10`** | **Accepted; `start_time` was silently dropped** |
| Bad time zone, bad date | See §1 |

`alert_sound` enum (declared, 37 values): `none`, `default` and 35 named sounds. On a free plan `get_account.limits.alert_sounds` would restrict them.

### 3.2 `create_recurring_task`
The same fields as `create_task`, plus `day*` (first occurrence), `recurring_type*` (`daily|weekly|monthly`), `interval` (≥1), `weekdays[]`, `end_day`.

| Request | Observed |
|---|---|
| daily, `end_day` 5 days later, subtask, alert, tz | Text `Recurring task created:` + JSON. Series `recurring_type: 1`, all weekday flags true. 6 occurrences listed. |
| weekly, `weekdays:["monday","wednesday","friday"]`, end in 5 weeks | `recurring_type: 2`; occurrences fall on Mon, Wed and Fri only (15 of them). |
| monthly, all-day, starting on the **31st** | `recurring_type: 3`. Occurrences: 31 Dec, 31 Jan, **28 Feb**, 31 Mar, **30 Apr**, … The day **clamps to the month's last day**. |
| daily, `interval: 3`, no end | Every 3rd day, open-ended. |
| **weekly with `interval: 2`** | **Error:** `The owner's regional week start is unavailable. Open Structured on your device to report its calendar context, then retry. Weekly recurrence cannot be resolved safely without it.` Bi-weekly needs to know whether the week starts on Monday or Sunday. |
| weekly without weekdays | `Weekly recurring tasks require at least one day in 'weekdays'.` |
| no `start_time`, not all-day | `Must provide a start_time for timed recurring tasks (unless is_all_day is true).` |
| `end_day` before `day` | `end_day (2026-12-01) must be on or after day (2026-12-28).` |
| `recurring_type: "yearly"`, `interval: 0`, no `day` | Schema errors |

---

## 4. Changing tasks (exercised)

### 4.1 `update_task` on one-off tasks
Target: `id`. Omitted fields stay as they are. Text `Task updated.`, result `{task}`.

| Change | Observed |
|---|---|
| title, colour, energy, start_time, duration, alerts, sound together | All applied in one call. |
| `is_in_inbox: true` | `day` and `start_time` cleared; `duration` kept (1 stayed 1). |
| Inbox task gets `day` + `is_all_day` | Leaves the inbox; `duration` becomes 0. |
| `order_index: 2` | Stored. |
| `is_completed: true` / `false` | Sets or clears `completed_at`, so "un-complete" works. |
| No fields at all | `Task updated.`, no change (a no-op is not an error). |
| `subtasks:[{title}]` | **Full replacement**: every old subtask is deleted, and the new one gets a new id. |
| `recurring_type` + `interval` + `end_day` on a one-off | `Task converted to recurring: …`. Result `{target:"recurring_series", operation:"converted_to_recurring", task:<series>}`. **The series gets a new id**, and the old task id is gone (deleting it later → "already deleted"). |
| unknown id | `Task not found (id: …). If this is a recurring task, use recurring_id + day instead.` |
| no target | `Provide either 'id' (regular task) or 'recurring_id' + 'day' (recurring instance).` |

### 4.2 `update_task` on recurring series: the four scopes
Target: `recurring_id` + `day` (must be a real occurrence) + `update_action`.

| `update_action` | Result `target/operation` | What happened |
|---|---|---|
| (missing) | error | `To edit a recurring task definition, provide 'update_action': 'only_this' (detach this occurrence), 'all_future' (split series from this day), 'all' (update entire series), or 'stop_repeating' (keep this occurrence as a single task). Ask the user which they prefer.` |
| `only_this` (+ `new_day`) | `task/detached` | `Occurrence on <day> detached from recurring task '<title>'. New standalone task: …`. A new one-off task with its own id, a copy of the template's subtasks (new ids) and the alerts, moved to `new_day`. |
| `all_future` | `recurring_series/split` | `Recurring task split. Old series ends <day−1>. New series: …`. A new series id begins on `day` with the changes; the old series gets `end_day` = day − 1. |
| `all` | `recurring_series/updated` | Template changed for every occurrence (colour and note), including the pattern itself (`interval` 3 → 5). |
| `stop_repeating` | `task/stopped_repeating` | `Recurring task '<title>' stopped. Standalone task: …`. That occurrence becomes a one-off task, and the series stops producing occurrences. |
| any action, `day` not an occurrence | error | `'2027-01-15' is not a valid occurrence of recurring task '<title>'.` |

### 4.3 `edit_subtasks`
Target: `id`, or `recurring_id` + `day` (+ `update_action`). `operations*` holds 1–100 items.

Batch used on a one-off task with subtasks A, B, C:
```json
[{"op":"add","title":"LT sub D after A","after_id":"<A>"},
 {"op":"add","title":"LT sub E end"},
 {"op":"rename","id":"<B>","title":"LT sub B renamed"},
 {"op":"set_completed","id":"<C>","is_completed":true},
 {"op":"reorder","id":"<C>","after_id":null}]
```
Result: `[C ✓, A, D, B renamed, E]`. Text `Subtasks updated: …`, result `{target:"task", operation:"updated", task}`.

- `add` without `after_id` appends to the end; `reorder` with `after_id: null` moves the item to the top.
- **The whole batch is validated against its final state before anything is applied.** A batch that adds after A *and* removes A fails as a whole: `Subtask anchor '<A>' is missing or removed by this batch.` Nothing was applied.
- An unknown subtask id anywhere fails the whole batch: `Subtask ID '…' does not belong to this task. Refresh the task before retrying.` The `add` in that same batch was not applied either.
- Removing an already removed subtask → the same "does not belong" error.
- `set_completed` with `false` un-ticks.
- **Ticking every subtask does not complete the parent task.**
- Unknown `op`, empty list, or more than 100 ops → schema errors.

On recurring series:

| Call | Result |
|---|---|
| `update_action:"all"` + add | `recurring_series/updated`: subtask added to the template, so every occurrence shows it. |
| `update_action:"only_this"` + add | `task/detached`: the occurrence becomes a standalone task carrying template subtasks plus the new one. |
| `update_action:"all_future"` + add | `recurring_series/split`: new series from that day with the extra subtask. |
| no `update_action` + add | `Recurring structural edits require update_action: only_this, all_future, or all (Pro).` |
| **no `update_action` + `set_completed`** | **Allowed.** `recurring_occurrence/updated`: the occurrence is materialised (it gets its own `id`, keeps `recurring_id`, stays in the series) and the tick is stored for that day only. |

### 4.4 `complete_task`
| Call | Result |
|---|---|
| `{id}` | `Task '<title>' marked as completed.` → `{"completion":{"target":"task","id":…,"day":null,"status":"completed","completed_at":…}}` |
| same again | `… is already completed.` → `status: "already_completed"` |
| `{recurring_id, day}` | `Recurring task '<title>' on <day> marked as completed.` → `target: "recurring_occurrence"`; only that day is completed. |
| same again | `status: "already_completed"` |
| `{recurring_id}` without day | `'day' is required when completing a recurring instance.` |
| day not an occurrence | `'2027-02-27' is not a valid occurrence of …` |
| unknown id | `Task not found (id: …).` |

### 4.5 `delete_task`
| Call | Result |
|---|---|
| `{id}` | `Task '<title>' deleted.` → `{"deletion":{"target":"task","id":…,"day":null,"status":"deleted"}}` |
| same again | `Task '<title>' was already deleted.` (same `status: "deleted"`) |
| `{recurring_id, day}` without scope | `To delete a recurring task, provide 'delete_scope': 'this' (single occurrence), 'future' (this day and all future), or 'all' (entire series). Ask the user which they prefer.` |
| `delete_scope:"this"` | `Occurrence of '<title>' on <day> deleted. Series continues.` → `target: "recurring_occurrence"`. |
| `delete_scope:"future"` | `Recurring task '<title>' truncated. Last occurrence: <day−1>.` → `status: "truncated"`. Earlier completions are kept. |
| `delete_scope:"all"` | `Recurring task '<title>' and all occurrences deleted.` When detached tasks exist, the text adds that standalone tasks detached from the series were left unchanged. Repeating it returns the same message. |
| unknown series | `Recurring task not found (id: …).` |
| `confirmation_title` | Accepted; for display only. |

---

## 5. Sharing and connection tools (exercised as far as one account allows)

Second session, 2026-12-08, with Ali's explicit permission for all 7 tools. Rules for the test: work only on objects created by the test (`LEYLA TEST share 1`, a one-off task, and `LEYLA TEST share rec`, a daily series 21–25 Dec); send no invite to anyone, share nothing with anyone, and touch no existing connection or shared task. Ali has **no second Structured account**, and his account has **0 connections**. So every **happy path that needs another person was not exercised**. What was exercised: every validation and business-error path that one account can reach, plus `create_connection_invite`, which the server refused for this account (below). `<fake-id>` = the well-formed made-up UUID `11111111-2222-4333-8444-555555555555`, sent on purpose.

### 5.1 Permission model (declared in the tool texts, confirmed where reachable)

| Concept | Rule |
|---|---|
| Connection | A two-way link between two people. Each side controls only **its own** settings: `can_share_tasks_with_you` (may the other person share tasks with me) and `you_share_timeline` (`none` / `limited` = busy blocks only / `basic` = adds icons and colours / `full` = adds titles and completion). The other side's values come back read-only as `shares_timeline_with_you` and `can_receive_your_tasks`. |
| Defaults | Everything starts at "nothing" (`false`, `none`). The tool texts tell the agent to offer more only when the user asks for it. |
| Plan gates | Creating an invite needs Pro **and** a Sharing profile, and is blocked for accounts on the Sharing waitlist (observed, §5.4). Accepting works for everyone, without Pro. When neither person has Pro, the connection is `frozen`: no timeline access and no new sharing. A frozen connection cannot be changed, but it can be removed. |
| Shared task | Has no owner role (`sharing.group_id` is "opaque, no owner implied"). Every participant can edit it. Content, schedule and completion apply to everyone; reminders, energy and ordering stay personal. |
| Sharing needs | An active connection **and** the other person's `can_share_tasks_with_you = true`. People who refuse come back in `sharing.not_added[]` with a reason: `sharing_permission_off`, `connection_paused` or `unavailable`. The others are still added. |
| Ending | `remove_task_participants` (remove some people, or `all_others: true` = stop sharing and keep the task private), `leave_shared_task` (only I leave, the others keep it), `delete_task {for_everyone: true}` (gone for all). Removing a connection does **not** unshare tasks: they stay shared, and the person moves to `list_connections.non_connected_participants`. |
| Async | Write results carry `status: applied | pending`. `pending` = "Structured will finish it on its own, do not resubmit". |
| Confirmation | Each people-affecting tool text says: "Confirm with the user … before calling". Only `accept_connection_invite` enforces it on the server, with a confirm token (§5.5). |
| Never sends anything | "Structured never sends it, and these tools never contact anyone": the agent shows the invite link to the user, and the user forwards it. |

### 5.2 `share_task`
Input: `task_id` **or** `recurring_id` + `scope` (`only_this`, `all_future` + `day`, or `all`); `connection_ids*` (1–19 strings). Declared output: `sharing{operation: shared|added_participants, status, task_id, not_added[]}` + `task` (the task object with `sharing{group_id, viewer_color, participants[{display_name, avatar_color}]}`, or `null` while pending or for a series).

| Request | Observed result (all `isError: true`, nothing changed) |
|---|---|
| no `connection_ids` | Schema error: `expected array, received undefined` |
| `connection_ids: []` | Schema error (min 1 item) |
| 20 ids | Schema error `too_big`, `maximum: 19` |
| `{task_id: T, connection_ids:[<fake-id>]}` | `Not one of the user's connections: <fake-id>. Use connection_id values from list_connections; tasks can only be shared with connected people. No changes were made.` |
| `connection_ids:["xyz"]` | Same text: connection ids are opaque strings, not UUID-checked |
| duplicate ids | Same "not one of the user's connections" text (no separate duplicate check reached) |
| no target | `Pass task_id for a one-off task, or recurring_id with scope for a recurring task. No changes were made.` |
| both `task_id` and `recurring_id` | `Pass task_id for a one-off task or recurring_id for a recurring task, not both. No changes were made.` |
| `recurring_id` without scope | `Recurring tasks need a scope: only_this (one occurrence, with day), all_future (that day and every later one, with day) or all (the whole series). Ask the user which they mean. No changes were made.` |
| `scope: only_this` without `day` | `scope only_this needs the day (YYYY-MM-DD) of one of the series' occurrences. No changes were made.` |
| `only_this` with a day outside the series | `2026-12-30 is not an occurrence of 'LEYLA TEST share rec'. Read the user's tasks again. No changes were made.` |
| `scope: all` / `all_future` + valid day, fake connection | "not one of the user's connections" (the target was valid, so the connection was checked next) |
| `task_id` + a stray `scope` | Ignored; the connection check fails as above |
| unknown `task_id` | `Task not found (id: …). Read the user's tasks again to find its current id; recurring tasks cannot be shared with this tool. No changes were made.` |
| **Happy path** (shared / added_participants, `not_added`, `pending`) | **Not exercised: needs a second account.** |

Check order seen: schema → target shape (task vs series, scope, day) → task exists → occurrence day valid → connection ids.

### 5.3 `remove_task_participants` and `leave_shared_task`
`participant_id` is **not** a UUID: the schema demands `^[0-9a-f]{32}$` (32 hex characters), and the values come from `get_task_participants`. `all_others` accepts only `true` (`false` → schema error `expected true`). Declared output for both: `membership{operation: removed_participants|stopped_sharing|left, status, task_id}` + `task` (`null` after leaving).

| Request | Observed result (`isError: true`, nothing changed) |
|---|---|
| `remove…{task_id: T}` (neither option) | `Pass either participant_ids (people to remove) or all_others: true (stop sharing and keep the task private for the user). No changes were made.` |
| both `participant_ids` (32 hex) and `all_others` | Same text |
| `participant_ids:[<uuid>]` | Schema error: `must match pattern /^[0-9a-f]{32}$/` |
| private task T, `all_others: true` or a valid-format participant id | `This task is not shared, so there is nobody to remove. No changes were made.` |
| private series, `scope: all` | `'LEYLA TEST share rec' is not shared. No changes were made.` |
| unknown task | `Task not found (id: …). Read the user's tasks again to find its current id. No changes were made.` |
| `leave_shared_task{task_id: T}` (private) | `This task is not shared, so there is nothing to leave. To remove it, use delete_task. No changes were made.` |
| `leave…{recurring_id}` with or without scope | `'LEYLA TEST share rec' is not shared. No changes were made.` (the not-shared check comes before the scope check) |
| `leave…{}` | `Pass task_id for a one-off task, or recurring_id with scope for a recurring task. No changes were made.` |
| `get_task_participants{task_id: T}` | `'LEYLA TEST share 1' is not shared.` → `{"task_id":"…","title":"LEYLA TEST share 1","is_shared":false,"participants":[]}` |
| **Happy paths** (removed_participants, stopped_sharing, left; recurring detach/split on unshare) | **Not exercised: needs a shared task, so a second account.** |

### 5.4 `create_connection_invite`
Input: `can_share_tasks_with_you` (default false), `you_share_timeline` (default `none`). Declared output: `invite{invite_url, expires_at, you_share_timeline, can_share_tasks_with_you}`. There is **no revoke tool**: the text says pending invites are listed, renewed and revoked only in the Structured app.

| Request | Observed result |
|---|---|
| `you_share_timeline: "secret"` | Schema error (enum `none, limited, basic, full`) |
| `{can_share_tasks_with_you: false, you_share_timeline: "none"}` (most restrictive) | `isError: true`: `Inviting people is not available to this account yet: the user is on the Sharing waitlist. They can still accept an invite someone sends them. No changes were made.` |

So **no invite was created**, and nothing needs revoking. The link format (`https://connect.structured.app/invite/…`, from the accept tool's text), the expiry and the URL shape were therefore not observed. The account's `get_account.plan` is `pro`, so the waitlist is a separate gate from the plan.

### 5.5 `accept_connection_invite`: the two-step confirm
Input: `invite*` (link or token, ≤512), `confirm` (≤64), plus the user's own side (`can_share_tasks_with_you`, `you_share_timeline`). Flow as declared: call 1 without `confirm` → `status: "preview"`, `invite{status: usable|accepted|revoked|expired|not_found, expires_at, inviter_display_name, shares_timeline_with_you, can_receive_your_tasks}`, and a `confirmation` value that is **tied to this offer and the settings sent**. Call 2 with `confirm` and **the same settings** → `status: "accepted"` + `connection{…}`. If the offer changed in between, it does not accept and shows the new offer.

| Request | Observed result |
|---|---|
| `{invite: "not-a-real-invite"}` | **Not an error** (`isError` absent). Text `This invite does not exist. Nothing was accepted.` → `{"status":"preview","invite":{"status":"not_found","expires_at":null,"inviter_display_name":null,"shares_timeline_with_you":null,"can_receive_your_tasks":null},"confirmation":null,"connection":null}` |
| `{invite: "https://example.com/invite/abc"}` | `isError: true`: `That is not a Structured invite link. Ask the user for the link they received (https://connect.structured.app/invite/…). No changes were made.` The link is never opened. |
| `{invite: "not-a-real-invite", confirm: "abc"}` | `isError: true`: `This invite does not exist. No changes were made.` |
| Own invite (accept your own link) | **Not exercised**: no invite could be created (§5.4). |
| Preview of a usable invite, then accept | **Not exercised: needs an invite from a second account.** |

### 5.6 `update_connection_permissions` and `remove_connection`
Declared outputs: `connection{connection_id, display_name, you_share_timeline, shares_timeline_with_you, can_share_tasks_with_you, can_receive_your_tasks}`; and `removed{connection_id, display_name, removed_at}` + `shared_task_count` (tasks that stay shared). `update_connection_permissions` is `idempotentHint: true`.

| Request | Observed result (`isError: true`, nothing changed) |
|---|---|
| `update{connection_id: <fake-id>, you_share_timeline: "none"}` | `Not one of the user's connections: <fake-id>. Use a connection_id from list_connections. No changes were made.` |
| `update{connection_id: "xyz", …}` | Same (ids are opaque strings) |
| `update{connection_id}` with no setting | `Pass can_share_tasks_with_you, you_share_timeline, or both. No changes were made.` (checked **before** the id) |
| `you_share_timeline: "everything"` | Schema error (enum) |
| `remove_connection{connection_id: <fake-id>}` / `"xyz"` | `Not one of the user's connections: … Use a connection_id from list_connections. No changes were made.` |
| `remove_connection{}` | Schema error (required) |
| **Happy paths** | **Not exercised: the account has no connection, and one cannot be created alone.** |

### 5.7 What the sharing tools teach (to copy)
1. **Consent is per side.** Neither person can widen the other's exposure: I set what *I* show and whether *I* accept tasks.
2. **Partial success is data** (`not_added[]` with a reason per person), not an all-or-nothing error.
3. **A confirm token bound to the exact offer and settings** stops an agent from accepting something that changed after the user agreed.
4. **Every error ends with "No changes were made."**, so the agent never has to guess whether to retry.
5. **Recurring scope is required for sharing too**, with the same "Ask the user which they mean" rule as editing.
6. **Unsharing never deletes**: leaving, removing people and dropping a connection all leave the task with the remaining people.

---

## 6. AI-facing behaviour worth copying

1. **Two-step icon choice.** The agent picks one of 17 categories, fetches that category's list (code + alias words + emoji hints), and picks a code. The catalog text tells the agent never to invent names. The server *also* stays safe without the agent's help: an unknown code falls back to a default icon instead of failing (§3.1). That is a weakness for honesty, but nothing breaks.
2. **Scope is never guessed.** Every recurring edit or delete without a scope is rejected with a message that lists the options and ends with "Ask the user which they prefer". The server makes the agent ask the user.
3. **Errors are next-step instructions** ("Call list_connections…", "Read the user's tasks again…", "use recurring_id + day instead", "Omit both to create an inbox task").
4. **Empty results explain the search window**, so the agent can tell "nothing there" apart from "searched the wrong range".
5. **Results carry `target` + `operation`** (`task/detached`, `recurring_series/split`, `recurring_occurrence/updated`, `task/stopped_repeating`, `converted_to_recurring`) and `status` (`completed`, `already_completed`, `deleted`, `truncated`). The agent can say exactly what happened, and repeating a call is safe.
6. **Plan limits come back as data** (`get_account.limits`) and are also checked on the server (5 alerts; recurring and template subtasks need Pro).
7. **Missing context is refused, not guessed**: a bi-weekly rule without a known week start returns an error and is not created (§3.2).
8. **Silent fixes to watch for** (we should *not* copy these): an unknown icon is replaced silently; `start_time` on an all-day task is dropped silently.

---

## 7. Test bookkeeping

- Created through `create_task`: 10 one-off tasks (8 named `LEYLA TEST 1–10`, plus 2 `LEYLA TEST X` from validation probes that were accepted).
- Created through `create_recurring_task`: 4 series.
- Created as side effects of edits: 1 converted series, 2 split series, 2 detached tasks, 1 stop-repeating standalone task, 1 materialised occurrence.
- Deleted: every one of them (11 one-off deletes, 6 series deletes `scope: all`, plus earlier deletes during the `this` / `future` / `all` tests).
- Check after cleanup: `list_tasks` with `title_contains: "LEYLA TEST"` from 2026-01-01 to 2035-12-31 → 0 rows (not truncated); `is_completed: true` → 0; `title_contains: "LT "` → 0; `get_inbox` → no `LEYLA TEST` rows. **Nothing was left behind.**
- **Sharing pass (§5):** created 1 one-off task (`LEYLA TEST share 1`) and 1 daily series (`LEYLA TEST share rec`, 5 occurrences); both deleted (`status: deleted`, series `target: recurring_series`). No invite was created, because the server refused it (waitlist), and no connection was created, changed or removed. Before and after the pass: `list_connections` 0 connections and 0 non-connected participants, with an identical hash; `get_inbox` 2 rows, 0 shared, identical hash; `list_tasks` 2026-12-08…2027-02-28 132 rows, 0 shared, identical hash of every non-test row; `title_contains: "LEYLA TEST"` → 0 rows, not truncated. The OAuth client process was stopped afterwards, so the token is gone.
- None of Ali's existing tasks was changed. Reads only touched his data, and nothing from them is quoted here.

---

## 8. What Leyla lacks, and how to build it

Leyla today: `tasks` with `due_at`, `duration_min`, `icon`, `priority`, note, `parent_task_id` subtasks, assignees; a separate `reminders` table with daily, weekly and monthly repeat rows; chat cards; Replan. Mapped to the backlog:

| Gap (observed in Structured) | Backlog | How to build it in Leyla |
|---|---|---|
| Colour per task (palette name or hex; the palette is per company) | L-030 (colour open) | `tasks.color text`; validate against the company palette or `#RGB`/`#RRGGBB`; reject anything else with a message listing the allowed values. |
| Inbox as a real state; move back to inbox clears day and time but keeps duration | L-034 | `due_at null` = inbox; `PATCH {inbox:true}` clears the date; inbox list ordered by `order_index`. |
| All-day vs timed vs instant; default duration 15 | L-030, L-034 | `is_all_day bool`; `duration_min` 0 = all-day, 1 = instant, default 15; reject a day without a time unless all-day. |
| Several alerts per task (≤5): at start, at end, N minutes before (−180…−1), at a clock hour for all-day tasks, explicit "none" | L-013, L-014 | Replace the single reminder with `task_alerts(type, offset_min, at_hour)`; the worker computes the fire time from the task; per-user alerts on shared tasks. |
| Floating vs fixed time zone per task | (new, see L-091) | `tasks.timezone null` = follow the assignee's zone; store a local date and time + zone, not only `timestamptz`. |
| Energy level −1…3 | (new, see L-092) | `tasks.energy smallint`; personal per assignee on multi-assignee tasks. |
| Recurrence on the task: daily, weekly with weekdays, monthly with clamping to the month's end, interval, end date | L-040 | `recurring_series` (template + rule) and virtual occurrences expanded on read; materialise an occurrence only when it is ticked, completed or edited. Monthly on the 31st clamps to the last day. Bi-weekly needs the company's week-start setting. |
| Four edit scopes: only this (detach), this and future (split), all, stop repeating | L-041 | Same four actions in the API and on the chat confirmation card; the AI must ask when the user's words don't say which. |
| Three delete scopes: this, future (truncate), all; detached tasks survive "all" | L-041 | `delete?scope=this|future|all`; keep completions on truncate. |
| Converting a one-off into a series from chat ("make it daily") | L-040 | `PATCH` with rule fields → create a series from the task and delete the task; return the new id. |
| Subtask operations: add after X, append, rename, tick or untick, remove, reorder; batch validated as a whole and atomic; ≤100 ops | L-024 (extend) | `POST /tasks/:id/subtasks/ops` running in one transaction; reject the batch when any anchor or id is invalid. The AI uses ops ("add milk after eggs", "tick the second one") instead of rewriting the list. |
| Ticking a subtask on one recurring occurrence without a scope question | L-040 / L-044 | Per-occurrence subtask state on the materialised occurrence. |
| Idempotent results with `target`, `operation` and `status` | L-022 (extend) | Every AI action returns e.g. `{target:'occurrence', operation:'detached', status:'completed'|'already_completed'}`; chat cards show it; repeated taps are safe. |
| Read tools split by view: today, one day, inbox, range search with `truncated`, title lookup before editing | L-053 (Leyla MCP), L-060 | Internal AI tools `get_today`, `get_day`, `get_inbox`, `search_tasks(title_contains, range, limit≤200)`; the AI looks a task up by title before it edits. |
| Empty-result text that names the searched window | L-022 / L-060 | "Heç nə tapılmadı: 8–15 dekabr, «hesabat»" so the AI does not conclude a task is missing. |
| Errors that tell the AI the next step | L-022, L-053 | One sentence per business rule, in English for the model, mapped to Azerbaijani text for the user. |
| Curated icon catalog by category with search aliases, picked in two steps | L-030 (icon done; extend) | Group Leyla's icon list into categories with az/tr/en/ru aliases; the AI chooses a category, then an icon; **reject** unknown codes instead of silently falling back (unlike Structured). |
| Plan or role limits returned as data | (new, see L-093) | `GET /me/limits` (alerts per task, recurring allowed, AI quota); the AI checks it before offering a feature. |
| View another person's day (and tell "not shared" apart from "empty") | L-051 | The manager's view of an employee's day; return `{visible:false}` versus `{tasks:[]}`. |
| Two-step confirmation for people-affecting actions | L-022 | Already present as chat confirmation cards; extend to unassign, branch moves and delete-for-everyone. |
| Shared vs personal fields on multi-assignee tasks | L-050 / L-051 | Content, schedule and status shared; alerts, energy and order personal (per `task_assignees` row). |

### 8.1 Sharing: what Structured has, what Leyla has, what is missing

Leyla is company-scoped, and Structured is person-to-person, so the models differ on purpose. Leyla today: `members(company_id, user_id, branch_id, role: owner|manager|employee)`; an owner or manager adds a person by phone number (`POST /companies/:id/members`, only the owner can add managers or owners); `task_assignees(state: active|handed_off|removed, handed_off_to, assigned_by)` with the `handoff_task()` function and `POST /tasks/:id/handoff`; `task_events` history; visibility from the role (an employee sees what they created or are assigned to, a manager sees the branch, an owner sees all).

| Structured concept | Leyla equivalent today | Gap and how to build it |
|---|---|---|
| Connection (two people, each sets their own side) | Company membership; the role decides everything | Do **not** copy peer connections. Keep the company and role model, and add a per-member **visibility setting** only where a person may hide something (e.g. a personal "private" task flag, L-051). |
| Invite link with an offer, expiry and revoke; accept with a preview and a confirm token | Owner or manager adds by phone; the person is a member at once, with no consent step | **Invite flow (new L-097)**: `company_invites(token, role, branch_id, expires_at, revoked_at, created_by)`; a WhatsApp or SMS link; the first open shows "X şirkəti sizi menecer kimi dəvət edir" and needs a tap to accept; the owner sees pending invites and revokes them. The AI may draft the invite but never sends it on its own (as Structured does). |
| `share_task` with several people; everyone edits | Several active assignees; the creator, manager and owner edit; an employee edits their own | Already close. Missing: **partial-success results** for multi-assign (`not_added[{user, reason: not_in_branch | inactive | no_permission}]`), so "Əli və Vüsalə tapşır" can report who could not be added instead of failing all (extend L-022). |
| Shared vs personal fields | Reminders are per user (`reminders.user_id`); everything else is shared | Add personal **order**, and later energy, per assignee row (L-092); keep content, schedule and status shared. |
| `remove_task_participants` / stop sharing | `assignee_state = removed` exists in the enum; no endpoint or chat command uses it | **Unassign (new L-098)**: `DELETE /tasks/:id/assignees/:user` → `state = removed, ended_at`; the chat command "Vüsaləni bu tapşırıqdan çıxar" runs after a confirmation card; the removed person's push and reminders stop; history keeps the row. |
| `leave_shared_task` (I leave, the others keep it) | `handoff` (I pass it to someone) | Add **"tapşırıqdan çıx"** for an assignee who is not the last one; when they are the last one, offer a handoff instead, because a company task must not be left without an owner (part of L-098). |
| `delete_task {for_everyone}` | Delete exists; it affects everyone | Make it explicit on the card: "hamı üçün silinəcək (3 nəfər)". |
| `pending` status (the server finishes it later) | Synchronous only | Not needed now; keep in mind for bulk branch reassignments. |
| Recurring scope for share and unshare | Recurrence not built yet (L-040/L-041) | When L-041 lands, assignee changes on a series take the same `only_this | all_future | all` scope and the AI asks. |
| `get_task_participants` with opaque participant ids | Assignees come with the task (`full_name`, state, history) | Fine. Return an explicit `is_shared`, `participants[]` and `you_are_assignee` to the AI tools (L-053). |
| "Never contacts anyone" for invites | The chat confirms before creating; push is sent to the assignees | Keep: every action that notifies other people goes through a confirmation card (already true for creation; extend to unassign, invite and branch moves). |

### Proposed new backlog lines (not added to `BACKLOG.md`)

| ID | Item | Phase | MoSCoW | Size | Acceptance |
|---|---|---|---|---|---|
| L-090 | Atomic subtask operations API + AI tool | F2 | M | M | "LT B-dən sonra süd əlavə et", "ikincisini işarələ" change only those subtasks; an invalid id rejects the whole batch with no change |
| L-091 | Per-task time zone (floating vs fixed) | F3 | S | M | A floating 09:00 task shows 09:00 in any zone; a fixed Asia/Baku task shows the converted time |
| L-092 | Energy level per task (−1…3), personal per assignee | F3 | C | S | Set by chat or form; shown as a chip; each assignee keeps their own value |
| L-093 | Limits endpoint for the AI (`/me/limits`) | F5 | C | S | The AI states a limit (e.g. max 5 alerts) before trying, and the API enforces it |
| L-094 | Multiple alerts per task (start, end, offset, hour-of-day, none), ≤5 | F1 | M | M | A task with "15 dəq əvvəl və başlayanda" fires two reminders; a 6th is rejected with a clear message |
| L-095 | Idempotent AI action results (`target`/`operation`/`status`) | F2 | S | S | Completing or deleting twice returns `already_*` without an error; the card shows the outcome |
| L-096 | Company week-start setting (needed for bi-weekly rules) | F4 | S | S | A bi-weekly rule asks for or uses the week start; without it the rule is refused, not guessed |
| L-097 | Company invite link with consent (role, branch, expiry, revoke) | F5 | S | M | The owner creates an invite; the invited person sees the role and branch and must tap accept; an expired or revoked link says so; the owner lists and revokes pending invites |
| L-098 | Unassign and leave a task (keeps history; the last assignee must hand off) | F2 | M | S | "Vüsaləni çıxar" removes her after a card, stops her reminders, and history shows it; the last assignee cannot leave without a handoff |
| L-099 | Partial-success results for multi-assign | F2 | S | S | "Əli və Vüsalə tapşır" with Vüsalə in another branch creates the task for Əli and says why Vüsalə was not added |

Note: the duplicate L-030/L-031 in `BACKLOG.md` is fixed: the F2 items are now L-081 (visual task card) and L-082 (faster AI answers); L-090…L-099 are in the backlog.
