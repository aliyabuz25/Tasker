"use client";

import { BellRing } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { fromBakuInput, playAlarmSound, toBakuInput, type AlarmSound } from "@/lib/alarms";
import { api, type ApiTask } from "@/lib/api";
import { pushState } from "@/lib/push";
import { ui } from "@/lib/ui";

/** ring: the reminder on the server that rang; without it the task itself is starting now. */
export type Alarm = { ring?: string; task_id: string | null; title: string; subtitle: string; sound: AlarmSound; nag: boolean };
type Props = { tasks: ApiTask[]; meId: string; onOpenTask: (t: ApiTask) => void; onChanged: () => void; onError: (e: unknown) => void };

/** The socket lives in App; it hands over what it hears as window events. */
export const tellAlarms = (what: "ring" | "off" | "sync", detail?: unknown) => window.dispatchEvent(new CustomEvent("tasker-alarm", { detail: { what, detail } }));

const keyOf = (a: Alarm) => a.task_id || a.ring || a.title;
const RERING = 15_000, RERING_FOR = 4 * 60_000;

export function AlarmCenter({ tasks, meId, onOpenTask, onChanged, onError }: Props) {
  const [list, setList] = useState<Alarm[]>([]);
  const [busy, setBusy] = useState(false);
  const rang = useRef(new Map<string, number>());   // task → when it last rang here

  const show = useCallback((a: Alarm) => {
    if (a.task_id) rang.current.set(a.task_id, Date.now());
    setList((l) => [a, ...l.filter((x) => keyOf(x) !== keyOf(a))]);
    playAlarmSound(a.sound);
    if (!document.hidden || !("Notification" in window) || Notification.permission !== "granted") return;
    pushState().then((s) => { if (s !== "on" || !a.ring) new Notification(a.title, { body: a.subtitle, tag: "ring-" + keyOf(a), silent: a.sound === "silent" }); }).catch(() => {});
  }, []);

  // what rang while the app was closed or without a connection, and what another device has answered since
  const sync = useCallback(async () => {
    const open = await api<Alarm[]>("GET", "/reminders/ringing").catch(() => null);
    if (open) setList((l) => [...open, ...l.filter((x) => !x.ring && !open.some((o) => keyOf(o) === keyOf(x)))]);
  }, []);

  useEffect(() => {
    sync();
    const hear = (e: Event) => {
      const { what, detail } = (e as CustomEvent).detail;
      if (what === "ring") show(detail);
      else if (what === "off") setList((l) => l.filter((x) => !x.ring || !detail.rings.includes(x.ring)));
      else sync();
    };
    const back = () => { if (!document.hidden) sync(); };
    window.addEventListener("tasker-alarm", hear);
    document.addEventListener("visibilitychange", back);
    return () => { window.removeEventListener("tasker-alarm", hear); document.removeEventListener("visibilitychange", back); };
  }, [show, sync]);

  // my own tasks say when they start, unless a reminder has just done so
  useEffect(() => {
    const check = () => {
      const now = Date.now();
      for (const t of tasks) {
        if (!t.due_at || t.all_day || t.status === "done" || t.status === "cancelled" || !t.assignees.some((a) => a.user_id === meId)) continue;
        const late = now - +new Date(t.due_at);
        if (late < 12_000 || late > 75_000 || now - (rang.current.get(t.id) || 0) < 150_000) continue;
        show({ task_id: t.id, title: t.title, subtitle: `${ui("İndi başlayır")} | ${toBakuInput(t.due_at).slice(11)}`, sound: "nudge", nag: false });
      }
    };
    const id = setInterval(check, 10_000);
    return () => clearInterval(id);
  }, [tasks, meId, show]);

  // an insistent alarm keeps sounding; the server starts it again every few minutes until it is answered
  const loud = list.find((a) => a.nag), loudKey = loud && keyOf(loud), loudSound = loud?.sound;
  useEffect(() => {
    if (!loudKey) return;
    const from = Date.now();
    const id = setInterval(() => { if (Date.now() - from > RERING_FOR) clearInterval(id); else playAlarmSound(loudSound); }, RERING);
    return () => clearInterval(id);
  }, [loudKey, loudSound]);

  async function answer(items: Alarm[], body: { action: "ok" | "done" | "snooze"; minutes?: number; until?: string }) {
    setBusy(true);
    try {
      for (const a of items) {
        if (a.ring) await api("POST", `/reminders/${a.ring}/answer`, body);
        else if (body.action === "done") await api("PATCH", `/tasks/${a.task_id}`, { status: "done" });
        else if (body.action === "snooze") await api("POST", "/reminders", { task_id: a.task_id, user_ids: [meId], remind_at: body.until || new Date(Date.now() + body.minutes! * 60e3).toISOString() });
        setList((l) => l.filter((x) => keyOf(x) !== keyOf(a)));
      }
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
      sync();   // the server sends thirty at a time: after them come the next ones
      if (body.action !== "ok") onChanged();
    }
  }

  if (!list.length) return null;
  const [a, ...rest] = list, task = tasks.find((t) => t.id === a.task_id);
  const nextMorning = () => {   // the next 09:00
    const day = toBakuInput(new Date().toISOString()).slice(0, 10), today = fromBakuInput(`${day}T09:00`)!;
    return +new Date(today) > Date.now() ? today : new Date(+new Date(today) + 864e5).toISOString();
  };
  const soft = "min-h-9 rounded-lg bg-white/10 px-2.5 text-white transition hover:bg-white/20 disabled:opacity-50";
  return (
    <section role="alertdialog" aria-label={ui("Xatırlatma")} className="fixed left-1/2 top-4 z-[65] w-[min(94vw,440px)] -translate-x-1/2 rounded-2xl border border-white/15 bg-[#141414] text-white shadow-[0_20px_50px_-12px_rgba(0,0,0,0.55)]">
      <div className="flex items-start gap-3.5 px-4 py-3.5">
        <span className="mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/10"><BellRing size={18} aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <div className="line-clamp-3 text-[15px] font-semibold leading-snug [overflow-wrap:anywhere]">
            {task ? <button type="button" onClick={() => onOpenTask(task)} className="text-left underline-offset-2 hover:underline">{a.title}</button> : a.title}
          </div>
          <div className="mt-0.5 text-[12.5px] leading-snug text-white/75 tabular">{a.subtitle}{a.nag && <> · {ui("Cavab verənə qədər çalır")}</>}</div>
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[12.5px] font-medium">
            <button type="button" disabled={busy} onClick={() => answer([a], { action: "ok" })} className="min-h-9 rounded-lg bg-white px-3 font-semibold text-[#141414] transition hover:bg-white/90 disabled:opacity-50">{ui("Gördüm")}</button>
            {a.task_id && <button type="button" disabled={busy} onClick={() => answer([a], { action: "done" })} className={soft}>{ui("Tamamla")}</button>}
            <button type="button" disabled={busy} onClick={() => answer([a], { action: "snooze", minutes: 10 })} className={soft}>+{ui("10 dəq")}</button>
            <button type="button" disabled={busy} onClick={() => answer([a], { action: "snooze", minutes: 60 })} className={soft}>+{ui("1 saat")}</button>
            <button type="button" disabled={busy} onClick={() => answer([a], { action: "snooze", until: nextMorning() })} className={soft}>{ui("Səhər 09:00")}</button>
          </div>
        </div>
      </div>
      {rest.length > 0 && (
        <div className="border-t border-white/10 px-4 py-2.5 text-[12.5px]">
          <ul className="max-h-36 overflow-y-auto">
            {rest.map((x) => (
              <li key={keyOf(x)} className="flex items-center gap-2 py-1">
                <span className="min-w-0 flex-1 truncate">{x.title}</span>
                <span className="shrink-0 text-white/60 tabular">{x.subtitle.split(" | ").pop()}</span>
                <button type="button" disabled={busy} onClick={() => answer([x], { action: "ok" })} className="shrink-0 rounded-lg px-2 py-1 text-white/80 hover:bg-white/10">{ui("Gördüm")}</button>
              </li>
            ))}
          </ul>
          <button type="button" disabled={busy} onClick={() => answer(list, { action: "ok" })} className="mt-1 min-h-9 font-medium text-white/80 hover:text-white">{ui("Hamısını gördüm")} ({list.length})</button>
        </div>
      )}
    </section>
  );
}
