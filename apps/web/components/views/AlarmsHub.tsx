"use client";

import { BellRing, Clock, Plus, Trash2, Volume2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, type ApiTask } from "@/lib/api";
import {
  fromBakuInput,
  getTaskAlarmPref,
  playAlarmSound,
  toBakuInput,
  type AlarmSound,
} from "@/lib/alarms";

type ReminderRow = {
  id: string;
  task_id: string | null;
  note: string | null;
  remind_at: string;
  sent_at: string | null;
};

type Props = {
  tasks: ApiTask[];
  onRefresh: () => Promise<void> | void;
  onSelectTask: (t: ApiTask) => void;
};

function fmtCountdown(iso: string): string {
  const diffMin = Math.round((new Date(iso).getTime() - Date.now()) / 60e3);
  if (diffMin < 0) return `${Math.abs(diffMin)} dəq gec`;
  if (diffMin === 0) return "İndi";
  if (diffMin < 60) return `${diffMin} dəq qalıb`;
  const h = Math.floor(diffMin / 60);
  const m = diffMin % 60;
  if (h < 24) return m ? `${h} saat ${m} dəq qalıb` : `${h} saat qalıb`;
  return `${Math.round(h / 24)} gün qalıb`;
}

function fmtBakuDateTime(iso: string): string {
  const b = new Date(new Date(iso).getTime() + 4 * 3600e3);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(b.getUTCDate())}.${p(b.getUTCMonth() + 1)} · ${p(b.getUTCHours())}:${p(b.getUTCMinutes())}`;
}

export function AlarmsHub({ tasks, onRefresh, onSelectTask }: Props) {
  const [reminders, setReminders] = useState<ReminderRow[]>([]);
  const [note, setNote] = useState("");
  const [whenInput, setWhenInput] = useState(() => toBakuInput(new Date(Date.now() + 30 * 60e3).toISOString()));
  const [sound, setSound] = useState<AlarmSound>("chime");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const loadReminders = useCallback(async () => {
    try {
      const list = await api<ReminderRow[]>("GET", "/reminders");
      setReminders(Array.isArray(list) ? list : []);
    } catch {}
  }, []);

  useEffect(() => {
    loadReminders();
  }, [loadReminders, tasks.length]);

  const upcomingTasks = useMemo(
    () =>
      tasks
        .filter((t) => t.due_at && t.status !== "done" && t.status !== "cancelled")
        .sort((a, b) => new Date(a.due_at!).getTime() - new Date(b.due_at!).getTime())
        .slice(0, 14),
    [tasks],
  );

  function setQuickMinutes(mins: number) {
    setWhenInput(toBakuInput(new Date(Date.now() + mins * 60e3).toISOString()));
  }

  function setTodayAt(hour: number) {
    const b = new Date(Date.now() + 4 * 3600e3);
    const p = (n: number) => String(n).padStart(2, "0");
    setWhenInput(`${b.getUTCFullYear()}-${p(b.getUTCMonth() + 1)}-${p(b.getUTCDate())}T${p(hour)}:00`);
  }

  async function createAlarm(e: React.FormEvent) {
    e.preventDefault();
    const remindIso = fromBakuInput(whenInput);
    if (!note.trim() || !remindIso) return;
    setBusy(true);
    setMsg("");
    try {
      await api("POST", "/reminders", { note: note.trim(), remind_at: remindIso });
      playAlarmSound(sound);
      setNote("");
      setMsg("Alarm quruldu — vaxtında brauzer və WhatsApp-a göndəriləcək.");
      await loadReminders();
      await onRefresh();
    } catch (ex: any) {
      setMsg(ex?.message || "Alarm qurmaq olmadı.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteReminder(id: string) {
    try {
      await api("DELETE", `/reminders/${id}`);
      await loadReminders();
      await onRefresh();
    } catch (ex: any) {
      setMsg(ex?.message || "Alarm silinmədi.");
    }
  }

  async function snoozeTask(t: ApiTask, mins: number) {
    const nextIso = new Date(Date.now() + mins * 60e3).toISOString();
    await api("PATCH", `/tasks/${t.id}`, { due_at: nextIso }).catch(() => {});
    await api("POST", "/reminders", {
      task_id: t.id,
      note: `${t.title} · +${mins} dəq təxirə salındı`,
      remind_at: nextIso,
    }).catch(() => {});
    await loadReminders();
    await onRefresh();
  }

  return (
    <div className="flex flex-col gap-4 pb-6">
      {/* Quick Alarm Studio */}
      <form onSubmit={createAlarm} className="clay rounded-[24px] border border-line bg-white p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-rose/40 text-rose-ink">
              <BellRing size={16} />
            </span>
            <div>
              <h3 className="font-display text-[15px] font-bold text-ink">Sürətli Alarm Stüdyosu</h3>
              <p className="text-[12px] text-ink-3">Eyni anda brauzer bildirişi (Socket.IO) + səs + WhatsApp</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => playAlarmSound(sound)}
            className="inline-flex items-center gap-1.5 rounded-full border border-line bg-canvas px-3 py-1.5 text-[11.5px] font-semibold text-ink-2 hover:text-ink"
          >
            <Volume2 size={13} /> Səsi yoxla
          </button>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-[1fr_210px]">
          <input
            required
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Məs: Müştəriyə zəng et / Kassa hesabatı"
            className="rounded-xl border border-line bg-canvas/50 px-3.5 py-2.5 text-[13.5px] font-medium text-ink outline-none focus:border-lilac-deep focus:bg-white"
          />
          <input
            type="datetime-local"
            required
            value={whenInput}
            onChange={(e) => setWhenInput(e.target.value)}
            className="rounded-xl border border-line bg-canvas/50 px-3 py-2 text-[13px] text-ink"
          />
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={() => setQuickMinutes(10)} className="rounded-full border border-line bg-canvas px-2.5 py-1 text-[11.5px] font-semibold text-ink-2 hover:text-ink">+10 dəq</button>
          <button type="button" onClick={() => setQuickMinutes(30)} className="rounded-full border border-line bg-canvas px-2.5 py-1 text-[11.5px] font-semibold text-ink-2 hover:text-ink">+30 dəq</button>
          <button type="button" onClick={() => setQuickMinutes(60)} className="rounded-full border border-line bg-canvas px-2.5 py-1 text-[11.5px] font-semibold text-ink-2 hover:text-ink">+1 saat</button>
          <button type="button" onClick={() => setTodayAt(18)} className="rounded-full border border-line bg-canvas px-2.5 py-1 text-[11.5px] font-semibold text-ink-2 hover:text-ink">Bu gün 18:00</button>
          <span className="mx-1 h-4 w-px bg-line-strong" />
          {(
            [
              ["nudge", "Yumşaq"],
              ["chime", "Zəng"],
              ["urgent", "Təcili"],
              ["silent", "Səssiz"],
            ] as Array<[AlarmSound, string]>
          ).map(([val, lbl]) => (
            <button
              key={val}
              type="button"
              onClick={() => {
                setSound(val);
                playAlarmSound(val);
              }}
              className={`rounded-full border px-2.5 py-1 text-[11.5px] font-semibold transition ${
                sound === val ? "border-ink bg-ink text-white" : "border-line bg-white text-ink-2 hover:text-ink"
              }`}
            >
              {lbl}
            </button>
          ))}
          <button
            type="submit"
            disabled={busy}
            className="ml-auto inline-flex items-center gap-1.5 rounded-xl bg-ink px-4 py-1.5 text-[12.5px] font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
          >
            <Plus size={14} /> Alarm qur
          </button>
        </div>
        {msg && <div className="mt-2.5 text-[12px] font-semibold text-mint-ink">{msg}</div>}
      </form>

      {/* Server Scheduled Reminders */}
      <section className="rounded-[24px] border border-line bg-white/85 p-4">
        <div className="mb-3 flex items-center gap-2">
          <h3 className="font-display text-[15px] font-bold text-ink">Növbədəki Server Alarmları</h3>
          <span className="rounded-full bg-lilac/50 px-2 py-0.5 text-[11.5px] font-bold text-lilac-ink tabular">
            {reminders.length}
          </span>
        </div>
        {reminders.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line px-4 py-5 text-center text-[12.5px] text-ink-3">
            Hazırda aktiv server xatırlatması yoxdur.
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {reminders.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-canvas/55 px-3.5 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13.5px] font-semibold text-ink">{r.note || "Xatırlatma"}</div>
                  <div className="text-[11.5px] text-ink-3 tabular">{fmtBakuDateTime(r.remind_at)}</div>
                </div>
                <span className="rounded-full bg-lilac/40 px-2.5 py-0.5 text-[11px] font-bold text-lilac-ink tabular">
                  {fmtCountdown(r.remind_at)}
                </span>
                <button
                  type="button"
                  onClick={() => deleteReminder(r.id)}
                  aria-label="Alarmı sil"
                  title="Alarmı sil"
                  className="grid h-8 w-8 place-items-center rounded-xl border border-line bg-white text-ink-3 transition hover:border-rose hover:bg-rose/25 hover:text-rose-ink"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Task-linked upcoming alarms */}
      <section className="rounded-[24px] border border-line bg-white/85 p-4">
        <div className="mb-3 flex items-center gap-2">
          <Clock size={16} className="text-sky-deep" />
          <h3 className="font-display text-[15px] font-bold text-ink">Tapşırıq Alarmları</h3>
          <span className="rounded-full bg-canvas px-2 py-0.5 text-[11.5px] font-bold text-ink-2 tabular">
            {upcomingTasks.length}
          </span>
        </div>
        {upcomingTasks.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line px-4 py-5 text-center text-[12.5px] text-ink-3">
            Tarix təyin olunmuş açıq tapşırıq yoxdur.
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {upcomingTasks.map((t) => {
              const pref = getTaskAlarmPref(t.id);
              const late = new Date(t.due_at!).getTime() < Date.now();
              return (
                <div key={t.id} className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-line bg-canvas/45 px-3.5 py-2.5 hover:bg-white">
                  <button type="button" onClick={() => onSelectTask(t)} className="min-w-0 flex-1 text-left">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[13.5px] font-semibold text-ink">{t.title}</span>
                      {pref.nagging && (
                        <span className="shrink-0 rounded-full bg-rose-deep px-2 py-0.5 text-[10px] font-bold text-white">İSRARLI</span>
                      )}
                    </div>
                    <div className="mt-0.5 text-[11.5px] text-ink-3 tabular">
                      {fmtBakuDateTime(t.due_at!)} · {t.duration_min || 30} dəq · səs: {pref.sound}
                    </div>
                  </button>
                  <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular ${late ? "bg-rose/45 text-rose-ink" : "bg-sky/45 text-sky-ink"}`}>
                    {fmtCountdown(t.due_at!)}
                  </span>
                  <button
                    type="button"
                    onClick={() => playAlarmSound(pref.sound)}
                    className="grid h-8 w-8 place-items-center rounded-xl border border-line bg-white text-ink-2 hover:text-ink"
                    title="Səsi yoxla"
                  >
                    <Volume2 size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => snoozeTask(t, 15)}
                    className="rounded-full border border-line bg-white px-2.5 py-1 text-[11px] font-semibold text-ink-2 hover:text-ink"
                  >
                    +15 dəq
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
