"use client";

import { AlarmClock, CalendarRange, Check, Pencil, X } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import { useState } from "react";
import { Emoji } from "@/components/ui/Emoji";
import { tChat } from "@/lib/chat";
import { programDates, programHours, type ProgramFields } from "@/lib/programs";
import { weekdayShort } from "@/lib/tasks";
import { ui } from "@/lib/ui";
import { everyText } from "@/lib/when";

const field = "h-11 w-full min-w-0 rounded-xl border border-line-strong bg-white px-3 text-[16px] text-ink outline-none focus:border-lilac-deep sm:text-[14px]";
const WEEK = [1, 2, 3, 4, 5, 6, 0];

/** when it is and how it rings, the same words on the card in the chat and on the page */
export function ProgramWhen({ p }: { p: ProgramFields }) {
  return (
    <div className="flex flex-col gap-1 text-[13px] text-ink-2 tabular">
      <span className="flex items-start gap-2"><CalendarRange size={14} className="mt-[2px] shrink-0 text-ink-3" aria-hidden="true" /> <span className="min-w-0">{programDates(p)} · {programHours(p)}</span></span>
      {p.start_time && (
        <span className="flex items-start gap-2"><AlarmClock size={14} className="mt-[2px] shrink-0 text-ink-3" aria-hidden="true" /> {p.step_min ? everyText("minute", p.step_min) : ui("Başlayanda bir xatırlatma")}</span>
      )}
    </div>
  );
}

export function ProgramEditor({ value, onChange }: { value: ProgramFields; onChange: (p: ProgramFields) => void }) {
  const set = (patch: Partial<ProgramFields>) => onChange({ ...value, ...patch });
  const days = value.weekdays?.length ? value.weekdays : WEEK;
  const label = "flex min-w-0 flex-col gap-1 text-[12.5px] font-medium text-ink-2";
  return (
    <div className="flex flex-col gap-3">
      <label className={label}>{ui("Proqramın adı")}
        <input value={value.title} maxLength={140} onChange={(e) => set({ title: e.target.value })} placeholder={ui("Məs: SSP sertifikatına hazırlıq")} className={field} />
      </label>
      <label className={label}>{ui("Məqsəd")}
        <textarea value={value.description || ""} maxLength={1000} rows={2} onChange={(e) => set({ description: e.target.value })} className={`${field} h-auto resize-none py-2.5`} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className={label}>{ui("Başlama")}<input type="date" value={value.start_day} onChange={(e) => e.target.value && set({ start_day: e.target.value, ...(e.target.value > value.end_day && { end_day: e.target.value }) })} className={field} /></label>
        <label className={label}>{ui("Bitmə")}<input type="date" value={value.end_day} min={value.start_day} onChange={(e) => e.target.value && set({ end_day: e.target.value })} className={field} /></label>
      </div>
      <div className={label}>{ui("Günlər")}
        <div className="grid grid-cols-7 gap-1">
          {WEEK.map((d) => {
            const on = days.includes(d);
            return (
              <button key={d} type="button" aria-pressed={on} onClick={() => { const next = on ? days.filter((x) => x !== d) : [...days, d]; if (next.length) set({ weekdays: next.length === 7 ? null : next }); }}
                className={`h-10 rounded-xl text-[12.5px] font-semibold transition ${on ? "bg-lilac text-lilac-ink" : "border border-line-strong text-ink-3"}`}>
                {weekdayShort(d)}
              </button>
            );
          })}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className={label}>{ui("Saatdan")}<input type="time" value={value.start_time || ""} onChange={(e) => set(e.target.value ? { start_time: e.target.value } : { start_time: null, end_time: null, step_min: null })} className={field} /></label>
        <label className={label}>{ui("Saata qədər")}<input type="time" value={value.end_time || ""} disabled={!value.start_time} onChange={(e) => set({ end_time: e.target.value || null, ...(!e.target.value && { step_min: null }) })} className={`${field} disabled:opacity-50`} /></label>
      </div>
      {value.start_time && value.end_time && (
        <label className={label}>{ui("Xatırlatma")}
          <select value={value.step_min || ""} onChange={(e) => set({ step_min: +e.target.value || null })} className={field}>
            <option value="">{ui("Başlayanda bir xatırlatma")}</option>
            {[...new Set([5, 10, 15, 20, 30, 60, ...(value.step_min ? [value.step_min] : [])])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{everyText("minute", n)}</option>)}
          </select>
        </label>
      )}
    </div>
  );
}

/** the program Leyla has prepared; saved only by its button */
export function ProgramCard({ card, lang, busy, onAccept, onChange, onDiscard }: { card: any; lang: string; busy: boolean; onAccept: () => void; onChange: (patch: any) => void; onDiscard: () => void }) {
  const C = tChat(lang), reduce = useReducedMotion(), p = card.proposal, state = card.proposal_state;
  const [editing, setEditing] = useState(false);
  const edit = editing && state === "pending";
  const soft = "inline-flex h-10 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-semibold transition disabled:opacity-40";
  return (
    <motion.article aria-label={ui("Proqram")} initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: state === "rejected" ? 0.55 : 1, y: 0 }} transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
      className="w-full max-w-[440px] shrink-0 self-start rounded-2xl border border-line-strong bg-white p-4">
      <div className="flex items-center justify-between gap-3 text-[12px] font-semibold text-lilac-ink">
        {ui("Komanda proqramı")}
        {state === "confirmed" && <span className="inline-flex items-center gap-1 rounded-full bg-mint px-2.5 py-0.5 text-mint-ink"><Check size={12} /> {ui("Yaradıldı")}</span>}
        {state === "rejected" && <span className="rounded-full bg-ink/[0.06] px-2.5 py-0.5 text-ink-3">{C.cancelled}</span>}
      </div>
      {edit ? <div className="mt-3"><ProgramEditor value={p} onChange={onChange} /></div> : (
        <>
          <h4 className="mt-1.5 font-display text-[16px] font-semibold leading-snug text-ink [overflow-wrap:anywhere]"><Emoji e={p.icon || "🎯"} size={20} className="mr-1.5 align-[-0.25em]" />{p.title}</h4>
          {p.description && <p className="mt-1 whitespace-pre-line text-[13px] leading-relaxed text-ink-2 [overflow-wrap:anywhere]">{p.description}</p>}
          <div className="mt-3"><ProgramWhen p={p} /></div>
          {state !== "rejected" && <p className="mt-2.5 text-[12.5px] text-ink-3">{ui("Komandada hamı görür və özü qoşulur.")}</p>}
        </>
      )}
      {state === "pending" && (
        <div className="mt-3 flex flex-wrap items-center gap-1 border-t border-line-strong pt-3">
          <button type="button" disabled={busy || !p.title?.trim()} onClick={onAccept} className="inline-flex h-10 items-center gap-1.5 rounded-full bg-lilac-deep px-4 text-[13px] font-semibold text-white transition hover:opacity-90 disabled:opacity-40"><Check size={14} /> {ui("Proqramı yarat")}</button>
          <button type="button" disabled={busy} aria-expanded={edit} onClick={() => setEditing((o) => !o)} className={`${soft} text-ink-2 hover:bg-ink/[0.05]`}>{edit ? <Check size={13} /> : <Pencil size={13} />} {edit ? ui("Oldu") : C.edit}</button>
          <button type="button" disabled={busy} onClick={onDiscard} className={`${soft} ml-auto text-ink-3 hover:text-rose-ink`}><X size={13} /> {C.cancel}</button>
        </div>
      )}
    </motion.article>
  );
}
