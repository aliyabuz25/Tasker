"use client";

import { AlertCircle, Calendar, Check, Clock, Inbox as InboxIcon, Play, Plus, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { api, type ApiMember, type ApiTask } from "@/lib/api";
import { fromBakuInput, parseQuickTaskInput } from "@/lib/alarms";

type Props = {
  tasks: ApiTask[];
  members: ApiMember[];
  meId: string;
  projectId: string;
  onSelectTask: (t: ApiTask) => void;
  onRefresh: () => Promise<void> | void;
};

const pad = (n: number) => String(n).padStart(2, "0");

function quickDueIso(daysAhead: number, hour: number): string {
  const b = new Date(Date.now() + 4 * 3600e3 + daysAhead * 864e5);
  return new Date(`${b.getUTCFullYear()}-${pad(b.getUTCMonth() + 1)}-${pad(b.getUTCDate())}T${pad(hour)}:00:00+04:00`).toISOString();
}

function fmtShort(iso: string | null): string {
  if (!iso) return "Tarixsiz";
  const b = new Date(new Date(iso).getTime() + 4 * 3600e3);
  return `${pad(b.getUTCDate())}.${pad(b.getUTCMonth() + 1)} · ${pad(b.getUTCHours())}:${pad(b.getUTCMinutes())}`;
}

export function SmartInbox({ tasks, members, meId, projectId, onSelectTask, onRefresh }: Props) {
  const [quick, setQuick] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const parsed = useMemo(() => parseQuickTaskInput(quick, members), [quick, members]);

  const { overdue, unscheduled, today } = useMemo(() => {
    const now = new Date();
    const bNow = new Date(now.getTime() + 4 * 3600e3);
    const todayKey = `${bNow.getUTCFullYear()}-${pad(bNow.getUTCMonth() + 1)}-${pad(bNow.getUTCDate())}`;
    const open = tasks.filter((t) => t.status !== "done" && t.status !== "cancelled");

    const ov: ApiTask[] = [];
    const uns: ApiTask[] = [];
    const tod: ApiTask[] = [];

    for (const t of open) {
      if (!t.due_at) {
        uns.push(t);
        continue;
      }
      const d = new Date(t.due_at);
      if (d < now) {
        ov.push(t);
        continue;
      }
      const bd = new Date(d.getTime() + 4 * 3600e3);
      const key = `${bd.getUTCFullYear()}-${pad(bd.getUTCMonth() + 1)}-${pad(bd.getUTCDate())}`;
      if (key === todayKey) tod.push(t);
    }
    return { overdue: ov, unscheduled: uns, today: tod };
  }, [tasks]);

  async function submitQuick(e: React.FormEvent) {
    e.preventDefault();
    const title = (parsed.cleanTitle || quick).trim();
    if (!title || busy) return;
    if (!projectId) {
      setErr("Layihə tapılmadı.");
      return;
    }
    setBusy(true);
    setErr("");
    try {
      const dueIso = parsed.dueInput ? fromBakuInput(parsed.dueInput) : null;
      await api("POST", "/tasks", {
        project_id: projectId,
        title,
        priority: parsed.priority || "normal",
        due_at: dueIso,
        duration_min: parsed.durationMin || 30,
        assignees: parsed.assigneeIds.length ? parsed.assigneeIds : [meId],
        repeat: parsed.repeat,
        alarms: dueIso ? [{ offset_min: -5, label: "5 dəq sonra başlayır" }, { offset_min: 0, label: "İndi başlayır" }] : [],
      });
      setQuick("");
      await onRefresh();
    } catch (ex: any) {
      setErr(ex?.message || "Əlavə etmək olmadı.");
    } finally {
      setBusy(false);
    }
  }

  async function patchTask(id: string, body: Record<string, unknown>) {
    try {
      await api("PATCH", `/tasks/${id}`, body);
      await onRefresh();
    } catch (ex: any) {
      setErr(ex?.message || "Yenilənmədi.");
    }
  }

  const renderSection = (title: string, icon: React.ReactNode, items: ApiTask[], tone: "rose" | "lilac" | "sky", emptyText: string) => {
    const badgeCls =
      tone === "rose"
        ? "bg-rose/45 text-rose-ink"
        : tone === "lilac"
          ? "bg-lilac/55 text-lilac-ink"
          : "bg-sky/55 text-sky-ink";
    return (
      <section className="rounded-[24px] border border-line bg-white/85 p-4">
        <div className="mb-3 flex items-center gap-2">
          <span className={`grid h-7 w-7 place-items-center rounded-xl ${badgeCls}`}>{icon}</span>
          <h3 className="font-display text-[15px] font-bold text-ink">{title}</h3>
          <span className="ml-1 rounded-full bg-canvas px-2 py-0.5 text-[11.5px] font-bold text-ink-2 tabular">
            {items.length}
          </span>
        </div>
        {items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line px-4 py-6 text-center text-[12.5px] font-medium text-ink-3">
            {emptyText}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {items.map((t) => (
              <div
                key={t.id}
                className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-line bg-canvas/50 px-3.5 py-2.5 transition hover:border-line-strong hover:bg-white"
              >
                <button
                  type="button"
                  onClick={() => patchTask(t.id, { status: "done" })}
                  aria-label="Tamamla"
                  className="grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 border-ink-3/50 text-transparent transition hover:border-mint-deep hover:bg-mint-deep hover:text-white"
                >
                  <Check size={11} strokeWidth={3} />
                </button>
                <button
                  type="button"
                  onClick={() => onSelectTask(t)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="truncate text-[13.5px] font-semibold text-ink">{t.title}</div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11.5px] text-ink-3 tabular">
                    <span>{fmtShort(t.due_at)}</span>
                    {t.duration_min ? <span>· {t.duration_min} dəq</span> : null}
                    {t.assignees.length > 0 ? <span>· {t.assignees.map((a) => a.name.split(/\s+/)[0]).join(", ")}</span> : null}
                  </div>
                </button>
                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => patchTask(t.id, { due_at: quickDueIso(0, 18) })}
                    className="rounded-full border border-line bg-white px-2.5 py-1 text-[11px] font-semibold text-ink-2 hover:text-ink"
                  >
                    Bu gün 18:00
                  </button>
                  <button
                    type="button"
                    onClick={() => patchTask(t.id, { due_at: quickDueIso(1, 10) })}
                    className="rounded-full border border-line bg-white px-2.5 py-1 text-[11px] font-semibold text-ink-2 hover:text-ink"
                  >
                    Sabah 10:00
                  </button>
                  {t.status === "todo" && (
                    <button
                      type="button"
                      onClick={() => patchTask(t.id, { status: "in_progress" })}
                      className="inline-flex items-center gap-1 rounded-full bg-ink px-2.5 py-1 text-[11px] font-semibold text-white hover:opacity-90"
                    >
                      <Play size={10} /> Başla
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    );
  };

  return (
    <div className="flex flex-col gap-4 pb-6">
      <form onSubmit={submitQuick} className="clay rounded-[24px] border border-line bg-white p-3.5">
        <div className="flex items-center gap-2.5">
          <Plus size={18} className="shrink-0 text-lilac-deep" />
          <input
            value={quick}
            onChange={(e) => setQuick(e.target.value)}
            placeholder="Sürətli əlavə: Sabah 14:30 45 dəq @Rəşad !təcili hesabat hazırla"
            className="min-w-0 flex-1 bg-transparent text-[14.5px] font-medium text-ink outline-none placeholder:text-ink-3"
          />
          <button
            type="submit"
            disabled={busy || !quick.trim()}
            className="shrink-0 rounded-xl bg-ink px-4 py-2 text-[12.5px] font-semibold text-white transition hover:opacity-90 disabled:opacity-40"
          >
            {busy ? "…" : "Əlavə et"}
          </button>
        </div>
        {parsed.chips.length > 0 && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-line pt-2.5">
            <span className="inline-flex items-center gap-1 text-[10.5px] font-bold uppercase tracking-wider text-lilac-deep">
              <Sparkles size={11} /> Tanındı:
            </span>
            {parsed.chips.map((ch, idx) => (
              <span key={idx} className="rounded-full bg-lilac/40 px-2.5 py-0.5 text-[11px] font-semibold text-lilac-ink">
                {ch.label}
              </span>
            ))}
          </div>
        )}
        {err && <div className="mt-2 text-[12px] font-semibold text-rose-ink">{err}</div>}
      </form>

      {renderSection("Gecikmiş", <AlertCircle size={15} />, overdue, "rose", "Gecikmiş tapşırıq yoxdur.")}
      {renderSection("Vaxtsız (Inbox)", <InboxIcon size={15} />, unscheduled, "lilac", "Vaxtsız tapşırıq qalmayıb.")}
      {renderSection("Bu gün", <Calendar size={15} />, today, "sky", "Bu gün üçün planlanmış açıq tapşırıq yoxdur.")}
      <div className="flex items-center gap-1.5 px-1 text-[12px] text-ink-3">
        <Clock size={13} />
        İpucu: Bütün tapşırıqlara bir kliklə vaxt təyin edib Gələnlər qutusunu sıfırlayın.
      </div>
    </div>
  );
}
