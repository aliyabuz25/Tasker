"use client";

import { Emoji } from "@/components/ui/Emoji";
import { Check, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { ReminderList } from "@/components/Reminders";
import { type ApiMember } from "@/lib/api";
import { tChat } from "@/lib/chat";
import { ScopePicker } from "@/components/TaskFields";
import { COLOR_NAME, DOT, ENERGY, ruleText, type Color, type Scope } from "@/lib/tasks";
import { dateText, ui } from "@/lib/ui";
import { whenText } from "@/lib/when";

type Props = { card: any; members: ApiMember[]; lang: string; busy: boolean; onApply: (body: { ids: string[]; scope?: Scope }) => void; onDiscard: () => void; onShow: (taskId: string) => void };
type Item = { id: string; title: string; from?: string | null; to?: string | null; all_day?: boolean; series?: boolean; ping?: boolean };

const PRIORITY: Record<string, string> = { low: "Aşağı", normal: "Normal", high: "Vacib", urgent: "Təcili" };
const STATUS: Record<string, string> = { todo: "Gözləyir", in_progress: "İcrada", review: "Yoxlamada" };
const length = (min: number) => ui(min % 60 === 0 ? `${min / 60} saat` : min > 60 ? `${Math.floor(min / 60)} saat, ${min % 60} dəq` : `${min} dəq`);

/** What will change on tasks that are already saved: the tasks, and under them only the fields that get a new value. */
export function ChangeCard({ card, members, lang, busy, onApply, onDiscard, onShow }: Props) {
  const C = tChat(lang);
  const p = card.proposal || {};
  const set = p.set || {};
  const items: Item[] = p.items || [];
  const pending = card.proposal_state === "pending";
  const [off, setOff] = useState<Set<string>>(new Set());   // the ones the person leaves out
  const [scope, setScope] = useState<Scope>(p.scope || "one");
  const chosen = items.filter((x) => !off.has(x.id));
  const when = (iso: string, x: Item) => (x.all_day ? dateText({ weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Baku" }, new Date(iso)) : whenText(iso, lang));
  const rows: [string, ReactNode][] = [];
  if (set.title) rows.push([ui("Yeni ad"), set.title]);
  if (set.assignee_ids) rows.push([ui("Kimə"), set.assignee_ids.map((id: string) => members.find((m) => m.id === id)?.full_name).filter(Boolean).join(", ")]);
  if (set.priority) rows.push([C.priority, ui(PRIORITY[set.priority])]);
  if (set.status) rows.push([ui("Status"), ui(STATUS[set.status])]);
  if (set.duration_min) rows.push([ui("Müddət"), length(set.duration_min)]);
  if (set.no_date) rows.push([ui("Tarix"), ui("Tarixsiz")]);
  if (typeof set.all_day === "boolean") rows.push([ui("Vaxt"), set.all_day ? ui("Bütün gün") : ui("Saatlı")]);
  if (set.icon) rows.push([ui("İkon"), <Emoji key="i" e={set.icon} size={22} />]);
  if ("color" in set) rows.push([ui("Rəng"), set.color ? <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${DOT[set.color as Color]}`} />{ui(COLOR_NAME[set.color as Color])}</span> : "–"]);
  if (set.energy != null) rows.push([ui("Güc"), ui(ENERGY.find((e) => e.value === set.energy)?.label || "")]);
  if ("repeat" in set) rows.push([ui("Təkrarlama"), set.repeat ? ruleText(set.repeat) : ui("Dayandırılacaq")]);
  if (set.subtasks?.length) rows.push([ui("Yeni addımlar"), set.subtasks.join("\n")]);
  if ("description" in set) rows.push([ui("Qeyd"), set.description || "–"]);

  return (
    <div className={`mt-2 w-full max-w-[440px] rounded-2xl border border-line-strong bg-white p-4 shadow-[0_10px_30px_-22px_rgba(35,33,43,.4)] ${card.proposal_state === "rejected" ? "opacity-55" : ""}`}>
      <ul className="flex flex-col gap-2">
        {items.map((x) => (
          <li key={x.id} className="flex items-start gap-2.5">
            {pending && items.length > 1 && (
              <input type="checkbox" aria-label={x.title} checked={!off.has(x.id)} disabled={busy} className="mt-1 h-4 w-4 shrink-0 accent-lilac-deep"
                onChange={() => setOff((s) => { const n = new Set(s); if (!n.delete(x.id)) n.add(x.id); return n; })} />
            )}
            <div className={`min-w-0 flex-1 ${off.has(x.id) ? "opacity-45" : ""}`}>
              <div className={`text-[14px] font-semibold text-ink [overflow-wrap:anywhere] ${p.action === "cancel" ? "line-through decoration-ink-3" : ""}`}>{x.title}</div>
              {(x.to || (x.from && p.action !== "update")) && (
                <div className="mt-0.5 text-[12.5px] text-ink-3 tabular">
                  {[x.from, x.to].filter(Boolean).map((d) => when(d as string, x)).join(" → ")}
                </div>
              )}
            </div>
            {!x.ping && !(p.action === "cancel" && card.proposal_state === "confirmed") && (
              <button type="button" onClick={() => onShow(x.id)} aria-label={`${ui("Göstər")}: ${x.title}`} className="-my-1 min-h-8 shrink-0 text-[12.5px] font-semibold text-lilac-ink transition hover:opacity-75">{ui("Göstər")}</button>
            )}
          </li>
        ))}
      </ul>
      {rows.length > 0 && (
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[13px]">
          {rows.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-ink-3">{k}</dt>
              <dd className="whitespace-pre-line text-ink [overflow-wrap:anywhere]">{v}</dd>
            </div>
          ))}
        </dl>
      )}
      {Array.isArray(set.reminders) && (
        <div className="mt-3 text-[13px]">
          {set.reminders.length ? <ReminderList list={set.reminders} lang={lang} nameOf={(id) => members.find((m) => m.id === id)?.full_name || ""} /> : <span className="text-ink-2">{ui("Bütün xatırlatmalar silinəcək")}</span>}
        </div>
      )}
      {pending && p.action !== "complete" && items.some((x) => x.series) && <div className="mt-3"><ScopePicker value={scope} onChange={setScope} disabled={busy} /></div>}
      {pending ? (
        <div className="mt-3 flex items-center gap-2">
          <button type="button" disabled={busy || !chosen.length} onClick={() => onApply({ ids: chosen.map((x) => x.id), ...(items.some((x) => x.series) && { scope }) })} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-lilac-deep px-4 text-[13px] font-semibold text-white transition hover:opacity-90 disabled:opacity-40">
            <Check size={14} /> {C.apply}{off.size > 0 ? ` (${chosen.length})` : ""}
          </button>
          <button type="button" disabled={busy} onClick={onDiscard} className="ml-auto inline-flex h-9 items-center gap-1 rounded-full px-2.5 text-[13px] font-semibold text-ink-3 transition hover:text-rose-ink disabled:opacity-40">
            <X size={14} /> {C.cancel}
          </button>
        </div>
      ) : (
        <div className="mt-3 text-[12.5px] font-medium text-ink-3">{card.proposal_state === "confirmed" ? C.applied : C.cancelled}</div>
      )}
    </div>
  );
}
