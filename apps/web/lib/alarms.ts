import { ui } from "@/lib/ui";
import type { ApiMember, ApiTask } from "@/lib/api";

export type AlarmSound = "nudge" | "chime" | "urgent" | "silent";

export type AlarmPref = {
  sound: AlarmSound;
  nagging: boolean;
  offsets: number[];
};

export const DEFAULT_ALARM_PREF: AlarmPref = {
  sound: "nudge",
  nagging: false,
  offsets: [-5, 0],
};

const PREFS_KEY = "tasker_alarm_prefs";

export function readAllAlarmPrefs(): Record<string, AlarmPref> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function getTaskAlarmPref(taskId: string): AlarmPref {
  const all = readAllAlarmPrefs();
  const item = all[taskId];
  if (!item) return { ...DEFAULT_ALARM_PREF };
  return {
    sound: ["nudge", "chime", "urgent", "silent"].includes(item.sound) ? item.sound : "nudge",
    nagging: Boolean(item.nagging),
    offsets: Array.isArray(item.offsets) ? item.offsets.filter((n) => Number.isFinite(n)) : [-5, 0],
  };
}

export function saveTaskAlarmPref(taskId: string, pref: AlarmPref): void {
  if (typeof window === "undefined" || !taskId) return;
  try {
    const all = readAllAlarmPrefs();
    all[taskId] = pref;
    localStorage.setItem(PREFS_KEY, JSON.stringify(all));
  } catch {}
}

export function playAlarmSound(sound: AlarmSound = "nudge"): void {
  if (sound === "silent" || typeof window === "undefined") return;
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    const now = ctx.currentTime;

    const tone = (freq: number, startOffset: number, dur: number, peak: number, type: OscillatorType = "sine") => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(peak, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + dur + 0.02);
    };

    if (sound === "nudge") {
      tone(587.33, 0, 0.36, 0.16, "sine");
      tone(880, 0.14, 0.44, 0.18, "sine");
    } else if (sound === "chime") {
      tone(523.25, 0, 0.42, 0.14, "triangle");
      tone(659.25, 0.11, 0.42, 0.14, "triangle");
      tone(783.99, 0.22, 0.56, 0.16, "sine");
    } else if (sound === "urgent") {
      tone(880, 0, 0.18, 0.18, "triangle");
      tone(1108.73, 0.03, 0.18, 0.12, "sine");
      tone(880, 0.26, 0.22, 0.2, "triangle");
      tone(1108.73, 0.29, 0.24, 0.14, "sine");
    }

    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 1200);
  } catch {}
}

const pad2 = (n: number) => String(n).padStart(2, "0");

export function toBakuInput(iso?: string | null): string {
  if (!iso) return "";
  const ms = new Date(iso).getTime();
  if (Number.isNaN(ms)) return "";
  const b = new Date(ms + 4 * 3600e3);
  return `${b.getUTCFullYear()}-${pad2(b.getUTCMonth() + 1)}-${pad2(b.getUTCDate())}T${pad2(b.getUTCHours())}:${pad2(b.getUTCMinutes())}`;
}

