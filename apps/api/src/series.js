// Repeating tasks: one rule, and real task rows for the days ahead. All days and hours are Baku time (UTC+4, no DST).
const TZ = 4 * 3600e3, DAY = 864e5;
export const HORIZON_DAYS = 60;      // rows are made this far ahead; a worker keeps adding days
export const COLORS = ['lilac', 'sky', 'mint', 'butter', 'peach', 'rose'];
const pad = n => String(n).padStart(2, '0');
const local = d => new Date(+new Date(d) + TZ);                                   // read with getUTC*
const daysIn = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
const dayNo = d => Math.floor((+new Date(d) + TZ) / DAY);
export const dayKey = d => { const l = local(d); return `${l.getUTCFullYear()}-${pad(l.getUTCMonth() + 1)}-${pad(l.getUTCDate())}`; };
export const isDay = v => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && !isNaN(new Date(v + 'T00:00:00Z'));
/** the last minute of that day: an all-day task is late only when its day is over */
export const endOfDay = d => new Date(`${typeof d === 'string' && isDay(d) ? d : dayKey(d)}T23:59:00+04:00`).toISOString();
/** the hour of `time` on the day of `day` */
export const sameTimeOn = (day, time) => new Date((isDay(day) ? dayNo(day + 'T00:00:00+04:00') : dayNo(day)) * DAY - TZ + ((+new Date(time) + TZ) % DAY)).toISOString();
export const dayDelta = (from, to) => dayNo(to) - dayNo(from);

export const cleanColor = v => (COLORS.includes(v) ? v : null);
export const cleanEnergy = v => (v !== null && v !== '' && Number.isInteger(+v) && +v >= -1 && +v <= 3 ? +v : null);
export const cleanIcon = v => (typeof v === 'string' && v.trim() && [...v.trim()].length <= 7 && /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(v) ? v.trim() : null);

/** { every: day|week|month|year, interval, weekdays?, month_day?, until?: 'YYYY-MM-DD', count? } or null. Without until and count it has no end. */
export function cleanRule(r) {
  if (!r || typeof r !== 'object' || !['day', 'week', 'month', 'year'].includes(r.every)) return null;
  let every = r.every;
  const wd = Array.isArray(r.weekdays) ? [...new Set(r.weekdays.map(Number).filter(x => Number.isInteger(x) && x >= 0 && x <= 6))].sort() : [];
  if (every === 'day' && wd.length && wd.length < 7) every = 'week';               // "every weekday"
  const out = { every, interval: Math.min(Math.max(Math.round(+(r.interval ?? r.step)) || 1, 1), 99) };
  if (every === 'week' && wd.length) out.weekdays = wd;
  if (every === 'month' && +r.month_day >= 1 && +r.month_day <= 31) out.month_day = Math.round(+r.month_day);
  const until = isDay(r.until) ? r.until : r.until && !isNaN(new Date(r.until)) ? dayKey(r.until) : null;
  if (until) out.until = until;
  else if (+r.count >= 1) out.count = Math.min(Math.round(+r.count), 400);
  return out;
}

/** every time of the rule from the first one on, in order; stops at until/count */
export function* ruleTimes(rule, first) {
  const f = local(first), clock = (+new Date(first) + TZ) % DAY, d0 = dayNo(first), end = rule.until ? dayNo(rule.until + 'T00:00:00+04:00') : Infinity;
  const at = n => new Date(n * DAY - TZ + clock);
  let left = rule.count || Infinity;
  const step = rule.interval || 1;
  if (rule.every === 'day') { for (let n = d0; n <= end && left-- > 0; n += step) yield at(n); return; }
  if (rule.every === 'week') {
    const days = (rule.weekdays?.length ? rule.weekdays : [f.getUTCDay()]).map(w => (w + 6) % 7).sort((a, b) => a - b), monday = d0 - (f.getUTCDay() + 6) % 7;
    for (let w = monday; w <= end; w += 7 * step) for (const d of days) { if (w + d < d0) continue; if (w + d > end || left-- <= 0) return; yield at(w + d); }
    return;
  }
  const months = rule.every === 'year' ? 12 * step : step, day = rule.month_day || f.getUTCDate();
  for (let i = 0; ; i += months) {
    const m = new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth() + i, 1)), y = m.getUTCFullYear(), mo = m.getUTCMonth();
    const n = Date.UTC(y, mo, Math.min(day, daysIn(y, mo))) / DAY;
    if (n < d0) continue;
    if (n > end || left-- <= 0) return;
    yield at(n);
  }
}
/** times after `after` (exclusive) up to `to`, never more than max */
export function timesBetween(rule, first, after, to, max = 400) {
  const out = [];
  for (const t of ruleTimes(rule, first)) { if (+t > +new Date(to) || out.length >= max) break; if (after == null || +t > +new Date(after)) out.push(t); }
  return out;
}
/** the first time a rule gives on or after `first` */
export const firstTime = (rule, first) => ruleTimes(rule, first).next().value || null;

/**
 * One line per series instead of one per day: the occurrence that counts now. That is the last one that began and is still open,
 * unless another one falls on today; else the next one. It carries all of them in `occ`. Tasks without a series stay as they are.
 */
export function foldSeries(tasks, now = new Date()) {
  const by = new Map(), out = [], today = dayNo(now);
  for (const t of tasks) { if (!t.series_id || !t.due_at) { out.push(t); continue; } const l = by.get(t.series_id); if (l) l.push(t); else { by.set(t.series_id, [t]); out.push(t.series_id); } }
  return out.map(x => {
    if (typeof x !== 'string') return x;
    const list = by.get(x).sort((a, b) => +new Date(a.due_at) - +new Date(b.due_at));
    const past = list.filter(t => +new Date(t.due_at) < +now).at(-1), next = list.find(t => +new Date(t.due_at) >= +now);
    const pick = past && (!next || dayNo(past.due_at) === today || dayNo(next.due_at) !== today) ? past : next;
    return { ...pick, occ: list.map(t => ({ id: t.id, title: t.title, due_at: t.due_at, duration_min: t.duration_min, all_day: t.all_day })) };
  });
}
