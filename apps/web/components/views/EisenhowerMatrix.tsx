"use client";

import { ui } from "@/lib/ui";
import { Check } from "lucide-react";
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

  const meta: Array<{ id: QuadId; title: string; sub: string; items: ApiTask[]; dot: string }> = [
    { id: "q1", title: ui("İndi et"), sub: ui("Təcili və Vacib"), items: quads.q1, dot: "bg-rose-deep" },
    { id: "q2", title: ui("Planlaşdır"), sub: ui("Vacib, təcili deyil"), items: quads.q2, dot: "bg-lilac-deep" },
    { id: "q3", title: ui("Həvalə et"), sub: ui("Vaxtlı, normal vaciblik"), items: quads.q3, dot: "bg-sky-deep" },
    { id: "q4", title: ui("Gözlət / Sonra"), sub: ui("Vaxtsız və aşağı prioritet"), items: quads.q4, dot: "bg-mint-deep" },
  ];

  return (
    <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2">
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
          className={`flex min-h-[180px] flex-col rounded-2xl p-3 transition lg:min-h-[240px] ${
            dragOver === q.id ? "bg-canvas ring-2 ring-lilac-deep/50" : "bg-canvas"
          }`}
        >
          <div className="mb-2.5 flex items-baseline gap-2 px-1">
            <span aria-hidden="true" className={`h-2 w-2 shrink-0 self-center rounded-full ${q.dot}`} />
            <h3 className="text-[14px] font-semibold text-ink">{q.title}</h3>
            <span className="text-[13px] text-ink-3 tabular">{q.items.length}</span>
            <p className="ml-auto truncate text-[12.5px] text-ink-3">{q.sub}</p>
          </div>

          <div className="flex flex-1 flex-col gap-1.5">
            {q.items.map((t) => (
              <div
                key={t.id}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData("text/plain", t.id);
                  e.dataTransfer.effectAllowed = "move";
                }}
                className="flex cursor-grab items-center gap-2.5 rounded-xl border border-line bg-white px-3 py-2.5 transition-colors hover:border-line-strong active:cursor-grabbing"
              >
                <button
                  type="button"
                  onClick={() => onToggleDone(t)}
                  aria-label={ui("Tamamla")}
                  className="grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full border-[1.5px] border-ink-3/60 text-transparent transition hover:border-mint-deep hover:bg-mint-deep hover:text-white"
                >
                  <Check size={11} strokeWidth={3} />
                </button>
                <button type="button" onClick={() => onSelectTask(t)} className="min-w-0 flex-1 text-left">
                  <div className="truncate text-[14px] font-medium text-ink">{t.title}</div>
                  {t.assignees.length > 0 && (
                    <div className="truncate text-[12.5px] text-ink-3">
                      {t.assignees.map((a) => a.name).join(", ")}
                    </div>
                  )}
                </button>
              </div>
            ))}
            {q.items.length === 0 && (
              <div className="grid flex-1 place-items-center py-6 text-[13px] text-ink-3">
                {ui("Tapşırığı bura sürüşdürün")}
              </div>
            )}
          </div>
        </section>
      ))}
    </div>
  );
}
