"use client";

import {
  Briefcase,
  Check,
  Clock,
  Flame,
  Inbox,
  ListChecks,
  Mic,
  Plus,
  RotateCcw,
} from "lucide-react";
import { useMemo, useState } from "react";
import type { ApiTask } from "@/lib/api";

type Props = {
  tasks: ApiTask[];
  onSelectTask: (t: ApiTask) => void;
  onToggleDone: (t: ApiTask) => void;
  onAddTask: () => void;
  onReplanOverdue: (overdue: ApiTask[]) => Promise<void>;
  voiceLabel: string;
};

const pad = (n: number) => String(n).padStart(2, "0");
const toBakuDate = (d: Date) => new Date(d.getTime() + 4 * 3600e3);
const dayKey = (d: Date) => {
  const b = toBakuDate(d);
  return `${b.getUTCFullYear()}-${pad(b.getUTCMonth() + 1)}-${pad(b.getUTCDate())}`;
};
const fmtHM = (iso: string) => {
  const b = toBakuDate(new Date(iso));
  return `${pad(b.getUTCHours())}:${pad(b.getUTCMinutes())}`;
};
const fmtDur = (min?: number | null) => {
  const m = min || 30;
  if (m < 60) return `${m} dəq`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem ? `${h} saat, ${rem} dəq` : `${h} saat`;
};

const DAY_NAMES = ["B", "B.e", "Ç.a", "Ç", "C.a", "C", "Ş"];
const MONTH_NAMES = ["Yan", "Fev", "Mar", "Apr", "May", "İyn", "İyl", "Avq", "Sen", "Okt", "Noy", "Dek"];

