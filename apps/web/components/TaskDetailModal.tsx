"use client";

import { ArrowRightLeft, BellRing, Check, Clock, History, MessageSquare, Plus, Send, Trash2, Volume2, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { SelectMenu } from "@/components/ui/SelectMenu";
import { api, type ApiMember, type ApiTask } from "@/lib/api";
import {
  fromBakuInput,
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

export function TaskDetailModal({ task, members, meId, canManageAssignees, onClose, onChanged }: Props) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<ApiTask["status"]>("todo");
  const [priority, setPriority] = useState<ApiTask["priority"]>("normal");
  const [due, setDue] = useState("");
  const [durationMin, setDurationMin] = useState<number>(30);
  const [alarmSound, setAlarmSound] = useState<AlarmSound>("nudge");
  const [nagging, setNagging] = useState(false);
  const [alarmMsg, setAlarmMsg] = useState("");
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
      const [detail, evs] = await Promise.all([
        api<any>("GET", `/tasks/${id}`),
        api<TaskEvent[]>("GET", `/tasks/${id}/events`).catch(() => []),
      ]);
      setSubtasks(Array.isArray(detail.subtasks) ? detail.subtasks.filter((s: Subtask) => s.status !== "cancelled") : []);
      const active = (detail.assignees || [])
        .filter((a: any) => a.state === "active")
        .map((a: any) => a.user_id);
      setAssignedIds(new Set(active));
      setEvents(Array.isArray(evs) ? evs : []);
    } catch (e: any) {
      setErr(e?.message || "Məlumat yüklənmədi");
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
    const pref = getTaskAlarmPref(task.id);
    setAlarmSound(pref.sound);
    setNagging(pref.nagging);
    setAlarmMsg("");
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

  if (!task) return null;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!task || !title.trim()) return;
    setBusy(true);
    setErr("");
    try {
      await api("PATCH", `/tasks/${task.id}`, {
        title: title.trim(),
        description: description.trim() || null,
        status,
        priority,
        due_at: due ? new Date(due + ":00+04:00").toISOString() : null,
        duration_min: durationMin,
      });
      const prevPref = getTaskAlarmPref(task.id);
      saveTaskAlarmPref(task.id, { ...prevPref, sound: alarmSound, nagging });
      await onChanged();
      onClose();
    } catch (e: any) {
      setErr(e?.message || "Yadda saxlamaq olmadı");
    } finally {
      setBusy(false);
    }
  }

  async function toggleAssignee(uid: string) {
    if (!task || !canManageAssignees) return;
    setErr("");
    const has = assignedIds.has(uid);
    try {
      if (has) await api("DELETE", `/tasks/${task.id}/assign/${uid}`);
      else await api("POST", `/tasks/${task.id}/assign`, { user_id: uid });
      const next = new Set(assignedIds);
      if (has) next.delete(uid);
      else next.add(uid);
      setAssignedIds(next);
      await onChanged();
      loadDetail(task.id);
    } catch (e: any) {
      setErr(e?.message || "Dəyişmək olmadı");
    }
  }

  async function addSubtask() {
    if (!task || !newSub.trim()) return;
    setErr("");
    try {
      await api("POST", "/tasks", {
        project_id: task.project_id,
        parent_task_id: task.id,
        title: newSub.trim(),
        due_at: task.due_at,
        assignees: [...assignedIds],
      });
      setNewSub("");
      await loadDetail(task.id);
      await onChanged();
    } catch (e: any) {
      setErr(e?.message || "Alt addım əlavə edilmədi");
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
      setErr(e?.message || "Yenilənmədi");
    }
  }

  async function deleteSubtask(s: Subtask) {
    if (!task) return;
    try {
      await api("PATCH", `/tasks/${s.id}`, { status: "cancelled" });
      setSubtasks((prev) => prev.filter((x) => x.id !== s.id));
      await onChanged();
    } catch (e: any) {
      setErr(e?.message || "Alt addım silinmədi");
    }
  }

  function setQuickDue(daysAhead: number, hour: number) {
    const b = new Date(Date.now() + 4 * 3600e3 + daysAhead * 864e5);
    const pad = (n: number) => String(n).padStart(2, "0");
    setDue(`${b.getUTCFullYear()}-${pad(b.getUTCMonth() + 1)}-${pad(b.getUTCDate())}T${pad(hour)}:00`);
  }

  async function deleteTask() {
    if (!task) return;
    setBusy(true);
    setErr("");
    try {
      await api("PATCH", `/tasks/${task.id}`, { status: "cancelled" });
      await onChanged();
      onClose();
    } catch (e: any) {
      setErr(e?.message || "Silinmədi");
    } finally {
      setBusy(false);
    }
  }

  async function addQuickReminder(offsetMin: number, label: string) {
    if (!task) return;
    const dueIso = fromBakuInput(due) || task.due_at;
    if (!dueIso) {
      setErr("Əvvəlcə son tarix seçin.");
      return;
    }
    const remindMs = new Date(dueIso).getTime() + offsetMin * 60e3;
    if (remindMs <= Date.now() - 30e3) {
      setErr("Seçilən alarm vaxtı artıq keçib.");
      return;
    }
    setErr("");
    try {
      await api("POST", "/reminders", {
        task_id: task.id,
        note: `${title.trim() || task.title} · ${label}`,
        remind_at: new Date(remindMs).toISOString(),
      });
      setAlarmMsg(`Alarm əlavə olundu: ${label}`);
      window.setTimeout(() => setAlarmMsg(""), 3000);
      loadDetail(task.id);
    } catch (e: any) {
      setErr(e?.message || "Alarm əlavə edilmədi");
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
      setErr(e?.message || "Şərh göndərilmədi");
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
      setErr(e?.message || "Tapşırıq ötürülmədi");
    } finally {
      setHandoffBusy(false);
    }
  }

  const subDone = subtasks.filter((s) => s.status === "done").length;
  const comments = events.filter((ev) => ev.type === "comment");
  const otherMembers = members.filter((m) => m.id !== meId && !assignedIds.has(m.id));
  const canHandoff = Boolean(meId && assignedIds.has(meId) && otherMembers.length > 0);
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

  return (
    <Modal
      open={Boolean(task)}
      onOpenChange={(o) => { if (!o) onClose(); }}
      title="Tapşırığı redaktə et"
      maxWidthClass="max-w-[490px]"
    >
      <form onSubmit={save} className="flex flex-col gap-3.5">
          <label className="block text-[11.5px] font-bold uppercase tracking-wider text-ink-3">
            Tapşırıq başlığı
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-[14.5px] font-semibold normal-case tracking-normal text-ink outline-none focus:border-lilac-deep"
            />
          </label>

          <label className="block text-[11.5px] font-bold uppercase tracking-wider text-ink-3">
            Qeyd / açıqlama
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Əlavə qeydlər…"
              className="mt-1.5 w-full rounded-xl border border-line bg-white px-3.5 py-2 text-[13.5px] font-normal normal-case tracking-normal text-ink outline-none focus:border-lilac-deep"
            />
          </label>

          <div className="grid grid-cols-2 gap-2.5">
            <SelectMenu
              value={status}
              onChange={(v) => setStatus(v as ApiTask["status"])}
              options={[
                { value: "todo", label: "Gözləyir" },
                { value: "in_progress", label: "İcrada" },
                { value: "review", label: "Yoxlamada" },
                { value: "done", label: "Bitib" },
              ]}
            />
            <SelectMenu
              value={priority}
              onChange={(v) => setPriority(v as ApiTask["priority"])}
              options={[
                { value: "low", label: "Aşağı" },
                { value: "normal", label: "Normal" },
                { value: "high", label: "Vacib" },
                { value: "urgent", label: "Təcili" },
              ]}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-[11.5px] font-bold uppercase tracking-wider text-ink-3">Son tarix</span>
            <div className="flex items-center gap-2">
              <input
                type="datetime-local"
                value={due}
                onChange={(e) => setDue(e.target.value)}
                className="flex-1 rounded-xl border border-line bg-white px-3 py-2 text-[13.5px] text-ink"
              />
              {due && (
                <button
                  type="button"
                  onClick={() => setDue("")}
                  className="rounded-xl border border-line bg-canvas px-3 py-2 text-[12px] font-semibold text-ink-2 hover:text-ink"
                >
                  Təmizlə
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" onClick={() => setQuickDue(0, 18)} className="rounded-full border border-line bg-canvas px-2.5 py-1 text-[11.5px] font-semibold text-ink-2 hover:text-ink">Bu gün 18:00</button>
              <button type="button" onClick={() => setQuickDue(1, 10)} className="rounded-full border border-line bg-canvas px-2.5 py-1 text-[11.5px] font-semibold text-ink-2 hover:text-ink">Sabah 10:00</button>
              <button type="button" onClick={() => setQuickDue(1, 15)} className="rounded-full border border-line bg-canvas px-2.5 py-1 text-[11.5px] font-semibold text-ink-2 hover:text-ink">Sabah 15:00</button>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <Clock size={12} className="text-ink-3" />
              {[
                [15, "15d"],
                [30, "30d"],
                [45, "45d"],
                [60, "1s"],
                [90, "1.5s"],
                [120, "2s"],
              ].map(([m, lbl]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setDurationMin(Number(m))}
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition ${
                    durationMin === Number(m) ? "border-ink bg-ink text-white" : "border-line bg-white text-ink-2 hover:text-ink"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2 rounded-2xl border border-line bg-canvas/55 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-ink-3">
                <BellRing size={12} /> Alarm və səs
              </span>
              <button
                type="button"
                onClick={() => {
                  const next = !nagging;
                  setNagging(next);
                  saveTaskAlarmPref(task.id, { ...getTaskAlarmPref(task.id), sound: alarmSound, nagging: next });
                }}
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition ${
                  nagging ? "border-rose-deep bg-rose-deep text-white" : "border-line bg-white text-ink-2 hover:text-ink"
                }`}
              >
                İsrarlı: {nagging ? "Açıq" : "Bağlı"}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Volume2 size={12} className="text-ink-3" />
              {(
                [
                  ["nudge", "Yumşaq"],
                  ["chime", "Zəng"],
                  ["urgent", "Təcili"],
                  ["silent", "Səssiz"],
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
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition ${
                    alarmSound === sVal ? "border-ink bg-ink text-white" : "border-line bg-white text-ink-2 hover:text-ink"
                  }`}
                >
                  {sLbl}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button type="button" onClick={() => addQuickReminder(-5, "5 dəq sonra başlayır")} className="rounded-full border border-lilac-deep/40 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-lilac-ink hover:bg-lilac/30">+ 5 dəq əvvəl</button>
              <button type="button" onClick={() => addQuickReminder(-15, "15 dəq sonra başlayır")} className="rounded-full border border-lilac-deep/40 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-lilac-ink hover:bg-lilac/30">+ 15 dəq əvvəl</button>
              <button type="button" onClick={() => addQuickReminder(0, "İndi başlayır")} className="rounded-full border border-lilac-deep/40 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-lilac-ink hover:bg-lilac/30">+ Vaxtında</button>
            </div>
            {alarmMsg && <div className="text-[11.5px] font-semibold text-mint-ink">{alarmMsg}</div>}
          </div>

          <div>
            <div className="mb-1.5 text-[11.5px] font-bold uppercase tracking-wider text-ink-3">İcraçılar</div>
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
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-ink-3">
                  <ArrowRightLeft size={12} /> Tapşırığı ötür
                </span>
                <select
                  value={handoffTo}
                  onChange={(e) => setHandoffTo(e.target.value)}
                  className="min-w-0 flex-1 rounded-lg border border-line bg-white px-2.5 py-1.5 text-[12.5px] font-medium text-ink outline-none focus:border-lilac-deep"
                >
                  <option value="">Üzv seçin…</option>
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
                  {handoffBusy ? "Ötürülür…" : "Ötür"}
                </button>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-line bg-canvas/55 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11.5px] font-bold uppercase tracking-wider text-ink-3">Alt addımlar</span>
              {subtasks.length > 0 && (
                <span className="text-[11.5px] font-semibold text-ink-2 tabular">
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
                    <span className={`truncate ${s.status === "done" ? "text-ink-3 line-through" : "font-medium text-ink"}`}>{s.title}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteSubtask(s)}
                    aria-label="Alt addımı sil"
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
                placeholder="Yeni alt addım…"
                className="min-w-0 flex-1 rounded-xl border border-line bg-white px-3 py-1.5 text-[13px] outline-none focus:border-lilac-deep"
              />
              <button
                type="button"
                onClick={addSubtask}
                disabled={!newSub.trim()}
                className="inline-flex items-center gap-1 rounded-xl border border-line bg-white px-3 py-1.5 text-[12.5px] font-semibold text-ink disabled:opacity-45"
              >
                <Plus size={13} /> Əlavə et
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-line bg-canvas/55 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[11.5px] font-bold uppercase tracking-wider text-ink-3">
                <MessageSquare size={12} /> Şərhlər
              </span>
              {comments.length > 0 && (
                <span className="text-[11.5px] font-semibold text-ink-2 tabular">{comments.length}</span>
              )}
            </div>
            {comments.length > 0 && (
              <div className="mb-2 flex max-h-36 flex-col gap-1.5 overflow-y-auto">
                {comments.map((ev) => (
                  <div key={ev.id} className="rounded-xl bg-white px-3 py-2 text-[12.5px]">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-ink-3">
                      <span className="font-semibold text-ink-2">{ev.actor || "Üzv"}</span>
                      <span className="tabular">
                        {new Date(ev.created_at).toLocaleString("az-AZ", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" })}
                      </span>
                    </div>
                    <div className="mt-0.5 whitespace-pre-wrap break-words text-ink">{parseCommentText(ev.data)}</div>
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
                placeholder="Şərh yazın…"
                className="min-w-0 flex-1 rounded-xl border border-line bg-white px-3 py-1.5 text-[13px] outline-none focus:border-lilac-deep"
              />
              <button
                type="button"
                onClick={addComment}
                disabled={!commentText.trim() || commentBusy}
                className="inline-flex items-center gap-1 rounded-xl bg-ink px-3 py-1.5 text-[12.5px] font-semibold text-white disabled:opacity-45"
              >
                <Send size={12} /> Göndər
              </button>
            </div>
          </div>

          <div>
            <button
              type="button"
              onClick={() => setShowHistory((s) => !s)}
              className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-ink-3 hover:text-ink"
            >
              <History size={14} /> Tarixçə ({events.length})
            </button>
            {showHistory && (
              <div className="mt-2 max-h-36 overflow-auto rounded-xl border border-line bg-white p-2.5 text-[12px] text-ink-2">
                {events.map((ev) => (
                  <div key={ev.id} className="flex items-center justify-between gap-2 border-b border-line/60 py-1 last:border-0">
                    <span>
                      <b>{EVENT_LABEL[ev.type] || ev.type}</b>
                      {ev.actor ? ` · ${ev.actor}` : ""}
                    </span>
                    <span className="shrink-0 text-[11px] text-ink-3 tabular">
                      {new Date(ev.created_at).toLocaleString("az-AZ", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" })}
                    </span>
                  </div>
                ))}
                {!events.length && <div className="text-ink-3">Hələ tarixçə yoxdur.</div>}
              </div>
            )}
          </div>

          {err && <div className="text-[12.5px] font-semibold text-rose-ink">{err}</div>}

          <div className="mt-1 flex items-center gap-2 border-t border-line pt-3">
            {!confirmDel ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmDel(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose bg-rose/30 px-3.5 py-2 text-[13px] font-semibold text-rose-ink disabled:opacity-50"
              >
                <Trash2 size={14} /> Sil
              </button>
            ) : (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={deleteTask}
                  className="rounded-xl bg-rose-deep px-3 py-2 text-[12.5px] font-semibold text-white disabled:opacity-50"
                >
                  Bəli, sil
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDel(false)}
                  className="rounded-xl border border-line bg-white px-2.5 py-2 text-[12.5px] font-semibold text-ink-2"
                >
                  Xeyr
                </button>
              </div>
            )}
            <span className="flex-1" />
            <button type="button" onClick={onClose} className="rounded-xl border border-line bg-white px-3.5 py-2 text-[13px] font-semibold text-ink-2">
              Bağla
            </button>
            <button type="submit" disabled={busy} className="rounded-xl bg-ink px-4 py-2 text-[13px] font-semibold text-white disabled:opacity-50">
              {busy ? "Saxlanır…" : "Yadda saxla"}
            </button>
          </div>
      </form>
    </Modal>
  );
}
