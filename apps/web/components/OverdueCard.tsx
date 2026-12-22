"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { ui } from "@/lib/ui";
import { whenText } from "@/lib/when";

type Item = { id: string; title: string; due_at: string; who?: string[]; done?: string; to?: string | null };
const ACTIONS: [string, string][] = [["reschedule", "Yenidən planla"], ["complete", "Tamamla"], ["inbox", "Tarixsiz"]];

/** Overdue tasks in the chat, each with its own decision. */
export function OverdueCard({ card, lang, onItems, onError }: { card: any; lang: string; onItems: (items: Item[]) => void; onError: (text: string) => void }) {
  const [busy, setBusy] = useState("");
  const items: Item[] = card.proposal.items || [];

  async function decide(id: string, action: string) {
    setBusy(id);
    onError("");
    try {
      const r = await api<any>("POST", `/tasks/${id}/replan`, { action, message_id: card.id });
      onItems(items.map((x) => (x.id === id ? { ...x, done: action, to: action === "reschedule" ? r.task.due_at : null } : x)));
    } catch (e: any) {
      onError(e?.message || ui("Xəta baş verdi"));
    } finally {
      setBusy("");
    }
  }

  return (
    <ul className="mt-2 flex flex-col divide-y divide-line rounded-2xl border border-line-strong bg-canvas px-3.5">
      {items.map((x) => (
        <li key={x.id} className="py-3">
          <div className="text-[14px] font-medium text-ink [overflow-wrap:anywhere]">{x.title}</div>
          <div className="text-[12.5px] text-ink-3 tabular">{whenText(x.due_at, lang)}{x.who?.length ? `, ${x.who.join(", ")}` : ""}</div>
          {x.done ? (
            <div className="mt-1 text-[12.5px] font-medium text-lilac-ink tabular">
              {x.done === "reschedule" && x.to ? `${ui("Yeni vaxt")}: ${whenText(x.to, lang)}` : x.done === "complete" ? ui("Tamamlandı") : x.done === "delete" ? ui("Silindi") : ui("Tarixsiz")}
            </div>
          ) : (
            <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
              {ACTIONS.map(([action, label]) => (
                <button key={action} type="button" disabled={!!busy} onClick={() => decide(x.id, action)} className="py-1 text-[12.5px] font-semibold text-lilac-deep transition hover:opacity-75 disabled:opacity-40">
                  {ui(label)}
                </button>
              ))}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
