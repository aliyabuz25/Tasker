"use client";

import { Bell, ChevronDown, Plus, X } from "lucide-react";
import { useState } from "react";
import { fromBakuInput, toBakuInput } from "@/lib/alarms";
import { reminderTimes, type Reminder, type Repeat } from "@/lib/reminders";
import { ui } from "@/lib/ui";
import { clock, countText, everyText, gapText, leadText, rangeText, repeatText, runOf, sameDay, shortDay } from "@/lib/when";

type Person = { id: string; name: string };
const chip = "rounded-full border px-2.5 py-1 text-[12px] font-semibold transition disabled:opacity-40";
const off = "border-line-strong bg-transparent text-ink-2 hover:text-ink";
const on = "border-lilac-deep/50 bg-lilac text-lilac-ink";
const field = "min-h-9 rounded-xl border border-line-strong bg-white px-2.5 text-[13px] text-ink outline-none focus:border-lilac-deep";

const FOLD = 8;
/** Every time it will ring: hours when it is all one day, days when the hour stays the same. */
export function TimeChips({ times, lang, onRemove }: { times: Date[]; lang?: string; onRemove?: (i: number) => void }) {
  const [all, setAll] = useState(false);
  const run = onRemove ? null : runOf(times);
  if (run) {   // one line a day, with every hour
    const days = all || run.days.length <= 4 ? run.days : run.days.slice(0, 3);
    return (
      <div className="mt-1.5 flex flex-col gap-1.5">
        {days.map((d) => (
          <div key={+d[0]} className="flex items-start gap-2">
            <span className="tabular w-14 shrink-0 pt-0.5 text-[12px] font-semibold text-ink-2">{shortDay(d[0], lang)}</span>
            <span className="flex min-w-0 flex-wrap gap-1">
              {d.map((t) => <span key={+t} className={`tabular rounded-lg border border-line-strong px-1.5 py-0.5 text-[12px] ${+t < Date.now() - 60e3 ? "text-ink-3 line-through" : "text-ink-2"}`}>{clock(t)}</span>)}
            </span>
          </div>
        ))}
        {run.days.length > days.length && (
          <button type="button" onClick={() => setAll(true)} className="self-start rounded-lg px-1.5 py-0.5 text-[12px] font-medium text-lilac-ink transition hover:opacity-75">
            {ui("Hamısı")} ({ui(`${run.days.length} gün`)})
          </button>
        )}
      </div>
    );
  }
  const day = times.every((t) => sameDay(t, times[0])), hour = times.every((t) => clock(t) === clock(times[0]));
  const text = (t: Date) => (day ? clock(t) : hour ? shortDay(t, lang) : `${shortDay(t, lang)} ${clock(t)}`);
  const shown = all || times.length <= FOLD + 1 ? times : times.slice(0, FOLD);
  return (
    <div className="mt-1.5 flex flex-wrap gap-1">
      {shown.map((t, i) => (
        <span key={+t + "-" + i} className={`tabular inline-flex items-center gap-1 rounded-lg border border-line-strong px-1.5 py-0.5 text-[12px] ${+t < Date.now() - 60e3 ? "text-ink-3 line-through" : "text-ink-2"}`}>
          {text(t)}
          {onRemove && (
            <button type="button" onClick={() => onRemove(i)} aria-label={`${ui("Xatırlatmanı sil")}: ${text(t)}`} title={ui("Xatırlatmanı sil")} className="-my-1 -mr-1 grid h-6 w-5 place-items-center text-ink-3 transition hover:text-rose-ink">
              <X size={12} />
            </button>
          )}
        </span>
      ))}
      {times.length > shown.length && (
        <button type="button" onClick={() => setAll(true)} className="rounded-lg px-1.5 py-0.5 text-[12px] font-medium text-lilac-ink transition hover:opacity-75">
          {ui("Hamısı")} ({times.length})
        </button>
      )}
    </div>
  );
}

type Row = { r: Reminder; at: number[]; times: Date[] };
/** Single pings of one day stand together, so their hours and the gap between them can be read at once. */
function rowsOf(list: Reminder[]): Row[] {
  const rows: Row[] = [];
  list.forEach((r, i) => {
    const t = new Date(r.remind_at), prev = rows[rows.length - 1];
    if (!r.repeat && prev && !prev.r.repeat && sameDay(prev.times[0], t) && String(prev.r.user_ids || "") === String(r.user_ids || "")) { prev.at.push(i); prev.times.push(t); }
    else rows.push({ r, at: [i], times: reminderTimes(r.remind_at, r.repeat) });
  });
  return rows.flatMap((x) => (!x.r.repeat && x.times.length === 2 ? x.at.map((i, k) => ({ r: list[i], at: [i], times: [x.times[k]] })) : [x]));   // two are quicker to read as two lines
}

