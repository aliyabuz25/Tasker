import { tChat } from "@/lib/chat";
import { type Reminder, type Repeat } from "@/lib/reminders";
import { ui, uiLang } from "@/lib/ui";

const TZ = "Asia/Baku";
export const clock = (d: Date) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: TZ }).format(d);
const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);

export function dayText(d: Date, lang: string) {
  const C = tChat(lang);
  const date = new Intl.DateTimeFormat(lang, { day: "numeric", month: "long", timeZone: TZ }).format(d);
  const near = dayKey(d) === dayKey(new Date()) ? C.today : dayKey(d) === dayKey(new Date(Date.now() + 864e5)) ? C.tomorrow : "";
  return `${near || new Intl.DateTimeFormat(lang, { weekday: "long", timeZone: TZ }).format(d)}, ${date}`;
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
export const shortDay = (d: Date, lang: string = uiLang()) => new Intl.DateTimeFormat(lang, { day: "numeric", month: "short", timeZone: TZ }).format(d);
export const sameDay = (a: Date, b: Date) => dayKey(a) === dayKey(b);

/** "Hər saat", "Hər 2 saatdan bir", "Hər gün" */
export function everyText(every: Repeat["every"], step = 1) {
  if (every === "hour") return step > 1 ? ui(`Hər ${step} saatdan bir`) : ui("Hər saat");
  if (every === "minute") return ui(`Hər ${step} dəqiqədən bir`);
  return every === "day" ? ui("Hər gün") : every === "week" ? ui("Hər həftə") : ui("Hər ay");
}

/** The even gap between times, in words; nothing when they are not evenly spread. */
export function gapText(times: Date[]) {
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
  return clock(a) === clock(b) ? `${clock(a)}, ${shortDay(a, lang)} – ${shortDay(b, lang)}` : `${shortDay(a, lang)} ${clock(a)} – ${shortDay(b, lang)} ${clock(b)}`;
}

/** "Hər həftə (Pzt, Cum)" */
export function repeatText(r: Reminder["repeat"], lang: string = uiLang()) {
  if (!r) return "";
  const days = (r.weekdays || []).map((d) => new Intl.DateTimeFormat(lang, { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2023, 0, 1 + d)))).join(", ");
  return `${everyText(r.every, r.step)}${days ? ` (${days})` : ""}`;
}
