"use client";

import { Emoji } from "@/components/ui/Emoji";
import { BatteryMedium, CalendarDays, Check, ChevronLeft, ChevronRight, Copy, FastForward, GripVertical, ListChecks, MoreHorizontal, Plus, Repeat, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { Habits } from "@/components/Habits";
import type { ApiTask } from "@/lib/api";
import { addDays, addMonths, allDayIso, colorOf, dayDate, dayKey, DOT, durText, energyPoints, FILL, foldSeries, hm, isLate, isoAt, isOpen, mondayOf } from "@/lib/tasks";
import { dateText, ui, uiWeekday } from "@/lib/ui";

type Mode = "day" | "week" | "month";
type Move = { due_at: string | null; all_day: boolean };
type Props = {
  tasks: ApiTask[];
  meId: string;
  energyLimit: number | null;
  onEnergyLimit: (n: number | null) => void;
  onSelectTask: (t: ApiTask) => void;
  onToggleDone: (t: ApiTask) => void;
  onAddTask: (day: string, time?: string) => void;
  onMove: (t: ApiTask, to: Move) => Promise<void>;
  onShift: (ids: string[], minutes: number) => Promise<void>;
  onCopyDay: (ids: string[], day: string) => Promise<void>;
  onReplanOverdue: (overdue: ApiTask[]) => Promise<void>;
};

const STEP = 15;        // minutes a drag or an arrow key moves by
const STEP_PX = 14;     // pixels of a drag for one step
const MODES: [Mode, string][] = [["day", "Gün"], ["week", "Həftə"], ["month", "Ay"]];
const minutesOf = (iso: string) => { const [h, m] = hm(iso).split(":").map(Number); return h * 60 + m; };
const clockOf = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const btn = "inline-flex h-9 items-center gap-1.5 rounded-xl border border-line px-3 text-[13px] font-medium text-ink transition hover:bg-canvas disabled:opacity-45";
const square = "grid h-9 w-9 shrink-0 place-items-center rounded-xl text-ink-2 transition hover:bg-canvas hover:text-ink";

/** Where a dragged task would land right now. */
type Drag = { id: string; y: number; label: string; to: Move | null; over: string };

export function StructuredTimeline({ tasks: given, meId, energyLimit, onEnergyLimit, onSelectTask, onToggleDone, onAddTask, onMove, onShift, onCopyDay, onReplanOverdue }: Props) {
  const [day, setDay] = useState(() => dayKey());
  const [mode, setMode] = useState<Mode>("day");
  const [tools, setTools] = useState(false);
  const [copyTo, setCopyTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [moved, setMoved] = useState<Record<string, Move>>({});   // shown at once, until the server has it
  const [drag, setDrag] = useState<Drag | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const dragged = useRef(false);
  const stopDrag = useRef<(() => void) | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => { window.clearInterval(id); stopDrag.current?.(); };
  }, []);

  const tasks = useMemo(() => given.map((t) => (moved[t.id] ? { ...t, ...moved[t.id] } : t)), [given, moved]);
  const byDay = useMemo(() => {
    const map = new Map<string, ApiTask[]>();
    for (const t of tasks) if (t.due_at) { const k = dayKey(t.due_at); const list = map.get(k); if (list) list.push(t); else map.set(k, [t]); }
    for (const list of map.values()) list.sort((a, b) => +b.all_day - +a.all_day || +new Date(a.due_at!) - +new Date(b.due_at!));
    return map;
  }, [tasks]);
  const today = dayKey(now), isToday = day === today;
  const list = byDay.get(day) || [];
  const allDay = list.filter((t) => t.all_day), timed = list.filter((t) => !t.all_day);
  const inbox = useMemo(() => tasks.filter((t) => !t.due_at && isOpen(t)), [tasks]);
  const mine = list.filter((t) => t.assignees.some((a) => a.user_id === meId));
  // a repeating task comes to its other days by itself; a copy would stand there twice
  const toCopy = mine.filter((t) => !t.series_id);
  const rest = mine.filter((t) => isOpen(t) && !t.all_day && (!isToday || +new Date(t.due_at!) > now));
  // a missed day of a repeating task is gone; moving it would only double the next one
  const overdue = useMemo(() => foldSeries(tasks).filter((t) => isLate(t) && !t.series_id), [tasks, now]);
  const energy = Math.max(0, Math.round(mine.reduce((n, t) => n + energyPoints(t), 0) * 10) / 10);

  const title = dateText({ timeZone: "UTC", ...(mode === "month" ? { month: "long", year: "numeric" } : { day: "numeric", month: "long", year: "numeric" }) }, dayDate(day));
  const go = (n: number) => setDay(mode === "month" ? addMonths(day, n) : addDays(day, 7 * n));
  const week = Array.from({ length: 7 }, (_, i) => addDays(mondayOf(day), i));
  const month = (() => {
    const first = mondayOf(day.slice(0, 8) + "01"), out: string[] = [];
    for (let k = first; out.length < 28 || (k.slice(0, 7) === day.slice(0, 7) && out.length < 42) || out.length % 7; k = addDays(k, 1)) out.push(k);
    return out;
  })();

  async function move(t: ApiTask, to: Move) {
    if (to.due_at === t.due_at && to.all_day === Boolean(t.all_day)) return;
    setMoved((m) => ({ ...m, [t.id]: to }));
    try { await onMove(t, to); } finally { setMoved(({ [t.id]: _, ...others }) => others); }
  }
  async function run(work: Promise<void>) {
    setBusy(true);
    try { await work; setTools(false); } finally { setBusy(false); }
  }
  const nudge = (t: ApiTask, steps: number) => {
    const min = minutesOf(t.due_at!) + steps * STEP;
    if (min >= 0 && min < 1440) void move(t, { due_at: isoAt(dayKey(t.due_at!), clockOf(min)), all_day: false });
  };

  /** What a drop at this point means. A task with an hour keeps it when it lands on another day. */
  function landing(t: ApiTask, x: number, y: number, dy: number): Pick<Drag, "to" | "label" | "over"> {
    const zone = (document.elementFromPoint(x, y)?.closest("[data-drop]") as HTMLElement | null)?.dataset.drop || "";
    const hasTime = Boolean(t.due_at && !t.all_day);
    const dayName = (k: string) => dateText({ weekday: "short", day: "numeric", timeZone: "UTC" }, dayDate(k));
    if (zone === "inbox") return { over: zone, to: { due_at: null, all_day: false }, label: ui("Tarixsiz") };
    if (zone === "allday") return { over: zone, to: { due_at: allDayIso(day), all_day: true }, label: ui("Bütün gün") };
    if (zone.startsWith("day:")) {
      const k = zone.slice(4);
      return { over: zone, to: hasTime ? { due_at: isoAt(k, hm(t.due_at!)), all_day: false } : { due_at: allDayIso(k), all_day: true }, label: hasTime ? `${dayName(k)}, ${hm(t.due_at!)}` : dayName(k) };
    }
    if (mode !== "day") return { over: "", to: null, label: "" };
    if (hasTime) {
      const min = Math.min(1440 - STEP, Math.max(0, minutesOf(t.due_at!) + Math.round(dy / STEP_PX) * STEP));
      return { over: "", to: { due_at: isoAt(day, clockOf(min)), all_day: false }, label: clockOf(min) };
    }
    if (zone.startsWith("after:")) return { over: zone, to: { due_at: isoAt(day, zone.slice(6)), all_day: false }, label: zone.slice(6) };
    return { over: "", to: null, label: "" };
  }

  function startDrag(e: RPointerEvent, t: ApiTask) {
    if (e.button !== 0 || !isOpen(t) || stopDrag.current) return;
    dragged.current = false;
    let scroller: HTMLElement | null = root.current;
    while (scroller && !(scroller.scrollHeight > scroller.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(scroller).overflowY))) scroller = scroller.parentElement;
    const y0 = e.clientY, x0 = e.clientX, s0 = scroller?.scrollTop || 0, pointer = e.pointerId;
    let x = x0, y = y0, last: Drag | null = null;
    const update = () => {
      const dy = y - y0 + (scroller?.scrollTop || 0) - s0;
      last = { id: t.id, y: dy, ...landing(t, x, y, dy) };
      setDrag(last);
    };
    const onPointer = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return;
      x = ev.clientX; y = ev.clientY;
      if (!dragged.current && Math.hypot(x - x0, y - y0) < 6) return;
      dragged.current = true;
      ev.preventDefault();
      update();
    };
    const glide = window.setInterval(() => {   // near the edge the page moves along
      if (!dragged.current || !scroller) return;
      const box = scroller.getBoundingClientRect(), by = y < box.top + 56 ? -10 : y > box.bottom - 56 ? 10 : 0;
      if (by) { scroller.scrollTop += by; update(); }
    }, 24);
    const end = (drop: boolean) => {
      window.clearInterval(glide);
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", onKey, true);
      stopDrag.current = null;
      setDrag(null);
      if (drop && dragged.current && last?.to) void move(t, last.to);
      window.setTimeout(() => { dragged.current = false; }, 0);   // the click that follows a drag opens nothing
    };
    const up = (ev: PointerEvent) => { if (ev.pointerId === pointer) end(true); };
    const cancel = (ev: PointerEvent) => { if (ev.pointerId === pointer) end(false); };
    const onKey = (ev: KeyboardEvent) => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); end(false); } };
    window.addEventListener("pointermove", onPointer, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", onKey, true);
    stopDrag.current = () => end(false);
  }
  const open = (t: ApiTask) => { if (!dragged.current) onSelectTask(t); };
  const hot = (zone: string) => (drag && drag.over === zone ? "bg-lilac ring-2 ring-lilac-deep/50" : "");

  const tick = (t: ApiTask) => {
    const done = t.status === "done";
    return (
      <button type="button" aria-label={`${done ? ui("Geri al") : ui("Tamamla")}: ${t.title}`} onClick={() => onToggleDone(t)} className="-m-2 grid h-10 w-10 shrink-0 place-items-center">
        <span className={`grid h-6 w-6 place-items-center rounded-full border-2 transition ${done ? "border-mint-deep bg-mint-deep text-white" : "border-ink-3/50 hover:border-mint-deep"}`}>{done && <Check size={13} strokeWidth={3} />}</span>
      </button>
    );
  };
  const names = (t: ApiTask) => t.assignees.map((a) => a.name).join(", ");
  const nowLine = (
    <div className="flex items-center gap-3.5 py-1" aria-label={`${ui("İndi")}: ${hm(now)}`}>
      <span className="w-[44px] shrink-0 text-right text-[12.5px] font-semibold text-rose-ink tabular">{hm(now)}</span>
      <span aria-hidden="true" className="flex h-2 flex-1 items-center"><span className="h-2 w-2 rounded-full bg-rose-deep" /><span className="h-px flex-1 bg-rose-deep/60" /></span>
    </div>
  );
  /** a task as one short line: all-day row, inbox */
  const line = (t: ApiTask) => (
    <div key={t.id} style={drag?.id === t.id ? { transform: `translateY(${drag.y}px)` } : undefined} className={`flex items-center gap-2.5 py-1.5 ${drag?.id === t.id ? "pointer-events-none relative z-20 opacity-80" : ""}`}>
      <span onPointerDown={(e) => startDrag(e, t)} aria-hidden="true" className={`grid h-8 w-8 shrink-0 cursor-grab touch-none select-none place-items-center rounded-full text-[14px] ${FILL[colorOf(t)]}`}>{t.icon ? <Emoji e={t.icon} size={22} /> : <GripVertical size={14} />}</span>
      <button type="button" onClick={() => open(t)} className="min-w-0 flex-1 py-1 text-left">
        <span className={`block truncate text-[14px] font-medium text-ink ${t.status === "done" ? "line-through opacity-50" : ""}`}>{t.title}</span>
        <span className="block truncate text-[12.5px] text-ink-3">{drag?.id === t.id && drag.label ? drag.label : names(t)}</span>
      </button>
      {tick(t)}
    </div>
  );

  return (
    <div ref={root} className={`flex flex-col gap-6 ${drag ? "select-none" : ""}`}>
      <div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-3">
          <label className="relative inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl text-[16px] font-semibold text-ink focus-within:ring-2 focus-within:ring-lilac-deep/50">
            {title} <CalendarDays size={15} className="text-ink-3" />
            <input type="date" aria-label={ui("Günə keç")} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} onClick={(e) => { try { e.currentTarget.showPicker(); } catch {} }} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
          </label>
          {!isToday && <button type="button" onClick={() => setDay(today)} className="h-8 rounded-lg px-2 text-[12.5px] font-semibold text-lilac-ink hover:bg-lilac/50">{ui("Bu gün")}</button>}
          <div className="ml-auto flex items-center gap-1">
            <div role="group" aria-label={ui("Görünüş")} className="flex rounded-xl bg-canvas p-1">
              {MODES.map(([m, label]) => (
                <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)} className={`h-7 rounded-lg px-2.5 text-[12.5px] font-medium transition ${mode === m ? "bg-sheet text-ink shadow-[0_1px_3px_rgba(20,16,35,0.14)]" : "text-ink-3 hover:text-ink"}`}>{ui(label)}</button>
              ))}
            </div>
            <button type="button" disabled={mode !== "day"} aria-expanded={tools} aria-label={ui("Günün əməliyyatları")} title={ui("Günün əməliyyatları")} onClick={() => setTools((o) => !o)} className={`${square} ${mode === "day" ? "" : "invisible"} ${tools ? "bg-canvas text-ink" : ""}`}><MoreHorizontal size={18} /></button>
            <button type="button" aria-label={ui("Tapşırıq əlavə et")} title={ui("Tapşırıq əlavə et")} onClick={() => onAddTask(day)} className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-ink text-white md:border md:border-line-strong md:bg-white md:text-ink transition hover:opacity-90"><Plus size={17} /></button>
          </div>
        </div>

        {tools && mode === "day" && (
          <div className="mt-3 flex flex-col gap-3 rounded-2xl bg-canvas p-3 text-[13px] text-ink-2 sm:p-4">
            <div className="flex flex-wrap items-center gap-2">
              <FastForward size={15} className="shrink-0 text-ink-3" />
              <span className="min-w-0 flex-1 basis-44">{rest.length ? ui(`Qalan ${rest.length} işimi irəli çək`) : ui("İrəli çəkiləcək işiniz yoxdur")}</span>
              {[15, 30, 60].map((m) => <button key={m} type="button" disabled={busy || !rest.length} onClick={() => run(onShift(rest.map((t) => t.id), m))} className={`${btn} bg-white`}>+{ui(m === 60 ? "1 saat" : `${m} dəq`)}</button>)}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Copy size={15} className="shrink-0 text-ink-3" />
              <span className="min-w-0 flex-1 basis-44">{ui("Bu günün işlərimi başqa günə kopyala")}</span>
              <input type="date" aria-label={ui("Hansı günə")} value={copyTo} onChange={(e) => setCopyTo(e.target.value)} className="h-9 rounded-xl border border-line bg-white px-2.5 text-[13px] text-ink" />
              <button type="button" disabled={busy || !toCopy.length || !copyTo || copyTo === day} onClick={() => run(onCopyDay(toCopy.map((t) => t.id), copyTo).then(() => setDay(copyTo)))} className={`${btn} bg-white`}>{ui("Kopyala")}</button>
            </div>
            <label className="flex flex-wrap items-center gap-2">
              <BatteryMedium size={15} className="shrink-0 text-ink-3" />
              <span className="min-w-0 flex-1 basis-44">{ui("Günlük enerji limiti")}</span>
              <input key={energyLimit ?? 0} type="number" min={0} max={200} placeholder={ui("Yoxdur")} defaultValue={energyLimit ?? ""} onBlur={(e) => { const n = Math.round(+e.target.value) || null; if (n !== energyLimit) onEnergyLimit(n && n > 0 ? n : null); }} className="h-9 w-24 rounded-xl border border-line bg-white px-2.5 text-[13px] text-ink tabular" />
            </label>
          </div>
        )}

        {mode !== "month" ? (
          <div className="mt-3 flex items-center gap-0.5 sm:gap-1">
            <button type="button" aria-label={ui("Əvvəlki həftə")} onClick={() => go(-1)} className="grid h-10 w-7 shrink-0 place-items-center rounded-lg text-ink-3 hover:bg-canvas hover:text-ink"><ChevronLeft size={17} /></button>
            <div className="grid flex-1 grid-cols-7">
              {week.map((k) => {
                const on = k === day, items = byDay.get(k) || [];
                return (
                  <button key={k} type="button" data-drop={`day:${k}`} aria-pressed={on} aria-label={dateText({ weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }, dayDate(k))} onClick={() => { setDay(k); setMode("day"); }}
                    className={`flex flex-col items-center rounded-2xl py-2 transition ${hot(`day:${k}`) || "hover:bg-canvas"}`}>
                    <span className="text-[12.5px] text-ink-3">{uiWeekday(dayDate(k))}</span>
                    <span className={`mt-1 grid h-9 w-9 place-items-center rounded-full text-[15px] font-medium tabular ${on ? "bg-lilac-deep text-white" : k === today ? "text-lilac-ink ring-1 ring-lilac-deep/50" : "text-ink"}`}>{+k.slice(8)}</span>
                    <span className="mt-1.5 flex h-1.5 gap-0.5">{items.slice(0, 4).map((t) => <span key={t.id} className={`h-1.5 w-1.5 rounded-full ${DOT[colorOf(t)]} ${isOpen(t) ? "" : "opacity-35"}`} />)}</span>
                  </button>
                );
              })}
            </div>
            <button type="button" aria-label={ui("Növbəti həftə")} onClick={() => go(1)} className="grid h-10 w-7 shrink-0 place-items-center rounded-lg text-ink-3 hover:bg-canvas hover:text-ink"><ChevronRight size={17} /></button>
          </div>
        ) : (
          <div className="mt-3">
            <div className="flex items-center justify-between">
              <button type="button" aria-label={ui("Əvvəlki ay")} onClick={() => go(-1)} className={square}><ChevronLeft size={17} /></button>
              <button type="button" aria-label={ui("Növbəti ay")} onClick={() => go(1)} className={square}><ChevronRight size={17} /></button>
            </div>
            <div className="grid grid-cols-7">
              {week.map((k) => <span key={k} className="pb-1 text-center text-[12.5px] text-ink-3">{uiWeekday(dayDate(k))}</span>)}
              {month.map((k) => {
                const items = byDay.get(k) || [], inside = k.slice(0, 7) === day.slice(0, 7);
                return (
                  <button key={k} type="button" onClick={() => { setDay(k); setMode("day"); }} aria-label={`${dateText({ day: "numeric", month: "long", timeZone: "UTC" }, dayDate(k))}: ${items.length}`}
                    className={`flex min-h-[62px] min-w-0 flex-col items-center gap-1 border-t border-line py-1.5 transition hover:bg-canvas sm:min-h-[92px] sm:items-stretch sm:px-1 ${inside ? "" : "opacity-40"}`}>
                    <span className={`grid h-7 w-7 place-items-center self-center rounded-full text-[13px] font-medium tabular ${k === today ? "bg-lilac-deep text-white" : "text-ink"}`}>{+k.slice(8)}</span>
                    <span className="flex max-w-[34px] flex-wrap justify-center gap-0.5 sm:hidden">{items.slice(0, 6).map((t) => <span key={t.id} className={`h-1.5 w-1.5 rounded-full ${DOT[colorOf(t)]}`} />)}</span>
                    {items.slice(0, 2).map((t) => <span key={t.id} className={`hidden truncate rounded px-1 text-left text-[11.5px] leading-[18px] sm:block ${FILL[colorOf(t)]} ${isOpen(t) ? "" : "line-through opacity-60"}`}>{t.title}</span>)}
                    {items.length > 2 && <span className="hidden text-center text-[11.5px] text-ink-3 sm:block">+{items.length - 2}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {mode === "week" && (
        <div className="flex flex-col">
          {week.map((k) => (
            <section key={k} data-drop={`day:${k}`} className={`grid grid-cols-[52px_1fr] gap-3 rounded-lg border-t border-line py-2.5 ${hot(`day:${k}`)}`}>
              <button type="button" onClick={() => { setDay(k); setMode("day"); }} className="self-start text-left">
                <span className={`block text-[13px] font-semibold ${k === today ? "text-lilac-ink" : "text-ink"}`}>{uiWeekday(dayDate(k))}</span>
                <span className="block text-[12.5px] text-ink-3 tabular">{+k.slice(8)}</span>
              </button>
              <div className="flex min-w-0 flex-col gap-0.5">
                {(byDay.get(k) || []).map((t) => (
                  <div key={t.id} style={drag?.id === t.id ? { transform: `translateY(${drag.y}px)` } : undefined} className={`flex min-h-9 items-center gap-2 ${drag?.id === t.id ? "pointer-events-none relative z-20 opacity-80" : ""}`}>
                    <span onPointerDown={(e) => startDrag(e, t)} aria-hidden="true" className={`grid h-7 w-7 shrink-0 cursor-grab touch-none select-none place-items-center rounded-full text-[13px] ${FILL[colorOf(t)]}`}>{t.icon ? <Emoji e={t.icon} size={18} /> : <GripVertical size={12} />}</span>
                    <button type="button" onClick={() => open(t)} className="flex min-w-0 flex-1 items-baseline gap-2 py-1 text-left text-[13.5px]">
                      <span className="shrink-0 text-ink-3 tabular">{drag?.id === t.id && drag.label ? drag.label : t.all_day ? ui("Bütün gün") : hm(t.due_at!)}</span>
                      <span className={`truncate font-medium text-ink ${isOpen(t) ? "" : "line-through opacity-50"}`}>{t.title}</span>
                    </button>
                  </div>
                ))}
                {!byDay.get(k)?.length && <button type="button" onClick={() => onAddTask(k)} className="min-h-9 text-left text-[13px] text-ink-3 hover:text-ink">{ui("Boşdur")}</button>}
              </div>
            </section>
          ))}
        </div>
      )}

      {mode === "day" && (
        <>
          {overdue.length > 0 && isToday && (
            <button type="button" onClick={() => onReplanOverdue(overdue)} className="-mb-2 inline-flex min-h-9 items-center gap-1.5 self-start rounded-xl px-2 text-[13px] font-medium text-rose-ink transition hover:bg-rose/40">
              <RotateCcw size={14} /> {ui(`Gecikən ${overdue.length} işi sabaha keçir`)}
            </button>
          )}
          {(energyLimit || energy > 0) && (
            <div className="flex items-center gap-2.5 text-[13px] text-ink-2">
              <BatteryMedium size={16} className="shrink-0 text-ink-3" />
              <span className="shrink-0">{ui("Günün yükü")} <b className="font-semibold text-ink tabular">{energy}{energyLimit ? ` / ${energyLimit}` : ""}</b></span>
              {energyLimit ? (
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-canvas"><span className={`block h-full rounded-full ${energy > energyLimit ? "bg-rose-deep" : energy > energyLimit * 0.8 ? "bg-peach-deep" : "bg-mint-deep"}`} style={{ width: `${Math.min(100, (energy / energyLimit) * 100)}%` }} /></span>
              ) : null}
              {energyLimit && energy > energyLimit ? <span className="shrink-0 font-medium text-rose-ink">{ui("Limitdən çoxdur")}</span> : null}
            </div>
          )}

          {(allDay.length > 0 || drag) && (
            <div data-drop="allday" className={`rounded-2xl transition ${hot("allday")}`}>
              <h3 className="text-[12.5px] font-medium text-ink-3">{ui("Bütün gün")}</h3>
              {allDay.map(line)}
              {!allDay.length && <div className="py-2 text-[13px] text-ink-3">{ui("Saatsız etmək üçün bura buraxın")}</div>}
            </div>
          )}

          <div>
            {timed.length === 0 ? (
              <div data-drop="after:09:00" className={`flex flex-col items-center gap-3 rounded-2xl py-9 text-center ${hot("after:09:00") || "bg-canvas"}`}>
                <div>
                  <div className="text-[15px] font-semibold text-ink">{ui("Bu günə saatlı iş yoxdur")}</div>
                  <p className="mt-0.5 text-[13px] text-ink-3">{ui("Tapşırıq əlavə edin və ya aşağıdakı siyahıdan bura sürüşdürün.")}</p>
                </div>
                <button type="button" onClick={() => onAddTask(day)} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-ink px-3.5 text-[13px] font-medium text-white hover:opacity-90"><Plus size={14} /> {ui("Tapşırıq əlavə et")}</button>
              </div>
            ) : (
              <div className="flex flex-col">
                {timed.map((t, i) => {
                  const dur = t.duration_min || 30, start = +new Date(t.due_at!), end = start + dur * 60e3, done = t.status === "done", held = drag?.id === t.id;
                  const next = timed[i + 1], gap = next ? Math.round((+new Date(next.due_at!) - end) / 60e3) : 0;
                  const nowHere = isToday && now < start && (i === 0 || now >= +new Date(timed[i - 1].due_at!));
                  const after = dayKey(end) === day ? hm(end) : "23:30";
                  return (
                    <div key={t.id} data-drop={`after:${after}`} className={`rounded-2xl ${drag && drag.over === `after:${after}` ? "bg-lilac/60" : ""}`}>
                      {nowHere && nowLine}
                      <div style={held ? { transform: `translateY(${drag!.y}px)` } : undefined} className={`flex items-center gap-3.5 py-1.5 ${held ? "pointer-events-none relative z-20 opacity-85" : ""}`}>
                        <div className="flex w-[44px] shrink-0 flex-col justify-between self-stretch py-1 text-right text-[12.5px] font-medium text-ink-3 tabular">
                          <span>{hm(start)}</span>
                          {dur >= 45 && <span className="opacity-65">{hm(end)}</span>}
                        </div>
                        {/* the handle: drag up and down for the time, or press the arrow keys */}
                        <button
                          type="button" onPointerDown={(e) => startDrag(e, t)} onClick={() => open(t)}
                          onKeyDown={(e) => { if ((e.key === "ArrowUp" || e.key === "ArrowDown") && isOpen(t)) { e.preventDefault(); nudge(t, e.key === "ArrowUp" ? -1 : 1); } }}
                          aria-label={`${t.title}, ${hm(start)}. ${ui("Vaxtı dəyişmək üçün sürüşdürün və ya ox düymələrini basın")}`}
                          style={{ height: Math.min(136, Math.max(46, Math.round(dur * 1.05))) }}
                          className={`grid w-10 shrink-0 touch-none select-none place-items-center rounded-full text-[17px] ${done ? "bg-canvas opacity-70" : FILL[colorOf(t)]} ${isOpen(t) ? "cursor-grab active:cursor-grabbing" : ""}`}
                        >
                          {t.icon ? <Emoji e={t.icon} size={24} /> : <GripVertical size={15} />}
                        </button>
                        <button type="button" onClick={() => open(t)} className="min-w-0 flex-1 py-1 text-left">
                          <span className={`flex items-center gap-1.5 text-[12.5px] tabular ${held ? "font-semibold text-lilac-ink" : "text-ink-3"}`}>
                            {held ? drag!.label : `${hm(start)}–${hm(end)} (${durText(dur)})`} {t.rule && <Repeat size={12} aria-label={ui("Təkrarlanır")} />}
                          </span>
                          <span className={`block text-[15px] font-medium text-ink [overflow-wrap:anywhere] ${done ? "line-through opacity-45" : ""}`}>{t.title}</span>
                          <span className="mt-0.5 flex flex-wrap items-center gap-x-2.5 text-[12.5px] text-ink-3">
                            {t.sub_total ? <span className="inline-flex items-center gap-1 tabular"><ListChecks size={12} /> {t.sub_done}/{t.sub_total}</span> : null}
                            <span>{names(t)}</span>
                          </span>
                        </button>
                        {tick(t)}
                      </div>
                      {gap >= 15 && (
                        <button type="button" onClick={() => onAddTask(day, after)} className="group flex min-h-9 w-full items-center gap-3.5 text-left text-[12.5px] text-ink-3 hover:text-ink">
                          <span className="w-[44px] shrink-0" />
                          <span className="flex w-10 shrink-0 justify-center"><span className="h-6 w-[2px] rounded bg-line-strong" /></span>
                          <span><span className="font-medium">{durText(gap)}</span> {ui("boş vaxt")}</span>
                          <Plus size={13} className="opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100" />
                        </button>
                      )}
                    </div>
                  );
                })}
                {isToday && now >= +new Date(timed[timed.length - 1].due_at!) && nowLine}
              </div>
            )}
          </div>

          <div data-drop="inbox" className={`border-t border-line pt-5 ${hot("inbox")}`}>
            <h3 className="text-[15px] font-semibold text-ink">{ui("Tarixsiz işlər")} <span className="ml-0.5 text-[13px] font-normal text-ink-3 tabular">{inbox.length}</span></h3>
            <div className="mt-1 flex flex-col">
              {inbox.map(line)}
              {!inbox.length && <div className="py-2 text-[13px] text-ink-3">{ui("Zamanı təyin edilməmiş tapşırıq yoxdur")}</div>}
            </div>
          </div>

          <Habits selectedKey={day} />
        </>
      )}
    </div>
  );
}
