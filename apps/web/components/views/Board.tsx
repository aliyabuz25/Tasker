"use client";

import { AlertCircle, ArrowRight, Calendar, Check, ChevronDown, ListChecks, Plus, Repeat } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import { useState } from "react";
import { Copilot } from "@/components/hero/Copilot";
import type { ApiMember } from "@/lib/api";
import { COLUMNS, TONE, type ColumnId, type Task } from "@/lib/data";
import { tMemory } from "@/lib/memory";
import { DOT } from "@/lib/tasks";
import { ui } from "@/lib/ui";

type Props = {
  tasks: Task[];
  /** how often a card changed its column: the one that just moved is pointed out */
  hops: Record<string, number>;
  lang?: string;
  onAdvance: (id: string) => void;
  onDropTask?: (id: string, col: ColumnId) => void;
  onSelectTask?: (id: string) => void;
  onAddTask?: (col?: ColumnId) => void;
  members?: ApiMember[];
  meId?: string;
  onDone: () => void;
};

const DONE_SHOWN = 3;

export function Board({ tasks, hops, lang = "az", onAdvance, onDropTask, onSelectTask, onAddTask, members, meId, onDone }: Props) {
  const [doneOpen, setDoneOpen] = useState(false);
  const [dragCol, setDragCol] = useState<ColumnId | null>(null);
  const L = tMemory(lang);

  return (
    <div>
      <Copilot onDone={onDone} members={members} meId={meId} placeholder={L.copilotPlaceholder} onOpenChat={() => onAddTask?.()} />

      <div className="no-scrollbar -mx-4 mt-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 xl:grid-cols-4">
        {COLUMNS.map((col) => {
          const items = tasks.filter((t) => t.column === col.id);
          const folded = col.id === "done" && !doneOpen;
          return (
            <section
              key={col.id}
              aria-label={L.cols[col.id]}
              onDragOver={(e) => { e.preventDefault(); if (dragCol !== col.id) setDragCol(col.id); }}
              onDragLeave={() => { if (dragCol === col.id) setDragCol(null); }}
              onDrop={(e) => {
                e.preventDefault();
                setDragCol(null);
                const id = e.dataTransfer.getData("text/plain");
                if (id && onDropTask) onDropTask(id, col.id);
              }}
              className={`flex w-[82vw] max-w-[330px] shrink-0 snap-center flex-col self-start rounded-2xl bg-canvas p-2 transition sm:w-auto sm:max-w-none sm:shrink ${dragCol === col.id ? "ring-2 ring-lilac-deep/50" : ""}`}
            >
              <header className="flex h-9 items-center gap-2 px-2">
                <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${TONE[col.tone].dot}`} />
                <h3 className="min-w-0 truncate text-[13.5px] font-semibold text-ink">{L.cols[col.id]}</h3>
                <span className="text-[13px] text-ink-3 tabular">{items.length}</span>
                {col.id === "done" ? (
                  items.length > DONE_SHOWN && (
                    <button
                      type="button"
                      onClick={() => setDoneOpen((o) => !o)}
                      aria-expanded={doneOpen}
                      className="ml-auto inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[12.5px] font-medium text-ink-2 hover:bg-white hover:text-ink"
                    >
                      {doneOpen ? L.stack : L.fanOut}
                      <ChevronDown size={14} className={`transition-transform ${doneOpen ? "rotate-180" : ""}`} />
                    </button>
                  )
                ) : (
                  <button
                    type="button"
                    onClick={() => onAddTask?.(col.id)}
                    aria-label={`${ui("Tapşırıq əlavə et")}: ${L.cols[col.id]}`}
                    className="-mr-1 ml-auto grid h-8 w-8 place-items-center rounded-lg text-ink-3 hover:bg-white hover:text-ink"
                  >
                    <Plus size={16} />
                  </button>
                )}
              </header>

              <div className="mt-1 flex min-h-[56px] flex-col gap-2">
                {(folded ? items.slice(0, DONE_SHOWN) : items).map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    moved={hops[task.id] !== undefined}
                    overdueLabel={L.overdue}
                    onAdvance={col.id === "done" ? undefined : () => onAdvance(task.id)}
                    onSelect={onSelectTask ? () => onSelectTask(task.id) : undefined}
                  />
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

/* ───────────────────────── Task card ───────────────────────── */

function TaskCard({ task, moved, overdueLabel, onAdvance, onSelect }: {
  task: Task;
  moved: boolean;
  overdueLabel: string;
  onAdvance?: () => void;
  onSelect?: () => void;
}) {
  const reduce = useReducedMotion();
  const done = task.column === "done";
  const [doneN, total] = task.checklist;
  const late = task.dueTone === "late";
  return (
    // a card that lands in another column settles into place; the others simply are there
    <motion.div initial={moved && !reduce ? { opacity: 0, y: -10 } : false} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: "easeOut" }}>
      <article
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData("text/plain", task.id);
          e.dataTransfer.effectAllowed = "move";
        }}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("[data-advance]")) return;
          onSelect?.();
        }}
        className="group relative cursor-pointer rounded-xl border border-line bg-white p-3 transition-colors hover:border-line-strong"
      >
        {/* the title is the button, so the card also opens from the keyboard */}
        <button type="button" className={`block w-full text-left text-[14px] font-medium leading-snug [overflow-wrap:anywhere] ${done ? "text-ink-3 line-through decoration-ink-3/50" : "text-ink"} ${onAdvance ? "md:group-hover:pr-8" : ""}`}>
          {task.color && <span aria-hidden="true" className={`mr-1.5 inline-block h-2.5 w-2.5 rounded-full ${DOT[task.color]}`} />}
          {task.icon && <span aria-hidden="true" className="mr-1.5">{task.icon}</span>}
          {task.title}
        </button>
        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12.5px] text-ink-3 tabular">
          {task.priority && !done ? (
            <span className={`shrink-0 font-semibold ${task.priority === "urgent" ? "text-rose-ink" : "text-peach-ink"}`}>
              {task.priority === "urgent" ? ui("Təcili") : ui("Vacib")}
            </span>
          ) : null}
          <span className={`inline-flex shrink-0 items-center gap-1 ${late ? "font-semibold text-rose-ink" : ""}`} title={late ? overdueLabel : undefined}>
            {late ? <AlertCircle size={13} className="shrink-0" aria-label={overdueLabel} /> : <Calendar size={13} className="shrink-0" />}
            {task.due}
            {task.repeats && <Repeat size={12} className="shrink-0" aria-label={ui("Təkrarlanır")} />}
          </span>
          {total > 0 ? (
            <span className={`inline-flex shrink-0 items-center gap-1 ${doneN === total ? "text-mint-ink" : ""}`}>
              {doneN === total ? <Check size={13} /> : <ListChecks size={13} />}
              {doneN}/{total}
            </span>
          ) : null}
          <span className="ml-auto shrink-0">
            <PeopleStack names={task.people || []} max={3} />
          </span>
        </div>

        {onAdvance ? (
          <button
            type="button"
            data-advance
            aria-label={`${task.title}: →`}
            onClick={onAdvance}
            className="absolute right-2 top-2 hidden h-7 w-7 place-items-center rounded-lg bg-canvas text-ink-2 opacity-0 transition-opacity hover:text-ink focus-visible:opacity-100 group-hover:opacity-100 md:grid"
          >
            <ArrowRight size={15} />
          </button>
        ) : null}
      </article>
    </motion.div>
  );
}

/** Initials of the people on the task, overlapping; the full names are in the tooltip. */
function PeopleStack({ names, max }: { names: string[]; max: number }) {
  if (!names.length) return null;
  const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toLocaleUpperCase("tr")).join("");
  return (
    <span className="flex items-center" title={names.join(", ")} role="img" aria-label={names.join(", ")}>
      {[...names.slice(0, max).map(initials), ...(names.length > max ? [`+${names.length - max}`] : [])].map((label, i) => (
        <span key={i} className={`grid h-6 min-w-6 place-items-center rounded-full bg-canvas px-1 text-[10px] font-semibold text-ink-2 ring-2 ring-card ${i ? "-ml-1.5" : ""}`}>
          {label}
        </span>
      ))}
    </span>
  );
}
