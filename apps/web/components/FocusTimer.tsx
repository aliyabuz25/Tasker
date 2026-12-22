"use client";

import { Check, Pause, Play, RotateCcw, SkipForward } from "lucide-react";
import { SelectMenu } from "@/components/ui/SelectMenu";
import { type ApiTask } from "@/lib/api";
import { phaseMs, type FocusPlan, type FocusTimerState } from "@/lib/focus";
import { dayKey, isOpen } from "@/lib/tasks";
import { ui } from "@/lib/ui";

const icon = "grid h-10 w-10 shrink-0 place-items-center rounded-xl text-ink-3 transition hover:bg-canvas hover:text-ink";

/** Work and break in turns, on one task of today. */
export function FocusTimer({ timer, tasks, title, onDone }: { timer: FocusTimerState; tasks: ApiTask[]; title: string; onDone: (t: ApiTask) => void }) {
  const { focus, running, left } = timer;
  const sec = Math.ceil(left / 1000), total = phaseMs(focus.plan, focus.phase, focus.round);
  const today = tasks.filter((t) => isOpen(t) && (t.id === focus.taskId || !t.due_at || dayKey(t.due_at) <= dayKey())).slice(0, 40);
  const task = tasks.find((t) => t.id === focus.taskId && isOpen(t));
  return (
    <section aria-label={title} className="border-t border-line pt-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
        <div className="flex gap-1" role="group" aria-label={ui("Fokus və fasilə, dəqiqə")}>
          {(["25/5", "50/10"] as FocusPlan[]).map((p) => (
            <button key={p} type="button" aria-pressed={focus.plan === p} onClick={() => timer.setPlan(p)}
              className={`h-8 rounded-lg px-2.5 text-[12.5px] font-medium tabular transition ${focus.plan === p ? "bg-canvas text-ink" : "text-ink-3 hover:text-ink"}`}>
              {p}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <button type="button" onClick={timer.toggle} aria-label={running ? ui("Fasilə ver") : ui("Başlat")}
          className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-ink text-white transition hover:opacity-90 active:scale-95">
          {running ? <Pause size={18} /> : <Play size={18} className="translate-x-px" />}
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <span className="text-[24px] font-semibold leading-none text-ink tabular" role="timer">{String(Math.floor(sec / 60)).padStart(2, "0")}:{String(sec % 60).padStart(2, "0")}</span>
            <span className="truncate text-[13px] text-ink-3">{focus.phase === "work" ? ui(`Fokus, ${focus.round}-ci dövrə`) : ui("Fasilə")}</span>
          </div>
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-canvas">
            <div className={`h-full rounded-full ${focus.phase === "work" ? "bg-lilac-deep" : "bg-mint-deep"}`} style={{ width: `${Math.min(100, Math.max(0, 100 - (left / total) * 100))}%` }} />
          </div>
        </div>
        <button type="button" onClick={timer.skip} aria-label={ui("Növbəti mərhələ")} title={ui("Növbəti mərhələ")} className={icon}><SkipForward size={16} /></button>
        <button type="button" onClick={timer.reset} aria-label={ui("Sıfırla")} title={ui("Sıfırla")} className={icon}><RotateCcw size={16} /></button>
      </div>
      {today.length > 0 && (
        <div className="mt-3 flex items-center gap-2">
          <SelectMenu className="min-w-0 flex-1" value={task?.id || ""} onChange={timer.setTask}
            options={[{ value: "", label: ui("Tapşırıqsız fokus") }, ...today.map((t) => ({ value: t.id, label: `${t.icon ? t.icon + " " : ""}${t.title}` }))]} />
          {task && (
            <button type="button" onClick={() => { timer.setTask(""); onDone(task); }} className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl border border-line px-3 text-[13px] font-medium text-ink transition hover:bg-canvas">
              <Check size={15} /> {ui("Bitdi")}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
