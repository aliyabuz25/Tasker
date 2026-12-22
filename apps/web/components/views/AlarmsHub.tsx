"use client";

import { ui } from "@/lib/ui";
import { Plus, Volume2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ReminderGroups } from "@/components/ReminderGroups";
import { api, type ApiMember, type ApiTask } from "@/lib/api";
import { groupReminders, type Repeat, type ReminderRow } from "@/lib/reminders";
import {
  fromBakuInput,
  getTaskAlarmPref,
  playAlarmSound,
  toBakuInput,
  type AlarmSound,
} from "@/lib/alarms";

type Props = {
  tasks: ApiTask[];
  members: ApiMember[];
  meId: string;
  onRefresh: () => Promise<void> | void;
  onSelectTask: (t: ApiTask) => void;
};

function fmtCountdown(iso: string): string {
  const diffMin = Math.round((new Date(iso).getTime() - Date.now()) / 60e3);
  if (diffMin < 0) return ui(`${Math.abs(diffMin)} dəq gec`);
  if (diffMin === 0) return ui("İndi");
  if (diffMin < 60) return ui(`${diffMin} dəq qalıb`);
  const h = Math.floor(diffMin / 60);
  const m = diffMin % 60;
  if (h < 24) return m ? ui(`${h} saat ${m} dəq qalıb`) : ui(`${h} saat qalıb`);
  return ui(`${Math.round(h / 24)} gün qalıb`);
}