export function fromBakuInput(val: string): string | null {
  if (!val) return null;
  const d = new Date(val.length === 16 ? `${val}:00+04:00` : val);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function formatTimeRangeBaku(dueInput: string, durationMin: number): string {
  const iso = fromBakuInput(dueInput);
  if (!iso) return "";
  const start = new Date(new Date(iso).getTime() + 4 * 3600e3);
  const end = new Date(start.getTime() + durationMin * 60e3);
  return `${pad2(start.getUTCHours())}:${pad2(start.getUTCMinutes())}–${pad2(end.getUTCHours())}:${pad2(end.getUTCMinutes())}`;
}

function normPhonetic(s: string): string {
  return s
    .toLocaleLowerCase("tr-TR")
    .replace(/ə/g, "e")
    .replace(/ş/g, "s")
    .replace(/ç/g, "c")
    .replace(/ğ/g, "g")
    .replace(/ö/g, "o")
    .replace(/ü/g, "u")
    .replace(/ı/g, "i")
    .replace(/[^a-z0-9]/g, "");
}

export type ParsedChip = { kind: "date" | "duration" | "priority" | "assignee" | "repeat"; label: string };

export type QuickParsed = {
  cleanTitle: string;
  dueInput: string | null;
  durationMin: number | null;
  priority: "low" | "normal" | "high" | "urgent" | null;
  assigneeIds: string[];
  repeat: { every: "day" | "week" } | null;
  chips: ParsedChip[];
};

export function parseQuickTaskInput(raw: string, members: ApiMember[]): QuickParsed {
  let working = raw;
  const chips: ParsedChip[] = [];
  let priority: QuickParsed["priority"] = null;
  let durationMin: number | null = null;
  let dueInput: string | null = null;
  let repeat: QuickParsed["repeat"] = null;
  const assigneeIds: string[] = [];

  // Priority tags (!təcili, !acil, !p1, !urgent, !vacib, !önemli, !p2, !high, !p3)
  working = working.replace(/(^|\s)!(təcili|tecili|acil|urgent|p1)\b/gi, (m, lead) => {
    priority = "urgent";
    chips.push({ kind: "priority", label: ui("Təcili") });
    return lead;
  });
  if (!priority) {
    working = working.replace(/(^|\s)!(vacib|önemli|onemli|high|p2)\b/gi, (m, lead) => {
      priority = "high";
      chips.push({ kind: "priority", label: ui("Vacib") });
      return lead;
    });
  }
  if (!priority) {
    working = working.replace(/(^|\s)!(normal|p3)\b/gi, (m, lead) => {
      priority = "normal";
      chips.push({ kind: "priority", label: ui("Normal") });
      return lead;
    });
  }

  // @Mentions matched phonetically against team members
  working = working.replace(/(^|\s)@([^\s,.;:!?]+)/g, (match, lead, nameTok) => {
    const target = normPhonetic(nameTok);
    if (!target) return match;
    const found = members.find((m) => {
      const full = normPhonetic(m.full_name);
      const first = normPhonetic(m.full_name.split(/\s+/)[0] || "");
      return first === target || full.startsWith(target) || (target.length >= 3 && first.startsWith(target));
    });
    if (found) {
      if (!assigneeIds.includes(found.id)) {
        assigneeIds.push(found.id);
        chips.push({ kind: "assignee", label: found.full_name.split(/\s+/)[0] });
      }
      return lead;
    }
    return match;
  });

  // Recurrence (hər gün, her gün, every day, daily, hər həftə, her hafta, weekly)
  if (/(hər\s*gün|her\s*gün|every\s*day|\bdaily\b)/i.test(working)) {
    repeat = { every: "day" };
    chips.push({ kind: "repeat", label: ui("Hər gün") });
    working = working.replace(/(hər\s*gün|her\s*gün|every\s*day|\bdaily\b)/gi, " ");
  } else if (/(hər\s*həftə|her\s*hafta|every\s*week|\bweekly\b)/i.test(working)) {
    repeat = { every: "week" };
    chips.push({ kind: "repeat", label: ui("Hər həftə") });
    working = working.replace(/(hər\s*həftə|her\s*hafta|every\s*week|\bweekly\b)/gi, " ");
  }

  // Duration (e.g. "45 dəq", "30 dk", "1.5 saat", "2h", "90m")
  const durMatch = working.match(/(?:^|\s)(\d+(?:[.,]\d+)?)\s*(dəqiqə|dəq|deq|dakika|dk|min|m|saat|hr|h)(?=\s|$)/i);
  if (durMatch) {
    const val = parseFloat(durMatch[1].replace(",", "."));
    const unit = durMatch[2].toLocaleLowerCase("tr-TR");
    const mins = /^(saat|hr|h)/.test(unit) ? Math.round(val * 60) : Math.round(val);
    if (mins >= 5 && mins <= 720) {
      durationMin = mins;
      chips.push({
        kind: "duration",
        label: mins < 60 ? ui(`${mins} dəq`) : mins % 60 ? ui(`${Math.floor(mins / 60)}s ${mins % 60}d`) : ui(`${mins / 60} saat`),
      });
      working = working.replace(durMatch[0], " ");
    }
  }

  // Relative day + optional time (bu gün, bugün, today, sabah, yarın, tomorrow)
  let dayOffset: number | null = null;
  let dayLabel = "";
  const dayMatch = working.match(/(?:^|\s)(bu\s*gün|bugün|today|sabah|yarın|yarin|tomorrow)(?=\s|$)/i);
  if (dayMatch) {
    const tok = dayMatch[1].toLocaleLowerCase("tr-TR");
    if (/(sabah|yar|tomorrow)/.test(tok)) {
      dayOffset = 1;
      dayLabel = ui("Sabah");
    } else {
      dayOffset = 0;
      dayLabel = ui("Bu gün");
    }
    working = working.replace(dayMatch[0], " ");
  }

  // Explicit time ("14:30", "saat 14", "at 9:00")
  let hh: number | null = null;
  let mm = 0;
  const hmMatch = working.match(/(?:^|\s)(?:saat\s+|at\s+)?([01]?\d|2[0-3]):([0-5]\d)(?=\s|$)/i);
  if (hmMatch) {
    hh = Number(hmMatch[1]);
    mm = Number(hmMatch[2]);
    working = working.replace(hmMatch[0], " ");
  } else {
    const hOnly = working.match(/(?:^|\s)(?:saat|at)\s+([01]?\d|2[0-3])(?=\s|$)/i);
    if (hOnly) {
      hh = Number(hOnly[1]);
      mm = 0;
      working = working.replace(hOnly[0], " ");
    }
  }

  if (dayOffset !== null || hh !== null) {
    const bNow = new Date(Date.now() + 4 * 3600e3);
    const dOff = dayOffset ?? (hh !== null && (hh * 60 + mm) <= (bNow.getUTCHours() * 60 + bNow.getUTCMinutes()) ? 1 : 0);
    const target = new Date(bNow.getTime() + dOff * 864e5);
    const finalH = hh ?? 10;
    const finalM = hh !== null ? mm : 0;
    dueInput = `${target.getUTCFullYear()}-${pad2(target.getUTCMonth() + 1)}-${pad2(target.getUTCDate())}T${pad2(finalH)}:${pad2(finalM)}`;
    const dText = dayLabel || (dOff === 0 ? ui("Bu gün") : dOff === 1 ? ui("Sabah") : `${pad2(target.getUTCDate())}.${pad2(target.getUTCMonth() + 1)}`);
    chips.push({ kind: "date", label: `${dText} ${pad2(finalH)}:${pad2(finalM)}` });
  }

  const cleanTitle = working.replace(/\s{2,}/g, " ").trim();
  return { cleanTitle, dueInput, durationMin, priority, assigneeIds, repeat, chips };
}

export type ScheduleConflict = {
  conflictTitle: string;
  conflictRange: string;
  freeSlotInput: string;
  freeSlotLabel: string;
};

export function findScheduleConflict(
  dueInput: string,
  durationMin: number,
  tasks: ApiTask[],
  ignoreTaskId?: string,
  people?: Iterable<string>,
): ScheduleConflict | null {
  const startIso = fromBakuInput(dueInput);
  if (!startIso) return null;
  const startMs = new Date(startIso).getTime();
  const durMs = Math.max(5, durationMin || 30) * 60e3;
  const endMs = startMs + durMs;

  // only the calendars of the people who will do it count
  const who = people && new Set(people);
  const intervals = tasks
    .filter((t) => !who || t.assignees.some((a) => who.has(a.user_id)))
    .filter((t) => t.id !== ignoreTaskId && t.due_at && !t.all_day && t.status !== "done" && t.status !== "cancelled")
    .map((t) => {
      const s = new Date(t.due_at as string).getTime();
      const e = s + Math.max(15, t.duration_min || 30) * 60e3;
      return { title: t.title, s, e };
    })
    .filter((x) => !Number.isNaN(x.s))
    .sort((a, b) => a.s - b.s);

  const hit = intervals.find((x) => startMs < x.e && endMs > x.s);
  if (!hit) return null;

  // Walk forward to find nearest free slot of durationMin starting at hit.e
  let cand = hit.e;
  for (let i = 0; i < 40; i++) {
    const clash = intervals.find((x) => cand < x.e && cand + durMs > x.s);
    if (!clash) break;
    cand = clash.e;
  }

  const fmtHm = (ms: number) => {
    const b = new Date(ms + 4 * 3600e3);
    return `${pad2(b.getUTCHours())}:${pad2(b.getUTCMinutes())}`;
  };
  const freeIso = new Date(cand).toISOString();
  const freeSlotInput = toBakuInput(freeIso);

  return {
    conflictTitle: hit.title,
    conflictRange: `${fmtHm(hit.s)}–${fmtHm(hit.e)}`,
    freeSlotInput,
    freeSlotLabel: fmtHm(cand),
  };
}
