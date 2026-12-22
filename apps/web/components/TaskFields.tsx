"use client";

import * as Popover from "@radix-ui/react-popover";
import { Check, Plus, Repeat, X } from "lucide-react";
import { useState } from "react";
import { Emoji } from "@/components/ui/Emoji";
import { api } from "@/lib/api";
import { addDays, COLOR_NAME, COLORS, dayDate, dayKey, DOT, ENERGY, FILL, ruleText, weekdayShort, type Color, type Rule, type Scope } from "@/lib/tasks";
import { ui, uiLang } from "@/lib/ui";

const chip = (on: boolean) => `h-8 rounded-full border px-3 text-[12.5px] font-medium transition ${on ? "border-ink bg-ink text-white" : "border-line bg-white text-ink-2 hover:text-ink"}`;
const field = "h-9 rounded-xl border border-line bg-white px-2.5 text-[13px] text-ink outline-none focus:border-lilac-deep";
const ICONS = ["📋", "💼", "📞", "✉️", "👥", "📊", "💰", "🧾", "📦", "🛒", "🚚", "🔧", "🧹", "💻", "📝", "🎯", "🎨", "📣", "📸", "🎂", "🎓", "📚", "🩺", "💊", "🏃", "🧘", "🍽️", "☕", "✈️", "🚗", "🏠", "🔑", "🌱", "🐾", "⭐", "🔥", "🚀", "💡", "🤝", "🎉", "🏆", "📅", "🗂️", "🖨️", "🔒", "💳", "📈", "🎬", "🎵", "🎮", "⚽", "🏋️", "🚴", "🛌", "🧠", "❤️", "🍕", "🍎", "🎁", "👶", "🐶", "🌍", "☀️", "⚡", "💎", "💪"];

