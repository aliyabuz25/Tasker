"use client";

import { ui, uiLang } from "@/lib/ui";
import { Download } from "lucide-react";
import { useMemo } from "react";
import type { ApiBranch, ApiMember, ApiTask } from "@/lib/api";

type Props = {
  tasks: ApiTask[];
  members: ApiMember[];
  branches: ApiBranch[];
  onExportCsv: () => void;
};

const pad = (n: number) => String(n).padStart(2, "0");

export function AnalyticsView({
  tasks,
  members,
  branches,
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
      { label: ui("Gözləyir"), count: active.filter((t) => t.status === "todo").length, cls: "bg-lilac-deep" },
      { label: ui("İcrada"), count: active.filter((t) => t.status === "in_progress").length, cls: "bg-sky-deep" },
      { label: ui("Yoxlamada"), count: active.filter((t) => t.status === "review").length, cls: "bg-butter-deep" },
      { label: ui("Bitib"), count: done.length, cls: "bg-mint-deep" },
    ];

    const leaderboard = members
      .map((m) => {
        const mine = active.filter((t) => t.assignees.some((a) => a.user_id === m.id));
        const mDone = mine.filter((t) => t.status === "done").length;
        const mOpen = mine.length - mDone;
        const br = branches.find((b) => b.id === m.branch_id)?.name || ui("Komandasız");
        return { id: m.id, name: m.full_name, branch: br, done: mDone, open: mOpen, total: mine.length };
      })
      .sort((a, b) => b.done - a.done || b.open - a.open);

    return { active: active.length, done: done.length, overdue: overdue.length, completionPct, onTimePct, totalHours, days, maxDay, statusBars, leaderboard };
  }, [tasks, members, branches, uiLang()]);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-[1fr_1fr_1fr_auto] md:items-end md:gap-4">
        {[
          [`${stats.completionPct}%`, ui("Tamamlanma"), `${stats.done}/${stats.active} ${ui("tapşırıq")}`],
          [`${stats.onTimePct}%`, ui("Vaxtında icra"), `${stats.overdue} ${ui("gecikən")}`],
          [ui(`${stats.totalHours} saat`), ui("Planlı iş yükü"), ui("Açıq tapşırıqlar")],
        ].map(([value, label, more], i) => (
          <div key={label} className={`column rounded-[24px] p-4 ${["bg-peach/60", "bg-mint/60", "bg-sky/60 col-span-2 md:col-span-1"][i]}`}>
            <div className="text-[13px] font-semibold text-ink-2">{label}</div>
            <div className="font-display text-[30px] font-bold leading-tight tracking-[-0.02em] text-ink tabular">{value}</div>
            <div className="text-[12.5px] text-ink-2 tabular">{more}</div>
          </div>
        ))}
        <button type="button" onClick={onExportCsv} className="col-span-2 inline-flex h-9 items-center justify-center gap-1.5 rounded-[13px] border border-line bg-white px-3 text-[13px] font-semibold text-ink hover:border-line-strong md:col-span-1">
          <Download size={15} /> {ui("CSV ixrac et")}
        </button>
      </div>

      {/* 7-day SVG activity + Status distribution */}
      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <section className="min-w-0 clay rounded-[24px] border border-white bg-white p-4 md:p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-display text-[16px] font-semibold text-ink">{ui("Son 7 Günlük Aktivlik")}</h3>
            <div className="flex items-center gap-3 text-[12.5px] text-ink-3">
              <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-lilac-deep" /> {ui("Yaradılan")}</span>
              <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-mint-deep" /> {ui("Bitirilən")}</span>
            </div>
          </div>
          <svg viewBox="0 0 420 155" className="h-[155px] w-full">
            {stats.days.map((d, i) => {
              const x = 16 + i * 58;
              const h1 = Math.max(2, Math.round((d.created / stats.maxDay) * 112));
              const h2 = Math.max(2, Math.round((d.completed / stats.maxDay) * 112));
              return (
                <g key={d.label}>
                  <rect x={x} y={124 - h1} width="16" height={h1} rx="6" className="fill-lilac-deep" />
                  <rect x={x + 20} y={124 - h2} width="16" height={h2} rx="6" className="fill-mint-deep" />
                  <text x={x + 18} y="144" textAnchor="middle" fontSize="10.5" fill="currentColor" opacity="0.55">
                    {d.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </section>

        <section className="min-w-0 clay rounded-[24px] border border-white bg-white p-4 md:p-5">
          <h3 className="mb-3 font-display text-[16px] font-semibold text-ink">{ui("Status Bölgüsü")}</h3>
          <div className="flex flex-col gap-3">
            {stats.statusBars.map((b) => {
              const pct = stats.active ? Math.round((b.count / stats.active) * 100) : 0;
              return (
                <div key={b.label}>
                  <div className="mb-1 flex items-center justify-between text-[12.5px]">
                    <span className="text-ink-2">{b.label}</span>
                    <span className="text-ink tabular">{b.count}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-ink/[0.07]">
                    <div className={`h-full rounded-full ${b.cls}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Team completion leaderboard */}
      <section className="min-w-0 clay rounded-[24px] border border-white bg-white p-4 md:p-5">
        <h3 className="mb-3 font-display text-[16px] font-semibold text-ink">{ui("Komanda Məhsuldarlıq Cədvəli")}</h3>
        <table className="w-full text-left text-[14px] tabular">
          <thead className="text-[12.5px] text-ink-3">
            <tr>
              <th className="py-2 font-normal">{ui("Üzv")}</th>
              <th className="w-24 py-2 text-right font-normal">{ui("Bitib")}</th>
              <th className="w-24 py-2 text-right font-normal first-letter:uppercase">{ui("açıq")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line border-t border-line">
            {stats.leaderboard.map((m) => (
              <tr key={m.id}>
                <td className="py-2.5 text-ink">{m.name}{branches.length ? <span className="ml-2 text-[12.5px] text-ink-3">{m.branch}</span> : null}</td>
                <td className="py-2.5 text-right text-ink">{m.done}</td>
                <td className="py-2.5 text-right text-ink-2">{m.open}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
