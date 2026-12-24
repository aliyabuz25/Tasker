"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { AlertTriangle, Bell, Check, BatteryMedium, ChevronDown, Flag, Pencil, Plus, Repeat, Users, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { type ApiMember } from "@/lib/api";
import { ReminderAdder, ReminderList } from "@/components/Reminders";
import { tChat } from "@/lib/chat";
import { remindersOf, type Reminder } from "@/lib/reminders";
import { DOT, ENERGY, ruleText, type Color } from "@/lib/tasks";
import { Emoji } from "@/components/ui/Emoji";
import { ui } from "@/lib/ui";
import { clock, dayText } from "@/lib/when";

const EASE = [0.22, 1, 0.36, 1] as const;
const STEPS_SHOWN = 4;

/** Leyla found several people with the same name and nobody is chosen yet. */
export const needsPick = (p: any) => Boolean(p?.ambiguous?.some((a: any) => !a.picked && !a.ids?.some((id: string) => p.assignee_ids?.includes(id))));

type Props = {
  card: any;
  members: ApiMember[];
  lang: string;
  busy: boolean;
  onAccept: () => void;
  onEdit: () => void;
  onDiscard: () => void;
  onPick: (name: string, id: string) => void;
  meId: string;
  onReminders: (list: Reminder[]) => void;
  onShow: (taskId: string) => void;
};

