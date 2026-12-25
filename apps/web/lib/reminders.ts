// When the reminders of a draft will come. Same rules as repeatTimes in apps/api/src/parse.js
// (apps/api/test/unit/reminders.test.mjs compares the two).
export type Repeat = { every: "minute" | "hour" | "day" | "week" | "month"; step?: number; count: number; weekdays?: number[]; month_day?: number;
  /** only for minute and hour: the same run of pings comes back on so many days (on `weekdays`, if given) */ days?: number };

const DAY = 864e5;
const BAKU = 4 * 3600e3;

/** A repeat inside the day ("every 2 hours"): the gap in ms, else 0. */
export const gapOf = (r?: Repeat | null) => (r?.every === "hour" ? 36e5 : r?.every === "minute" ? 6e4 : 0) * (r?.step || 1);

export function reminderTimes(first: string | Date, repeat?: Repeat | null): Date[] {
  const f = new Date(first);
  const out = [f];
  const n = Math.min(Math.max(Math.trunc(Number(repeat?.count)) || 1, 1), 60);
  if (!repeat || n < 2 || Number.isNaN(f.getTime())) return out;
  const local = new Date(f.getTime() + BAKU);
  const gap = gapOf(repeat);
  if (gap) {
    out.pop();
    for (let k = 0, left = repeat.days || 1; left > 0 && k < 500; k++) {
      const start = f.getTime() + k * DAY;
      if (k && repeat.weekdays?.length && !repeat.weekdays.includes(new Date(start + BAKU).getUTCDay())) continue;
      for (let i = 0; i < n; i++) out.push(new Date(start + i * gap));
      left--;
    }
  } else if (repeat.every === "month") {
    const day = repeat.month_day || local.getUTCDate();
    for (let i = 1; out.length < n; i++) {
      const y = local.getUTCFullYear();
      const m = local.getUTCMonth() + i;
      const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
      out.push(new Date(Date.UTC(y, m, Math.min(day, last), local.getUTCHours(), local.getUTCMinutes()) - BAKU));
    }
  } else if (repeat.every === "week") {
    const days = repeat.weekdays?.length ? repeat.weekdays : [local.getUTCDay()];
    for (let k = 1; out.length < n && k < 500; k++) {
      const at = new Date(f.getTime() + k * DAY);
      if (days.includes(new Date(at.getTime() + BAKU).getUTCDay())) out.push(at);
    }
  } else {
    for (let i = 1; i < n; i++) out.push(new Date(f.getTime() + i * DAY));
  }
  return out;
}

/** A ping at a time. user_ids: only these people; without it everybody concerned. */
export type Reminder = { remind_at: string; repeat?: Repeat | null; user_ids?: string[]; nag?: boolean; sound?: "nudge" | "chime" | "urgent" | "silent" };

/** Cards from before tasks and reminders were separated hold one remind_at + repeat instead of a list. */
export const remindersOf = (p: any): Reminder[] =>
  Array.isArray(p?.reminders) ? p.reminders : p?.remind_at ? [{ remind_at: p.remind_at, repeat: p.repeat || null }] : [];

/** The task moved: its reminders move along; a repeating one keeps its hour and moves by whole days. Same rule as moveReminders on the server. */
export function shiftReminders(list: Reminder[], from: string, to: string): Reminder[] {
  const delta = +new Date(to) - +new Date(from);
  if (!delta) return list;
  return list.map((r) => ({ ...r, remind_at: new Date(+new Date(r.remind_at) + ((r.repeat?.count || 1) > 1 && !gapOf(r.repeat) ? Math.trunc(delta / DAY) * DAY : delta)).toISOString() }));
}

export type ReminderRow = {
  id: string;
  task_id: string | null;
  task_title: string | null;
  user_id: string;
  user_name: string;
  created_by: string;
  by_name: string;
  note: string | null;
  remind_at: string;
  series: string | null;
  sound?: "nudge" | "chime" | "urgent" | "silent" | null;
  nag?: number;
};
export type ReminderGroup = ReminderRow & { count: number; last: string; times: string[]; people: string[] };

/** One line per reminder as it was set: its repeats and its people are separate rows in the database. */
export function groupReminders(rows: ReminderRow[]): ReminderGroup[] {
  const by = new Map<string, ReminderRow[]>();
  for (const r of rows) by.set(r.series || r.id, [...(by.get(r.series || r.id) || []), r]);
  return [...by.values()].map((list) => {
    const sorted = [...list].sort((a, b) => a.remind_at.localeCompare(b.remind_at));
    const times = [...new Set(sorted.map((r) => r.remind_at))];
    return { ...sorted[0], count: times.length, last: times[times.length - 1], times, people: [...new Set(sorted.map((r) => r.user_name))] };
  });
}