export function StructuredTimeline({
  tasks,
  onSelectTask,
  onToggleDone,
  onAddTask,
  onReplanOverdue,
  voiceLabel,
}: Props) {
  const [selectedKey, setSelectedKey] = useState(() => dayKey(new Date()));

  // Build 7-day rolling strip centered around today (-2 .. +4 days)
  const weekDays = useMemo(() => {
    const now = new Date();
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(now.getTime() + (i - 2) * 864e5);
      const b = toBakuDate(d);
      const k = dayKey(d);
      const dayTasks = tasks.filter((t) => t.due_at && dayKey(new Date(t.due_at)) === k);
      return {
        key: k,
        dow: DAY_NAMES[b.getUTCDay()],
        num: b.getUTCDate(),
        month: MONTH_NAMES[b.getUTCMonth()],
        year: b.getUTCFullYear(),
        isToday: i === 2,
        dots: dayTasks.slice(0, 4).map((t) =>
          t.priority === "urgent"
            ? "bg-rose-deep"
            : t.priority === "high"
              ? "bg-peach-deep"
              : t.status === "done"
                ? "bg-mint-deep"
                : "bg-sky-deep",
        ),
      };
    });
  }, [tasks]);

  const activeDay = weekDays.find((d) => d.key === selectedKey) || weekDays[2];

  const scheduled = useMemo(
    () =>
      tasks
        .filter((t) => t.due_at && dayKey(new Date(t.due_at)) === selectedKey)
        .sort((a, b) => new Date(a.due_at!).getTime() - new Date(b.due_at!).getTime()),
    [tasks, selectedKey],
  );

  const allOverdue = useMemo(
    () => tasks.filter((t) => t.due_at && t.status !== "done" && new Date(t.due_at) < new Date()),
    [tasks],
  );

  const inbox = useMemo(() => tasks.filter((t) => !t.due_at), [tasks]);

  return (
    <div className="flex flex-col gap-5">
      {/* Structured 7-day header & date strip */}
      <div className="rounded-[24px] border border-line bg-white/75 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-2">
            <h2 className="font-display text-[24px] font-bold tracking-[-0.03em] text-ink sm:text-[28px]">
              {activeDay.month} {activeDay.num},
            </h2>
            <span className="font-display text-[24px] font-bold tracking-[-0.03em] text-rose-deep sm:text-[28px]">
              {activeDay.year}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {allOverdue.length > 0 && (
              <button
                type="button"
                onClick={() => onReplanOverdue(allOverdue)}
                className="inline-flex items-center gap-1.5 rounded-full border border-rose bg-rose/35 px-3 py-1.5 text-[12px] font-semibold text-rose-ink transition hover:bg-rose/50"
              >
                <RotateCcw size={13} />
                Yenidən planla ({allOverdue.length})
              </button>
            )}
            <button
              type="button"
              onClick={onAddTask}
              className="inline-flex items-center gap-1.5 rounded-full bg-rose-deep px-3.5 py-1.5 text-[12.5px] font-semibold text-white shadow-xs transition hover:opacity-90"
            >
              <Mic size={13} />
              {voiceLabel}
            </button>
          </div>
        </div>

        {/* 7-day selector */}
        <div className="mt-4 grid grid-cols-7 gap-1 sm:gap-2">
          {weekDays.map((d) => {
            const on = d.key === selectedKey;
            return (
              <button
                key={d.key}
                type="button"
                onClick={() => setSelectedKey(d.key)}
                className={`flex flex-col items-center rounded-2xl py-2 transition ${
                  on ? "bg-ink/[0.06]" : "hover:bg-ink/[0.03]"
                }`}
              >
                <span className="text-[11px] font-semibold text-ink-3">{d.dow}</span>
                <span
                  className={`mt-1 grid h-8 w-8 place-items-center rounded-full font-display text-[14px] font-bold tabular transition ${
                    on
                      ? "bg-rose-deep text-white shadow-sm"
                      : d.isToday
                        ? "border border-rose-deep/50 text-rose-deep"
                        : "text-ink"
                  }`}
                >
                  {d.num}
                </span>
                <div className="mt-1.5 flex h-2 items-center gap-0.5">
                  {d.dots.map((cls, idx) => (
                    <span key={idx} className={`h-1.5 w-1.5 rounded-full ${cls}`} />
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Continuous Vertical Structured Timeline */}
      <div className="rounded-[24px] border border-line bg-white/75 p-4 sm:p-6">
        {scheduled.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 py-10 text-center">
            <span className="grid h-12 w-12 place-items-center rounded-full bg-canvas text-ink-3">
              <Clock size={22} />
            </span>
            <div>
              <div className="font-display text-[15px] font-semibold text-ink">Bu gün üçün plan yoxdur</div>
              <p className="mt-0.5 text-[12.5px] text-ink-3">Səsli əmr və ya Copilot ilə saatlıq blok əlavə edin.</p>
            </div>
            <button
              type="button"
              onClick={onAddTask}
              className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-[12.5px] font-semibold text-white hover:opacity-90"
            >
              <Plus size={14} /> Tapşırıq əlavə et
            </button>
          </div>
        ) : (
          <div className="relative flex flex-col">
            {scheduled.map((t, idx) => {
              const dur = t.duration_min || 30;
              const startMs = new Date(t.due_at!).getTime();
              const endMs = startMs + dur * 60e3;
              const startStr = fmtHM(t.due_at!);
              const endStr = fmtHM(new Date(endMs).toISOString());
              const done = t.status === "done";
              const isUrgent = t.priority === "urgent";
              const isHigh = t.priority === "high";

              // Proportional vertical capsule height (Structured signature!)
              const pillHeight = Math.min(136, Math.max(46, Math.round(dur * 1.05)));
              const pillColor = done
                ? "bg-mint text-mint-ink border-mint-deep/30"
                : isUrgent
                  ? "bg-rose-deep text-white border-rose-deep"
                  : isHigh
                    ? "bg-peach-deep text-white border-peach-deep"
                    : "bg-sky text-sky-ink border-sky-deep/30";
              const ringColor = done
                ? "border-mint-deep bg-mint-deep text-white"
                : isUrgent
                  ? "border-rose-deep"
                  : isHigh
                    ? "border-peach-deep"
                    : "border-sky-deep";

              // Free gap between this task and the next task
              const nextTask = scheduled[idx + 1];
              const gapMin = nextTask
                ? Math.round((new Date(nextTask.due_at!).getTime() - endMs) / 60e3)
                : 0;

              return (
                <div key={t.id} className="flex flex-col">
                  <div
                    onClick={(e) => {
                      if ((e.target as HTMLElement).closest("button")) return;
                      onSelectTask(t);
                    }}
                    className="group relative flex cursor-pointer items-center gap-3.5 py-2 transition"
                  >
                    {/* Left time column */}
                    <div className="flex w-[44px] shrink-0 flex-col justify-between self-stretch py-1 text-right text-[11.5px] font-semibold text-ink-3 tabular">
                      <span>{startStr}</span>
                      {dur >= 45 && <span className="opacity-65">{endStr}</span>}
                    </div>

                    {/* Vertical timeline rail + proportional pill */}
                    <div className="relative flex w-12 shrink-0 flex-col items-center">
                      {idx > 0 && (
                        <span
                          aria-hidden="true"
                          className="absolute -top-3 bottom-1/2 w-[2px] bg-line-strong"
                        />
                      )}
                      {idx < scheduled.length - 1 && (
                        <span
                          aria-hidden="true"
                          className="absolute top-1/2 -bottom-3 w-[2px] bg-line-strong"
                        />
                      )}
                      <div
                        style={{ height: pillHeight }}
                        className={`relative z-10 grid w-12 place-items-center rounded-full border shadow-xs transition group-hover:scale-[1.03] ${pillColor}`}
                      >
                        {isUrgent ? <Flame size={18} /> : <Briefcase size={18} />}
                      </div>
                    </div>

                    {/* Task title & metadata */}
                    <div className="min-w-0 flex-1 py-1">
                      <div className="text-[12px] font-medium text-ink-3 tabular">
                        {startStr}–{endStr} ({fmtDur(dur)})
                      </div>
                      <div
                        className={`mt-0.5 truncate font-display text-[16px] font-bold text-ink ${
                          done ? "line-through opacity-45" : ""
                        }`}
                      >
                        {t.title}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11.5px] text-ink-3">
                        {t.sub_total ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-ink/[0.06] px-1.5 py-0.5 font-semibold text-ink-2 tabular">
                            <ListChecks size={12} /> {t.sub_done}/{t.sub_total}
                          </span>
                        ) : null}
                        {t.assignees.length > 0 && (
                          <span>{t.assignees.map((a) => a.name).join(", ")}</span>
                        )}
                      </div>
                    </div>

                    {/* Right circular completion radio (Structured signature!) */}
                    <button
                      type="button"
                      aria-label={done ? "Geri al" : "Tamamla"}
                      onClick={() => onToggleDone(t)}
                      className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 transition active:scale-90 ${ringColor}`}
                    >
                      {done && <Check size={13} strokeWidth={3} />}
                    </button>
                  </div>

                  {/* Free-time gap indicator between tasks */}
                  {gapMin >= 15 && (
                    <div className="flex items-center gap-3.5 py-1.5">
                      <div className="w-[44px] shrink-0" />
                      <div className="flex w-12 shrink-0 justify-center">
                        <span className="h-6 w-[2px] bg-line-strong" />
                      </div>
                      <div className="flex items-center gap-1.5 text-[12px] font-medium text-ink-3">
                        <Clock size={12} className="text-rose-deep" />
                        <span className="font-semibold text-rose-deep">{fmtDur(gapMin)}</span>
                        <span>boş vaxt</span>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Inbox (Unscheduled tasks) */}
      <div className="rounded-[24px] border border-line bg-white/75 p-4 sm:p-5">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Inbox size={16} className="text-ink-3" />
            <h3 className="font-display text-[15px] font-bold text-ink">Inbox</h3>
          </div>
          <span className="rounded-full bg-ink/[0.06] px-2.5 py-0.5 text-[11px] font-semibold text-ink-3 tabular">
            {inbox.length}
          </span>
        </div>
        <div className="flex flex-col gap-2">
          {inbox.map((t) => (
            <div
              key={t.id}
              onClick={() => onSelectTask(t)}
              className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-line bg-canvas/50 px-3.5 py-2.5 transition hover:border-line-strong hover:bg-canvas"
            >
              <span className={`truncate text-[13.5px] font-medium text-ink ${t.status === "done" ? "line-through opacity-50" : ""}`}>
                {t.title}
              </span>
              <span className="shrink-0 text-[11.5px] text-ink-3">
                {t.assignees.map((a) => a.name).join(", ") || "—"}
              </span>
            </div>
          ))}
          {!inbox.length && (
            <div className="py-3 text-center text-[12.5px] text-ink-3">
              Zamanı təyin edilməmiş tapşırıq yoxdur
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