/** The reminders of a card: from when until when, how often, and to whom. A regular series opens to every single time; single times of one day are always shown.
 * repeats: the task repeats, so a time that is past for this occurrence still counts for the next ones.
 * everyone: who gets a reminder without people of its own; left out when that goes without saying. */
export function ReminderList({ list, dueIso, lang, nameOf, everyone = [], repeats = false, onRemove }: { list: Reminder[]; repeats?: boolean; dueIso?: string | null; lang: string; nameOf?: (id: string) => string; everyone?: string[]; onRemove?: (i: number) => void }) {
  const rows = rowsOf(list), total = rows.reduce((n, x) => n + x.times.length, 0);
  const [open, setOpen] = useState<string[]>([]);
  const whoOf = (r: Reminder) => (r.user_ids?.length ? r.user_ids : everyone).map((id) => nameOf?.(id)).filter(Boolean).join(", ");
  const same = rows.length > 0 && rows.every((x) => whoOf(x.r) === whoOf(rows[0].r)) ? whoOf(rows[0].r) : null;   // one line for all instead of one under each
  const foot = [rows.length > 1 && total > rows.length && ui(`Cəmi ${total} xatırlatma`), same && `${ui("Kimə")}: ${same}`].filter(Boolean).join(" · ");
  return (
    <ul className="flex flex-col gap-2.5">
      {rows.map(({ r, at, times }) => {
        const many = times.length > 1, last = times[times.length - 1];
        const over = onRemove && +last < Date.now() - 60e3, past = over && !repeats;
        const lead = many ? "" : leadText(r.remind_at, dueIso);
        const who = same === null ? whoOf(r) : "";
        const key = r.remind_at + at[0], regular = Boolean(r.repeat), shown = !regular || open.includes(key);
        const often = [r.repeat ? repeatText(r.repeat, lang) : gapText(times), countText(times)].filter(Boolean).join(" · ");
        return (
          <li key={key} className="flex items-start gap-2 text-[13px] leading-snug">
            <Bell size={13} className="mt-[3px] shrink-0 text-lilac-deep" aria-hidden="true" />
            <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              <div className={`tabular ${past ? "text-ink-3 line-through" : "text-ink"}`}>
                {rangeText(times, lang)}
                {lead && <span className="text-ink-3"> · {lead}</span>}
              </div>
              {many && (regular ? (
                <button type="button" aria-expanded={shown} onClick={() => setOpen((o) => (o.includes(key) ? o.filter((k) => k !== key) : [...o, key]))} className="inline-flex items-center gap-1 text-left text-[12.5px] text-ink-3 tabular transition hover:text-ink">
                  {often} <ChevronDown size={13} className={`shrink-0 transition-transform ${shown ? "rotate-180" : ""}`} aria-hidden="true" />
                </button>
              ) : <div className="text-[12.5px] text-ink-3 tabular">{often}</div>)}
              {many && shown && <TimeChips times={times} lang={lang} onRemove={onRemove && at.length > 1 ? (i) => onRemove(at[i]) : undefined} />}
              {(r.nag || r.sound === "silent") && <div className="text-[12.5px] text-ink-3">{[r.nag && ui("Cavab verənə qədər çalır"), r.sound === "silent" && ui("Səssiz")].filter(Boolean).join(" · ")}</div>}
              {who && <div className="text-[12.5px] text-ink-3">{ui("Kimə")}: {who}</div>}
              {over && repeats && <div className="text-[12.5px] text-ink-3">{ui("Növbəti təkrardan başlayaraq")}</div>}
              {past && <div className="text-[12px] font-semibold text-rose-ink">{ui("Vaxtı keçib")}</div>}
            </div>
            {onRemove && at.length === 1 && (
              <button type="button" onClick={() => onRemove(at[0])} aria-label={ui("Xatırlatmanı sil")} title={ui("Xatırlatmanı sil")} className="-my-1 grid h-7 w-7 shrink-0 place-items-center rounded-full text-ink-3 transition hover:text-rose-ink">
                <X size={14} />
              </button>
            )}
          </li>
        );
      })}
      {foot && <li className="text-[12.5px] text-ink-3 tabular [overflow-wrap:anywhere]">{foot}</li>}
    </ul>
  );
}

