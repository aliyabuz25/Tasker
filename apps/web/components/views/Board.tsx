"use client";

import { AlertCircle, ArrowRight, ArrowUp, Calendar, Check, ChevronDown, CircleDashed, Eye, Flame, ListChecks, Loader, MessageCircle, Plus, Repeat, Rocket } from "lucide-react";
import { motion, useMotionValue, useReducedMotion, useSpring } from "framer-motion";
import { useEffect, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { Copilot, type Facts } from "@/components/hero/Copilot";
import { BOUNCY, CountUp, JELLY } from "@/components/motion";
import { Emoji } from "@/components/ui/Emoji";
import { PeopleStack } from "@/components/ui/Stats";
import { COLUMNS, TONE, type ColumnId, type Task } from "@/lib/data";
import { tMemory } from "@/lib/memory";
import { DOT } from "@/lib/tasks";
import { ui } from "@/lib/ui";

type Props = {
  tasks: Task[];
  /** how often a card changed its column: the one that just moved is pointed out */
  hops: Record<string, number>;
  lang?: string;
  facts: Facts;
  /** finished tasks on each of the last days, oldest first */
  shipped: number[];
  onAdvance: (id: string) => void;
  onDropTask: (id: string, col: ColumnId) => void;
  onSelectTask: (id: string) => void;
  onAddTask: (col: ColumnId) => void;
  onOpenChat: () => void;
  onPlan: () => void;
};

const COLUMN_ICON: Record<ColumnId, ReactNode> = {
  backlog: <CircleDashed size={15} strokeWidth={2.5} />,
  progress: <Loader size={15} strokeWidth={2.5} />,
  review: <Eye size={15} strokeWidth={2.5} />,
  done: <Check size={15} strokeWidth={3} />,
};

// the cards fly in when the app opens; not again on every search, filter or visit to this page
let opened = false;

export function Board({ tasks, hops, lang = "az", facts, shipped, onAdvance, onDropTask, onSelectTask, onAddTask, onOpenChat, onPlan }: Props) {
  const reduce = useReducedMotion();
  const [first, setFirst] = useState(!opened);
  useEffect(() => { const h = setTimeout(() => { opened = true; setFirst(false); }, 1500); return () => clearTimeout(h); }, []);
  const [doneOpen, setDoneOpen] = useState(false);
  const [dragCol, setDragCol] = useState<ColumnId | null>(null);
  const L = tMemory(lang);

  return (
    <div>
      <Copilot facts={facts} placeholder={L.copilotPlaceholder} weekLabel={ui("Bu həftə")} planLabel={L.day} onOpenChat={onOpenChat} onPlan={onPlan} onOpenTask={onSelectTask} />

      <div className="no-scrollbar -mx-4 mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-4 sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-4 sm:overflow-visible sm:px-0 xl:grid-cols-4">
        {COLUMNS.map((col, ci) => {
          const items = tasks.filter((t) => t.column === col.id);
          const pile = col.id === "done" && !doneOpen && items.length > 1;
          const tone = TONE[col.tone];
          return (
            <motion.section
              key={col.id}
              aria-label={L.cols[col.id]}
              initial={reduce || !first ? false : { opacity: 0, y: 46, scaleY: 0.9 }}
              animate={{ opacity: 1, y: 0, scaleY: 1 }}
              transition={{ ...JELLY, delay: 0.15 + ci * 0.06, opacity: { duration: 0.25, delay: 0.15 + ci * 0.06 } }}
              style={{ originY: 0 }}
              onDragOver={(e) => { e.preventDefault(); if (dragCol !== col.id) setDragCol(col.id); }}
              onDragLeave={() => { if (dragCol === col.id) setDragCol(null); }}
              onDrop={(e) => {
                e.preventDefault();
                setDragCol(null);
                const id = e.dataTransfer.getData("text/plain");
                if (id) onDropTask(id, col.id);
              }}
              className={`column relative flex w-[82vw] max-w-[330px] shrink-0 snap-center flex-col rounded-[26px] p-2.5 sm:w-auto sm:max-w-none sm:shrink ${tone.col} ${dragCol === col.id ? "outline-2 outline-lilac-deep/60" : ""}`}
            >
              <header className="flex items-center gap-2 px-1.5 pb-2.5 pt-1">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white shadow-[inset_0_-2px_0_rgba(35,33,43,.05),0_3px_8px_-3px_rgba(35,33,43,.2)]" style={{ color: tone.deep }}>
                  {COLUMN_ICON[col.id]}
                </span>
                <h3 className="min-w-0 truncate font-display text-[15.5px] font-semibold tracking-[-0.01em]">{L.cols[col.id]}</h3>
                <motion.span key={items.length} initial={reduce ? false : { scale: 1.6, rotate: -12 }} animate={{ scale: 1, rotate: 0 }} transition={BOUNCY} className="grid h-[22px] min-w-[22px] place-items-center rounded-full bg-white/90 px-1.5 font-display text-[12px] font-bold text-ink-2 tabular">
                  {items.length}
                </motion.span>
                {col.id === "done" ? (
                  items.length > 1 && (
                    <button type="button" onClick={() => setDoneOpen((o) => !o)} aria-expanded={doneOpen} className="ml-auto flex h-8 items-center gap-1 rounded-full bg-white/70 px-2.5 text-[11.5px] font-semibold text-ink-2 hover:bg-white hover:text-ink">
                      {doneOpen ? L.stack : L.fanOut}
                      <ChevronDown size={13} strokeWidth={2.6} className={`transition-transform ${doneOpen ? "rotate-180" : ""}`} />
                    </button>
                  )
                ) : (
                  <button type="button" onClick={() => onAddTask(col.id)} aria-label={`${ui("Tapşırıq əlavə et")}: ${L.cols[col.id]}`} className="ml-auto grid h-8 w-8 place-items-center rounded-full text-ink-2 transition hover:rotate-90 hover:bg-white/70 hover:text-ink">
                    <Plus size={15} strokeWidth={2.4} />
                  </button>
                )}
              </header>

              <div className={`relative flex flex-col gap-2.5 ${pile ? "pb-[26px]" : ""}`}>
                {pile && (
                  // the finished cards under the top one
                  <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 top-8">
                    {items.length > 2 && <span className="clay absolute inset-x-5 bottom-0 top-0 rounded-[20px] border border-white bg-white opacity-70" />}
                    <span className={`clay absolute inset-x-2.5 top-0 rounded-[20px] border border-white bg-white ${items.length > 2 ? "bottom-[13px]" : "bottom-[10px]"}`} />
                  </span>
                )}
                {(pile ? items.slice(0, 1) : items).map((task, ri) => (
                  <TaskCard
                    key={`${task.id}:${hops[task.id] || 0}`}
                    task={task}
                    enter={first || hops[task.id] !== undefined}
                    delay={hops[task.id] !== undefined ? 0 : Math.min(0.25 + ci * 0.06 + ri * 0.05, 0.8)}
                    overdueLabel={L.overdue}
                    onAdvance={col.id === "done" ? undefined : () => onAdvance(task.id)}
                    onSelect={() => onSelectTask(task.id)}
                  />
                ))}
                {items.length === 0 && <div className="grid h-24 place-items-center rounded-[20px] border-2 border-dashed border-ink/10 text-[12.5px] font-medium text-ink-2">{ui("Boşdur")}</div>}
              </div>

              {col.id === "done" ? (
                !doneOpen && shipped.some(Boolean) && <Shipped days={shipped} onAll={items.length > 1 ? () => setDoneOpen(true) : undefined} />
              ) : (
                <button type="button" onClick={() => onAddTask(col.id)} className="mt-2.5 flex h-10 items-center justify-center gap-1.5 rounded-[16px] border-2 border-dashed border-ink/10 text-[12.5px] font-semibold text-ink-2 transition-colors hover:border-ink/20 hover:bg-white/50 hover:text-ink">
                  <Plus size={14} strokeWidth={2.6} />
                  {ui("Tapşırıq əlavə et")}
                </button>
              )}
            </motion.section>
          );
        })}
      </div>
    </div>
  );
}

/* ───────────────────────── Task card ───────────────────────── */

function TaskCard({ task, enter, delay, overdueLabel, onAdvance, onSelect }: { task: Task; enter: boolean; delay: number; overdueLabel: string; onAdvance?: () => void; onSelect: () => void }) {
  const reduce = useReducedMotion();
  const done = task.column === "done";
  const [doneN, total] = task.checklist;
  const complete = total > 0 && doneN === total;
  const late = task.dueTone === "late";

  // a slight 3D tilt that follows the mouse
  const rx = useSpring(useMotionValue(0), { stiffness: 260, damping: 18 });
  const ry = useSpring(useMotionValue(0), { stiffness: 260, damping: 18 });
  const flat = () => { rx.set(0); ry.set(0); };
  const tilt = (e: ReactPointerEvent<HTMLElement>) => {
    if (reduce || e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    ry.set(((e.clientX - r.left) / r.width - 0.5) * 8);
    rx.set(-((e.clientY - r.top) / r.height - 0.5) * 8);
  };

  const due = (
    <span className={`inline-flex h-[22px] shrink-0 items-center gap-1 rounded-full px-2 tabular ${late ? "bg-rose text-rose-ink" : task.dueTone === "today" && !done ? "bg-butter text-butter-ink" : "bg-ink/[0.05] text-ink-2"}`} title={late ? overdueLabel : undefined}>
      {late ? <AlertCircle size={12} aria-label={overdueLabel} /> : <Calendar size={12} />}
      {task.due}
      {task.repeats && <Repeat size={11} aria-label={ui("Təkrarlanır")} />}
    </span>
  );

  return (
    <motion.div initial={reduce || !enter ? false : { opacity: 0, y: -26, scaleX: 0.9, scaleY: 1.08 }} animate={{ opacity: 1, y: 0, scaleX: 1, scaleY: 1 }} transition={{ ...BOUNCY, delay, opacity: { duration: 0.2, delay } }} className="relative">
      <motion.div style={{ rotateX: rx, rotateY: ry, transformPerspective: 700 }} onPointerMove={tilt} onPointerLeave={flat} onPointerDown={flat}>
        <article
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData("text/plain", task.id);
            e.dataTransfer.effectAllowed = "move";
          }}
          onClick={(e) => { if (!(e.target as HTMLElement).closest("[data-advance]")) onSelect(); }}
          className="clay group relative cursor-pointer rounded-[20px] border border-white bg-gradient-to-b from-white to-[#FFFCFA] p-3.5"
        >
          {done ? (
            <>
              <div className="flex items-start gap-2.5">
                <span className="mt-px grid h-5 w-5 shrink-0 place-items-center rounded-full bg-mint-deep text-white shadow-[inset_0_-2px_0_rgba(0,0,0,.12)]"><Check size={12} strokeWidth={3.4} /></span>
                <button type="button" className="line-clamp-2 text-left text-[13.5px] font-semibold leading-[1.3] text-ink-2 [overflow-wrap:anywhere]">{task.title}</button>
              </div>
              <div className="mt-2.5 flex items-center gap-2 pl-[30px] text-[11.5px] font-semibold">
                {due}
                <span className="ml-auto"><PeopleStack names={task.people || []} max={2} size={22} /></span>
              </div>
            </>
          ) : (
            <>
              <div className="flex min-h-[21px] items-center gap-1.5">
                {(task.labels || []).map((l) => (
                  <span key={l.text} className={`inline-flex h-[21px] min-w-0 items-center truncate rounded-full px-2 text-[11px] font-semibold ${TONE[l.tone].chip}`}>{l.text}</span>
                ))}
                {!task.labels?.length && <span className="text-[11px] font-semibold text-ink-3 tabular">{task.key}</span>}
                <span className="ml-auto flex shrink-0 items-center gap-1.5 text-[11px] font-semibold text-ink-3 md:group-hover:opacity-0">
                  {task.labels?.length ? <span className="tabular">{task.key}</span> : null}
                  {task.priority === "urgent" && <span className="grid h-5 w-5 place-items-center rounded-full bg-rose text-rose-ink" role="img" aria-label={ui("Təcili")} title={ui("Təcili")}><Flame size={12} strokeWidth={2.6} /></span>}
                  {task.priority === "high" && <span className="grid h-5 w-5 place-items-center rounded-full bg-peach text-peach-ink" role="img" aria-label={ui("Vacib")} title={ui("Vacib")}><ArrowUp size={12} strokeWidth={2.8} /></span>}
                </span>
              </div>

              {/* the title is the button, so the card also opens from the keyboard */}
              <button type="button" className="mt-2.5 block w-full text-left text-[14px] font-semibold leading-[1.3] text-ink [overflow-wrap:anywhere]">
                {task.color && <span aria-hidden="true" className={`mr-1.5 inline-block h-2.5 w-2.5 rounded-full ${DOT[task.color]}`} />}
                {task.title}
              </button>

              {total > 0 && (
                <div className="mt-3 flex items-center gap-2">
                  <ListChecks size={14} className={complete ? "text-mint-deep" : "text-ink-3"} />
                  <span className="flex flex-1 gap-[3px]">
                    {Array.from({ length: Math.min(total, 10) }).map((_, i) => (
                      <span key={i} className={`h-[6px] flex-1 rounded-full ${i < Math.round((doneN / total) * Math.min(total, 10)) ? (complete ? "bg-mint-deep" : "bg-ink") : "bg-ink/10"}`} />
                    ))}
                  </span>
                  <span className={`text-[11.5px] font-semibold tabular ${complete ? "text-mint-ink" : "text-ink-2"}`}>{doneN}/{total}</span>
                </div>
              )}

              <div className="mt-3 flex items-center gap-2.5 text-[11.5px] font-semibold">
                {due}
                {task.comments > 0 && <span className="inline-flex items-center gap-1 text-ink-3 tabular" title={ui("Şərhlər")}><MessageCircle size={13} />{task.comments}</span>}
                <span className="ml-auto"><PeopleStack names={task.people || []} max={3} /></span>
              </div>
            </>
          )}

          {onAdvance && (
            <button type="button" data-advance aria-label={`${task.title}: →`} onClick={onAdvance} className="absolute right-2.5 top-2.5 z-10 hidden h-7 w-7 place-items-center rounded-full bg-ink text-white opacity-0 shadow-md transition-opacity focus-visible:opacity-100 group-hover:opacity-100 md:grid">
              <ArrowRight size={14} strokeWidth={2.6} />
            </button>
          )}
        </article>
      </motion.div>
      {/* the task's own sign, stuck on the corner */}
      {task.icon && !done && (
        <span aria-hidden="true" className="pointer-events-none absolute -left-1.5 -top-2 z-10 grid h-[28px] w-[28px] -rotate-8 place-items-center"><Emoji e={task.icon} size={30} /></span>
      )}
    </motion.div>
  );
}

