"use client";

import { Download, Pause, Play, RotateCcw, Timer } from "lucide-react";
import { useMemo } from "react";
import type { ApiBranch, ApiMember, ApiTask } from "@/lib/api";

type Props = {
  tasks: ApiTask[];
  members: ApiMember[];
  branches: ApiBranch[];
  focusSec: number;
  focusRun: boolean;
  onToggleFocus: () => void;
  onResetFocus: () => void;
  onExportCsv: () => void;
};

const pad = (n: number) => String(n).padStart(2, "0");

export function AnalyticsView({
  tasks,
  members,
  branches,
  focusSec,
  focusRun,
  onToggleFocus,
  onResetFocus,
  onExportCsv,
}: Props) {
  const stats = useMemo(() => {
    const active = tasks.filter((t) => t.status !== "cancelled");
    const done = active.filter((t) => t.status === "done");
    const now = Date.now();
    const overdue = active.filter((t) => t.status !== "done" && t.due_at && new Date(t.due_at).getTime() < now);
    const completionPct = active.length ? Math.round((done.length / active.length) * 100) : 0;
    const onTimePct = active.length ? Math.max(0, Math.round(((active.length - overdue.length) / active.length) * 100)) : 100;
    const totalHours = (active.filter((t) => t.status !== "done").reduce((acc, t) => acc + (t.duration_min || 30), 0) / 60).toFixed(1);

    // 7-day created vs done counts
    const days: Array<{ label: string; created: number; completed: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const b = new Date(Date.now() + 4 * 3600e3 - i * 864e5);
      const key = `${b.getUTCFullYear()}-${pad(b.getUTCMonth() + 1)}-${pad(b.getUTCDate())}`;
      const lbl = `${pad(b.getUTCDate())}.${pad(b.getUTCMonth() + 1)}`;
      const created = active.filter((t) => t.created_at && t.created_at.slice(0, 10) === key).length;
      const completed = done.filter((t) => (t.due_at || t.created_at || "").slice(0, 10) === key).length;
      days.push({ label: lbl, created, completed });
    }
    const maxDay = Math.max(1, ...days.flatMap((d) => [d.created, d.completed]));

    const statusBars = [
      { label: "Gözləyir", count: active.filter((t) => t.status === "todo").length, cls: "bg-lilac-deep" },
      { label: "İcrada", count: active.filter((t) => t.status === "in_progress").length, cls: "bg-sky-deep" },
      { label: "Yoxlamada", count: active.filter((t) => t.status === "review").length, cls: "bg-butter-deep" },
      { label: "Bitib", count: done.length, cls: "bg-mint-deep" },
    ];

    const leaderboard = members
      .map((m) => {
        const mine = active.filter((t) => t.assignees.some((a) => a.user_id === m.id));
        const mDone = mine.filter((t) => t.status === "done").length;
        const mOpen = mine.length - mDone;
        const br = branches.find((b) => b.id === m.branch_id)?.name || "Komandasız";
        return { id: m.id, name: m.full_name, branch: br, done: mDone, open: mOpen, total: mine.length };
      })
      .sort((a, b) => b.done - a.done || b.open - a.open);

    return { active: active.length, done: done.length, overdue: overdue.length, completionPct, onTimePct, totalHours, days, maxDay, statusBars, leaderboard };
  }, [tasks, members, branches]);

  const mm = pad(Math.floor(focusSec / 60));
  const ss = pad(focusSec % 60);

  return (
    <div className="flex flex-col gap-4 pb-6">
      {/* KPI row */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="clay rounded-[22px] bg-ink p-4 text-white">
          <div className="text-[11.5px] font-semibold text-white/65">Tamamlanma</div>
          <div className="mt-1 font-display text-[32px] font-bold leading-none tabular">{stats.completionPct}%</div>
          <div className="mt-1.5 text-[11.5px] text-white/60 tabular">{stats.done}/{stats.active} tapşırıq</div>
        </div>
        <div className="clay rounded-[22px] border border-line bg-white p-4">
          <div className="text-[11.5px] font-semibold text-ink-3">Vaxtında icra</div>
          <div className="mt-1 font-display text-[32px] font-bold leading-none text-mint-deep tabular">{stats.onTimePct}%</div>
          <div className="mt-1.5 text-[11.5px] text-ink-3 tabular">{stats.overdue} gecikən</div>
        </div>
        <div className="clay rounded-[22px] border border-line bg-white p-4">
          <div className="text-[11.5px] font-semibold text-ink-3">Planlı iş yükü</div>
          <div className="mt-1 font-display text-[32px] font-bold leading-none text-lilac-deep tabular">{stats.totalHours}s</div>
          <div className="mt-1.5 text-[11.5px] text-ink-3">Açıq tapşırıqlar</div>
        </div>
        <div className="clay flex flex-col justify-between rounded-[22px] border border-line bg-white p-4">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-ink-3">
              <Timer size={13} /> Fokus taymeri
            </span>
            <button type="button" onClick={onExportCsv} className="text-ink-3 hover:text-ink" title="CSV ixrac et">
              <Download size={14} />
            </button>
          </div>
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="font-display text-[26px] font-bold leading-none tabular text-ink">{mm}:{ss}</span>
            <div className="flex gap-1">
              <button type="button" onClick={onToggleFocus} className="grid h-8 w-8 place-items-center rounded-xl bg-ink text-white">
                {focusRun ? <Pause size={13} /> : <Play size={13} />}
              </button>
              <button type="button" onClick={onResetFocus} className="grid h-8 w-8 place-items-center rounded-xl border border-line bg-canvas text-ink-2">
                <RotateCcw size={13} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 7-day SVG activity + Status distribution */}
      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <section className="rounded-[24px] border border-line bg-white/90 p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-display text-[15px] font-bold text-ink">Son 7 Günlük Aktivlik</h3>
            <div className="flex items-center gap-3 text-[11px] font-semibold text-ink-3">
              <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-lilac-deep" /> Yaradılan</span>
              <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-mint-deep" /> Bitirilən</span>
            </div>
          </div>
          <svg viewBox="0 0 420 155" className="h-[155px] w-full">
            {stats.days.map((d, i) => {
              const x = 16 + i * 58;
              const h1 = Math.max(4, Math.round((d.created / stats.maxDay) * 112));
              const h2 = Math.max(4, Math.round((d.completed / stats.maxDay) * 112));
              return (
                <g key={d.label}>
                  <rect x={x} y={124 - h1} width="16" height={h1} rx="5" fill="#8a68ee" opacity="0.88" />
                  <rect x={x + 20} y={124 - h2} width="16" height={h2} rx="5" fill="#2f9a63" opacity="0.9" />
                  <text x={x + 18} y="144" textAnchor="middle" fontSize="10.5" fill="currentColor" opacity="0.55">
                    {d.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </section>

        <section className="rounded-[24px] border border-line bg-white/90 p-4">
          <h3 className="mb-3 font-display text-[15px] font-bold text-ink">Status Bölgüsü</h3>
          <div className="flex flex-col gap-3">
            {stats.statusBars.map((b) => {
              const pct = stats.active ? Math.round((b.count / stats.active) * 100) : 0;
              return (
                <div key={b.label}>
                  <div className="mb-1 flex items-center justify-between text-[12.5px]">
                    <span className="font-semibold text-ink-2">{b.label}</span>
                    <span className="font-bold text-ink tabular">{b.count} ({pct}%)</span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-ink/[0.07]">
                    <div className={`h-full rounded-full ${b.cls}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Team completion leaderboard */}
      <section className="rounded-[24px] border border-line bg-white/90 p-4">
        <h3 className="mb-3 font-display text-[15px] font-bold text-ink">Komanda Məhsuldarlıq Cədvəli</h3>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {stats.leaderboard.map((m, idx) => (
            <div key={m.id} className="flex items-center gap-3 rounded-2xl border border-line bg-canvas/50 p-3">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-white font-display text-[13px] font-bold text-ink tabular">
                #{idx + 1}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13.5px] font-bold text-ink">{m.name}</div>
                <div className="truncate text-[11.5px] text-ink-3">{m.branch}</div>
              </div>
              <div className="text-right tabular">
                <div className="text-[14px] font-bold text-mint-deep">{m.done}</div>
                <div className="text-[10.5px] text-ink-3">{m.open} açıq</div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