const STEPS: [Repeat["every"], number?][] = [["minute", 10], ["minute", 15], ["minute", 30], ["hour", 1], ["hour", 2], ["hour", 3], ["day"], ["week"], ["month"]];
/** How often: every half hour up to every month; a gap the chat found ("every 45 minutes") stays selectable. */
export function RepeatSelect({ value, onChange }: { value?: Repeat | null; onChange: (r: Repeat | null) => void }) {
  const key = (e: Repeat["every"], s?: number) => (e === "hour" || e === "minute" ? `${e}:${s || 1}` : e);
  const now = value ? key(value.every, value.step) : "";
  const options = [...STEPS, ...(value && !STEPS.some(([e, s]) => key(e, s) === now) ? [[value.every, value.step] as [Repeat["every"], number?]] : [])];
  return (
    <select
      value={now}
      onChange={(e) => { const [every, step] = e.target.value.split(":"); onChange(every ? { every: every as Repeat["every"], ...(step && { step: Number(step) }), count: value?.count || 5, ...(step && value?.days && { days: value.days }) } : null); }}
      aria-label={ui("Təkrar")}
      className={field}
    >
      <option value="">{ui("Bir dəfə")}</option>
      {options.map(([e, s]) => <option key={key(e, s)} value={key(e, s)}>{everyText(e, s)}</option>)}
    </select>
  );
}

const clamp = (n: number, min: number) => Math.min(Math.max(Math.round(n) || min, min), 60);
/** How many times and, for a gap inside the day, on how many days. */
export function RepeatCount({ value, onChange, className = field }: { value: Repeat; onChange: (r: Repeat) => void; className?: string }) {
  const inDay = value.every === "minute" || value.every === "hour";
  const [n, setN] = useState(String(value.count)), [d, setD] = useState(String(value.days || 1));
  return (
    <>
      <label className="inline-flex items-center gap-1.5 text-[12.5px] text-ink-2">
        <input type="number" inputMode="numeric" min={2} max={60} value={n} onChange={(e) => { setN(e.target.value); if (+e.target.value >= 2) onChange({ ...value, count: clamp(+e.target.value, 2) }); }} onBlur={() => setN(String(value.count))} className={`${className} w-16`} /> {ui("dəfə")}
      </label>
      {inDay && (
        <label className="inline-flex items-center gap-1.5 text-[12.5px] text-ink-2">
          <input type="number" inputMode="numeric" min={1} max={60} value={d} onChange={(e) => { setD(e.target.value); if (+e.target.value >= 1) onChange({ ...value, days: clamp(+e.target.value, 1) }); }} onBlur={() => setD(String(value.days || 1))} className={`${className} w-16`} /> {ui("gün ardıcıl")}
        </label>
      )}
    </>
  );
}

