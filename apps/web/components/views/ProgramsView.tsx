"use client";

import { Bell, BellOff, Check, Flame, LogOut, Pencil, Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { ProgramEditor, ProgramWhen } from "@/components/Programs";
import { Emoji } from "@/components/ui/Emoji";
import { Modal } from "@/components/ui/Modal";
import { api } from "@/lib/api";
import { newProgram, type Program, type ProgramFields } from "@/lib/programs";
import { dayDate, dayKey } from "@/lib/tasks";
import { ui } from "@/lib/ui";
import { shortDay } from "@/lib/when";

type Props = { companyId: string; meId: string; tick: number; onChanged: () => void };
const dark = "inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-ink px-4 text-[13.5px] font-semibold text-white transition hover:opacity-90 disabled:opacity-50";
const icon = "grid h-10 w-10 place-items-center rounded-xl text-ink-3 transition hover:bg-ink/[0.05] hover:text-ink disabled:opacity-40";

/** Shared goals of the team: join, tick today, see how everybody is doing. */
export function ProgramsView({ companyId, meId, tick, onChanged }: Props) {
  const [list, setList] = useState<Program[] | null>(null);
  const [form, setForm] = useState<{ id?: string; p: ProgramFields } | null>(null);
  const [removing, setRemoving] = useState<Program | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const today = dayKey();

  const load = useCallback(async () => {
    try { setList(await api<Program[]>("GET", `/programs?company_id=${companyId}`)); setErr(""); }
    catch (e: any) { setErr(e?.message || ui("Proqramlar yüklənmədi")); setList((l) => l || []); }
  }, [companyId]);
  useEffect(() => { void load(); }, [load, tick]);

  async function run(method: string, path: string, body?: any) {
    if (busy) return false;
    setBusy(true);
    setErr("");
    try { await api(method, path, body); await load(); onChanged(); return true; }
    catch (e: any) { setErr(e?.message || ui("Dəyişiklik saxlanmadı")); return false; }
    finally { setBusy(false); }
  }
  async function save() {
    if (!form) return;
    if (await (form.id ? run("PATCH", `/programs/${form.id}`, form.p) : run("POST", "/programs", { ...form.p, company_id: companyId }))) setForm(null);
  }
  const problem = err && <div role="alert" className="text-[13px] font-medium text-rose-ink">{err}</div>;
  const now = (list || []).filter((p) => p.end_day >= today), over = (list || []).filter((p) => p.end_day < today);

  const draw = (p: Program) => {
    const mine = new Set(p.my_days), due = p.days.includes(today), done = mine.has(today), ended = p.end_day < today;
    const people = [...p.people].sort((a, b) => b.done - a.done);
    return (
      <article key={p.id} aria-label={p.title} className="rounded-[22px] border border-line bg-white p-4 md:p-5">
        <div className="flex items-start gap-3">
          <Emoji e={p.icon || "🎯"} size={30} className="mt-0.5 shrink-0" />
          <div className="min-w-0 flex-1">
            <h3 className="font-display text-[17px] font-semibold leading-snug text-ink [overflow-wrap:anywhere]">{p.title}</h3>
            {p.description && <p className="mt-0.5 whitespace-pre-line text-[13px] leading-relaxed text-ink-2 [overflow-wrap:anywhere]">{p.description}</p>}
          </div>
          {p.can_edit && (
            <div className="-mr-2 -mt-1.5 flex shrink-0">
              {!ended && <button type="button" onClick={() => { setErr(""); setForm({ id: p.id, p }); }} aria-label={ui("Proqramı düzəlt")} className={icon}><Pencil size={16} /></button>}
              <button type="button" onClick={() => { setErr(""); setRemoving(p); }} aria-label={ui("Proqramı sil")} className={icon}><Trash2 size={16} /></button>
            </div>
          )}
        </div>
        <div className="mt-3"><ProgramWhen p={p} /></div>

        {p.joined && (
          <div className="mt-4 flex flex-wrap gap-1.5" role="group" aria-label={ui("Mənim günlərim")}>
            {p.days.filter((d) => d <= today).slice(-28).map((d) => {
              const on = mine.has(d);
              return (
                <button key={d} type="button" disabled={busy} aria-pressed={on} aria-label={shortDay(dayDate(d))} title={shortDay(dayDate(d))} onClick={() => run("PUT", `/programs/${p.id}/days/${d}`, { done: !on })}
                  className={`grid h-9 w-9 place-items-center rounded-xl text-[12.5px] font-semibold tabular transition ${on ? "bg-mint text-mint-ink" : d === today ? "border-2 border-lilac-deep text-lilac-ink" : "border border-line-strong text-ink-3"}`}>
                  {on ? <Check size={15} /> : +d.slice(8)}
                </button>
              );
            })}
            {p.start_day > today && <span className="text-[13px] text-ink-3">{ui("Başlama")}: {shortDay(dayDate(p.start_day))}</span>}
          </div>
        )}

        {!ended && (
          <div className="mt-4 flex flex-wrap items-center gap-1.5">
            {!p.joined ? (
              <button type="button" disabled={busy} onClick={() => run("PUT", `/programs/${p.id}/me`, {})} className={dark}><Plus size={15} /> {ui("Proqrama qoşul")}</button>
            ) : (
              <>
                {due && !done && <button type="button" disabled={busy} onClick={() => run("PUT", `/programs/${p.id}/days/${today}`, { done: true })} className={dark}><Check size={15} /> {ui("Bu günü tamamladım")}</button>}
                {due && done && <span className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-mint px-3.5 text-[13.5px] font-semibold text-mint-ink"><Check size={15} /> {ui("Bu gün tamamdır")}</span>}
                {p.start_time && (
                  <button type="button" disabled={busy} aria-pressed={p.alarms} onClick={() => run("PUT", `/programs/${p.id}/me`, { alarms: !p.alarms })} className="inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-[13px] font-medium text-ink-2 transition hover:bg-ink/[0.05]">
                    {p.alarms ? <Bell size={15} /> : <BellOff size={15} />} {p.alarms ? ui("Alarmlar açıqdır") : ui("Alarmlar bağlıdır")}
                  </button>
                )}
                <button type="button" disabled={busy} onClick={() => run("DELETE", `/programs/${p.id}/me`)} className="inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-[13px] font-medium text-ink-3 transition hover:text-rose-ink"><LogOut size={15} /> {ui("Proqramdan çıx")}</button>
              </>
            )}
          </div>
        )}

        <div className="mt-4 border-t border-line pt-3">
          {people.length ? (
            <ul className="flex flex-col gap-2.5">
              {people.map((x) => (
                <li key={x.user_id}>
                  <div className="flex items-center gap-2 text-[13px]">
                    <span className="min-w-0 truncate font-medium text-ink">{x.name}{x.user_id === meId ? ` (${ui("siz")})` : ""}</span>
                    {x.today && <Check size={14} className="shrink-0 text-mint-ink" aria-label={ui("Bu gün tamamdır")} />}
                    {x.streak > 1 && <span className="inline-flex shrink-0 items-center gap-0.5 text-[12.5px] text-ink-2 tabular"><Flame size={13} aria-hidden="true" /> {ui(`${x.streak} gün`)}</span>}
                    <span className="ml-auto shrink-0 text-ink-3 tabular">{x.done} / {x.total}</span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink/[0.07]"><div className="h-full rounded-full bg-lilac-deep transition-[width] duration-300" style={{ width: `${(x.done / x.total) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          ) : <p className="text-[13px] text-ink-3">{ui("Hələ heç kim qoşulmayıb.")}</p>}
        </div>
      </article>
    );
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 flex-1 basis-60 text-[13.5px] text-ink-2">{ui("Komandanın ortaq məqsədləri. Hər kəs özü qoşulur və öz günlərini işarələyir.")}</p>
        <button type="button" onClick={() => { setErr(""); setForm({ p: newProgram() }); }} className={dark}><Plus size={15} /> {ui("Yeni proqram")}</button>
      </div>
      {!form && !removing && problem}
      {list && !list.length && !err && (
        <div className="rounded-[22px] border border-dashed border-line-strong px-5 py-10 text-center">
          <p className="text-[15px] font-semibold text-ink">{ui("Hələ proqram yoxdur")}</p>
          <p className="mt-1 text-[13px] text-ink-2">{ui("Birini yaradın və ya Leylaya deyin: “Komanda üçün 30 günlük ingilis dili proqramı yarat”.")}</p>
        </div>
      )}
      {now.length > 0 && <div className="flex flex-col gap-4">{now.map(draw)}</div>}
      {over.length > 0 && <section className="flex flex-col gap-3"><h3 className="text-[15px] font-semibold text-ink">{ui("Bitmiş proqramlar")}</h3>{over.map(draw)}</section>}

      <Modal open={Boolean(form)} onOpenChange={(o) => !o && setForm(null)} title={form?.id ? ui("Proqramı düzəlt") : ui("Yeni proqram")}>
        {form && (
          <div className="flex flex-col gap-4">
            <ProgramEditor value={form.p} onChange={(p) => setForm({ ...form, p })} />
            {problem}
            <button type="button" disabled={busy || !form.p.title.trim()} onClick={save} className={`${dark} h-11`}>{form.id ? ui("Yadda saxla") : ui("Proqramı yarat")}</button>
          </div>
        )}
      </Modal>
      <Modal open={Boolean(removing)} onOpenChange={(o) => !o && setRemoving(null)} title={ui("Proqramı sil")}>
        {removing && (
          <div className="flex flex-col gap-4">
            <p className="text-[14px] leading-relaxed text-ink-2">“{removing.title}”: {ui("hamının irəliləyişi və alarmları silinəcək. Bunu geri qaytarmaq olmur.")}</p>
            {problem}
            <button type="button" disabled={busy} onClick={async () => { if (await run("DELETE", `/programs/${removing.id}`)) setRemoving(null); }} className="inline-flex h-11 items-center justify-center rounded-xl bg-rose px-4 text-[13.5px] font-semibold text-rose-ink disabled:opacity-50">{ui("Proqramı sil")}</button>
          </div>
        )}
      </Modal>
    </div>
  );
}