/** The round icon of a task: a tap opens icons and colours together. */
export function LookPicker({ icon, color, onIcon, onColor }: { icon: string; color: Color | null; onIcon: (v: string) => void; onColor: (v: Color | null) => void }) {
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button type="button" aria-label={ui("İkon və rəng")} title={ui("İkon və rəng")} className={`grid h-11 w-11 shrink-0 place-items-center rounded-full text-[19px] transition hover:opacity-80 ${FILL[color || "lilac"]}`}>
          {icon ? <Emoji e={icon} size={28} /> : <Plus size={16} />}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="start" sideOffset={6} collisionPadding={12} className="z-[70] w-[292px] rounded-2xl border border-line bg-sheet p-3 shadow-[0_16px_40px_-16px_rgba(20,16,35,0.35)]">
          <div className="flex items-center justify-between" role="group" aria-label={ui("Rəng")}>
            {COLORS.map((c) => (
              <button key={c} type="button" aria-label={ui(COLOR_NAME[c])} title={ui(COLOR_NAME[c])} aria-pressed={color === c} onClick={() => onColor(color === c ? null : c)}
                className={`grid h-9 w-9 place-items-center rounded-full text-white transition active:scale-95 ${DOT[c]}`}>
                {color === c && <Check size={16} strokeWidth={3} />}
              </button>
            ))}
          </div>
          <div className="mt-3 grid max-h-[220px] grid-cols-7 gap-0.5 overflow-y-auto" role="group" aria-label={ui("İkon")}>
            {ICONS.map((i) => (
              <button key={i} type="button" aria-label={i} aria-pressed={icon === i} onClick={() => onIcon(i)} className={`grid h-9 place-items-center rounded-lg transition hover:scale-110 ${icon === i ? "bg-lilac" : "hover:bg-canvas"}`}><Emoji e={i} size={26} /></button>
            ))}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function EnergyPicker({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  return (
    <div>
      <div className="mb-1.5 text-[12.5px] font-medium text-ink-3">{ui("Nə qədər güc aparır?")}</div>
      <div className="flex flex-wrap gap-1.5">
        {ENERGY.map((e) => (
          <button key={e.value} type="button" aria-pressed={value === e.value} onClick={() => onChange(value === e.value ? null : e.value)} className={chip(value === e.value)}>{ui(e.label)}</button>
        ))}
      </div>
    </div>
  );
}

/** How a task repeats. `from` is its day: the new rule starts from there. */
export function RepeatPicker({ value, from, onChange }: { value: Rule | null; from: string; onChange: (r: Rule | null) => void }) {
  const wd = dayDate(from || dayKey()).getUTCDay();
  const work = value?.every === "week" && value.weekdays?.join() === "1,2,3,4,5";
  const set = (patch: Partial<Rule>) => value && onChange({ ...value, ...patch });
  const start = (r: Rule) => onChange({ ...r, interval: 1, ...(value?.until ? { until: value.until } : value?.count ? { count: value.count } : {}) });
  const end = value?.until ? "until" : value?.count ? "count" : "never";
  return (
    <div>
      <div className="mb-1.5 flex items-center gap-1.5 text-[12.5px] font-medium text-ink-3"><Repeat size={12} /> {ui("Təkrarlama")}</div>
      <div className="flex flex-wrap gap-1.5">
        <button type="button" aria-pressed={!value} onClick={() => onChange(null)} className={chip(!value)}>{ui("Təkrarsız")}</button>
        <button type="button" aria-pressed={value?.every === "day"} onClick={() => start({ every: "day" })} className={chip(value?.every === "day")}>{ui("Hər gün")}</button>
        <button type="button" aria-pressed={work} onClick={() => start({ every: "week", weekdays: [1, 2, 3, 4, 5] })} className={chip(Boolean(work))}>{ui("Hər iş günü")}</button>
        <button type="button" aria-pressed={value?.every === "week" && !work} onClick={() => start({ every: "week", weekdays: [wd] })} className={chip(value?.every === "week" && !work)}>{ui("Hər həftə")}</button>
        <button type="button" aria-pressed={value?.every === "month"} onClick={() => start({ every: "month" })} className={chip(value?.every === "month")}>{ui("Hər ay")}</button>
        <button type="button" aria-pressed={value?.every === "year"} onClick={() => start({ every: "year" })} className={chip(value?.every === "year")}>{ui("Hər il")}</button>
      </div>
      {value && (
        <div className="mt-2.5 flex flex-col gap-2.5 rounded-2xl bg-canvas p-3">
          {value.every === "week" && (
            <div className="flex justify-between gap-1" role="group" aria-label={ui("Həftənin günləri")}>
              {[1, 2, 3, 4, 5, 6, 0].map((d) => {
                const days = value.weekdays || [wd], on = days.includes(d);
                return (
                  <button key={d} type="button" aria-pressed={on} onClick={() => { const next = on ? days.filter((x) => x !== d) : [...days, d]; if (next.length) set({ weekdays: next.sort((a, b) => a - b) }); }}
                    className={`grid h-9 min-w-0 flex-1 place-items-center rounded-lg text-[12px] font-medium transition ${on ? "bg-lilac-deep text-white" : "bg-white text-ink-2 hover:text-ink"}`}>
                    {weekdayShort(d)}
                  </button>
                );
              })}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 text-[13px] text-ink-2">
            <label className="flex items-center gap-2">
              {ui("Aralıq")}
              <input type="number" min={1} max={99} value={value.interval || 1} onChange={(e) => set({ interval: Math.min(99, Math.max(1, Math.round(+e.target.value) || 1)) })} className={`${field} w-16 tabular`} />
            </label>
            <label className="flex items-center gap-2">
              {ui("Bitir")}
              <select value={end} onChange={(e) => { const { until: _u, count: _c, ...r } = value; onChange(e.target.value === "until" ? { ...r, until: addDays(from || dayKey(), 30) } : e.target.value === "count" ? { ...r, count: 10 } : r); }} className={field}>
                <option value="never">{ui("Heç vaxt")}</option>
                <option value="until">{ui("Tarixdə")}</option>
                <option value="count">{ui("Dəfə sayı ilə")}</option>
              </select>
            </label>
            {end === "until" && <input type="date" aria-label={ui("Son gün")} min={from} value={value.until} onChange={(e) => e.target.value && set({ until: e.target.value })} className={field} />}
            {end === "count" && <input type="number" aria-label={ui("Dəfə sayı ilə")} min={2} max={400} value={value.count} onChange={(e) => set({ count: Math.min(400, Math.max(1, Math.round(+e.target.value) || 1)) })} className={`${field} w-20 tabular`} />}
          </div>
          <p className="text-[12.5px] text-ink-3">{ruleText(value)}</p>
        </div>
      )}
    </div>
  );
}

const SCOPES: [Scope, string][] = [["one", "Yalnız bu"], ["future", "Bu və sonrakılar"], ["all", "Hamısı"]];
/** Which days of a repeating task a change is for. */
export function ScopePicker({ value, onChange, disabled }: { value: Scope; onChange: (s: Scope) => void; disabled?: boolean }) {
  return (
    <div role="radiogroup" aria-label={ui("Dəyişiklik hansı günlərə aiddir?")} className="flex rounded-xl bg-canvas p-1">
      {SCOPES.map(([v, label]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} disabled={disabled} onClick={() => onChange(v)}
          className={`min-h-8 flex-1 rounded-lg px-1.5 text-[12.5px] font-medium transition ${value === v ? "bg-sheet text-ink shadow-[0_1px_3px_rgba(20,16,35,0.14)]" : "text-ink-3 hover:text-ink"}`}>
          {ui(label)}
        </button>
      ))}
    </div>
  );
}

/** Steps for this job from the AI. Nothing is saved until the person adds them. */
export function AiSteps({ title, description, have, onAdd }: { title: string; description?: string; have: string[]; onAdd: (steps: string[]) => Promise<void> | void }) {
  const [steps, setSteps] = useState<string[]>([]);
  const [hint, setHint] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function ask() {
    setBusy(true);
    setErr("");
    try {
      const r = await api<{ steps: string[] }>("POST", "/ai/steps", { title, description, hint, have: [...have, ...steps], lang: uiLang() });
      setSteps((s) => [...s, ...r.steps].slice(0, 12));
      setHint("");
      if (!r.steps.length) setErr(ui("Çatışmayan addım tapılmadı. Nə istədiyinizi yazın."));
    } catch (e: any) {
      setErr(e?.message || ui("Addımlar alınmadı"));
    } finally {
      setBusy(false);
    }
  }
  async function add() {
    setBusy(true);
    try { await onAdd(steps); setSteps([]); } finally { setBusy(false); }
  }
  return (
    <div className="mt-2">
      {steps.length > 0 && (
        <ul className="mb-2 flex flex-col gap-1 rounded-xl bg-lilac/40 p-2">
          {steps.map((s, i) => (
            <li key={s} className="flex items-center gap-2 pl-1.5 text-[13px] text-ink">
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{s}</span>
              <button type="button" aria-label={`${ui("Sil")}: ${s}`} onClick={() => setSteps(steps.filter((_, k) => k !== i))} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-ink-3 hover:text-rose-ink"><X size={14} /></button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        {(steps.length > 0 || err) && (
          <>
            <input value={hint} onChange={(e) => setHint(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (!busy) void ask(); } }} placeholder={ui("Məs: daha qısa, alış-verişi də əlavə et")} aria-label={ui("Süni intellektə istək")} className={`${field} w-full`} />
            {steps.length > 0 && <button type="button" disabled={busy} onClick={add} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-ink px-3 text-[12.5px] font-semibold text-white transition hover:opacity-90 disabled:opacity-50">
              <Plus size={14} /> {ui(`${steps.length} addımı əlavə et`)}
            </button>}
          </>
        )}
        <button type="button" disabled={busy || !title.trim()} onClick={ask} className="inline-flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-[12.5px] font-semibold text-lilac-ink transition hover:bg-lilac/50 disabled:opacity-50">
          {busy ? ui("Hazırlanır…") : steps.length ? ui("Yenə təklif et") : ui("AI ilə addımlara böl")}
        </button>
      </div>
      {err && <p className="mt-1.5 text-[12.5px] text-rose-ink">{err}</p>}
    </div>
  );
}
