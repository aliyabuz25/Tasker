"use client";

import { motion, useReducedMotion } from "framer-motion";
import { Bell, Check, ListTodo, Pencil, Users, X } from "lucide-react";
import { useState } from "react";
import { ReminderFields, ReminderList } from "@/components/Reminders";
import { type ApiMember } from "@/lib/api";
import { tChat } from "@/lib/chat";
import { remindersOf } from "@/lib/reminders";
import { Emoji } from "@/components/ui/Emoji";
import { ui } from "@/lib/ui";

type Props = {
  card: any;
  members: ApiMember[];
  lang: string;
  busy: boolean;
  waiting: boolean;
  onAccept: () => void;
  onMakeTask: () => void;
  onChange: (patch: any) => void;
  onDiscard: () => void;
  onPick: (name: string, id: string) => void;
};

/** A reminder is not a task: no deadline, no length, no steps. It only says what, when and to whom. */
export function ReminderCard({ card, members, lang, busy, waiting, onAccept, onMakeTask, onChange, onDiscard, onPick }: Props) {
  const C = tChat(lang);
  const reduce = useReducedMotion();
  const [editing, setEditing] = useState(false);
  const p = card.proposal || {};
  const state = card.proposal_state;
  const list = remindersOf(p);
  const ids: string[] = p.assignee_ids || [];
  const name = (id: string) => members.find((m) => m.id === id)?.full_name || "";
  const people = ids.map(name).filter(Boolean).join(", ");
  const edit = editing && state === "pending";

  return (
    <motion.article
      aria-label={C.reminder}
      initial={reduce ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: state === "rejected" ? 0.55 : 1, y: 0 }}
      transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1], delay: reduce ? 0 : Math.min(p.batch_i || 0, 6) * 0.06 }}
      className="w-full max-w-[440px] shrink-0 self-start rounded-2xl border border-lilac-deep/45 bg-lilac/25 p-4"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-lilac-ink"><Bell size={13} /> {C.reminder}</span>
        {state === "confirmed" && <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-mint px-2.5 py-0.5 text-[12.5px] font-medium text-mint-ink"><Check size={12} /> {ui("Quruldu")}</span>}
        {state === "rejected" && <span className="shrink-0 rounded-full bg-ink/[0.06] px-2.5 py-0.5 text-[12.5px] font-medium text-ink-3">{C.cancelled}</span>}
      </div>

      {edit ? (
        <input value={p.title || ""} maxLength={140} onChange={(e) => onChange({ title: e.target.value })} aria-label={C.reminder}
          className="mt-1.5 w-full border-0 border-b border-line-strong bg-transparent pb-1 font-display text-[15px] font-semibold text-ink outline-none focus:border-lilac-deep" />
      ) : (
        <h4 className="mt-1.5 font-display text-[15px] font-semibold leading-snug text-ink [overflow-wrap:anywhere]">
          {p.icon && p.icon !== "🔔" && <Emoji e={p.icon} size={20} className="mr-1.5 align-[-0.25em]" />}
          {p.title || card.body}
        </h4>
      )}
      {p.task_title && (
        <div className="mt-1 flex items-start gap-1.5 text-[12.5px] text-ink-2">
          <ListTodo size={13} className="mt-[2px] shrink-0 text-ink-3" aria-hidden="true" /> <span className="min-w-0 [overflow-wrap:anywhere]">{ui("Tapşırıq")}: {p.task_title}</span>
        </div>
      )}
      {p.instead && state !== "rejected" && <p className="mt-1 text-[12.5px] text-ink-2">{ui("Əvvəlki xatırlatmanı əvəz edir")}</p>}
      {p.description && <p className="mt-1.5 whitespace-pre-line text-[13px] leading-relaxed text-ink-2 [overflow-wrap:anywhere]">{p.description}</p>}

      <div className="mt-3">{edit ? <ReminderFields list={list} onChange={(reminders) => onChange({ reminders })} /> : <ReminderList list={list} lang={lang} />}</div>

      {edit ? (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="text-[12.5px] text-ink-3">{ui("Kimə")}:</span>
          {members.map((m) => {
            const sel = ids.includes(m.id);
            return (
              <button key={m.id} type="button" aria-pressed={sel} onClick={() => { if (!sel || ids.length > 1) onChange({ assignee_ids: sel ? ids.filter((x) => x !== m.id) : [...ids, m.id] }); }}
                className={`rounded-full border px-2.5 py-1 text-[12px] font-semibold transition ${sel ? "border-lilac-deep/50 bg-lilac text-lilac-ink" : "border-line-strong text-ink-2 hover:text-ink"}`}>
                {m.full_name}
              </button>
            );
          })}
        </div>
      ) : people && (
        <div className="mt-2.5 flex items-start gap-2 text-[13px] text-ink-2">
          <Users size={13} className="mt-[3px] shrink-0 text-ink-3" aria-hidden="true" /> <span className="min-w-0 [overflow-wrap:anywhere]">{people}</span>
        </div>
      )}

      {state === "pending" && !edit && (p.ambiguous || []).map((a: any) => (
        <div key={a.name} className="mt-3 flex flex-wrap items-center gap-1.5 text-[12.5px]">
          <span className="font-semibold text-ink-2">{C.which} {a.name}?</span>
          {a.ids.map((id: string) => (
            <button key={id} type="button" aria-pressed={ids.includes(id)} disabled={busy} onClick={() => onPick(a.name, id)}
              className={`rounded-full border px-3 py-1 font-semibold transition ${ids.includes(id) ? "border-lilac-deep/50 bg-lilac text-lilac-ink" : "border-line-strong text-ink-2 hover:text-ink"}`}>
              {name(id)}
            </button>
          ))}
        </div>
      ))}

      {state === "pending" && (
        <div className="mt-3 flex flex-wrap items-center gap-1 border-t border-line-strong pt-3">
          <button type="button" disabled={busy || waiting || !p.title?.trim()} onClick={onAccept} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-lilac-deep px-4 text-[13px] font-semibold text-white transition hover:opacity-90 disabled:opacity-40">
            <Bell size={13} /> {ui("Xatırlatmanı qur")}
          </button>
          <button type="button" disabled={busy} aria-expanded={edit} onClick={() => setEditing((o) => !o)} className="inline-flex h-9 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-semibold text-ink-2 transition hover:bg-ink/[0.05] hover:text-ink disabled:opacity-40">
            {edit ? <Check size={13} /> : <Pencil size={13} />} {edit ? ui("Oldu") : C.edit}
          </button>
          {!p.task_id && (
            <button type="button" disabled={busy || waiting} onClick={onMakeTask} className="inline-flex h-9 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-semibold text-ink-2 transition hover:bg-ink/[0.05] hover:text-ink disabled:opacity-40">
              <ListTodo size={13} /> {ui("Tapşırıq et")}
            </button>
          )}
          <button type="button" disabled={busy} onClick={onDiscard} className="ml-auto inline-flex h-9 items-center gap-1 rounded-full px-2.5 text-[13px] font-semibold text-ink-3 transition hover:text-rose-ink disabled:opacity-40">
            <X size={13} /> {C.cancel}
          </button>
        </div>
      )}
    </motion.article>
  );
}
