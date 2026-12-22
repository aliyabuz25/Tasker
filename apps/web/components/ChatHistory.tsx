"use client";

import { ChevronRight, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { ui } from "@/lib/ui";
import { clock, dayText, sameDay } from "@/lib/when";

export type Chat = { id: string; title: string; last_at: string; messages: number; pending: number };

/** Earlier conversations, newest first, under the day they were last used. */
export function ChatHistory({ lang, current, onOpen }: { lang: string; current: string | null; onOpen: (chat: Chat) => void }) {
  const [list, setList] = useState<Chat[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let on = true;
    api<Chat[]>("GET", "/chats").then((r) => on && setList(r), () => on && setFailed(true));
    return () => { on = false; };
  }, []);

  if (failed) return <p role="alert" className="text-[14px] text-rose-ink">{ui("Söhbətlər yüklənmədi.")}</p>;
  if (!list) return <Loader2 size={18} className="animate-spin text-ink-3" aria-hidden="true" />;
  if (!list.length) return <p className="text-[14px] leading-relaxed text-ink-3">{ui("Hələ söhbət yoxdur. Yazdığınız hər söhbət burada qalır.")}</p>;

  const day = (d: Date) => (sameDay(d, new Date(Date.now() - 864e5)) ? ui("Dünən") : dayText(d, lang));
  return (
    <div className="flex flex-col">
      {list.map((c, i) => {
        const at = new Date(c.last_at), head = !i || !sameDay(at, new Date(list[i - 1].last_at));
        return (
          <div key={c.id}>
            {head && <h3 className={`text-[12.5px] font-medium text-ink-3 ${i ? "mt-6" : ""}`}>{day(at)}</h3>}
            <button type="button" onClick={() => onOpen(c)} aria-current={c.id === current || undefined} className="flex w-full items-center gap-3 border-b border-line py-3 text-left transition hover:opacity-75">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14.5px] font-medium text-ink">{c.title}</span>
                <span className="mt-0.5 block text-[12.5px] text-ink-3 tabular">
                  {clock(at)}
                  {c.pending > 0 && <span className="ml-2 font-medium text-lilac-ink">{ui(`${c.pending} təsdiq gözləyir`)}</span>}
                </span>
              </span>
              <ChevronRight size={16} className="shrink-0 text-ink-3" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
