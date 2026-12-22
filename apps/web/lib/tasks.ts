import { type ApiTask } from "@/lib/api";
import { ui, uiLang } from "@/lib/ui";

const TZ = 4 * 3600e3, DAY = 864e5;   // Baku, no summer time
const pad = (n: number) => String(n).padStart(2, "0");

/** The rule of a repeating task. Same shape as cleanRule in apps/api/src/series.js. */
export type Rule = { every: "day" | "week" | "month" | "year"; interval?: number; weekdays?: number[]; month_day?: number; until?: string; count?: number };
export type Scope = "one" | "future" | "all";

export const COLORS = ["lilac", "sky", "mint", "butter", "peach", "rose"] as const;
export type Color = (typeof COLORS)[number];
export const COLOR_NAME: Record<Color, string> = { lilac: "Bənövşəyi", sky: "Mavi", mint: "Yaşıl", butter: "Sarı", peach: "Narıncı", rose: "Qırmızı" };
/** written out in full, or Tailwind does not see the classes */
export const FILL: Record<Color, string> = {
  lilac: "bg-lilac text-lilac-ink", sky: "bg-sky text-sky-ink", mint: "bg-mint text-mint-ink", butter: "bg-butter text-butter-ink", peach: "bg-peach text-peach-ink", rose: "bg-rose text-rose-ink",
};
export const DOT: Record<Color, string> = { lilac: "bg-lilac-deep", sky: "bg-sky-deep", mint: "bg-mint-deep", butter: "bg-butter-deep", peach: "bg-peach-deep", rose: "bg-rose-deep" };
/** a task without a colour of its own shows how pressing it is */
export const colorOf = (t: Pick<ApiTask, "color" | "priority">): Color =>
  COLORS.includes(t.color as Color) ? (t.color as Color) : t.priority === "urgent" ? "rose" : t.priority === "high" ? "peach" : "lilac";

const local = (d: Date | string | number) => new Date(+new Date(d) + TZ);
export const dayKey = (d: Date | string | number = Date.now()) => local(d).toISOString().slice(0, 10);
/** noon of that day, for names of days and months (read with timeZone UTC) */
export const dayDate = (key: string) => new Date(key + "T12:00:00Z");
export const addDays = (key: string, n: number) => new Date(+dayDate(key) + n * DAY).toISOString().slice(0, 10);
export const addMonths = (key: string, n: number) => {
  const [y, m, d] = key.split("-").map(Number), last = new Date(Date.UTC(y, m + n, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last), 12)).toISOString().slice(0, 10);
};
export const mondayOf = (key: string) => addDays(key, -((dayDate(key).getUTCDay() + 6) % 7));
export const hm = (d: Date | string | number) => { const l = local(d); return `${pad(l.getUTCHours())}:${pad(l.getUTCMinutes())}`; };
export const isoAt = (key: string, time: string) => new Date(`${key}T${time}:00+04:00`).toISOString();
/** an all-day task is due at the last minute of its day, so it is late only when the day is over */
export const allDayIso = (key: string) => isoAt(key, "23:59");

export function durText(min?: number | null) {
  const m = min || 30, h = Math.floor(m / 60);
  return m < 60 ? ui(`${m} dəq`) : m % 60 ? ui(`${h} saat, ${m % 60} dəq`) : ui(`${h} saat`);
}
/** "23 Ara, 14:00", or "23 Ara" for an all-day task */
export function dueText(t: Pick<ApiTask, "due_at" | "all_day">) {
  if (!t.due_at) return ui("Tarixsiz");
  const day = new Intl.DateTimeFormat(uiLang(), { day: "numeric", month: "short", timeZone: "UTC" }).format(dayDate(dayKey(t.due_at)));
  return t.all_day ? `${day}, ${ui("bütün gün")}` : `${day}, ${hm(t.due_at)}`;
}
export const isOpen = (t: Pick<ApiTask, "status">) => t.status !== "done" && t.status !== "cancelled";
export const isLate = (t: Pick<ApiTask, "status" | "due_at">) => isOpen(t) && Boolean(t.due_at) && +new Date(t.due_at as string) < Date.now();

export const weekdayShort = (d: number) => new Intl.DateTimeFormat(uiLang(), { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2023, 0, 1 + d)));
export function ruleText(r?: Rule | null) {
  if (!r) return "";
  const n = r.interval || 1, days = r.weekdays || [];
  const head =
    r.every === "week" && n === 1 && days.join() === "1,2,3,4,5" ? ui("Hər iş günü")
    : r.every === "day" ? (n > 1 ? ui(`Hər ${n} gündən bir`) : ui("Hər gün"))
    : r.every === "week" ? (n > 1 ? ui(`Hər ${n} həftədən bir`) : ui("Hər həftə"))
    : r.every === "month" ? (n > 1 ? ui(`Hər ${n} aydan bir`) : ui("Hər ay"))
    : n > 1 ? ui(`Hər ${n} ildən bir`) : ui("Hər il");
  const names = days.length && head !== ui("Hər iş günü") ? ` (${days.map(weekdayShort).join(", ")})` : "";
  const end = r.until ? `, ${ui("son gün")}: ${new Intl.DateTimeFormat(uiLang(), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(dayDate(r.until))}` : r.count ? `, ${ui(`${r.count} dəfə`)}` : "";
  return head + names + end;
}

/**
 * Lists that are not about days show an open repeating task once: the occurrence that counts now.
 * Finished occurrences stay, each is work that was done. Same choice as foldSeries on the server.
 */
export function foldSeries(tasks: ApiTask[], now = Date.now()): ApiTask[] {
  const by = new Map<string, ApiTask[]>();
  for (const t of tasks) if (t.series_id && t.due_at && isOpen(t)) by.set(t.series_id, [...(by.get(t.series_id) || []), t]);
  const today = dayKey(now), pick = new Set<string>();
  for (const list of by.values()) {
    list.sort((a, b) => +new Date(a.due_at!) - +new Date(b.due_at!));
    const past = list.filter((t) => +new Date(t.due_at!) < now).at(-1), next = list.find((t) => +new Date(t.due_at!) >= now);
    pick.add((past && (!next || dayKey(past.due_at!) === today || dayKey(next.due_at!) !== today) ? past : next)!.id);
  }
  return tasks.filter((t) => !(t.series_id && t.due_at && isOpen(t)) || pick.has(t.id));
}

/** how much a task takes: its level for every half hour; a break (-1) gives some back */
export const energyPoints = (t: Pick<ApiTask, "energy" | "duration_min" | "all_day">) => (t.energy ? Math.round(t.energy * (t.all_day ? 1 : (t.duration_min || 30) / 30) * 10) / 10 : 0);
export const ENERGY: { value: number; label: string }[] = [
  { value: -1, label: "Güc verir" }, { value: 0, label: "Neytral" }, { value: 1, label: "Yüngül" }, { value: 2, label: "Yorucu" }, { value: 3, label: "Çox yorucu" },
];