function fmtBakuDateTime(iso: string): string {
  const b = new Date(new Date(iso).getTime() + 4 * 3600e3);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(b.getUTCDate())}.${p(b.getUTCMonth() + 1)} · ${p(b.getUTCHours())}:${p(b.getUTCMinutes())}`;
}

export function AlarmsHub({ tasks, members, meId, onRefresh, onSelectTask }: Props) {
  const [reminders, setReminders] = useState<ReminderRow[]>([]);
  const [note, setNote] = useState("");
  const [whenInput, setWhenInput] = useState(() => toBakuInput(new Date(Date.now() + 30 * 60e3).toISOString()));
  const [sound, setSound] = useState<AlarmSound>("chime");
  const [who, setWho] = useState("");
  const [every, setEvery] = useState<"" | Repeat["every"]>("");
  const [count, setCount] = useState(5);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const loadReminders = useCallback(async () => {
    try {
      const list = await api<ReminderRow[]>("GET", "/reminders?scope=all");
      setReminders(Array.isArray(list) ? list : []);
    } catch {}
  }, []);

  useEffect(() => {
    loadReminders();
  }, [loadReminders, tasks.length]);

  const upcomingTasks = useMemo(
    () =>
      tasks
        .filter((t) => t.due_at && !t.all_day && t.status !== "done" && t.status !== "cancelled")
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
      await api("POST", "/reminders", {
        note: note.trim(),
        remind_at: remindIso,
        user_ids: [who || meId],
        repeat: every ? { every, count: Math.min(Math.max(Math.round(count) || 2, 2), 60) } : null,
      });
      playAlarmSound(sound);
      setNote("");
      setEvery("");
      setMsg(ui("Xatırlatma quruldu. Vaxtında tətbiqə və WhatsApp-a gələcək."));
      await loadReminders();
      await onRefresh();
    } catch (ex: any) {
      setMsg(ex?.message || ui("Xatırlatma əlavə edilmədi"));
    } finally {
      setBusy(false);
    }
  }

  async function deleteReminder(id: string) {
    try {
      await api("DELETE", `/reminders/${id}?all=1`);
      await loadReminders();
      await onRefresh();
    } catch (ex: any) {
      setMsg(ex?.message || ui("Xatırlatma silinmədi"));
    }
  }

  // a reminder for the task; the time of the task itself does not change
  async function remindLater(t: ApiTask, mins: number) {
    setMsg("");
    try {
      await api("POST", "/reminders", { task_id: t.id, remind_at: new Date(Date.now() + mins * 60e3).toISOString() });
      setMsg(ui("Xatırlatma quruldu. Vaxtında tətbiqə və WhatsApp-a gələcək."));
    } catch (ex: any) {
      setMsg(ex?.message || ui("Xatırlatma əlavə edilmədi"));
    }
    await loadReminders();
    await onRefresh();
  }

  const groups = groupReminders(reminders);
  const alone = groups.filter((g) => !g.task_id);
  const ofTasks = groups.filter((g) => g.task_id);
  const field = "rounded-xl border border-line bg-white px-3 py-2 text-[13px] text-ink";

  return (
    <div className="flex flex-col gap-8">
      {/* Quick Alarm Studio */}
      <form onSubmit={createAlarm} className="column rounded-[26px] bg-gradient-to-br from-lilac/70 via-peach/35 to-sky/50 p-4 md:p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div>
              <h3 className="text-[15px] font-semibold text-ink">{ui("Yeni xatırlatma")}</h3>
              <p className="text-[13px] text-ink-3">{ui("Lövhədə tapşırıq yaratmır, yalnız vaxtında xəbər verir.")}</p>
            </div>
          </div>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-[1fr_210px]">
          <input
            required
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={ui("Məs: Müştəriyə zəng et / Kassa hesabatı")}
            className="rounded-xl border border-line bg-white px-3.5 py-2.5 text-[13.5px] font-medium text-ink outline-none focus:border-lilac-deep "
          />
          <input
            type="datetime-local"
            required
            value={whenInput}
            onChange={(e) => setWhenInput(e.target.value)}
            className="rounded-xl border border-line bg-white px-3 py-2 text-[13px] text-ink"
          />
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[12.5px] text-ink-2">
          <label className="inline-flex items-center gap-1.5">
            {ui("Kimə")}:
            <select value={who || meId} onChange={(e) => setWho(e.target.value)} className={field}>
              {members.map((m) => <option key={m.id} value={m.id}>{m.id === meId ? ui("Mənə") : m.full_name}</option>)}
            </select>
          </label>
          <select value={every} onChange={(e) => setEvery(e.target.value as "" | Repeat["every"])} aria-label={ui("Təkrar")} className={field}>
            <option value="">{ui("Bir dəfə")}</option>
            <option value="day">{ui("Hər gün")}</option>
            <option value="week">{ui("Hər həftə")}</option>
            <option value="month">{ui("Hər ay")}</option>
          </select>
          {every && (
            <label className="inline-flex items-center gap-1.5">
              <input type="number" min={2} max={60} value={count} onChange={(e) => setCount(Number(e.target.value))} className={`${field} w-16`} /> {ui("dəfə")}
            </label>
          )}
          <span className="inline-flex items-center gap-1">
            <select value={sound} onChange={(e) => { setSound(e.target.value as AlarmSound); playAlarmSound(e.target.value as AlarmSound); }} aria-label={ui("səs")} className={field}>
              <option value="nudge">{ui("Yumşaq")}</option>
              <option value="chime">{ui("Zəng")}</option>
              <option value="urgent">{ui("Təcili")}</option>
              <option value="silent">{ui("Səssiz")}</option>
            </select>
            <button type="button" onClick={() => playAlarmSound(sound)} aria-label={ui("Səsi yoxla")} title={ui("Səsi yoxla")} className="grid h-9 w-9 place-items-center rounded-lg text-ink-3 hover:bg-white hover:text-ink">
              <Volume2 size={16} />
            </button>
          </span>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={() => setQuickMinutes(10)} className="h-8 rounded-lg bg-white px-2.5 text-[12.5px] font-medium text-ink-2 hover:text-ink">+{ui("10 dəq")}</button>
          <button type="button" onClick={() => setQuickMinutes(30)} className="h-8 rounded-lg bg-white px-2.5 text-[12.5px] font-medium text-ink-2 hover:text-ink">+{ui("30 dəq")}</button>
          <button type="button" onClick={() => setQuickMinutes(60)} className="h-8 rounded-lg bg-white px-2.5 text-[12.5px] font-medium text-ink-2 hover:text-ink">+{ui("1 saat")}</button>
          <button type="button" onClick={() => setTodayAt(18)} className="h-8 rounded-lg bg-white px-2.5 text-[12.5px] font-medium text-ink-2 hover:text-ink">{ui("Bu gün 18:00")}</button>
          <button
            type="submit"
            disabled={busy}
            className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-xl bg-ink px-3.5 text-[13px] font-medium text-white transition hover:opacity-90 disabled:opacity-50"
          >
            <Plus size={14} /> {ui("Xatırlatmanı qur")}
          </button>
        </div>
        {msg && <div className="mt-2.5 text-[12px] font-semibold text-mint-ink">{msg}</div>}
      </form>

      {([
        ["alone", ui("Ayrı xatırlatmalar"), alone, ui("Ayrı xatırlatma yoxdur.")],
        ["tasks", ui("Tapşırıqların xatırlatmaları"), ofTasks, ui("Heç bir tapşırığa xatırlatma qoyulmayıb.")],
      ] as const).map(([key, label, list, empty]) => (
        <section key={key} aria-label={label}>
          <div className="mb-1 flex items-baseline gap-1.5">
            <h3 className="text-[15px] font-semibold text-ink">{label}</h3>
            <span className="text-[13px] text-ink-3 tabular">{list.length}</span>
          </div>
          {list.length ? (
            <ReminderGroups
              groups={list}
              meId={meId}
              onDelete={deleteReminder}
              onOpenTask={(id) => {
                const t = tasks.find((x) => x.id === id);
                if (t) onSelectTask(t);
              }}
            />
          ) : (
            <div className="py-2 text-[13px] text-ink-3">{empty}</div>
          )}
        </section>
      ))}

      {/* Task-linked upcoming alarms */}
      <section>
        <div className="mb-1 flex items-baseline gap-1.5">
          <h3 className="text-[15px] font-semibold text-ink">{ui("Yaxın tapşırıqlar")}</h3>
          <span className="text-[13px] text-ink-3 tabular">
            {upcomingTasks.length}
          </span>
        </div>
        {upcomingTasks.length === 0 ? (
          <div className="py-2 text-[13px] text-ink-3">
            {ui("Tarix təyin olunmuş açıq tapşırıq yoxdur.")}
          </div>
        ) : (
          <div className="flex flex-col divide-y divide-line">
            {upcomingTasks.map((t) => {
              const pref = getTaskAlarmPref(t.id);
              const late = new Date(t.due_at!).getTime() < Date.now();
              return (
                <div key={t.id} className="flex flex-wrap items-center gap-2 py-2.5">
                  <button type="button" onClick={() => onSelectTask(t)} className="min-w-0 flex-1 text-left">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[14px] font-medium text-ink">{t.title}</span>
                      {pref.nagging && (
                        <span className="shrink-0 rounded-full bg-rose-deep px-2 py-0.5 text-[10px] font-semibold text-white">{ui("İSRARLI")}</span>
                      )}
                    </div>
                    <div className="text-[12.5px] text-ink-3 tabular">
                      {fmtBakuDateTime(t.due_at!)} · {ui(`${t.duration_min || 30} dəq`)} · {ui("səs")}: {ui({ nudge: "Yumşaq", chime: "Zəng", urgent: "Təcili", silent: "Səssiz" }[pref.sound])}
                    </div>
                  </button>
                  <span className={`text-[12.5px] tabular ${late ? "font-medium text-rose-ink" : "text-ink-2"}`}>
                    {fmtCountdown(t.due_at!)}
                  </span>
                  <button
                    type="button"
                    onClick={() => playAlarmSound(pref.sound)}
                    className="hidden h-8 w-8 place-items-center rounded-lg text-ink-3 hover:bg-canvas hover:text-ink sm:grid"
                    title={ui("Səsi yoxla")}
                  >
                    <Volume2 size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => remindLater(t, 15)}
                    className="h-8 rounded-lg px-2 text-[12.5px] font-medium text-ink-2 hover:bg-canvas hover:text-ink"
                  >
                    {ui("15 dəq sonra xatırlat")}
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
