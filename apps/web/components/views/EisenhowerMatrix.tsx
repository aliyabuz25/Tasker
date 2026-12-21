"use client";

import { Check, Flame, CalendarClock, Users, Archive } from "lucide-react";
import { useMemo, useState } from "react";
import type { ApiTask } from "@/lib/api";

type Props = {
  tasks: ApiTask[];
  onSelectTask: (t: ApiTask) => void;
  onUpdateTask: (id: string, patch: Record<string, unknown>) => Promise<void>;
  onToggleDone: (t: ApiTask) => void;
};

type QuadId = "q1" | "q2" | "q3" | "q4";

export function EisenhowerMatrix({ tasks, onSelectTask, onUpdateTask, onToggleDone }: Props) {
  const [dragOver, setDragOver] = useState<QuadId | null>(null);

  const quads = useMemo(() => {
    const now = Date.now();
    const open = tasks.filter((t) => t.status !== "done" && t.status !== "cancelled");
    const q1: ApiTask[] = [];
    const q2: ApiTask[] = [];
    const q3: ApiTask[] = [];
    const q4: ApiTask[] = [];

    for (const t of open) {
      const overdue = Boolean(t.due_at && new Date(t.due_at).getTime() < now);
      if (t.priority === "urgent" || overdue) q1.push(t);
      else if (t.priority === "high") q2.push(t);
      else if (t.priority === "normal" && t.due_at) q3.push(t);
      else q4.push(t);
    }
    return { q1, q2, q3, q4 };
  }, [tasks]);

  async function handleDrop(qid: QuadId, taskId: string) {
    setDragOver(null);
    if (!taskId) return;
    if (qid === "q1") {
      await onUpdateTask(taskId, { priority: "urgent" });
    } else if (qid === "q2") {
      await onUpdateTask(taskId, { priority: "high" });
    } else if (qid === "q3") {
      const found = tasks.find((x) => x.id === taskId);
      const b = new Date(Date.now() + 4 * 3600e3);
      const p = (n: number) => String(n).padStart(2, "0");
      const today18 = new Date(`${b.getUTCFullYear()}-${p(b.getUTCMonth() + 1)}-${p(b.getUTCDate())}T18:00:00+04:00`).toISOString();
      await onUpdateTask(taskId, { priority: "normal", ...(found?.due_at ? {} : { due_at: today18 }) });
    } else {
      await onUpdateTask(taskId, { priority: "low" });
    }
  }

  const meta: Array<{ id: QuadId; title: string; sub: string; items: ApiTask[]; icon: React.ReactNode; tone: string }> = [
    { id: "q1", title: "İndi et", sub: "Təcili və Vacib", items: quads.q1, icon: <Flame size={15} />, tone: "bg-rose/45 text-rose-ink" },
    { id: "q2", title: "Planlaşdır", sub: "Vacib, təcili deyil", items: quads.q2, icon: <CalendarClock size={15} />, tone: "bg-lilac/50 text-lilac-ink" },
    { id: "q3", title: "Həvalə et", sub: "Vaxtlı, normal vaciblik", items: quads.q3, icon: <Users size={15} />, tone: "bg-sky/50 text-sky-ink" },
    { id: "q4", title: "Gözlət / Sonra", sub: "Vaxtsız və aşağı prioritet", items: quads.q4, icon: <Archive size={15} />, tone: "bg-mint/45 text-mint-ink" },
  ];

  return (
    <div className="grid grid-cols-1 gap-3.5 pb-6 lg:grid-cols-2">
      {meta.map((q) => (
        <section
          key={q.id}
          onDragOver={(e) => {
            e.preventDefault();
            if (dragOver !== q.id) setDragOver(q.id);
          }}
          onDragLeave={() => {
            if (dragOver === q.id) setDragOver(null);
          }}
          onDrop={(e) => {
            e.preventDefault();
            handleDrop(q.id, e.dataTransfer.getData("text/plain"));
          }}
          className={`flex min-h-[240px] flex-col rounded-[24px] border p-4 transition ${
            dragOver === q.id ? "border-lilac-deep bg-lilac/15" : "border-line bg-white/85"
          }`}
        >
          <div className="mb-3 flex items-center gap-2.5">
            <span className={`grid h-8 w-8 place-items-center rounded-xl ${q.tone}`}>{q.icon}</span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h3 className="font-display text-[15px] font-bold text-ink">{q.title}</h3>
                <span className="rounded-full bg-canvas px-2 py-0.5 text-[11px] font-bold text-ink-2 tabular">{q.items.length}</span>
              </div>
              <p className="text-[11.5px] text-ink-3">{q.sub}</p>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            {q.items.map((t) => (
              <div
                key={t.id}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData("text/plain", t.id);
                  e.dataTransfer.effectAllowed = "move";
                }}
                className="flex cursor-grab items-center gap-2.5 rounded-2xl border border-line bg-canvas/55 px-3 py-2.5 transition hover:border-line-strong hover:bg-white active:cursor-grabbing"
              >
                <button
                  type="button"
                  onClick={() => onToggleDone(t)}
                  aria-label="Tamamla"
                  className="grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 border-ink-3/50 text-transparent hover:border-mint-deep hover:bg-mint-deep hover:text-white"
                >
                  <Check size={11} strokeWidth={3} />
                </button>
                <button type="button" onClick={() => onSelectTask(t)} className="min-w-0 flex-1 text-left">
                  <div className="truncate text-[13.5px] font-semibold text-ink">{t.title}</div>
                  {t.assignees.length > 0 && (
                    <div className="truncate text-[11px] text-ink-3">
                      {t.assignees.map((a) => a.name).join(", ")}
                    </div>
                  )}
                </button>
              </div>
            ))}
            {q.items.length === 0 && (
              <div className="grid flex-1 place-items-center rounded-2xl border border-dashed border-line py-8 text-[12px] text-ink-3">
                Tapşırığı bura sürüşdürün
              </div>
            )}
          </div>
        </section>
      ))}
    </div>
  );
}
