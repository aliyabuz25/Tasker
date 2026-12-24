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
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4">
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
      </div>

      {/* 7-day activity + Status distribution */}
      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <section className="min-w-0 clay rounded-[24px] border border-white bg-white p-4 md:p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-display text-[16px] font-semibold text-ink">{ui("Son 7 Günlük Aktivlik")}</h3>
            <div className="flex items-center gap-3 text-[12.5px] text-ink-3">
              <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-lilac-deep" /> {ui("Yaradılan")}</span>
              <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-mint-deep" /> {ui("Bitirilən")}</span>
            </div>
          </div>
          <div className="grid h-[165px] grid-cols-7 gap-2">
            {stats.days.map((d) => (
              <div key={d.label} title={`${d.label}: ${ui("Yaradılan")} ${d.created}, ${ui("Bitirilən")} ${d.completed}`} className="flex min-w-0 flex-col items-center gap-2">
                <div className="flex w-full flex-1 items-end justify-center gap-1 border-b border-line">
                  {[[d.created, "bg-lilac-deep"], [d.completed, "bg-mint-deep"]].map(([n, cls]) => (
                    <span key={cls} className={`w-full max-w-6 rounded-t-lg ${cls}`} style={{ height: n ? `max(6px, ${(Number(n) / stats.maxDay) * 100}%)` : 0 }} />
                  ))}
                </div>
                <span className="text-[11.5px] text-ink-3 tabular">{d.label}</span>
              </div>
            ))}
          </div>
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
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 className="font-display text-[16px] font-semibold text-ink">{ui("Komanda Məhsuldarlıq Cədvəli")}</h3>
          <button type="button" onClick={onExportCsv} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-line-strong bg-white px-3 text-[13px] font-semibold text-ink-2 hover:text-ink">
            <Download size={15} /> {ui("CSV ixrac et")}
          </button>
        </div>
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
