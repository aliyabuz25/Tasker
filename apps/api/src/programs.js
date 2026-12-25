// Programs of the team: a shared goal with days and hours. Everybody in the company sees them, people join by themselves,
// every person ticks their own days and gets their own alarms. Days and hours are Baku time (UTC+4, no DST).
import { cleanColor, cleanIcon, dayKey, isDay } from './series.js';

const DAY = 864e5, MAX_DAYS = 366, MAX_ALARMS = 1000;
const clock = v => { const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(v || '').trim()); return m ? `${m[1].padStart(2, '0')}:${m[2]}` : null; };
const mins = t => +t.slice(0, 2) * 60 + +t.slice(3);
const plus = (day, n) => new Date(+new Date(day + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);

/** every day of the program, 'YYYY-MM-DD' */
export function programDays(p) {
  const out = [];
  for (let d = p.start_day; d <= p.end_day && out.length < MAX_DAYS; d = plus(d, 1)) if (!p.weekdays?.length || p.weekdays.includes(new Date(d + 'T00:00:00Z').getUTCDay())) out.push(d);
  return out;
}
/** the alarms of one day; none without an hour */
export function dayAlarms(p, day) {
  if (!p.start_time) return [];
  const from = mins(p.start_time), to = p.end_time && p.step_min ? mins(p.end_time) : from, out = [];
  for (let m = from; m <= to; m += p.step_min || 1440) out.push(new Date(+new Date(day + 'T00:00:00+04:00') + m * 60e3));
  return out;
}
/** a program from a form or from the AI, made safe; throws a message for the person when it cannot be one */
export function cleanProgram(b, now = new Date()) {
  const bad = m => { throw Object.assign(new Error(m), { statusCode: 400 }); };
  const title = String(b?.title || '').trim().slice(0, 140);
  if (!title) bad('Proqramın adını yazın');
  const start_day = isDay(b.start_day) ? b.start_day : dayKey(now), end_day = isDay(b.end_day) ? b.end_day : plus(start_day, 29);
  if (end_day < start_day) bad('Bitmə günü başlama günündən əvvəl ola bilməz');
  if (+new Date(end_day) - +new Date(start_day) >= MAX_DAYS * DAY) bad('Proqram ən çox bir il ola bilər');
  const wd = Array.isArray(b.weekdays) ? [...new Set(b.weekdays.map(Number).filter(x => Number.isInteger(x) && x >= 0 && x <= 6))].sort() : [];
  const start_time = clock(b.start_time), end = clock(b.end_time), end_time = start_time && end && end > start_time ? end : null;
  const step = Math.round(+b.step_min), step_min = end_time && step >= 5 && step <= 720 ? step : null;
  const p = { title, description: String(b.description || '').trim().slice(0, 1000) || null, icon: cleanIcon(b.icon) || '🎯', color: cleanColor(b.color),
    start_day, end_day, weekdays: wd.length && wd.length < 7 ? wd : null, start_time, end_time, step_min };
  const days = programDays(p);
  if (!days.length) bad('Seçilən günlər bu tarixlərə düşmür');
  if (days.length * dayAlarms(p, days[0]).length > MAX_ALARMS) bad('Xatırlatma sayı çoxdur. Aralığı artırın və ya günləri azaldın.');
  return p;
}
/** days done, days so far and the days in a row up to today (today counts once it is done) */
export function progressOf(days, done, today) {
  const set = new Set(done), past = days.filter(d => d <= today);
  let i = past.length - 1, streak = 0;
  if (past[i] === today && !set.has(today)) i--;
  while (i >= 0 && set.has(past[i])) { streak++; i--; }
  return { done: days.filter(d => set.has(d)).length, passed: past.length, total: days.length, streak, today: set.has(today) };
}
