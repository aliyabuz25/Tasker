"use client";

import { EmojiText } from "@/components/ui/Emoji";
import { useTranslated } from "@/lib/translate";
import { ui, uiLang } from "@/lib/ui";
import { ArrowRightLeft, Bell, BellRing, Check, Clock, Copy, History, MessageSquare, Plus, Send, Trash2, Volume2, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { SelectMenu } from "@/components/ui/SelectMenu";
import { AiSteps, EnergyPicker, LookPicker, RepeatPicker, ScopePicker } from "@/components/TaskFields";
import { allDayIso, COLORS, dayKey, ruleText, type Color, type Rule, type Scope } from "@/lib/tasks";
import { ReminderAdder } from "@/components/Reminders";
import { ReminderGroups } from "@/components/ReminderGroups";
import { groupReminders, type Reminder, type ReminderRow } from "@/lib/reminders";
import { api, type ApiMember, type ApiTask } from "@/lib/api";
import {
  getTaskAlarmPref,
  playAlarmSound,
  saveTaskAlarmPref,
  toBakuInput,
  type AlarmSound,
} from "@/lib/alarms";

type Props = {
  task: ApiTask | null;
  members: ApiMember[];
  meId?: string;
  canManageAssignees: boolean;
  onClose: () => void;
  onChanged: () => Promise<void> | void;
};

type Subtask = { id: string; title: string; status: string; due_at: string | null };
type TaskEvent = { id: number; type: string; data: any; created_at: string; actor: string | null };

const EVENT_LABEL: Record<string, string> = {
  created: "Yaradıldı",
  updated: "Yeniləndi",
  status_changed: "Status dəyişdi",
  assigned: "Təyin edildi",
  unassigned: "Çıxarıldı",
  handed_off: "Ötürüldü",
  subtask_added: "Alt addım əlavə edildi",
  due_changed: "Vaxt dəyişdi",
  reminder_set: "Xatırlatma quruldu",
  comment: "Şərh",
};

const parseCommentText = (data: any): string => {
  if (!data) return "";
  if (typeof data === "string") {
    try {
      const parsed = JSON.parse(data);
      return typeof parsed?.text === "string" ? parsed.text : data;
    } catch {
      return data;
    }
  }
  return typeof data?.text === "string" ? data.text : "";
};

export function TaskDetailModal({ task, members, meId, canManageAssignees, onClose, onChanged }: Props) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<ApiTask["status"]>("todo");
  const [priority, setPriority] = useState<ApiTask["priority"]>("normal");
  const [due, setDue] = useState("");
  const [durationMin, setDurationMin] = useState<number>(30);
  const [allDay, setAllDay] = useState(false);
  const [icon, setIcon] = useState("");
  const [color, setColor] = useState<Color | null>(null);
  const [energy, setEnergy] = useState<number | null>(null);
  const [repeat, setRepeat] = useState<Rule | null>(null);
  const [scope, setScope] = useState<Scope>("one");
  const [alarmSound, setAlarmSound] = useState<AlarmSound>("nudge");
  const [nagging, setNagging] = useState(false);
  const [reminders, setReminders] = useState<ReminderRow[]>([]);
  const [assignedIds, setAssignedIds] = useState<Set<string>>(new Set());
  const [subtasks, setSubtasks] = useState<Subtask[]>([]);
  const [newSub, setNewSub] = useState("");
  const [events, setEvents] = useState<TaskEvent[]>([]);
  const [commentText, setCommentText] = useState("");
  const [commentBusy, setCommentBusy] = useState(false);
  const [handoffTo, setHandoffTo] = useState("");
  const [handoffBusy, setHandoffBusy] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const loadDetail = useCallback(async (id: string) => {
    try {
      const [detail, evs, rems] = await Promise.all([
        api<any>("GET", `/tasks/${id}`),
        api<TaskEvent[]>("GET", `/tasks/${id}/events`).catch(() => []),
        api<ReminderRow[]>("GET", `/reminders?task_id=${id}`).catch(() => []),
      ]);
      setReminders(Array.isArray(rems) ? rems : []);
      setSubtasks(Array.isArray(detail.subtasks) ? detail.subtasks.filter((s: Subtask) => s.status !== "cancelled") : []);
      const active = (detail.assignees || [])
        .filter((a: any) => a.state === "active")
        .map((a: any) => a.user_id);
      setAssignedIds(new Set(active));
      setEvents(Array.isArray(evs) ? evs : []);
    } catch (e: any) {
      setErr(e?.message || ui("Məlumat yüklənmədi"));
    }
  }, []);

  useEffect(() => {
    if (!task) return;
    setTitle(task.title);
    setDescription(task.description || "");
    setStatus(task.status);
    setPriority(task.priority);
    setDue(toBakuInput(task.due_at));
    setDurationMin(task.duration_min || 30);
    setAllDay(Boolean(task.all_day));
    setIcon(task.icon || "");
    setColor(COLORS.includes(task.color as Color) ? (task.color as Color) : null);
    setEnergy(task.energy);
    setRepeat(task.rule || null);
    setScope("one");
    const pref = getTaskAlarmPref(task.id);
    setAlarmSound(pref.sound);
    setNagging(pref.nagging);
    setReminders([]);
    setAssignedIds(new Set(task.assignees.map((a) => a.user_id)));
    setSubtasks([]);
    setEvents([]);
    setNewSub("");
    setCommentText("");
    setCommentBusy(false);
    setHandoffTo("");
    setHandoffBusy(false);
    setShowHistory(false);
    setConfirmDel(false);
    setErr("");
    loadDetail(task.id);
  }, [task, loadDetail]);

  const inMine = useTranslated(task ? [task.title, task.description, ...subtasks.map((s) => s.title), ...events.filter((ev) => ev.type === "comment").map((ev) => parseCommentText(ev.data))] : [], uiLang());
  /** the translation, only when it differs from what was written */
  const inOther = (t?: string | null) => (t && inMine(t).trim() !== t.trim() ? inMine(t) : "");
  if (!task) return null;
  const serial = Boolean(task.series_id && task.rule);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!task || !title.trim()) return;
    setBusy(true);
    setErr("");
    try {
      // only what is different: the other days of a repeating task keep what they have
      const set: Record<string, unknown> = {};
      const put = (k: string, now: unknown, before: unknown) => { if (now !== before) set[k] = now; };
      put("title", title.trim(), task.title);
      put("description", description.trim() || null, task.description || null);
      put("status", status, task.status);
      put("priority", priority, task.priority);
      put("duration_min", durationMin, task.duration_min || 30);
      put("icon", icon || null, task.icon || null);
      put("color", color, task.color || null);
      put("energy", energy, task.energy ?? null);
      const whole = Boolean(due && allDay);
      const due_at = !due ? null : whole ? allDayIso(due.slice(0, 10)) : new Date(due + ":00+04:00").toISOString();
      if (whole !== Boolean(task.all_day) || (due_at ? !task.due_at || +new Date(due_at) !== +new Date(task.due_at) : task.due_at)) Object.assign(set, { due_at, all_day: whole });
      if (due && JSON.stringify(repeat) !== JSON.stringify(task.rule || null)) set.repeat = repeat;
      if (Object.keys(set).length) await api("PATCH", `/tasks/${task.id}`, { ...set, ...(serial && { scope }) });
      const prevPref = getTaskAlarmPref(task.id);
      saveTaskAlarmPref(task.id, { ...prevPref, sound: alarmSound, nagging });
      await onChanged();
      onClose();
    } catch (e: any) {
      setErr(e?.message || ui("Yadda saxlamaq olmadı"));
    } finally {
      setBusy(false);
    }
  }

  async function toggleAssignee(uid: string) {
    if (!task || !canManageAssignees) return;
    setErr("");
    const has = assignedIds.has(uid);
    try {
      if (has) await api("DELETE", `/tasks/${task.id}/assign/${uid}${serial ? `?scope=${scope}` : ""}`);
      else await api("POST", `/tasks/${task.id}/assign`, { user_id: uid, ...(serial && { scope }) });
      const next = new Set(assignedIds);
      if (has) next.delete(uid);
      else next.add(uid);
      setAssignedIds(next);
      await onChanged();
      loadDetail(task.id);
    } catch (e: any) {
      setErr(e?.message || ui("Dəyişmək olmadı"));
    }
  }

  async function addSteps(titles: string[]) {
    if (!task || !titles.length) return;
    setErr("");
    try {
      for (const t of titles) await api("POST", "/tasks", {
        project_id: task.project_id,
        parent_task_id: task.id,
        title: t,
        due_at: task.due_at,
        assignees: [...assignedIds],
        ...(serial && { scope }),
      });
      setNewSub("");
      await loadDetail(task.id);
      await onChanged();
    } catch (e: any) {
      setErr(e?.message || ui("Alt addım əlavə edilmədi"));
    }
  }

  const addSubtask = () => addSteps([newSub.trim()].filter(Boolean));

  async function duplicate() {
    if (!task) return;
    setBusy(true);
    setErr("");
    try {
      await api("POST", "/tasks/copy", { ids: [task.id] });
      await onChanged();
      onClose();
    } catch (e: any) {
      setErr(e?.message || ui("Kopyalamaq olmadı"));
    } finally {
      setBusy(false);
    }
  }

  async function toggleSubtask(s: Subtask) {
    if (!task) return;
    const nextStatus = s.status === "done" ? "todo" : "done";
    try {
      await api("PATCH", `/tasks/${s.id}`, { status: nextStatus });
      setSubtasks((prev) => prev.map((x) => (x.id === s.id ? { ...x, status: nextStatus } : x)));
      await onChanged();
    } catch (e: any) {
      setErr(e?.message || ui("Yenilənmədi"));
    }
  }

  async function deleteSubtask(s: Subtask) {
    if (!task) return;
    try {
      await api("PATCH", `/tasks/${s.id}`, { status: "cancelled" });
      setSubtasks((prev) => prev.filter((x) => x.id !== s.id));
      await onChanged();
    } catch (e: any) {
      setErr(e?.message || ui("Alt addım silinmədi"));
    }
  }

  function setQuickDue(daysAhead: number, hour: number) {
    setAllDay(false);
    const b = new Date(Date.now() + 4 * 3600e3 + daysAhead * 864e5);
    const pad = (n: number) => String(n).padStart(2, "0");
    setDue(`${b.getUTCFullYear()}-${pad(b.getUTCMonth() + 1)}-${pad(b.getUTCDate())}T${pad(hour)}:00`);
  }

  async function deleteTask() {
    if (!task) return;
    setBusy(true);
    setErr("");
    try {
      await api("PATCH", `/tasks/${task.id}`, { status: "cancelled", ...(serial && { scope }) });
      await onChanged();
      onClose();
    } catch (e: any) {
      setErr(e?.message || ui("Silinmədi"));
    } finally {
      setBusy(false);
    }
  }

  async function addReminder(r: Reminder) {
    if (!task) return;
    setErr("");
    try {
      await api("POST", "/reminders", { task_id: task.id, remind_at: r.remind_at, repeat: r.repeat, ...(r.user_ids?.length ? { user_ids: r.user_ids } : { everyone: true }) });
      await loadDetail(task.id);
      await onChanged();
    } catch (e: any) {
      setErr(e?.message || ui("Xatırlatma əlavə edilmədi"));
    }
  }

  async function removeReminder(id: string) {
    if (!task) return;
    setErr("");
    try {
      await api("DELETE", `/reminders/${id}?all=1`);
      await loadDetail(task.id);
      await onChanged();
    } catch (e: any) {
      setErr(e?.message || ui("Xatırlatma silinmədi"));
    }
  }

  async function addComment() {
    if (!task || !commentText.trim() || commentBusy) return;
    setCommentBusy(true);
    setErr("");
    try {
      await api("POST", `/tasks/${task.id}/comments`, { body: commentText.trim() });
      setCommentText("");
      await loadDetail(task.id);
    } catch (e: any) {
      setErr(e?.message || ui("Şərh göndərilmədi"));
    } finally {
      setCommentBusy(false);
    }
  }

  async function handoffTask() {
    if (!task || !handoffTo || handoffBusy) return;
    setHandoffBusy(true);
    setErr("");
    try {
      await api("POST", `/tasks/${task.id}/handoff`, { to: handoffTo });
      setHandoffTo("");
      await loadDetail(task.id);
      await onChanged();
    } catch (e: any) {
      setErr(e?.message || ui("Tapşırıq ötürülmədi"));
    } finally {
      setHandoffBusy(false);
    }
  }

  const subDone = subtasks.filter((s) => s.status === "done").length;
  const comments = events.filter((ev) => ev.type === "comment");
  const otherMembers = members.filter((m) => m.id !== meId && !assignedIds.has(m.id));
  const canHandoff = Boolean(meId && assignedIds.has(meId) && otherMembers.length > 0);

  return (
    <Modal
      open={Boolean(task)}
      onOpenChange={(o) => { if (!o) onClose(); }}
      title={ui("Tapşırığı redaktə et")}
      maxWidthClass="max-w-[490px]"
    >
      <form onSubmit={save} className="flex flex-col gap-3.5">
          {serial && (
            <div className="flex flex-col gap-1.5">
              <span className="text-[12.5px] text-ink-3">{ruleText(task.rule)}. {ui("Dəyişiklik hansı günlərə aiddir?")}</span>
              <ScopePicker value={scope} onChange={setScope} />
            </div>
          )}

          <div className="flex items-end gap-2.5">
          <LookPicker icon={icon} color={color} onIcon={setIcon} onColor={setColor} />
          <label className="block min-w-0 flex-1 text-[12.5px] font-medium text-ink-3">
            {ui("Tapşırıq başlığı")}
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-[14.5px] font-semibold text-ink outline-none focus:border-lilac-deep"
            />
            {inOther(task?.title) && <span className="mt-1 block px-1 text-[12.5px] text-ink-2">{inOther(task?.title)}</span>}
          </label>
          </div>

          <label className="block text-[12.5px] font-medium text-ink-3">
            {ui("Qeyd / açıqlama")}
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={ui("Əlavə qeydlər…")}
              className="mt-1.5 w-full rounded-xl border border-line bg-white px-3.5 py-2 text-[13.5px] font-normal text-ink outline-none focus:border-lilac-deep"
            />
            {inOther(task?.description) && <span className="mt-1 block whitespace-pre-line px-1 font-normal text-ink-2">{inOther(task?.description)}</span>}
          </label>

          <div className="grid grid-cols-2 gap-2.5">
            <SelectMenu
              value={status}
              onChange={(v) => setStatus(v as ApiTask["status"])}
              options={[
                { value: "todo", label: ui("Gözləyir") },
                { value: "in_progress", label: ui("İcrada") },
                { value: "review", label: ui("Yoxlamada") },
                { value: "done", label: ui("Bitib") },
              ]}
            />
            <SelectMenu
              value={priority}
              onChange={(v) => setPriority(v as ApiTask["priority"])}
              options={[
                { value: "low", label: ui("Aşağı") },
                { value: "normal", label: ui("Normal") },
                { value: "high", label: ui("Vacib") },
                { value: "urgent", label: ui("Təcili") },
              ]}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-[12.5px] font-medium text-ink-3">{ui("Son tarix")}</span>
            <div className="flex items-center gap-2">
              <input
                type={allDay ? "date" : "datetime-local"}
                aria-label={ui("Son tarix")}
                value={allDay ? due.slice(0, 10) : due}
                onChange={(e) => setDue(allDay && e.target.value ? `${e.target.value}T09:00` : e.target.value)}
                className="min-w-0 flex-1 rounded-xl border border-line bg-white px-3 py-2 text-[13.5px] text-ink"
              />
              {due && (
                <button
                  type="button"
                  onClick={() => setDue("")}
                  className="rounded-xl border border-line bg-canvas px-3 py-2 text-[12px] font-semibold text-ink-2 hover:text-ink"
                >
                  {ui("Təmizlə")}
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" onClick={() => setQuickDue(0, 18)} className="rounded-full border border-line bg-canvas px-2.5 py-1 text-[12.5px] font-medium text-ink-2 hover:text-ink">{ui("Bu gün 18:00")}</button>
              <button type="button" onClick={() => setQuickDue(1, 10)} className="rounded-full border border-line bg-canvas px-2.5 py-1 text-[12.5px] font-medium text-ink-2 hover:text-ink">{ui("Sabah 10:00")}</button>
              <button type="button" onClick={() => setQuickDue(1, 15)} className="rounded-full border border-line bg-canvas px-2.5 py-1 text-[12.5px] font-medium text-ink-2 hover:text-ink">{ui("Sabah 15:00")}</button>
            </div>
            <label className="inline-flex min-h-8 cursor-pointer items-center gap-2 self-start text-[13px] font-medium text-ink-2">
              <input type="checkbox" checked={allDay} onChange={(e) => { setAllDay(e.target.checked); setDue(`${(due || dayKey()).slice(0, 10)}T09:00`); }} className="h-4 w-4 accent-lilac-deep" />
              {ui("Bütün gün")}
            </label>
            {!allDay && <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <Clock size={12} className="text-ink-3" />
              {[
                [15, ui("15 dəq")],
                [30, ui("30 dəq")],
                [45, ui("45 dəq")],
                [60, ui("1 saat")],
                [90, ui("1.5 saat")],
                [120, ui("2 saat")],
              ].map(([m, lbl]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setDurationMin(Number(m))}
                  className={`rounded-full border px-2.5 py-0.5 text-[12.5px] font-medium transition ${
                    durationMin === Number(m) ? "border-ink bg-ink text-white" : "border-line bg-white text-ink-2 hover:text-ink"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>}
          </div>

          {due && <RepeatPicker value={repeat} from={due.slice(0, 10)} onChange={setRepeat} />}
          <EnergyPicker value={energy} onChange={setEnergy} />

          {!allDay && <div className="flex flex-col gap-2 rounded-2xl border border-line bg-canvas/55 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-ink-3">
                <BellRing size={12} /> {ui("Alarm və səs")}
              </span>
              <button
                type="button"
                onClick={() => {
                  const next = !nagging;
                  setNagging(next);
                  saveTaskAlarmPref(task.id, { ...getTaskAlarmPref(task.id), sound: alarmSound, nagging: next });
                }}
                className={`rounded-full border px-2.5 py-0.5 text-[12.5px] font-medium transition ${
                  nagging ? "border-rose-deep bg-rose-deep text-white" : "border-line bg-white text-ink-2 hover:text-ink"
                }`}
              >
                {ui("İsrarlı:")} {nagging ? ui("Açıq") : ui("Bağlı")}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Volume2 size={12} className="text-ink-3" />
              {(
                [
                  ["nudge", ui("Yumşaq")],
                  ["chime", ui("Zəng")],
                  ["urgent", ui("Təcili")],
                  ["silent", ui("Səssiz")],
                ] as Array<[AlarmSound, string]>
              ).map(([sVal, sLbl]) => (
                <button
                  key={sVal}
                  type="button"
                  onClick={() => {
                    setAlarmSound(sVal);
                    saveTaskAlarmPref(task.id, { ...getTaskAlarmPref(task.id), sound: sVal, nagging });
                    playAlarmSound(sVal);
                  }}
                  className={`rounded-full border px-2.5 py-0.5 text-[12.5px] font-medium transition ${
                    alarmSound === sVal ? "border-ink bg-ink text-white" : "border-line bg-white text-ink-2 hover:text-ink"
                  }`}
                >
                  {sLbl}
                </button>
              ))}
            </div>
          </div>}

          {/* reminders of this task: separate from its time, as many as needed */}
          <section aria-label={ui("Xatırlatmalar")} className="flex flex-col gap-2.5 rounded-2xl border border-lilac-deep/35 bg-lilac/20 p-3">
            <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-lilac-ink">
              <Bell size={12} /> {ui("Xatırlatmalar")}
            </span>
            {reminders.length ? (
              <ReminderGroups groups={groupReminders(reminders)} dueIso={task.all_day ? null : task.due_at} inTask={task.title} onDelete={removeReminder} />
            ) : (
              <p className="text-[12.5px] text-ink-3">{ui("Bu tapşırıq üçün xatırlatma yoxdur.")}</p>
            )}
            {task.status === "done" || task.status === "cancelled" ? null : due !== toBakuInput(task.due_at) && !(allDay && task.all_day && due.slice(0, 10) === dayKey(task.due_at!)) ? (
              <p className="text-[12.5px] text-ink-3">{ui("Vaxt dəyişib. Əvvəlcə tapşırığı yadda saxlayın, sonra xatırlatma əlavə edin.")}</p>
            ) : (
              <ReminderAdder
                key={task.id}
                dueIso={task.all_day ? null : task.due_at}
                people={members.filter((m) => assignedIds.has(m.id) || m.id === meId).map((m) => ({ id: m.id, name: m.full_name }))}
                taken={reminders.map((r) => r.remind_at)}
                onAdd={addReminder}
              />
            )}
          </section>

          <div>
            <div className="mb-1.5 text-[12.5px] font-medium text-ink-3">{ui("İcraçılar")}</div>
            <div className="flex flex-wrap gap-1.5">
              {members.map((m) => {
                const on = assignedIds.has(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={!canManageAssignees}
                    onClick={() => toggleAssignee(m.id)}
                    className={`rounded-full border px-3 py-1 text-[12px] font-semibold transition ${
                      on ? "border-lilac-deep bg-lilac-deep text-white" : "border-line-strong bg-white text-ink hover:bg-canvas"
                    } ${!canManageAssignees ? "cursor-default opacity-80" : ""}`}
                  >
                    {m.full_name}
                  </button>
                );
              })}
            </div>
            {canHandoff && (
              <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-canvas/55 p-2.5">
                <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-ink-3">
                  <ArrowRightLeft size={12} /> {ui("Tapşırığı ötür")}
                </span>
                <select
                  value={handoffTo}
                  onChange={(e) => setHandoffTo(e.target.value)}
                  className="min-w-0 flex-1 rounded-lg border border-line bg-white px-2.5 py-1.5 text-[12.5px] font-medium text-ink outline-none focus:border-lilac-deep"
                >
                  <option value="">{ui("Üzv seçin…")}</option>
                  {otherMembers.map((m) => (
                    <option key={m.id} value={m.id}>{m.full_name}</option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!handoffTo || handoffBusy}
                  onClick={handoffTask}
                  className="rounded-lg bg-ink px-3 py-1.5 text-[12px] font-semibold text-white disabled:opacity-45"
                >
                  {handoffBusy ? ui("Ötürülür…") : ui("Ötür")}
                </button>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-line bg-canvas/55 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[12.5px] font-medium text-ink-3">{ui("Alt addımlar")}</span>
              {subtasks.length > 0 && (
                <span className="text-[12.5px] font-medium text-ink-2 tabular">
                  {subDone}/{subtasks.length}
                </span>
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              {subtasks.map((s) => (
                <div key={s.id} className="flex items-center gap-2 rounded-xl bg-white px-3 py-2 text-[13px] transition hover:bg-white/80">
                  <button
                    type="button"
                    onClick={() => toggleSubtask(s)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  >
                    <span
                      className={`grid h-4 w-4 shrink-0 place-items-center rounded border ${
                        s.status === "done" ? "border-mint-deep bg-mint-deep text-white" : "border-line-strong bg-white"
                      }`}
                    >
                      {s.status === "done" && <Check size={11} strokeWidth={3} />}
                    </span>
                    <span className={`truncate ${s.status === "done" ? "text-ink-3 line-through" : "font-medium text-ink"}`}>{inMine(s.title)}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteSubtask(s)}
                    aria-label={ui("Alt addımı sil")}
                    className="grid h-6 w-6 shrink-0 place-items-center rounded-lg text-ink-3 hover:bg-rose/30 hover:text-rose-ink"
                  >
                    <X size={13} />
                  </button>
                </div>
              ))}
            </div>
            <div className="mt-2 flex gap-2">
              <input
                value={newSub}
                onChange={(e) => setNewSub(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    e.stopPropagation();
                    addSubtask();
                  }
                }}
                placeholder={ui("Yeni alt addım…")}
                className="min-w-0 flex-1 rounded-xl border border-line bg-white px-3 py-1.5 text-[13px] outline-none focus:border-lilac-deep"
              />
              <button
                type="button"
                onClick={addSubtask}
                disabled={!newSub.trim()}
                className="inline-flex items-center gap-1 rounded-xl border border-line bg-white px-3 py-1.5 text-[12.5px] font-semibold text-ink disabled:opacity-45"
              >
                <Plus size={13} /> {ui("Əlavə et")}
              </button>
            </div>
            <AiSteps key={task.id} title={title} description={description} have={subtasks.map((s) => s.title)} onAdd={addSteps} />
          </div>

          <div className="rounded-2xl border border-line bg-canvas/55 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-ink-3">
                <MessageSquare size={12} /> {ui("Şərhlər")}
              </span>
              {comments.length > 0 && (
                <span className="text-[12.5px] font-medium text-ink-2 tabular">{comments.length}</span>
              )}
            </div>
            {comments.length > 0 && (
              <div className="mb-2 flex max-h-36 flex-col gap-1.5 overflow-y-auto">
                {comments.map((ev) => (
                  <div key={ev.id} className="rounded-xl bg-white px-3 py-2 text-[12.5px]">
                    <div className="flex items-center justify-between gap-2 text-[12.5px] text-ink-3">
                      <span className="font-semibold text-ink-2">{ev.actor || ui("Üzv")}</span>
                      <span className="tabular">
                        {new Date(ev.created_at).toLocaleString(uiLang() === "az" ? "tr" : uiLang(), { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", timeZone: "Asia/Baku" })}
                      </span>
                    </div>
                    <div className="mt-0.5 whitespace-pre-wrap break-words text-ink"><EmojiText text={parseCommentText(ev.data)} /></div>
                    {inOther(parseCommentText(ev.data)) && <div className="mt-0.5 whitespace-pre-wrap break-words text-ink-2">{inOther(parseCommentText(ev.data))}</div>}
                  </div>
                ))}
              </div>
            )}
            <div className="flex gap-2">
              <input
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    e.stopPropagation();
                    addComment();
                  }
                }}
                placeholder={ui("Şərh yazın…")}
                className="min-w-0 flex-1 rounded-xl border border-line bg-white px-3 py-1.5 text-[13px] outline-none focus:border-lilac-deep"
              />
              <button
                type="button"
                onClick={addComment}
                disabled={!commentText.trim() || commentBusy}
                className="inline-flex items-center gap-1 rounded-xl bg-ink px-3 py-1.5 text-[12.5px] font-semibold text-white disabled:opacity-45"
              >
                <Send size={12} /> {ui("Göndər")}
              </button>
            </div>
          </div>

          <div>
            <button
              type="button"
              onClick={() => setShowHistory((s) => !s)}
              className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-ink-3 hover:text-ink"
            >
              <History size={14} /> {ui("Tarixçə")} ({events.length})
            </button>
            {showHistory && (
              <div className="mt-2 max-h-36 overflow-auto rounded-xl border border-line bg-white p-2.5 text-[12px] text-ink-2">
                {events.map((ev) => (
                  <div key={ev.id} className="flex items-center justify-between gap-2 border-b border-line/60 py-1 last:border-0">
                    <span>
                      <b>{EVENT_LABEL[ev.type] ? ui(EVENT_LABEL[ev.type]) : ev.type}</b>
                      {ev.actor ? ` · ${ev.actor}` : ""}
                    </span>
                    <span className="shrink-0 text-[12.5px] text-ink-3 tabular">
                      {new Date(ev.created_at).toLocaleString(uiLang() === "az" ? "tr" : uiLang(), { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", timeZone: "Asia/Baku" })}
                    </span>
                  </div>
                ))}
                {!events.length && <div className="text-ink-3">{ui("Hələ tarixçə yoxdur.")}</div>}
              </div>
            )}
          </div>

          {err && <div className="text-[12.5px] font-semibold text-rose-ink">{err}</div>}

          <div className="sticky -bottom-4 z-10 -mb-4 shadow-[0_8px_0_var(--color-sheet)] sm:-bottom-6 flex items-center gap-2 border-t border-line bg-sheet py-3 sm:-mb-6">
            {!confirmDel ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmDel(true)}
                className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-[13px] font-medium text-rose-ink hover:bg-rose/30 disabled:opacity-50"
              >
                <Trash2 size={14} /> {ui("Sil")}
              </button>
            ) : (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={deleteTask}
                  className="rounded-xl bg-rose-deep px-3 py-2 text-[12.5px] font-semibold text-white disabled:opacity-50"
                >
                  {ui("Bəli, sil")}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDel(false)}
                  className="rounded-xl border border-line bg-white px-2.5 py-2 text-[12.5px] font-semibold text-ink-2"
                >
                  {ui("Xeyr")}
                </button>
              </div>
            )}
            {!confirmDel && (
              <button type="button" disabled={busy} onClick={duplicate} aria-label={ui("Kopyasını yarat")} title={ui("Kopyasını yarat")} className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-ink-3 transition hover:bg-canvas hover:text-ink disabled:opacity-50">
                <Copy size={15} />
              </button>
            )}
            <span className="flex-1" />
            <button type="button" onClick={onClose} className="rounded-xl border border-line bg-white px-3.5 py-2 text-[13px] font-semibold text-ink-2">
              {ui("Bağla")}
            </button>
            <button type="submit" disabled={busy} className="rounded-xl bg-ink px-4 py-2 text-[13px] font-semibold text-white disabled:opacity-50">
              {busy ? ui("Saxlanır…") : ui("Yadda saxla")}
            </button>
          </div>
      </form>
    </Modal>
  );
}