export function PlanCard({ card, members, lang, busy, onAccept, onEdit, onDiscard, onPick, meId, onReminders, onShow }: Props) {
  const C = tChat(lang);
  const reduce = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const p = card.proposal || {};
  const state = card.proposal_state;
  // a card from before the separation had only a reminder time; it is still due then
  const iso = p.due_at || p.remind_at;
  const start = iso ? new Date(iso) : null;
  const dur = p.duration_min || 30;
  const durText = dur < 60 ? `${dur} ${C.min}` : `${Math.floor(dur / 60)} ${C.hour}${dur % 60 ? ` ${dur % 60} ${C.min}` : ""}`;
  const name = (id: string) => members.find((m) => m.id === id)?.full_name || "";
  const people = (p.assignee_ids || []).map(name).filter(Boolean).join(", ");
  const reminders = remindersOf(p);
  // who can be reminded of this task: the people on it, and me
  const around = [...new Set<string>([...(p.assignee_ids || []), meId])].map((id) => ({ id, name: name(id) })).filter((x) => x.name);
  // whom the reminders reach, said only when somebody else is on the task
  const mineOnly = around.length === 1 && around[0].id === meId;
  const everyone = mineOnly ? [] : around.map((x) => x.id).filter((id) => !p.only_them || id !== meId || p.assignee_ids?.includes(meId));
  const steps: string[] = Array.isArray(p.subtasks) ? p.subtasks : [];
  const waiting = needsPick(p);

  const row = (icon: ReactNode, label: string, value: ReactNode) => (
    <div className="flex items-start gap-2">
      <span className="mt-[3px] shrink-0 text-ink-3" aria-hidden="true">{icon}</span>
      {label && <dt className="sr-only">{label}</dt>}
      <dd className="min-w-0 [overflow-wrap:anywhere]">{value}</dd>
    </div>
  );
  const step = (s: string, i: number) => (
    <li key={i} className="flex items-start gap-2">
      <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-lilac-deep/60" aria-hidden="true" />
      <span className="min-w-0 [overflow-wrap:anywhere]">{s}</span>
    </li>
  );

  return (
    <motion.article
      initial={reduce ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: state === "rejected" ? 0.55 : 1, y: 0 }}
      transition={{ duration: 0.32, ease: EASE, delay: reduce ? 0 : Math.min(p.batch_i || 0, 6) * 0.06 }}
      className="w-full max-w-[440px] shrink-0 self-start rounded-2xl border border-line-strong bg-white p-4 shadow-[0_10px_30px_-22px_rgba(35,33,43,.4)]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[12px] font-medium text-ink-3">{start ? dayText(start, lang) : C.noTime}</div>
          <h4 className="mt-1 font-display text-[15px] font-semibold leading-snug text-ink [overflow-wrap:anywhere]">
            {p.color && <span aria-hidden="true" className={`mr-1.5 inline-block h-2.5 w-2.5 rounded-full ${DOT[p.color as Color]}`} />}
            {p.icon && p.icon !== "✅" && <Emoji e={p.icon} size={20} className="mr-1.5 align-[-0.25em]" />}
            {p.title || card.body}
          </h4>
        </div>
        {state === "confirmed" && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-mint px-2.5 py-0.5 text-[12.5px] font-medium text-mint-ink"><Check size={12} /> {C.added}</span>
        )}
        {state === "rejected" && <span className="shrink-0 rounded-full bg-ink/[0.06] px-2.5 py-0.5 text-[12.5px] font-medium text-ink-3">{C.cancelled}</span>}
      </div>

      <div className="mt-1.5 text-[13.5px] font-semibold text-ink-2 tabular">
        {p.all_day ? ui("Bütün gün") : <>{start ? `${clock(start)}–${clock(new Date(start.getTime() + dur * 60e3))}` : <span className="font-medium text-ink-3">{durText}</span>}</>}
      </div>

      <dl className="mt-3 flex flex-col gap-1.5 text-[13px] leading-snug text-ink-2">
        {p.repeat && row(<Repeat size={13} />, ui("Təkrarlama"), ruleText(p.repeat))}
        {people && row(<Users size={13} />, C.people, people)}
        {(p.priority === "urgent" || p.priority === "high") &&
          row(<Flag size={13} />, C.priority, <span className={`font-semibold ${p.priority === "urgent" ? "text-rose-ink" : "text-butter-ink"}`}>{p.priority === "urgent" ? C.urgent : C.high}</span>)}
        {p.energy != null && row(<BatteryMedium size={13} />, ui("Nə qədər güc aparır?"), ui(ENERGY.find((e) => e.value === p.energy)?.label || ""))}
        {state === "pending" && (p.conflicts || []).map((c: any) => (
          <div key={c.task_id + c.user_id}>{row(<AlertTriangle size={13} className="text-butter-ink" />, "", <span className="text-butter-ink">{C.clash} {c.title} ({clock(new Date(c.due_at))})</span>)}</div>
        ))}
      </dl>

      {p.description && <p className="mt-3 whitespace-pre-line text-[13px] leading-relaxed text-ink-2 [overflow-wrap:anywhere]">{p.description}</p>}

      {steps.length > 0 && (
        <div className="mt-3 text-[13px] leading-snug text-ink-2">
          <ul className="flex flex-col gap-1.5">{steps.slice(0, STEPS_SHOWN).map(step)}</ul>
          <AnimatePresence initial={false}>
            {open && (
              <motion.div
                initial={reduce ? false : { height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={reduce ? undefined : { height: 0, opacity: 0 }}
                transition={{ duration: 0.28, ease: EASE }}
                className="overflow-hidden"
              >
                <ul className="flex flex-col gap-1.5 pt-1.5">{steps.slice(STEPS_SHOWN).map(step)}</ul>
              </motion.div>
            )}
          </AnimatePresence>
          {steps.length > STEPS_SHOWN && (
            <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="mt-1 inline-flex items-center gap-1 py-1 text-[12.5px] font-semibold text-ink-3 transition hover:text-ink">
              <ChevronDown size={13} className={`transition-transform duration-300 ${open ? "rotate-180" : ""}`} /> {open ? C.less : `+${steps.length - STEPS_SHOWN}`}
            </button>
          )}
        </div>
      )}

      {state === "pending" && (p.ambiguous || []).map((a: any) => (
        <div key={a.name} className="mt-3 flex flex-wrap items-center gap-1.5 text-[12.5px]">
          <span className="font-semibold text-ink-2">{C.which} {a.name}?</span>
          {a.ids.map((id: string) => {
            const on = p.assignee_ids?.includes(id);
            return (
              <button key={id} type="button" aria-pressed={on} disabled={busy} onClick={() => onPick(a.name, id)}
                className={`rounded-full border px-3 py-1 font-semibold transition ${on ? "border-lilac-deep/45 bg-lilac text-lilac-ink" : "border-line-strong text-ink-2 hover:text-ink"}`}>
                {name(id)}
              </button>
            );
          })}
        </div>
      ))}

      {/* the reminders of this task, apart from its own time */}
      {(reminders.length > 0 || state === "pending") && (
        <section aria-label={ui("Xatırlatmalar")} className="mt-3 flex flex-col gap-2 rounded-xl bg-lilac/25 px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <h5 className="flex items-center gap-1.5 text-[12.5px] font-semibold text-lilac-ink"><Bell size={13} /> {ui("Xatırlatmalar")}</h5>
            {state === "pending" && reminders.length < 10 && (
              <button type="button" disabled={busy} aria-expanded={adding} aria-label={ui(adding ? "Bağla" : "Xatırlatma əlavə et")} title={ui(adding ? "Bağla" : "Xatırlatma əlavə et")} onClick={() => setAdding((o) => !o)} className="-my-1 -mr-1 inline-flex min-h-7 min-w-7 justify-center items-center gap-1 text-[12.5px] font-semibold text-lilac-ink transition hover:opacity-75 disabled:opacity-40">
                {adding ? ui("Bağla") : reminders.length ? <Plus size={15} /> : <><Plus size={13} /> {ui("Xatırlatma əlavə et")}</>}
              </button>
            )}
          </div>
          {reminders.length ? (
            <ReminderList list={reminders} repeats={Boolean(p.repeat)} dueIso={p.all_day ? null : iso} lang={lang} nameOf={name} everyone={everyone} onRemove={state === "pending" ? (i) => onReminders(reminders.filter((_, k) => k !== i)) : undefined} />
          ) : (
            <p className="text-[12.5px] text-ink-3">{ui("Bu tapşırıq üçün xatırlatma yoxdur.")}</p>
          )}
          {adding && state === "pending" && <ReminderAdder dueIso={p.all_day ? null : iso} people={around} taken={reminders.map((r) => r.remind_at)} disabled={busy} onAdd={(r) => onReminders([...reminders, p.only_them && !r.user_ids ? { ...r, user_ids: around.map((x) => x.id) } : r])} />}
        </section>
      )}

      {state === "confirmed" && p.task_id && (
        <button type="button" onClick={() => onShow(p.task_id)} className="mt-3 inline-flex min-h-8 items-center text-[13px] font-semibold text-lilac-ink transition hover:opacity-75">{ui("Tapşırığı aç")}</button>
      )}
      {state === "pending" && (
        <div className="mt-3 flex flex-wrap items-center gap-1 border-t border-line-strong pt-3">
          <button type="button" disabled={busy || waiting} onClick={onAccept} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-lilac-deep px-4 text-[13px] font-semibold text-white transition hover:opacity-90 disabled:opacity-40">
            <Plus size={14} /> {C.add}
          </button>
          <button type="button" disabled={busy} onClick={onEdit} className="inline-flex h-9 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-semibold text-ink-2 transition hover:bg-ink/[0.05] hover:text-ink disabled:opacity-40">
            <Pencil size={13} /> {C.edit}
          </button>
          <button type="button" disabled={busy} onClick={onDiscard} className="ml-auto inline-flex h-9 items-center gap-1 rounded-full px-2.5 text-[13px] font-semibold text-ink-3 transition hover:text-rose-ink disabled:opacity-40">
            <X size={13} /> {C.cancel}
          </button>
        </div>
      )}
    </motion.article>
  );
}
