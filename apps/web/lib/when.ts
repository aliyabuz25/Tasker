import { tChat } from "@/lib/chat";
import { type Reminder, type Repeat } from "@/lib/reminders";
import { dateText, ui, uiLang } from "@/lib/ui";

const TZ = "Asia/Baku";
export const clock = (d: Date) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: TZ }).format(d);
const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);

export function dayText(d: Date, lang: string) {
  const C = tChat(lang);
  const date = dateText({ day: "numeric", month: "long", timeZone: TZ }, d, lang);
  const near = dayKey(d) === dayKey(new Date()) ? C.today : dayKey(d) === dayKey(new Date(Date.now() + 864e5)) ? C.tomorrow : "";
  return `${near || dateText({ weekday: "long", timeZone: TZ }, d, lang)}, ${date}`;
}

/** "Yarın, 23 Aralık, 09:00" */
export const whenText = (iso: string, lang: string = uiLang()) => `${dayText(new Date(iso), lang)}, ${clock(new Date(iso))}`;

/** "30 dk önce", or nothing when the reminder does not sit neatly before the task */
export function leadText(iso: string, dueIso?: string | null) {
  if (!dueIso) return "";
  const min = Math.round((+new Date(dueIso) - +new Date(iso)) / 60e3);
  if (min === 0) return ui("Vaxtında");
  if (min < 0) return "";
  if (min < 60) return ui(`${min} dəq əvvəl`);
  if (min % 1440 === 0) return ui(`${min / 1440} gün əvvəl`);
  return min % 60 === 0 && min < 1440 ? ui(`${min / 60} saat əvvəl`) : "";
}

/** "23 Ara" */
export const shortDay = (d: Date, lang: string = uiLang()) => dateText({ day: "numeric", month: "short", timeZone: TZ }, d, lang);
export const sameDay = (a: Date, b: Date) => dayKey(a) === dayKey(b);

/** "Hər saat", "Hər 2 saatdan bir", "Hər gün" */
export function everyText(every: Repeat["every"], step = 1) {
  if (every === "hour") return step > 1 ? ui(`Hər ${step} saatdan bir`) : ui("Hər saat");
  if (every === "minute") return ui(`Hər ${step} dəqiqədən bir`);
  return every === "day" ? ui("Hər gün") : every === "week" ? ui("Hər həftə") : ui("Hər ay");
}

/** The same run of pings on several days: "18:00–19:00 every 10 minutes, every day". The first day may have begun already. */
export function runOf(times: Date[]) {
  const by = new Map<string, Date[]>();
  for (const t of times) by.set(dayKey(t), [...(by.get(dayKey(t)) || []), t]);
  const days = [...by.values()], full = days.reduce((a, b) => (b.length > a.length ? b : a), days[0] || []), hours = full.map(clock).join();
  if (days.length < 2 || full.length < 2 || !days.every((d, i) => d.map(clock).join() === hours || (i === 0 && hours.endsWith(d.map(clock).join())))) return null;
  return { days, full, daily: days.every((d, i) => !i || Math.round((+d[d.length - 1] - +days[i - 1][days[i - 1].length - 1]) / 864e5) === 1) };
}
const dayNames = (days: number[], lang?: string) => days.map((d) => dateText({ weekday: "short", timeZone: "UTC" }, new Date(Date.UTC(2023, 0, 1 + d)), lang)).join(", ");
/** "56 dəfə", or "Gündə 7 dəfə · 8 gün · Cəmi 56 xatırlatma" */
export function countText(times: Date[]) {
  const run = runOf(times);
  return run ? [ui(`Gündə ${run.full.length} dəfə`), ui(`${run.days.length} gün`), ui(`Cəmi ${times.length} xatırlatma`)].join(" · ") : ui(`${times.length} dəfə`);
}

/** The even gap between times, in words; nothing when they are not evenly spread. */
export function gapText(times: Date[]): string {
  const run = runOf(times);
  if (run) {
    const gap = run.full.length > 1 ? gapText(run.full) : "", days = [...new Set(run.days.map((d) => new Date(+d[0] + 4 * 36e5).getUTCDay()))].sort();
    return gap && `${gap} · ${run.daily ? ui("Hər gün") : dayNames(days)}`;
  }
  const min = times.length > 1 ? Math.round((+times[1] - +times[0]) / 60e3) : 0;
  if (min <= 0 || times.some((t, i) => i > 0 && Math.round((+t - +times[i - 1]) / 60e3) !== min)) return "";
  if (min < 60) return everyText("minute", min);
  if (min < 1440) return min % 60 ? everyText("minute", min) : everyText("hour", min / 60);
  return min === 1440 ? everyText("day") : min === 10080 ? everyText("week") : "";
}

/** From the first to the last: "Yarın, 23 Aralık, 10:00–18:00", or "10:00, 23 Ara – 30 Ara" when the hour stays the same. */
export function rangeText(times: Date[], lang: string = uiLang()) {
  const a = times[0], b = times[times.length - 1];
  if (times.length < 2) return whenText(a.toISOString(), lang);
  if (sameDay(a, b)) return `${dayText(a, lang)}, ${clock(a)}–${clock(b)}`;
  const run = runOf(times);
  if (run) return `${shortDay(a, lang)} – ${shortDay(b, lang)}, ${clock(run.full[0])}–${clock(b)}`;
  return clock(a) === clock(b) ? `${clock(a)}, ${shortDay(a, lang)} – ${shortDay(b, lang)}` : `${shortDay(a, lang)} ${clock(a)} – ${shortDay(b, lang)} ${clock(b)}`;
}

/** "Hər həftə (Pzt, Cum)" */
export function repeatText(r: Reminder["repeat"], lang: string = uiLang()) {
  if (!r) return "";
  const days = dayNames(r.weekdays || [], lang);
  return `${everyText(r.every, r.step)}${days ? ` (${days})` : (r.days || 1) > 1 ? ` · ${ui("Hər gün")}` : ""}`;
}
