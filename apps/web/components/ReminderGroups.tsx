"use client";

import { ChevronDown, ListTodo, Trash2, Users } from "lucide-react";
import { useState } from "react";
import { type ReminderGroup } from "@/lib/reminders";
import { ui } from "@/lib/ui";
import { TimeChips } from "@/components/Reminders";
import { countText, gapText, leadText, rangeText, whenText } from "@/lib/when";

type Props = {
  groups: ReminderGroup[];
  dueIso?: string | null;
  /** shown inside this task: its name is not repeated */
  inTask?: string;
  meId?: string;
  onDelete: (id: string) => void;
  onOpenTask?: (id: string) => void;
};

/** Saved reminders, one line per reminder as it was set. */
export function ReminderGroups({ groups, dueIso, inTask, meId, onDelete, onOpenTask }: Props) {
  const [open, setOpen] = useState<string[]>([]);
  return (
    <ul className="flex flex-col divide-y divide-line">
      {groups.map((g) => {
        const times = g.times.map((t) => new Date(t));
        const key = g.series || g.id, shown = open.includes(key);
        const lead = g.count > 1 ? "" : leadText(g.remind_at, dueIso);
        const text = g.note && g.note !== (inTask ?? g.task_title) ? g.note : "";
        const others = inTask || g.people.length > 1 || (meId && g.user_id !== meId) ? g.people.join(", ") : "";
        return (
          <li key={g.series || g.id} className="flex items-start justify-between gap-2 py-2.5">
            <div className="min-w-0 flex-1 text-[12.5px] leading-snug text-ink-2 [overflow-wrap:anywhere]">
              {!inTask && (text || !g.task_id) && <div className="whitespace-pre-line text-[14px] font-medium text-ink">{text || ui("Xatırlatma")}</div>}
              {!inTask && g.task_id && (
                <button type="button" onClick={() => onOpenTask?.(g.task_id!)} className={`inline-flex items-start gap-1.5 text-left font-semibold underline-offset-2 hover:underline ${text ? "text-ink-2" : "text-[13.5px] text-ink"}`}>
                  <ListTodo size={13} className="mt-[3px] shrink-0 text-ink-3" aria-hidden="true" /> {g.task_title}
                </button>
              )}
              <div className={`tabular ${inTask ? "text-[14px] font-medium text-ink" : ""}`}>
                {g.count > 1 ? rangeText(times) : whenText(g.remind_at)}
                {lead && <span className="font-normal text-ink-3"> · {lead}</span>}
              </div>
              {g.count > 1 && (
                <button type="button" aria-expanded={shown} onClick={() => setOpen((o) => (shown ? o.filter((k) => k !== key) : [...o, key]))} className="inline-flex items-center gap-1 text-left text-ink-3 tabular transition hover:text-ink">
                  {[gapText(times), countText(times)].filter(Boolean).join(" · ")} <ChevronDown size={13} className={`shrink-0 transition-transform ${shown ? "rotate-180" : ""}`} aria-hidden="true" />
                </button>
              )}
              {g.count > 1 && shown && <TimeChips times={times} />}
              {(Boolean(g.nag) || g.sound === "silent") && <div className="text-ink-3">{[g.nag && ui("Cavab verənə qədər çalır"), g.sound === "silent" && ui("Səssiz")].filter(Boolean).join(" · ")}</div>}
              {inTask && text && <div>{text}</div>}
              {others && <div className="mt-0.5 flex items-start gap-1.5"><Users size={12} className="mt-[3px] shrink-0 text-ink-3" aria-hidden="true" /> {others}</div>}
            </div>
            <button type="button" onClick={() => onDelete(g.id)} aria-label={ui("Xatırlatmanı sil")} title={ui("Xatırlatmanı sil")} className="grid h-8 w-8 shrink-0 place-items-center rounded-xl text-ink-3 transition hover:bg-rose/25 hover:text-rose-ink">
              <Trash2 size={14} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
