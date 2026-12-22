"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import { useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { BOUNCY, SOFT } from "@/components/motion";
import { Emoji } from "@/components/ui/Emoji";
import { PeopleStack } from "@/components/ui/Stats";
import type { ApiMember, ApiTask } from "@/lib/api";
import { TONE, type Tone } from "@/lib/data";
import { addDays, colorOf, dayDate, dayKey, dueText, isLate, mondayOf, weekdayShort } from "@/lib/tasks";
import { dateText, ui } from "@/lib/ui";

type Props = {
  tasks: ApiTask[];
  members: ApiMember[];
  onSelectTask: (t: ApiTask) => void;
  /** the due day moves by this many days */
  onShiftDays: (t: ApiTask, days: number) => void;
};

const gap = (a: string, b: string) => Math.round((+dayDate(b) - +dayDate(a)) / 864e5);

/** Work over the coming weeks, person by person: a bar goes from the day a task was written to the day it is due. */
export function Timeline({ tasks, members, onSelectTask, onShiftDays }: Props) {
  const reduce = useReducedMotion();
  const today = dayKey();
  const [from, setFrom] = useState(() => mondayOf(today));
  const [weeks, setWeeks] = useState(2);
  const [drag, setDrag] = useState<{ id: string; days: number } | null>(null);
  const start = useRef<{ x: number; px: number; moved: boolean } | null>(null);
  const chart = useRef<HTMLDivElement>(null);
  const days = weeks * 7, end = addDays(from, days - 1);
  const list = Array.from({ length: days }, (_, i) => addDays(from, i));

  const groups = useMemo(() => {
    const seen = tasks.filter((t) => t.due_at && dayKey(t.due_at) >= from && (dayKey(t.created_at) <= end || dayKey(t.due_at) <= end))
      .sort((a, b) => +new Date(a.due_at!) - +new Date(b.due_at!));
    const rows = members.map((m, i) => ({ id: m.id, name: m.full_name, tone: (["lilac", "sky", "mint", "butter", "peach"] as Tone[])[i % 5], tasks: seen.filter((t) => t.assignees[0]?.user_id === m.id) }));
    return [...rows, { id: "", name: ui("Heç kimə verilməyib"), tone: "lilac" as Tone, tasks: seen.filter((t) => !t.assignees.length) }].filter((g) => g.tasks.length);
  }, [tasks, members, from, end]);

  const down = (e: ReactPointerEvent, t: ApiTask) => {
    // a finger scrolls the page; the due day is dragged with a mouse or a pen
    if (e.pointerType === "touch" || t.status === "done" || !chart.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = { x: e.clientX, px: chart.current.clientWidth / days, moved: false };
    setDrag({ id: t.id, days: 0 });
  };
  const move = (e: ReactPointerEvent) => {
    const s = start.current;
    if (!s || !drag) return;
    const n = Math.round((e.clientX - s.x) / s.px);
    if (Math.abs(e.clientX - s.x) > 4) s.moved = true;
    if (n !== drag.days) setDrag({ ...drag, days: n });
  };
  const up = (t: ApiTask) => {
    if (drag?.days) onShiftDays(t, drag.days);
    setDrag(null);
  };

  const pos = (key: string) => (gap(from, key) / days) * 100;
  const nav = "grid h-9 w-9 place-items-center rounded-[13px] border border-line bg-white text-ink-2 hover:text-ink";
  const month = (k: string) => dateText({ day: "numeric", month: "short", timeZone: "UTC" }, dayDate(k));

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button type="button" className={nav} onClick={() => setFrom(addDays(from, -7))} aria-label={ui("Əvvəlki həftə")}><ChevronLeft size={16} /></button>
        <button type="button" className={nav} onClick={() => setFrom(addDays(from, 7))} aria-label={ui("Növbəti həftə")}><ChevronRight size={16} /></button>
        <h2 className="font-display text-[16px] font-semibold tabular">{month(from)} – {month(end)}</h2>
        {from !== mondayOf(today) && <button type="button" onClick={() => setFrom(mondayOf(today))} className="h-9 rounded-[13px] px-3 text-[13px] font-semibold text-lilac-ink hover:bg-lilac/50">{ui("Bu gün")}</button>}
        <div className="ml-auto flex rounded-[14px] bg-ink/[0.05] p-1">
          {[2, 4].map((w) => (
            <button key={w} type="button" aria-pressed={weeks === w} onClick={() => setWeeks(w)} className={`h-7 rounded-[10px] px-3 text-[12.5px] font-semibold ${weeks === w ? "bg-white text-ink shadow-sm" : "text-ink-2"}`}>{ui(`${w} həftə`)}</button>
          ))}
        </div>
      </div>

      <div className="clay overflow-x-auto rounded-[24px] border border-white bg-white">
        <div className={`flex ${weeks === 4 ? "min-w-[1080px]" : "min-w-[760px]"}`}>
          <div className="sticky left-0 z-20 w-[132px] shrink-0 border-r border-line bg-white md:w-[230px]">
            <div className="h-[56px] border-b border-line" />
            {groups.map((g) => (
              <div key={g.id}>
                <div className="flex h-9 items-center gap-2 border-t border-line bg-canvas/50 px-3 text-[12.5px] font-semibold text-ink-2 md:px-4">
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-[4px] ${TONE[g.tone].dot}`} /><span className="truncate">{g.name}</span><span className="ml-auto text-ink-3 tabular">{g.tasks.length}</span>
                </div>
                {g.tasks.map((t) => (
                  <button key={t.id} type="button" onClick={() => onSelectTask(t)} className="flex h-10 w-full items-center gap-2 px-3 text-left text-[13px] font-medium hover:bg-canvas/60 md:px-4">
                    {t.icon ? <Emoji e={t.icon} size={18} /> : <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${TONE[colorOf(t)].dot}`} />}
                    <span className={`truncate ${t.status === "done" ? "text-ink-3 line-through" : ""}`}>{t.title}</span>
                  </button>
                ))}
              </div>
            ))}
          </div>

          <div ref={chart} className="relative min-w-0 flex-1">
            <div className="absolute inset-0 flex" aria-hidden="true">
              {list.map((d) => { const wd = dayDate(d).getUTCDay(); return <div key={d} className={`flex-1 border-l ${wd === 1 ? "border-line-strong" : "border-line/60"} ${wd === 0 || wd === 6 ? "weekend-stripes" : ""}`} />; })}
            </div>
            <div className="relative flex h-[56px] border-b border-line">
              {list.map((d) => (
                <div key={d} className="flex flex-1 flex-col items-center justify-center gap-1 leading-none">
                  <span className="text-[10.5px] font-semibold text-ink-3">{weekdayShort(dayDate(d).getUTCDay())}</span>
                  <span className={`grid h-[22px] min-w-[22px] place-items-center rounded-full px-1 text-[12px] font-semibold tabular ${d === today ? "bg-ink text-white" : "text-ink-2"}`}>{dayDate(d).getUTCDate()}</span>
                </div>
              ))}
            </div>
            {groups.map((g, gi) => (
              <div key={g.id}>
                <div className="relative h-9 border-t border-line bg-canvas/50" />
                {g.tasks.map((t, ri) => {
                  const due = dayKey(t.due_at!), made = dayKey(t.created_at), n = drag?.id === t.id ? drag.days : 0;
                  const s = made > due ? due : made, a = s < from ? from : s, last = addDays(due, n), b = last > end ? end : last < a ? a : last;
                  const tone = TONE[isLate(t) ? "rose" : t.color || t.priority === "urgent" ? colorOf(t) : g.tone], width = ((gap(a, b) + 1) / days) * 100;
                  const part = t.status === "done" ? 100 : t.sub_total ? ((t.sub_done || 0) / t.sub_total) * 100 : 0;
                  return (
                    <div key={t.id} className="relative h-10">
                      <motion.button
                        type="button"
                        aria-label={`${t.title}, ${dueText(t)}`}
                        title={`${t.title}, ${dueText(t)}`}
                        onPointerDown={(e) => down(e, t)}
                        onPointerMove={move}
                        onPointerUp={() => up(t)}
                        onPointerCancel={() => setDrag(null)}
                        onClick={() => { const moved = start.current?.moved; start.current = null; if (!moved) onSelectTask(t); }}
                        initial={reduce ? false : { width: "0%" }}
                        animate={{ left: `${pos(a)}%`, width: `${width}%` }}
                        transition={{ ...SOFT, delay: drag ? 0 : Math.min(0.1 + (gi * 2 + ri) * 0.03, 0.6) }}
                        className={`absolute top-1.5 flex h-7 select-none items-center overflow-hidden rounded-full border px-1 text-[11.5px] font-semibold ${tone.chip} ${t.status === "done" ? "opacity-60" : "cursor-grab active:cursor-grabbing"}`}
                        style={{ borderColor: `${tone.deep}55`, boxShadow: `inset 0 1.5px 0 rgba(255,255,255,.35), 0 3px 0 ${tone.deep}77` }}
                      >
                        <span aria-hidden="true" className="absolute inset-y-0 left-0" style={{ width: `${part}%`, background: `${tone.deep}40` }} />
                        <span className="relative ml-auto flex items-center gap-1.5">
                          <span className="whitespace-nowrap tabular">{n ? month(last) : gap(a, b) > 1 ? dueText(t).split(", ").at(-1) : null}</span>
                          <PeopleStack names={t.assignees.map((x) => x.name)} max={gap(a, b) > 1 ? 2 : 1} size={20} />
                        </span>
                      </motion.button>
                    </div>
                  );
                })}
              </div>
            ))}
            {today >= from && today <= end && (
              <motion.span aria-hidden="true" initial={reduce ? false : { scaleY: 0 }} animate={{ scaleY: 1 }} transition={BOUNCY} className="pointer-events-none absolute bottom-0 top-[56px] w-[2px] origin-top bg-ink/70" style={{ left: `${pos(today) + 50 / days}%` }} />
            )}
          </div>
        </div>
        {!groups.length && <p className="px-4 py-12 text-center text-[13.5px] text-ink-2">{ui("Bu müddətdə tarixli tapşırıq yoxdur")}</p>}
      </div>
      {groups.length > 0 && <p className="mt-2.5 hidden px-1 text-[12.5px] text-ink-3 md:block">{ui("Zolağı sürüşdürüb son tarixi dəyişin")}</p>}
    </div>
  );
}