/** Under the finished pile: how many tasks were finished on each of the last days. */
function Shipped({ days, onAll }: { days: number[]; onAll?: () => void }) {
  const reduce = useReducedMotion();
  const top = Math.max(...days);
  return (
    <div className="mt-3 rounded-[20px] bg-white/60 p-3.5">
      <div className="flex items-center gap-2">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-[10px] bg-mint-deep text-white shadow-[inset_0_-2px_0_rgba(0,0,0,.15)]"><Rocket size={14} strokeWidth={2.4} /></span>
        <div className="min-w-0 leading-tight">
          <div className="text-[11.5px] font-semibold text-ink-2">{ui(`Son ${days.length} gündə bitən`)}</div>
          <div className="font-display text-[20px] font-bold tracking-[-0.02em] tabular"><CountUp value={days.reduce((a, b) => a + b, 0)} delay={0.4} duration={0.9} /></div>
        </div>
      </div>
      <div className="mt-3 flex h-14 items-end gap-1.5" aria-hidden="true">
        {days.map((n, i) => (
          <motion.span key={i} style={{ height: `${Math.max(8, (n / top) * 100)}%`, originY: 1 }} initial={reduce ? false : { scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ ...BOUNCY, delay: 0.5 + i * 0.05 }} className={`flex-1 rounded-[7px] ${!n ? "bg-mint-deep/15" : i === days.length - 1 ? "bg-mint-deep" : "bg-mint-deep/45"}`} />
        ))}
      </div>
      <div className="mt-2 flex items-center justify-between text-[11px] font-semibold text-ink-2">
        {onAll ? <button type="button" onClick={onAll} className="text-mint-ink hover:underline">{ui("Hamısına bax")}</button> : <span />}
        <span>{ui("Bu gün")}</span>
      </div>
    </div>
  );
}