/** The reminders of a reminder card while it is edited: what is seen is what will be saved, no extra button to press. */
export function ReminderFields({ list, onChange }: { list: Reminder[]; onChange: (list: Reminder[]) => void }) {
  const set = (i: number, patch: Partial<Reminder>) => onChange(list.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  const next = () => {
    const last = list[list.length - 1];
    onChange([...list, { remind_at: new Date(Math.max(+new Date(last?.remind_at || Date.now()), Date.now()) + 864e5).toISOString(), repeat: null }]);
  };
  return (
    <div className="flex flex-col gap-2">
      {list.map((r, i) => (
        <div key={i} className="flex flex-wrap items-center gap-1.5">
          <input type="datetime-local" value={toBakuInput(r.remind_at)} onChange={(e) => { const iso = fromBakuInput(e.target.value); if (iso) set(i, { remind_at: iso }); }} aria-label={ui("Xatırlatma vaxtı")} className={field} />
          <RepeatSelect value={r.repeat} onChange={(repeat) => set(i, { repeat })} />
          {r.repeat && <RepeatCount key={r.repeat.every} value={r.repeat} onChange={(repeat) => set(i, { repeat })} />}
          {list.length > 1 && (
            <button type="button" onClick={() => onChange(list.filter((_, k) => k !== i))} aria-label={ui("Xatırlatmanı sil")} title={ui("Xatırlatmanı sil")} className="grid h-8 w-8 place-items-center rounded-full text-ink-3 transition hover:text-rose-ink">
              <X size={14} />
            </button>
          )}
          {+new Date(r.remind_at) <= Date.now() - 60e3 && <span className="text-[12px] font-semibold text-rose-ink">{ui("Vaxtı keçib")}</span>}
        </div>
      ))}
      {list.length < 10 && (
        <button type="button" onClick={next} className="inline-flex items-center gap-1 self-start py-1 text-[12.5px] font-semibold text-lilac-ink transition hover:opacity-75">
          <Plus size={13} /> {ui("Xatırlatma əlavə et")}
        </button>
      )}
    </div>
  );
}

/** Adds one reminder: a quick time before the task, or any time with a repeat. people: who can be chosen; nobody chosen = everybody. */
export function ReminderAdder({ dueIso, people = [], taken = [], disabled, onAdd }: { dueIso?: string | null; people?: Person[]; taken?: string[]; disabled?: boolean; onAdd: (r: Reminder) => void | Promise<void> }) {
  const [open, setOpen] = useState(!dueIso);
  const [when, setWhen] = useState(() => toBakuInput(new Date(Math.ceil((Date.now() + 36e5) / 9e5) * 9e5).toISOString()));
  const [repeat, setRepeat] = useState<Repeat | null>(null);
  const [who, setWho] = useState<string[]>([]);
  const [err, setErr] = useState("");

  const extra = who.length ? { user_ids: who } : {};
  const quick = dueIso
    ? [0, 15, 60, 1440].map((m) => new Date(+new Date(dueIso) - m * 60e3).toISOString()).filter((iso) => +new Date(iso) > Date.now() && !taken.some((t) => +new Date(t) === +new Date(iso)))
    : [];

  async function add() {
    const iso = fromBakuInput(when);
    if (!iso) return setErr(ui("Vaxt seçin."));
    if (+new Date(iso) <= Date.now()) return setErr(ui("Bu vaxt artıq keçib. Başqa vaxt seçin."));
    setErr("");
    await onAdd({ remind_at: iso, repeat, ...extra });
    setRepeat(null);
    if (dueIso) setOpen(false);
  }

  return (
    <div className="flex flex-col gap-2">
      {people.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[12.5px] text-ink-3">{ui("Kimə")}:</span>
          <button type="button" aria-pressed={!who.length} disabled={disabled} onClick={() => setWho([])} className={`${chip} ${who.length ? off : on}`}>{ui("Hamıya")}</button>
          {people.map((p) => {
            const sel = who.includes(p.id);
            return (
              <button key={p.id} type="button" aria-pressed={sel} disabled={disabled} onClick={() => setWho(sel ? who.filter((x) => x !== p.id) : [...who, p.id])} className={`${chip} ${sel ? on : off}`}>
                {p.name}
              </button>
            );
          })}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        {quick.map((iso) => (
          <button key={iso} type="button" disabled={disabled} onClick={() => onAdd({ remind_at: iso, repeat: null, ...extra })} className={`${chip} ${off}`}>
            + {leadText(iso, dueIso)}
          </button>
        ))}
        {dueIso && (
          <button type="button" aria-expanded={open} disabled={disabled} onClick={() => setOpen((o) => !o)} className={`${chip} ${open ? on : off}`}>
            {ui("Başqa vaxt")}
          </button>
        )}
      </div>
      {open && (
        <div className="flex flex-wrap items-center gap-1.5">
          <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} aria-label={ui("Xatırlatma vaxtı")} className={field} />
          <RepeatSelect value={repeat} onChange={(r) => setRepeat(r && { ...r, count: repeat?.count || 5 })} />
          {repeat && <RepeatCount key={repeat.every} value={repeat} onChange={setRepeat} />}
          <button type="button" disabled={disabled} onClick={add} className="inline-flex min-h-9 items-center gap-1 rounded-xl bg-lilac-deep px-3 text-[12.5px] font-semibold text-white transition hover:opacity-90 disabled:opacity-40">
            <Plus size={14} /> {ui("Xatırlatma əlavə et")}
          </button>
        </div>
      )}
      {err && <p role="alert" className="text-[12px] font-semibold text-rose-ink">{err}</p>}
    </div>
  );
}
