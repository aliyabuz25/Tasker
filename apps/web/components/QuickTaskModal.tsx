"use client";

import { Emoji } from "@/components/ui/Emoji";
import { ui, uiLang } from "@/lib/ui";
import { ChevronDown, AlertTriangle, BellRing, Calendar, Clock, Mic, Plus, Square, Volume2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { api, type ApiMember, type ApiTask } from "@/lib/api";
import { AiSteps, EnergyPicker, LookPicker, RepeatPicker } from "@/components/TaskFields";
import { allDayIso, COLORS, dayKey, ruleText, type Color, type Rule } from "@/lib/tasks";
import { fold } from "@/lib/ui";
import { buildSpeechGrammar, cleanSpokenTranscript, mendHeard, otherHearings, pickBestAlternative } from "@/lib/voice";
import {
  findScheduleConflict,
  formatTimeRangeBaku,
  fromBakuInput,
  parseQuickTaskInput,
  playAlarmSound,
  saveTaskAlarmPref,
  toBakuInput,
  type AlarmSound,
} from "@/lib/alarms";

type Props = {
  open: boolean;
  defaultStatus?: ApiTask["status"];
  projectId: string;
  members: ApiMember[];
  meId: string;
  tasks: ApiTask[];
  /** "2026-12-24T" or "2026-12-24T14:00": the day it is added to */
  when?: string;
  onClose: () => void;
  onCreated: () => Promise<void> | void;
};

const DURATION_OPTIONS = [
  { value: 15, label: "15 dəq" },
  { value: 30, label: "30 dəq" },
  { value: 45, label: "45 dəq" },
  { value: 60, label: "1 saat" },
  { value: 90, label: "1.5 saat" },
  { value: 120, label: "2 saat" },
];

const ALARM_OFFSETS: Array<{ key: number; label: string; apiLabel: string }> = [
  { key: -60, label: "1 saat əvvəl", apiLabel: "1 saat sonra başlayır" },
  { key: -30, label: "30 dəq əvvəl", apiLabel: "30 dəq sonra başlayır" },
  { key: -15, label: "15 dəq əvvəl", apiLabel: "15 dəq sonra başlayır" },
  { key: -5, label: "5 dəq əvvəl", apiLabel: "5 dəq sonra başlayır" },
  { key: 0, label: "Vaxtında", apiLabel: "İndi başlayır" },
];

const SOUND_OPTIONS: Array<{ value: AlarmSound; label: string }> = [
  { value: "nudge", label: "Yumşaq" },
  { value: "chime", label: "Zəng" },
  { value: "urgent", label: "Təcili" },
  { value: "silent", label: "Səssiz" },
];

export function QuickTaskModal({
  open,
  defaultStatus = "todo",
  projectId,
  members,
  meId,
  tasks,
  when = "",
  onClose,
  onCreated,
}: Props) {
  const [rawInput, setRawInput] = useState("");
  const [description, setDescription] = useState("");
  const [dueInput, setDueInput] = useState("");
  const [manualDue, setManualDue] = useState(false);
  const [durationMin, setDurationMin] = useState(30);
  const [manualDur, setManualDur] = useState(false);
  const [priority, setPriority] = useState<"low" | "normal" | "high" | "urgent">("normal");
  const [manualPrio, setManualPrio] = useState(false);
  const [more, setMore] = useState(false);
  const [assignees, setAssignees] = useState<Set<string>>(new Set());
  const [manualAssign, setManualAssign] = useState(false);
  const [repeat, setRepeat] = useState<Rule | null>(null);
  const [allDay, setAllDay] = useState(false);
  const [icon, setIcon] = useState("");
  const [color, setColor] = useState<Color | null>(null);
  const [energy, setEnergy] = useState<number | null>(null);
  const [picked, setPicked] = useState("");   // the earlier title that was just taken over
  const [manualRepeat, setManualRepeat] = useState(false);
  const [offsets, setOffsets] = useState<Set<number>>(new Set([-5, 0]));
  const [endAlert, setEndAlert] = useState(false);
  const [sound, setSound] = useState<AlarmSound>("nudge");
  const [nagging, setNagging] = useState(false);
  const [subtasks, setSubtasks] = useState<string[]>([]);
  const [subDraft, setSubDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [dictating, setDictating] = useState(false);
  const recRef = useRef<any>(null);

  useEffect(() => {
    if (!open) {
      try { recRef.current?.abort?.(); } catch {}
      recRef.current = null;
      setDictating(false);
      return;
    }
    setRawInput("");
    setDescription("");
    // added from an open day: that day at the given hour, else the whole day
    setDueInput(when ? when + (when.endsWith("T") ? "09:00" : "") : "");
    setAllDay(when.endsWith("T"));
    setIcon("");
    setColor(null);
    setEnergy(null);
    setPicked("");
    setManualDue(false);
    setDurationMin(30);
    setManualDur(false);
    setPriority("normal");
    setManualPrio(false);
    setAssignees(new Set(meId ? [meId] : []));
    setManualAssign(false);
    setRepeat(null);
    setManualRepeat(false);
    setOffsets(new Set([-5, 0]));
    setEndAlert(false);
    setSound("nudge");
    setNagging(false);
    setSubtasks([]);
    setSubDraft("");
    setErr("");
  }, [open, meId, when]);

  const parsed = useMemo(() => parseQuickTaskInput(rawInput, members), [rawInput, members]);

  useEffect(() => {
    if (!manualDue && parsed.dueInput) { setDueInput(parsed.dueInput); setAllDay(false); }
  }, [parsed.dueInput, manualDue]);

  useEffect(() => {
    if (!manualDur && parsed.durationMin) setDurationMin(parsed.durationMin);
  }, [parsed.durationMin, manualDur]);

  useEffect(() => {
    if (!manualPrio && parsed.priority) setPriority(parsed.priority);
  }, [parsed.priority, manualPrio]);

  useEffect(() => {
    if (!manualAssign && parsed.assigneeIds.length > 0) {
      setAssignees(new Set(parsed.assigneeIds));
    }
  }, [parsed.assigneeIds, manualAssign]);

  useEffect(() => {
    if (!manualRepeat && parsed.repeat) {
      setRepeat({ ...parsed.repeat, interval: 1 });
    }
  }, [parsed.repeat, manualRepeat]);

  const conflict = useMemo(
    () => (dueInput && !allDay ? findScheduleConflict(dueInput, durationMin, tasks, undefined, assignees.size ? assignees : [meId]) : null),
    [dueInput, allDay, durationMin, tasks, assignees, meId],
  );

  // titles used before come back with their length, icon and colour
  const earlier = useMemo(() => {
    const q = fold(rawInput.trim()), seen = new Set<string>(), out: ApiTask[] = [];
    if (q.length < 2 || rawInput === picked) return out;
    for (const t of [...tasks].sort((a, b) => b.created_at.localeCompare(a.created_at))) {
      const k = fold(t.title);
      if (k === q || !k.includes(q) || seen.has(k) || t.status === "cancelled") continue;
      seen.add(k);
      if (out.push(t) === 3) break;
    }
    return out;
  }, [rawInput, tasks, picked]);
  function takeOver(t: ApiTask) {
    setRawInput(t.title);
    setPicked(t.title);
    if (t.duration_min) { setDurationMin(t.duration_min); setManualDur(true); }
    setPriority(t.priority);
    setManualPrio(true);
    setIcon(t.icon || "");
    setColor(COLORS.includes(t.color as Color) ? (t.color as Color) : null);
    setEnergy(t.energy);
  }

  const rangePreview = dueInput && !allDay ? formatTimeRangeBaku(dueInput, durationMin) : "";

  function setQuickDate(kind: "today18" | "tomorrow10" | "plus1h" | "clear") {
    setManualDue(true);
    if (kind !== "clear") setAllDay(false);
    if (kind === "clear") {
      setDueInput("");
      return;
    }
    const nowMs = Date.now();
    if (kind === "plus1h") {
      const rounded = Math.ceil((nowMs + 60 * 60e3) / (15 * 60e3)) * (15 * 60e3);
      setDueInput(toBakuInput(new Date(rounded).toISOString()));
      return;
    }
    const b = new Date(nowMs + 4 * 3600e3 + (kind === "tomorrow10" ? 864e5 : 0));
    const pad = (n: number) => String(n).padStart(2, "0");
    const h = kind === "tomorrow10" ? 10 : 18;
    setDueInput(`${b.getUTCFullYear()}-${pad(b.getUTCMonth() + 1)}-${pad(b.getUTCDate())}T${pad(h)}:00`);
  }

  function toggleOffset(val: number) {
    setOffsets((prev) => {
      const next = new Set(prev);
      if (next.has(val)) next.delete(val);
      else next.add(val);
      return next;
    });
  }

  function addSubtaskItem() {
    const clean = subDraft.trim();
    if (!clean) return;
    setSubtasks((prev) => [...prev, clean]);
    setSubDraft("");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const title = (parsed.cleanTitle || rawInput).trim();
    if (!title) {
      setErr(ui("Tapşırıq başlığı yazın."));
      return;
    }
    if (!projectId) {
      setErr(ui("Layihə tapılmadı."));
      return;
    }
    setBusy(true);
    setErr("");
    try {
      const dueIso = dueInput && allDay ? allDayIso(dueInput.slice(0, 10)) : fromBakuInput(dueInput);
      const alarmList = [
        ...[...offsets].map((k) => ({
          offset_min: k,
          label: ui(ALARM_OFFSETS.find((o) => o.key === k)?.apiLabel || ""),
        })),
        ...(endAlert ? [{ offset_min: durationMin, label: ui("Müddət bitdi") }] : []),
      ];

      const created = await api<ApiTask & { created_count?: number }>("POST", "/tasks", {
        project_id: projectId,
        title,
        description: description.trim() || null,
        status: defaultStatus,
        priority,
        due_at: dueIso,
        duration_min: durationMin,
        assignees: [...assignees],
        subtasks,
        repeat: dueIso ? repeat : null,
        icon: icon || undefined,
        color,
        energy,
        all_day: Boolean(dueIso && allDay),
        alarms: dueIso && !allDay ? alarmList : [],
      });

      if (created?.id) {
        saveTaskAlarmPref(created.id, {
          sound,
          nagging,
          offsets: [...offsets, ...(endAlert ? [9999] : [])],
        });
      }
      await onCreated();
      onClose();
    } catch (ex: unknown) {
      setErr((ex as Error)?.message || ui("Tapşırıq yaradılmadı."));
    } finally {
      setBusy(false);
    }
  }

  function toggleDictation() {
    if (dictating) {
      try { recRef.current?.stop?.(); } catch {}   // its end brings the last words
      setDictating(false);
      return;
    }
    const SR = typeof window !== "undefined" ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : null;
    if (!SR) {
      setErr(ui("Bu brauzerdə canlı səs tanıma dəstəklənmir."));
      return;
    }
    setErr("");
    const base = rawInput.trim();
    const startWith = (bcp: string) => {
      const rec = new SR();
      rec.lang = bcp;
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 5;
      buildSpeechGrammar(rec, members);
      let finalChunk = "";
      let interimChunk = "";
      let parts: string[][] = [];
      rec.onresult = (e: any) => {
        finalChunk = "";
        interimChunk = "";
        parts = [];
        for (let i = 0; i < e.results.length; i++) {
          const r = e.results[i];
          const txt = cleanSpokenTranscript(pickBestAlternative(r, members), members);
          if (!txt) continue;
          parts.push([txt, ...Array.from({ length: r.length }, (_, k) => String(r[k]?.transcript || "").trim())].filter(Boolean));
          if (r.isFinal) finalChunk += (finalChunk ? " " : "") + txt;
          else interimChunk += (interimChunk ? " " : "") + txt;
        }
        setRawInput([base, finalChunk, interimChunk].filter(Boolean).join(" "));
      };
      rec.onerror = (e: any) => {
        if (e.error === "language-not-supported" && bcp === "az-AZ") {
          return startWith("tr-TR");
        }
        recRef.current = null;
        setDictating(false);
      };
      rec.onend = () => {
        const tail = cleanSpokenTranscript([finalChunk, interimChunk].filter(Boolean).join(" "), members);
        const said = [base, tail].filter(Boolean).join(" ");
        if (tail) {
          setRawInput(said);
          // the AI settles doubtful words, unless the text was changed meanwhile
          mendHeard([said, ...otherHearings(parts, base)], uiLang()).then((better) => setRawInput((now) => (now === said ? better : now)));
        }
        recRef.current = null;
        setDictating(false);
      };
      recRef.current = rec;
      setDictating(true);
      try { rec.start(); } catch { setDictating(false); }
    };
    startWith({ tr: "tr-TR", en: "en-US", ru: "ru-RU", de: "de-DE", fr: "fr-FR" }[uiLang()] || "az-AZ");
  }

  return (
    <Modal
      open={open}
      onOpenChange={(o) => { if (!o) onClose(); }}
      title={ui("Yeni tapşırıq və alarm")}
      maxWidthClass="max-w-[540px]"
    >
      <form onSubmit={submit} className="flex flex-col gap-3.5">
        {/* Instant 0ms NLP Capture with Live Dictation */}
        <div>
          <div className="flex items-center gap-2.5">
          <LookPicker icon={icon} color={color} onIcon={setIcon} onColor={setColor} />
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-2xl border border-line-strong bg-white px-3.5 py-2 focus-within:border-lilac-deep">
            <input
              autoFocus
              value={rawInput}
              onChange={(e) => setRawInput(e.target.value)}
              placeholder={dictating ? ui("Dinləyirəm…") : ui("Məs: Sabah 14:30 45 dəq @Rəşad !təcili depo sayımı")}
              className="min-w-0 flex-1 bg-transparent py-1 text-[15px] font-semibold text-ink outline-none placeholder:text-ink-3"
            />
            <button
              type="button"
              onClick={toggleDictation}
              aria-label={ui("Səslə yaz")}
              title={ui("Səslə diktə et")}
              className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl transition active:scale-95 ${
                dictating ? "bg-rose-deep text-white" : "bg-canvas text-ink-2 hover:text-ink"
              }`}
            >
              {dictating ? <Square size={14} fill="currentColor" /> : <Mic size={17} />}
            </button>
          </div>
          </div>
          {earlier.length > 0 && (
            <div className="mt-1.5 flex flex-col" role="group" aria-label={ui("Əvvəlki tapşırıqlardan")}>
              {earlier.map((t) => (
                <button key={t.id} type="button" onClick={() => takeOver(t)} className="flex min-h-9 items-center gap-2 rounded-xl px-2.5 text-left text-[13px] text-ink-2 hover:bg-canvas hover:text-ink">
                  <span aria-hidden="true" className="grid w-5 place-items-center">{t.icon ? <Emoji e={t.icon} size={18} /> : "·"}</span><span className="truncate">{t.title}</span>
                </button>
              ))}
            </div>
          )}
          {parsed.chips.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[12.5px] font-medium text-lilac-deep">
                {ui("Tanındı:")}
              </span>
              {parsed.chips.map((ch, idx) => (
                <span
                  key={`${ch.kind}-${idx}`}
                  className="rounded-full border border-lilac-deep/30 bg-lilac/35 px-2.5 py-0.5 text-[12.5px] font-medium text-lilac-ink"
                >
                  {ch.label}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Live Schedule Conflict Warning + 1-Click Auto-Slot */}
        {conflict && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-butter-deep/40 bg-butter/40 px-3.5 py-2.5 text-[12px] text-butter-ink">
            <span className="flex min-w-0 items-center gap-2 font-medium">
              <AlertTriangle size={15} className="shrink-0" />
              <span className="truncate">
                {ui("Kəsişir")}: <b>{conflict.conflictTitle}</b> ({conflict.conflictRange})
              </span>
            </span>
            <button
              type="button"
              onClick={() => {
                setManualDue(true);
                setDueInput(conflict.freeSlotInput);
              }}
              className="shrink-0 rounded-full bg-ink px-3 py-1 text-[12.5px] font-medium text-white transition hover:opacity-90"
            >
              {ui("Boş vaxta köçür")} ({conflict.freeSlotLabel})
            </button>
          </div>
        )}

        {/* Date / Time Blocking */}
        <div className="flex flex-col gap-2 rounded-2xl border border-line bg-canvas/55 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-ink-3">
              <Calendar size={12} /> {ui("Vaxt bloku")}
            </span>
            {rangePreview && (
              <span className="rounded-full bg-white px-2.5 py-0.5 text-[12.5px] font-medium text-ink tabular">
                {rangePreview}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" onClick={() => setQuickDate("plus1h")} className="rounded-full border border-line bg-white px-2.5 py-1 text-[12.5px] font-medium text-ink-2 hover:text-ink">+{ui("1 saat")}</button>
            <button type="button" onClick={() => setQuickDate("today18")} className="rounded-full border border-line bg-white px-2.5 py-1 text-[12.5px] font-medium text-ink-2 hover:text-ink">{ui("Bu gün 18:00")}</button>
            <button type="button" onClick={() => setQuickDate("tomorrow10")} className="rounded-full border border-line bg-white px-2.5 py-1 text-[12.5px] font-medium text-ink-2 hover:text-ink">{ui("Sabah 10:00")}</button>
            {dueInput && (
              <button type="button" onClick={() => setQuickDate("clear")} className="rounded-full border border-line bg-white px-2.5 py-1 text-[12.5px] font-medium text-rose-ink">{ui("Tarixsiz")}</button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <input
              type={allDay ? "date" : "datetime-local"}
              aria-label={ui("Tarix")}
              value={allDay ? dueInput.slice(0, 10) : dueInput}
              onChange={(e) => {
                setManualDue(true);
                setDueInput(allDay && e.target.value ? `${e.target.value}T09:00` : e.target.value);
              }}
              className="min-w-0 flex-1 rounded-xl border border-line bg-white px-3 py-2 text-[13px] text-ink"
            />
            <label className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-2 text-[13px] font-medium text-ink-2">
              <input type="checkbox" checked={allDay} onChange={(e) => { setManualDue(true); setAllDay(e.target.checked); if (e.target.checked && !dueInput) setDueInput(`${dayKey()}T09:00`); }} className="h-4 w-4 accent-lilac-deep" />
              {ui("Bütün gün")}
            </label>
          </div>
          {!allDay && <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <Clock size={12} className="text-ink-3" />
            {DURATION_OPTIONS.map((d) => {
              const on = durationMin === d.value;
              return (
                <button
                  key={d.value}
                  type="button"
                  onClick={() => {
                    setManualDur(true);
                    setDurationMin(d.value);
                  }}
                  className={`rounded-full border px-2.5 py-1 text-[12.5px] font-medium transition ${
                    on ? "border-ink bg-ink text-white" : "border-line bg-white text-ink-2 hover:text-ink"
                  }`}
                >
                  {ui(d.label)}
                </button>
              );
            })}
          </div>}
        </div>

        {/* Assignees */}
        <div>
          <div className="mb-1.5 text-[12.5px] font-medium text-ink-3">{ui("İcraçılar")}</div>
          <div className="flex flex-wrap gap-1.5">
            {members.map((m) => {
              const on = assignees.has(m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setManualAssign(true);
                    setAssignees((prev) => {
                      const next = new Set(prev);
                      if (next.has(m.id)) next.delete(m.id);
                      else next.add(m.id);
                      return next;
                    });
                  }}
                  className={`rounded-full border px-3 py-1 text-[12px] font-semibold transition ${
                    on ? "border-lilac-deep bg-lilac-deep text-white" : "border-line-strong bg-white text-ink hover:bg-canvas"
                  }`}
                >
                  {m.full_name}
                </button>
              );
            })}
          </div>
        </div>

        {/* Priority */}
        <div>
          <div>
            <div className="mb-1.5 text-[12.5px] font-medium text-ink-3">{ui("Vaciblik")}</div>
            <div className="flex gap-1.5">
              {(["normal", "high", "urgent"] as const).map((p) => {
                const on = priority === p;
                const label = p === "urgent" ? ui("Təcili") : p === "high" ? ui("Vacib") : ui("Normal");
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => {
                      setManualPrio(true);
                      setPriority(p);
                    }}
                    className={`flex-1 rounded-xl border py-1.5 text-[12px] font-semibold transition ${
                      on
                        ? p === "urgent"
                          ? "border-rose-deep bg-rose-deep text-white"
                          : "border-ink bg-ink text-white"
                        : "border-line bg-white text-ink-2 hover:text-ink"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* what most tasks do not need */}
        <button
          type="button"
          onClick={() => setMore((m) => !m)}
          aria-expanded={more}
          className="-mx-2 flex min-h-10 items-center gap-2 rounded-xl px-2 text-left text-[13px] font-medium text-ink-2 hover:bg-canvas hover:text-ink"
        >
          <ChevronDown size={16} className={`shrink-0 transition-transform ${more ? "rotate-180" : ""}`} />
          {ui("Digər seçimlər")}
          {!more && <span className="min-w-0 truncate font-normal text-ink-3">{[dueInput && !allDay ? ALARM_OFFSETS.filter((a) => offsets.has(a.key)).map((a) => ui(a.label)).join(", ") : "", ruleText(repeat)].filter(Boolean).join(", ")}</span>}
        </button>
        {more && (
          <div className="flex flex-col gap-3.5">
        {/* Multi-Alarm & Persistent Nagging Alarm Studio */}
        {!allDay && <div className="flex flex-col gap-2.5 rounded-2xl border border-line bg-canvas/55 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-ink-3">
              <BellRing size={12} /> {ui("Alarm və bildirişlər")}
            </span>
            <button
              type="button"
              onClick={() => setNagging((n) => !n)}
              className={`rounded-full border px-2.5 py-0.5 text-[12.5px] font-medium transition ${
                nagging
                  ? "border-rose-deep bg-rose-deep text-white"
                  : "border-line bg-white text-ink-2 hover:text-ink"
              }`}
            >
              {ui("İsrarlı alarm:")} {nagging ? ui("Açıq") : ui("Bağlı")}
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {ALARM_OFFSETS.map((al) => {
              const on = offsets.has(al.key);
              return (
                <button
                  key={al.key}
                  type="button"
                  onClick={() => toggleOffset(al.key)}
                  className={`rounded-full border px-2.5 py-1 text-[12.5px] font-medium transition ${
                    on ? "border-lilac-deep bg-lilac/40 text-lilac-ink" : "border-line bg-white text-ink-2 hover:text-ink"
                  }`}
                >
                  {ui(al.label)}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setEndAlert((v) => !v)}
              className={`rounded-full border px-2.5 py-1 text-[12.5px] font-medium transition ${
                endAlert ? "border-lilac-deep bg-lilac/40 text-lilac-ink" : "border-line bg-white text-ink-2 hover:text-ink"
              }`}
            >
              {ui("Bitişdə")}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <Volume2 size={12} className="text-ink-3" />
            {SOUND_OPTIONS.map((s) => {
              const on = sound === s.value;
              return (
                <button
                  key={s.value}
                  type="button"
                  onClick={() => {
                    setSound(s.value);
                    playAlarmSound(s.value);
                  }}
                  className={`rounded-full border px-2.5 py-1 text-[12.5px] font-medium transition ${
                    on ? "border-ink bg-ink text-white" : "border-line bg-white text-ink-2 hover:text-ink"
                  }`}
                >
                  {ui(s.label)}
                </button>
              );
            })}
          </div>
        </div>}

          {dueInput
            ? <RepeatPicker value={repeat} from={dueInput.slice(0, 10)} onChange={(r) => { setManualRepeat(true); setRepeat(r); }} />
            : <p className="text-[12.5px] text-ink-3">{ui("Təkrarlamaq üçün tarix seçin.")}</p>}
          <EnergyPicker value={energy} onChange={setEnergy} />

        {/* Quick Subtasks */}
        <div>
          <div className="mb-1.5 text-[12.5px] font-medium text-ink-3">{ui("Alt addımlar")}</div>
          {subtasks.length > 0 && (
            <div className="mb-2 flex flex-col gap-1">
              {subtasks.map((st, idx) => (
                <div key={idx} className="flex items-center justify-between rounded-xl border border-line bg-white px-3 py-1.5 text-[12.5px]">
                  <span className="truncate font-medium text-ink">{st}</span>
                  <button
                    type="button"
                    onClick={() => setSubtasks((prev) => prev.filter((_, i) => i !== idx))}
                    className="ml-2 text-ink-3 hover:text-rose-ink"
                  >
                    <X size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="flex gap-2">
            <input
              value={subDraft}
              onChange={(e) => setSubDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addSubtaskItem();
                }
              }}
              placeholder={ui("Alt addım yazın və Enter basın…")}
              className="min-w-0 flex-1 rounded-xl border border-line bg-white px-3 py-1.5 text-[13px] text-ink outline-none focus:border-lilac-deep"
            />
            <button
              type="button"
              onClick={addSubtaskItem}
              disabled={!subDraft.trim()}
              className="inline-flex items-center gap-1 rounded-xl border border-line bg-white px-3 py-1.5 text-[12.5px] font-semibold text-ink disabled:opacity-45"
            >
              <Plus size={13} /> {ui("Əlavə et")}
            </button>
          </div>
          <AiSteps title={(parsed.cleanTitle || rawInput).trim()} description={description} have={subtasks} onAdd={(steps) => setSubtasks((prev) => [...prev, ...steps])} />
        </div>

        {/* Optional Note */}
        <textarea
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={ui("Əlavə qeyd (istəyə bağlı)…")}
          className="w-full rounded-xl border border-line bg-white px-3 py-2 text-[13px] text-ink outline-none focus:border-lilac-deep"
        />

          </div>
        )}

        {err && <div className="text-[12.5px] font-semibold text-rose-ink">{err}</div>}

        <div className="sticky -bottom-4 z-10 -mb-4 shadow-[0_8px_0_var(--color-sheet)] sm:-bottom-6 flex items-center justify-end gap-2 border-t border-line bg-sheet py-3 sm:-mb-6">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-line bg-white px-4 py-2 text-[13px] font-semibold text-ink-2 hover:text-ink"
          >
            {ui("Ləğv et")}
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-ink px-5 py-2 text-[13px] font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
          >
            {busy ? ui("Yaradılır…") : repeat && dueInput ? ui("Seriya yarat") : ui("Tapşırıq yarat")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
