"use client";

import { dueText } from "@/lib/tasks";
import { ui, uiLang } from "@/lib/ui";
import { Check, Plus } from "lucide-react";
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

export function SmartInbox({ tasks, members, meId, projectId, onSelectTask, onRefresh }: Props) {
  const [quick, setQuick] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const parsed = useMemo(() => parseQuickTaskInput(quick, members), [quick, members, uiLang()]);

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
      setErr(ui("Layihə tapılmadı."));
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
        alarms: dueIso ? [{ offset_min: -5, label: ui("5 dəq sonra başlayır") }, { offset_min: 0, label: ui("İndi başlayır") }] : [],
      });
      setQuick("");
      await onRefresh();
    } catch (ex: any) {
      setErr(ex?.message || ui("Əlavə etmək olmadı."));
    } finally {
      setBusy(false);
    }
  }

  async function patchTask(id: string, body: Record<string, unknown>) {
    try {
      await api("PATCH", `/tasks/${id}`, body);
      await onRefresh();
    } catch (ex: any) {
      setErr(ex?.message || ui("Yenilənmədi."));
    }
  }

  const renderSection = (title: string, items: ApiTask[], emptyText: string, late = false) => (
      <section>
        <h3 className={`mb-1 text-[14px] font-semibold ${late && items.length ? "text-rose-ink" : "text-ink"}`}>
          {title} <span className="font-normal text-ink-3 tabular">{items.length}</span>
        </h3>
        {items.length === 0 ? (
          <p className="py-2 text-[13px] text-ink-3">{emptyText}</p>
        ) : (
          <div className="flex flex-col divide-y divide-line">
            {items.map((t) => (
              <div
                key={t.id}
                className="group flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5"
              >
                <button
                  type="button"
                  onClick={() => patchTask(t.id, { status: "done" })}
                  aria-label={ui("Tamamla")}
                  className="grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full border-[1.5px] border-ink-3/60 text-transparent transition hover:border-mint-deep hover:bg-mint-deep hover:text-white"
                >
                  <Check size={11} strokeWidth={3} />
                </button>
                <button
                  type="button"
                  onClick={() => onSelectTask(t)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="truncate text-[14px] font-medium text-ink">{t.title}</div>
                  <div className="truncate text-[12.5px] text-ink-3 tabular">
                    {[dueText(t), t.duration_min && !t.all_day ? ui(`${t.duration_min} dəq`) : "", t.assignees.map((a) => a.name.split(/\s+/)[0]).join(", ")].filter(Boolean).join(", ")}
                  </div>
                </button>
                <div className="-ml-2.5 flex w-full shrink-0 items-center pl-[30px] md:ml-0 md:w-auto md:pl-0 md:opacity-0 md:transition-opacity md:group-focus-within:opacity-100 md:group-hover:opacity-100">
                  <button
                    type="button"
                    onClick={() => patchTask(t.id, { due_at: quickDueIso(0, 18) })}
                    className="h-8 rounded-lg px-2.5 text-[12.5px] font-medium text-ink-2 hover:bg-ink/[0.05] hover:text-ink"
                  >
                    {ui("Bu gün 18:00")}
                  </button>
                  <button
                    type="button"
                    onClick={() => patchTask(t.id, { due_at: quickDueIso(1, 10) })}
                    className="h-8 rounded-lg px-2.5 text-[12.5px] font-medium text-ink-2 hover:bg-ink/[0.05] hover:text-ink"
                  >
                    {ui("Sabah 10:00")}
                  </button>
                  {t.status === "todo" && (
                    <button
                      type="button"
                      onClick={() => patchTask(t.id, { status: "in_progress" })}
                      className="h-8 rounded-lg px-2.5 text-[12.5px] font-semibold text-lilac-ink hover:bg-lilac/60"
                    >
                      {ui("Başla")}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
  );

  return (
    <div className="flex flex-col gap-7">
      <form onSubmit={submitQuick} className="clay rounded-[20px] border border-white bg-white p-2.5 pl-4 focus-within:border-lilac-deep">
        <div className="flex items-center gap-2.5">
          <Plus size={18} className="shrink-0 text-ink-3" />
          <input
            value={quick}
            onChange={(e) => setQuick(e.target.value)}
            placeholder={ui("Sürətli əlavə: Sabah 14:30 45 dəq @Rəşad !təcili hesabat hazırla")}
            className="min-w-0 flex-1 bg-transparent text-[14.5px] text-ink outline-none placeholder:text-ink-3"
          />
          <button
            type="submit"
            disabled={busy || !quick.trim()}
            className="h-9 shrink-0 rounded-xl bg-ink px-3.5 text-[13px] font-medium text-white transition hover:opacity-90 disabled:opacity-40"
          >
            {busy ? "…" : ui("Əlavə et")}
          </button>
        </div>
        {parsed.chips.length > 0 && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-line pt-2.5">
            <span className="text-[12.5px] text-ink-3">{ui("Tanındı:")}</span>
            {parsed.chips.map((ch, idx) => (
              <span key={idx} className="rounded-full bg-lilac/40 px-2.5 py-0.5 text-[12.5px] font-medium text-lilac-ink">
                {ch.label}
              </span>
            ))}
          </div>
        )}
        {err && <div className="mt-2 text-[12px] font-semibold text-rose-ink">{err}</div>}
      </form>

      {renderSection(ui("Gecikmiş"), overdue, ui("Gecikmiş tapşırıq yoxdur."), true)}
      {renderSection(ui("Bu gün"), today, ui("Bu gün üçün planlanmış açıq tapşırıq yoxdur."))}
      {renderSection(ui("Vaxtsız (Inbox)"), unscheduled, ui("Vaxtsız tapşırıq qalmayıb."))}
    </div>
  );
}
