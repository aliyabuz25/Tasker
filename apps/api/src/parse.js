import { checkEndpoint, BlockedEndpoint } from './security.js';
// Turns a chat message into a task draft: { title, assignee_ids, due_at, remind_at, priority, source }.
// Uses Claude when ANTHROPIC_API_KEY is set; otherwise a rule-based parser (az/tr) so the app still works.
const TZ_OFFSET_MIN = 240; // Asia/Baku, UTC+4, no DST

export const norm = s => String(s || '').toLocaleLowerCase('tr')
  .replace(/ə/g, 'e').replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ü/g, 'u')
  .replace(/ç/g, 'c').replace(/ş/g, 's').replace(/ğ/g, 'g');

// Baku wall-clock helpers
const toLocal = d => new Date(d.getTime() + TZ_OFFSET_MIN * 60_000);          // fields read with getUTC*
const fromLocal = (y, mo, d, h, mi) => new Date(Date.UTC(y, mo, d, h, mi) - TZ_OFFSET_MIN * 60_000);

const daysIn = d => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
// every reminder time of a repeat, from the first one: { every: 'day'|'week'|'month', count, weekdays?, month_day? }
export function repeatTimes(first, repeat) {
  const f = new Date(first), out = [f];
  const n = Math.min(Math.max(parseInt(repeat?.count, 10) || 1, 1), 60);
  if (!repeat || n < 2 || isNaN(f)) return out;
  const fl = toLocal(f);
  if (repeat.every === 'month') {
    const day = repeat.month_day || fl.getUTCDate();
    for (let i = 1; out.length < n; i++) {
      const base = new Date(Date.UTC(fl.getUTCFullYear(), fl.getUTCMonth() + i, 1));
      out.push(fromLocal(base.getUTCFullYear(), base.getUTCMonth(), Math.min(day, daysIn(base)), fl.getUTCHours(), fl.getUTCMinutes()));
    }
  } else if (repeat.every === 'week') {
    const wds = Array.isArray(repeat.weekdays) && repeat.weekdays.length ? repeat.weekdays : [fl.getUTCDay()];
    for (let k = 1; out.length < n && k < 500; k++) { const at = new Date(f.getTime() + k * 864e5); if (wds.includes(toLocal(at).getUTCDay())) out.push(at); }
  } else for (let i = 1; i < n; i++) out.push(new Date(f.getTime() + i * 864e5));
  return out;
}

// first reminder of a repeat: hh:mm Baku on the first matching day from today + startDay that is still ahead
export function firstOccurrence(now, repeat, startDay = 0, hh = 10, mm = 0) {
  const L = toLocal(now);
  for (let k = startDay; k < startDay + 62; k++) {
    const at = fromLocal(L.getUTCFullYear(), L.getUTCMonth(), L.getUTCDate() + k, hh, mm), dl = toLocal(at);
    if (at <= now) continue;
    if (repeat.weekdays && !repeat.weekdays.includes(dl.getUTCDay())) continue;
    if (repeat.month_day && dl.getUTCDate() !== Math.min(repeat.month_day, daysIn(dl))) continue;
    return at;
  }
  return null;
}

const NUM = { bir: 1, iki: 2, uc: 3, dord: 4, bes: 5, alti: 6, yeddi: 7, sekkiz: 8, doqquz: 9, on: 10, yarim: 0.5 };
const num = w => NUM[w] ?? Number(w);
// weekday phrases (normalized), longest first; "bazar" alone means market, so Sunday needs "bazar gunu"
const WEEKDAYS = [['bazar ertesi', 1], ['cersenbe axsami', 2], ['cume axsami', 4], ['cumartesi', 6], ['pazartesi', 1], ['persembe', 4], ['carsamba', 3],
  ['cersenbe', 3], ['bazar gunu', 0], ['pazar', 0], ['cume', 5], ['cuma', 5], ['senbe', 6], ['sali', 2]];

// task length in minutes: whole minutes 1..1440 or null
export const cleanDuration = v => { const n = Math.round(+v); return Number.isFinite(n) && n >= 1 && n <= 1440 ? n : null; };
export function ruleParse(text, members, senderId, now = new Date()) {
  const n = norm(text);                       // same length as text, so spans found in n can be cut from text
  const words = n.split(/[^a-z0-9]+/).filter(Boolean);
  const spans = [];                           // [start, end) parts of the text that are names/times, removed from the title
  const cut = (re) => { const out = []; for (const m of n.matchAll(new RegExp(re.source, 'g'))) { spans.push([m.index, m.index + m[0].length]); out.push(m); } return out; };

  // ── assignees: first name with any suffix ("Rəşada"). Same first name twice → use surname, else ask.
  const assignee_ids = [], ambiguous = [];
  const byFirst = new Map();
  for (const m of members) {
    if (m.id === senderId) continue;
    const toks = norm(m.full_name).split(/\s+/);
    if (toks[0].length < 3 || /^\+?\d/.test(toks[0])) continue;
    if (!byFirst.has(toks[0])) byFirst.set(toks[0], []);
    byFirst.get(toks[0]).push({ m, rest: toks.slice(1).filter(t => t.length >= 3) });
  }
  // az/tr spelling drift: Rəşad / Reşat, Tofiq / Tofik
  const soft = w => w.replace(/[dt]/g, '[dt]').replace(/[gkq]/g, '[gkq]');
  for (const [first, cands] of byFirst) {
    const fre = new RegExp(`^${soft(first)}`);
    if (!words.some(w => fre.test(w))) continue;
    cut(new RegExp(`\\b${soft(first)}[a-z]*`));
    let pick = cands;
    if (cands.length > 1) {
      const withSurname = cands.filter(c => c.rest.some(r => words.some(w => w.startsWith(r))));
      if (withSurname.length) { pick = withSurname; for (const c of withSurname) for (const r of c.rest) cut(new RegExp(`\\b${r}[a-z]*`)); }
    }
    if (pick.length === 1) assignee_ids.push(pick[0].m.id);
    else ambiguous.push({ name: cands[0].m.full_name.split(/\s+/)[0], ids: pick.map(c => c.m.id) });
  }

  // ── time
  const L = toLocal(now);
  let dayOff = null, h = null, mi = 0, due = null;
  const NW = '(\\d+|bir|iki|uc|dord|bes|alti|yeddi|sekkiz|doqquz|on|yarim)';
  // ── repeating reminders (L-040 slice): "3 gün xatırlat", "hər gün saat 9-da", "hər bazar ertəsi və cümə", "hər həftə",
  // "hər ayın 1-i", "4 həftə", "3 dəfə", "every Monday", "every month", "каждый день". count = number of reminders in total.
  const DAILY = /\b(her gun|hergun|gunde bir (defe|kez)|every day|daily)\b|(?<=^|\s)(каждый день|ежедневно)/;
  const WEEKLY = /\b(her hefte|her hafta|heftede bir|haftada bir|every week|weekly)\b|(?<=^|\s)(каждую неделю|еженедельно)/;
  const MONTHLY = /\b(her ay|ayda bir|every month|monthly)\b|(?<=^|\s)(каждый месяц|ежемесячно)/;
  const EVERY = /\b(her|every)\b|(?<=^|\s)кажд/;
  const WD_ALL = [...WEEKDAYS, ['monday', 1], ['tuesday', 2], ['wednesday', 3], ['thursday', 4], ['friday', 5], ['saturday', 6], ['sunday', 0],
    ['понедельник', 1], ['вторник', 2], ['сред', 3], ['четверг', 4], ['пятниц', 5], ['суббот', 6], ['воскресень', 0]];
  let repeat = null, monthDay = null;
  const isDaily = DAILY.test(n), isWeekly = WEEKLY.test(n), isMonthly = MONTHLY.test(n);
  const everyWeekday = EVERY.test(n) && WD_ALL.some(([w]) => new RegExp(`(?<=^|[^a-zа-я])${w}`).test(n));
  const wantsRemind = /(xatirlat|hatirlat|yada sal|remind|напомн)/.test(n) || isDaily || isWeekly || isMonthly || everyWeekday;
  if (wantsRemind) {
    // weekdays said with "hər"/"every" (or with "hər həftə")
    let weekdays = [];
    if (EVERY.test(n) || isWeekly) {
      let rest = n;
      for (const [w, wd] of WD_ALL) {
        const re = new RegExp(`(?<=^|[^a-zа-я])${w}[a-zа-я]*( gunu[a-z]*)?`);
        const m = rest.match(re);
        if (m) { weekdays.push(wd); spans.push([m.index, m.index + m[0].length]); rest = rest.slice(0, m.index) + ' '.repeat(m[0].length) + rest.slice(m.index + m[0].length); }
      }
      weekdays = [...new Set(weekdays)].sort();
    }
    cut(new RegExp(DAILY.source + '|' + WEEKLY.source + '|' + MONTHLY.source));
    const md = cut(/\b(?:her )?ay[ıi]n (\d{1,2})(?:-?(?:i|si|u|su|da|de|nda|nde|ne|e|a))?\b/)[0];
    if (md && (isMonthly || EVERY.test(n))) monthDay = Math.min(+md[1], 31);
    const times = cut(new RegExp(`\\b${NW} (defe|kez|dəfə)\\b|\\b(\\d+) times\\b|(?<=^|\\s)(\\d+) раз`))[0];
    const weeksN = cut(new RegExp(`\\b${NW} (hefte|hafta)(lik)?( erzinde| boyunca| muddetinde)?(?! (sonra|evvel|once|qabaq))\\b|\\bfor (\\d+) weeks?\\b|(?<=^|\\s)(\\d+) недел[а-я]*`))[0];
    const monthsN = cut(new RegExp(`\\b${NW} ay(liq|lik)?( erzinde| boyunca| muddetinde)?(?! (sonra|evvel|once|qabaq))(?![a-z])|\\bfor (\\d+) months?\\b|(?<=^|\\s)(\\d+) месяц[а-я]*`))[0];
    const bare = cut(new RegExp(`\\b${NW} gun(luk)?(?![a-z])(?! (sonra|evvel|once|qabaq|erzinde|icinde|icerisinde|boyunca|muddetinde))`))[0];
    const span = isDaily ? cut(new RegExp(`\\b${NW} gun (erzinde|boyunca|muddetinde|icinde|icerisinde)|\\bfor (\\d+) days?\\b|(?<=^|\\s)(?:в течение )?(\\d+) (дн[а-я]*|день)`))[0] : cut(/\bfor (\d+) days?\b|(?<=^|\s)в течение (\d+) (дн[а-я]*|день)/)[0];
    const nOf = m => m ? num(m[1] || m.slice(2).find(x => x && /^\d+$/.test(x))) : 0;
    if (isMonthly || monthDay) repeat = { every: 'month', count: nOf(times) || nOf(monthsN) || 3 };
    else if (isWeekly || weekdays.length) { const k = Math.max(weekdays.length, 1); repeat = { every: 'week', count: nOf(times) || (nOf(weeksN) || 4) * k, ...(weekdays.length ? { weekdays } : {}) }; }
    else { const q = nOf(times) || (bare ? num(bare[1]) : span ? nOf(span) : isDaily ? 7 : 0); if (q >= 2) repeat = { every: 'day', count: q }; }
    if (repeat) cut(/\b(her|every)\b|(?<=^|\s)кажд[а-я]*/);
    if (repeat) { repeat.count = Math.min(Math.max(Math.round(repeat.count) || 1, 1), 60); if (monthDay) repeat.month_day = monthDay; }
  }
  const relMin = cut(new RegExp(`\\b${NW} (deqiqe|dakika|saat)(dan|den)?( sonra| icinde| erzinde)`))[0];
  const relDay = cut(new RegExp(`\\b${NW} (gun|hefte|hafta|ay)(dan|den|lik)?( sonra| icinde| erzinde| icerisinde)`))[0];
  // en / ru relative phrases ("in 30 minutes", "через 2 часа", "in 3 days", "через 3 дня")
  const enMin = cut(/\bin (\d+|an?|half an) (minutes?|mins?|hours?)\b/)[0];
  const ruMin = cut(/(?<=^|\s)через (\d+ |пол)?(минут[а-я]*|час[а-я]*)/)[0];
  const enDay = cut(/\bin (\d+|a) (days?|weeks?)\b/)[0];
  const ruDay = cut(/(?<=^|\s)через (\d+ )?(дн[а-я]*|день|недел[а-я]*)/)[0];
  const minutesOf = (q, unit) => (q === undefined || q === 'a' || q === 'an' ? 1 : q === 'half an' || q === 'пол' ? 0.5 : +q) * (/^(h|час)/.test(unit) ? 60 : 1);
  const relX = enMin ? minutesOf(enMin[1], enMin[2]) : ruMin ? minutesOf(ruMin[1]?.trim(), ruMin[2]) : null;
  if (relDay) dayOff = Math.round(num(relDay[1]) * ({ gun: 1, hefte: 7, hafta: 7, ay: 30 }[relDay[2]]));
  else if (enDay || ruDay) { const [q, u] = enDay ? [enDay[1], enDay[2]] : [ruDay[1]?.trim(), ruDay[2]]; dayOff = (q && q !== 'a' ? +q : 1) * (/^(w|недел)/.test(u) ? 7 : 1); }
  else if (cut(/\b(gelen hefte|gelecek hefte|haftaya|heftey[ea]|hefteye qeder|next week)\b|(?<=^|\s)на следующей неделе/).length) dayOff = 7;
  else if (cut(/\b(birigun|o biri gun|ertesi gun|day after tomorrow)[a-z]*|(?<=^|\s)послезавтра/).length) dayOff = 2;
  else if (cut(/\b(sabah|yarin|tomorrow)[a-z]*|(?<=^|\s)завтра/).length) dayOff = 1;
  else if (cut(/\b(bu gun|bugun|today|tonight)[a-z]*|(?<=^|\s)сегодня/).length) dayOff = 0;
  else if (!repeat?.weekdays) for (const [w, wd] of WEEKDAYS) {
    if (cut(new RegExp(`\\b${w}[a-z]*( gunu[a-z]*)?`)).length) { const today = L.getUTCDay(); dayOff = ((wd - today + 7) % 7) || 7; break; }
  }
  // time range "17:00-18:00" / "17:00-dan 18:00-dək": start = time, length = difference (L-030)
  let duration_min = null;
  const rg = cut(/(?<=^|[\s,(])(?:saat )?(\d{1,2})[:.](\d{2})(?:(?:-?(?:dan|den)\s*[-–]?\s*)|\s*[-–]\s*)(\d{1,2})[:.](\d{2})(?:-?(?:dek|qeder|kimi|a|e|da|de))?(?![a-z0-9])/)[0];
  if (rg && +rg[1] <= 23 && +rg[3] <= 23 && +rg[2] <= 59 && +rg[4] <= 59) duration_min = cleanDuration(((+rg[3] * 60 + +rg[4]) - (+rg[1] * 60 + +rg[2]) + 1440) % 1440);
  // "yarım saat", "30 dəqiqə", "1 saat", "for 2 hours" (not "1 saat sonra" / "30 dəqiqə əvvəl", those are handled elsewhere)
  if (!duration_min) {
    const d = cut(new RegExp(`\\b${NW} (deqiqe|dakika|saat)(?![a-z])(?! (sonra|evvel|once|icinde|erzinde|icerisinde|boyunca|qabaq))|\\bfor (\\d+) (minutes?|mins?|hours?)\\b|(?<=^|\\s)на (\\d+) (минут[а-я]*|час[а-я]*)`))[0];
    if (d) { const q = d[1] ? num(d[1]) : +(d[4] || d[6]), u = d[2] || d[5] || d[7]; duration_min = cleanDuration(q * (/^(saat|hour|час)/.test(u) ? 60 : 1)); }
  }
  const hm = rg ? [rg[0], undefined, rg[1], rg[2]] : cut(/(?<=^|[\s,(])(saat |at |by |в |до )?(\d{1,2})[:.](\d{2})(-?[a-z]+)?( qeder| kimi| dek| -?da| -?de)?/)[0] || cut(/\bsaat (\d{1,2})(-?[a-z]+)?( qeder| kimi| dek| -?da| -?de)?/)[0]
    // bare hour with a locative/until suffix: "sabah 10-da", "15-ə qədər" (L-023)
    || cut(/(?<=^|[\s,(])(\d{1,2})(-?(?:da|de|ta|te)|-?(?:a|e|ya|ye) (?:qeder|kimi|dek))(?![a-z0-9])/)[0];
  if (hm) { const hh = hm[3] !== undefined && /^\d+$/.test(hm[3] || '') ? [hm[2], hm[3]] : [hm[1], '0'];
    h = +hh[0]; mi = +hh[1]; if (!(h <= 23 && mi <= 59)) h = null; }
  if (relMin) due = new Date(now.getTime() + num(relMin[1]) * (relMin[2] === 'saat' ? 3600_000 : 60_000));
  else if (relX !== null) due = new Date(now.getTime() + relX * 60_000);
  else if (dayOff !== null || h !== null) {
    due = fromLocal(L.getUTCFullYear(), L.getUTCMonth(), L.getUTCDate() + (dayOff ?? 0), h ?? 18, h !== null ? mi : 0);
    if (dayOff === null && due < now) due = new Date(due.getTime() + 864e5); // "saat 9" already passed -> tomorrow
  }

  // ── reminder: "xatırlat" / "hatırlat"; optional "30 dəqiqə əvvəl"
  let remind_at = null;
  if (wantsRemind) {
    const bAz = n.match(new RegExp(`\\b${NW} (deqiqe|dakika|saat|gun) (evvel|once)`));
    const bEn = n.match(/\b(\d+) (minutes?|mins?|hours?|days?) before/), bRu = n.match(/(?<=^|\s)за (\d+) (минут[а-я]*|час[а-я]*|дн[а-я]*|день)/);
    const unitMs = u => /^(saat|hour|час)/.test(u) ? 3600_000 : /^(gun|day|дн|день)/.test(u) ? 864e5 : 60_000;
    const before = bAz ? num(bAz[1]) * unitMs(bAz[2]) : bEn ? +bEn[1] * unitMs(bEn[2]) : bRu ? +bRu[1] * unitMs(bRu[2]) : 0;
    const base = due || new Date(now.getTime() + 3600_000);
    remind_at = new Date(base.getTime() - before);
    if (remind_at < now) remind_at = new Date(now.getTime() + 60_000);
    if (repeat) {
      // first one: the said hour (else 10:00 Baku) on the first matching day from today (or from the said day); due = the last one
      remind_at = firstOccurrence(now, repeat, dayOff ?? 0, h ?? 10, h !== null ? mi : 0) || remind_at;
      const all = repeatTimes(remind_at, repeat);
      due = all[all.length - 1];
    }
    cut(new RegExp(`\\b${NW} (deqiqe|dakika|saat|gun) (evvel|once)|\\b\\d+ (minutes?|mins?|hours?|days?) before|(?<=^|\\s)за \\d+ (минут[а-я]*|час[а-я]*|дн[а-я]*|день)`));
    cut(/\b(mene |bana )?(xatirlat|hatirlat|yada sal)[a-z]*( ki)?|\bremind( me)?( to)?\b|(?<=^|\s)напомн[а-я]*( мне)?/);
  }

  const priority = /(tecili|\bacil(en|dir)?\b|urgent|asap|cox vacib|срочно)/.test(n) ? 'urgent' : /(vacib|onemli|important|важно)/.test(n) ? 'high' : 'normal';

  // ── title: text minus the spans, then minus filler words
  const mask = [...text].map((c, i) => spans.some(([s0, s1]) => i >= s0 && i < s1) ? ' ' : c).join('');
  const filler = /^(ve|de|da|ki|ise|isə|at|to|qeder|kimi|dek|teciliyir|tecilidir|tecili|acil|vacibdir|vacib|onemli|mene|lazimdir|yarat|qur|olustur|create|set|please|urgent|asap|and|by|пожалуйста|срочно|и|до|tapsirigi|tapsirigini|tapsiriq|tapsir|gorev|gorevi|gorevini)$/;
  let core = mask.split(/\s+/).filter(w => w && !filler.test(norm(w).replace(/[^a-zа-яё]/g, '')) && !/^[,;.\-]+$/.test(w)).join(' ').replace(/^[,;.\s-]+|[,;\s-]+$/g, '');
  let title = core.length >= 4 ? core : wantsRemind ? 'Xatırlatma' : text.trim();
  title = (title[0] || '').toLocaleUpperCase('tr') + title.slice(1);
  title = title.replace(/\s+([,.;])/g, '$1').replace(/\s+/g, ' ').slice(0, 140);
  return { title, assignee_ids, ambiguous, due_at: due?.toISOString() || null, remind_at: remind_at?.toISOString() || null, repeat, priority, duration_min, source: 'rules' };
}

const TOOL = {
  name: 'create_task_draft',
  description: 'Draft a task from the manager message.',
  input_schema: {
    type: 'object',
    properties: {
      title: { type: 'string', description: 'Clean task title, 2-6 words, in the language of the message: what to do, as a command or a noun phrase. Never names, dates, times, "tapşır/yarat/xatırlat/hatırlat/remind/create", or "-malı/-məli/-sın/-sin" endings. Fix spelling. E.g. "Nurlan sabah ambar hesabatı hazırlamalı tapşır" -> "Anbar hesabatını hazırla"; "Test tapşırıq yarat" -> "Test tapşırığı"; "mənə xatırlat ki banka zəng edim" -> "Banka zəng et"' },
      icon: { type: 'string', description: 'one emoji that fits the task (📊 report, 📞 call, 📦 stock, 👥 meeting, 💰 cash, 🧹 cleaning, 🎓 exam, 🚚 delivery, ✅ other)' },
      description: { type: 'string', description: 'Notes: places, links, what to bring, other details from the message that are not the action itself ("at the Italian restaurant downtown", "Kassa kitabını da yoxla"). Keep the title short and put the rest here; empty if none' },
      duration_min: { type: ['integer', 'null'], description: 'how long the task takes, in minutes: "yarım saat" -> 30, "2 saat" -> 120, "17:00-18:00" -> 60 (due_at is the start); null if not said' },
      assignee_ids: { type: 'array', items: { type: 'string' }, description: 'ids from the member list; empty if nobody is named' },
      due_at: { type: ['string', 'null'], description: 'ISO 8601 with offset, or null' },
      remind_at: { type: ['string', 'null'], description: 'ISO 8601 with offset if a reminder is requested, else null' },
      priority: { type: 'string', enum: ['low', 'normal', 'high', 'urgent'] },
      subtasks: { type: 'array', items: { type: 'string' }, description: 'checklist steps of THIS task when the message lists items for one job (bullets, numbers, lines, "A, B və C say"); short, no names or times; else empty' },
      repeat: { type: ['object', 'null'], description: 'repeating reminder, else null. every: day|week|month; count: reminders in total (\"3 gün\" -> day,3; \"hər gün\" -> day,7; \"hər bazar ertəsi\" -> week,4,[1]; \"hər həftə\" -> week,4; \"hər ayın 1-i\" -> month,3,month_day 1); weekdays 0=Sunday..6; remind_at is the FIRST reminder (no time said: next 10:00 Asia/Baku on a matching day)',
        properties: { every: { type: 'string', enum: ['day', 'week', 'month'] }, count: { type: 'integer' }, weekdays: { type: 'array', items: { type: 'integer' } }, month_day: { type: ['integer', 'null'] } } },
    },
    required: ['title', 'assignee_ids', 'due_at', 'remind_at', 'priority'],
  },
};

// ── changes to existing tasks (L-022): "hamısını 1 saat sürüşdür", "Rəşadın bugünkü tapşırıqlarını sabaha keçir",
// "depo tapşırığını sil", "vitrin tapşırığı tamamlandı". Only when the message points at tasks AND has a change verb.
// tasks: open tasks the sender can see [{ id, title, due_at, assignee_ids }]
const EDIT_REF = /\b(hamisi|hamisini|hamsini|hepsini|hepsi|butun|tapsiriq|tapsirig|gorev|all tasks|everything|tasks?)[a-z]*|(?<=^|\s)(все|задач)[а-я]*/;
const EDIT_VERB = [['shift', /\b(surusdur|kecir|ertele|tehir|move|postpone|push|reschedule)[a-z]*|(?<=^|\s)(перенес|перенос|сдвин|отлож)[а-я]*/],
  ['cancel', /\b(sil|silin|legv et|iptal|delete|remove|cancel)[a-z]*|(?<=^|\s)(удали|отмени)[а-я]*/],
  ['complete', /\b(tamamla|tamamlandi|bitdi|bitirildi|bitirdi|hazirdir|done|complete|finished)[a-z]*|(?<=^|\s)(выполн|готов)[а-я]*/]];
export function ruleEdit(text, tasks, members, senderId, now = new Date()) {
  const n = norm(text);
  if (!tasks?.length || !EDIT_REF.test(n)) return null;
  const hit = EDIT_VERB.find(([, re]) => re.test(n));
  if (!hit) return null;
  const action = hit[0];
  const L = toLocal(now), dayKey = d => toLocal(new Date(d)).toISOString().slice(0, 10), today = L.toISOString().slice(0, 10);
  let pick = tasks;
  // people: "Rəşadın tapşırıqları"
  const soft = w => w.replace(/[dt]/g, '[dt]').replace(/[gkq]/g, '[gkq]');
  const named = members.filter(m => m.id !== senderId).filter(m => { const f = norm(m.full_name).split(/\s+/)[0]; return f.length >= 3 && new RegExp(`(?<=^|[^a-z])${soft(f)}`).test(n); });
  if (named.length) pick = pick.filter(t => (t.assignee_ids || []).some(id => named.some(m => m.id === id)));
  // day the tasks are on now: "bugünkü", "sabahkı"
  if (/\b(bugunku|bu gunku|bugunki|today'?s)\b|(?<=^|\s)сегодняшн/.test(n)) pick = pick.filter(t => t.due_at && dayKey(t.due_at) === today);
  // words of the title: "depo tapşırığını sil"
  const skip = new Set(members.flatMap(m => norm(m.full_name).split(/\s+/)));
  const words = n.split(/[^a-z0-9а-яё]+/).filter(w => w.length >= 4 && !skip.has(w) && !EDIT_REF.test(w) && !EDIT_VERB.some(([, re]) => re.test(w))
    && !/^(bugun|sabah|saat|deqiqe|gunluk|hefte|sonra|qeder|bunu|onlari|hamsi|today|tomorrow|bugunku|sabaha|sabahki)/.test(w));
  const byTitle = pick.filter(t => words.some(w => norm(t.title).split(/[^a-z0-9а-яё]+/).some(tw => tw.length >= 3 && (tw.startsWith(w.slice(0, Math.max(4, w.length - 3))) || w.startsWith(tw)))));
  if (byTitle.length) pick = byTitle;
  else if (!named.length && !/\b(hamisi|hamisini|hamsini|hepsini|hepsi|butun|all|everything)/.test(n) && !/(?<=^|\s)все/.test(n) && !/\b(bugunku|bu gunku|today)/.test(n)) pick = [];
  const out = { kind: 'edit', action, task_ids: pick.map(t => t.id), source: 'rules' };
  if (action === 'shift') {
    const NW = '(\\d+|bir|iki|uc|dord|bes|alti|yeddi|sekkiz|doqquz|on|yarim)';
    const amt = n.match(new RegExp(`\\b${NW} (deqiqe|dakika|saat|gun|hefte|hafta)`)) || n.match(/\b(\d+|an?) (minutes?|hours?|days?|weeks?)\b/) || n.match(/(?<=^|\s)на (\d+) (минут[а-я]*|час[а-я]*|дн[а-я]*|день|недел[а-я]*)/);
    if (amt) {
      const q = amt[1] === 'a' || amt[1] === 'an' ? 1 : num(amt[1]);
      const u = amt[2];
      out.shift_minutes = Math.round(q * (/^(saat|hour|час)/.test(u) ? 60 : /^(gun|day|дн|день)/.test(u) ? 1440 : /^(hefte|hafta|week|недел)/.test(u) ? 10080 : 1));
    } else {
      // "sabaha keçir": new day, each task keeps its own hour; a said hour sets the time
      const d = ruleParse(text.replace(/(sabaha|sabahа)/gi, 'sabah'), members, senderId, now);
      if (!d.due_at) return { ...out, task_ids: out.task_ids, need: 'when' };
      out.due_at = d.due_at;
      out.keep_time = !/\b(saat \d|\d{1,2}[:.]\d{2}|\d{1,2}-?(da|de|a|e|ya|ye) )/.test(n);
    }
  }
  return out;
}

// ── several tasks in one message (L-020): "Rəşad depo, Leyla vitrin, Nurlan hesabat sabah"
// Cut at new lines, ";", bullets, or at ", " / "və" / "and" / "и" when the next words start with a member's first name.
export function splitTasks(text, members, senderId) {
  const firsts = [...new Set(members.filter(m => m.id !== senderId).map(m => norm(m.full_name).split(/\s+/)[0]).filter(f => f.length >= 3 && !/^\+?\d/.test(f)))];
  if (!firsts.length) return [text];
  const soft = w => w.replace(/[dt]/g, '[dt]').replace(/[gkq]/g, '[gkq]');
  const nameAt = seg => firsts.some(f => new RegExp(`(?<=^|[^a-z])${soft(f)}`).test(norm(seg)));
  const startsName = seg => firsts.some(f => new RegExp(`^\\s*${soft(f)}`).test(norm(seg)));
  // the piece before a cut needs its own work, not only a name ("Nurlan, Rəşad və Leyla gəlsin" stays one task)
  const hasWork = seg => norm(seg).split(/[^a-z0-9]+/).filter(Boolean).some(w => !firsts.some(f => new RegExp(`^${soft(f)}`).test(w)) && !/^(ise|de|da|ki)$/.test(w));
  let parts = text.split(/\n+|;|(?:^|\s)[•\-*]\s+|(?:^|\s)\d+[.)]\s+/).map(x => x.trim()).filter(Boolean);
  parts = parts.flatMap(part => {
    const out = [];
    const sep = /(,\s*|\s+(?:və|ve|and|и|həmçinin|ayrıca)\s+)/gi;
    let last = 0, m;
    while ((m = sep.exec(part))) {
      const after = part.slice(m.index + m[0].length);
      if (startsName(after) && nameAt(part.slice(last, m.index)) && hasWork(part.slice(last, m.index))) { out.push(part.slice(last, m.index)); last = m.index + m[0].length; }
    }
    out.push(part.slice(last));
    return out.map(x => x.trim()).filter(Boolean);
  });
  return parts.length > 1 && parts.filter(nameAt).length >= 2 ? parts : [text];
}

// subtasks from the card or the AI, made safe: up to 12 short distinct lines
export function cleanSubtasks(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  return list.map(x => String(x ?? '').replace(/^\s*(?:[•\-*–]|\d+[.)]|\[[ x]?\])\s*/i, '').trim().slice(0, 120))
    .filter(x => x && !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase())).slice(0, 12);
}
// ── one job with a list (L-024): "Rəşad sabah anbarı say:\n- un\n- şəkər\n- yağ" → head + 3 subtasks.
// Only when the list lines name nobody (lines with names are separate tasks, see splitTasks).
const LIST_LINE = /^\s*(?:[•\-*–]|\d+[.)]|\[[ x]?\])\s+/i;
export function listSubtasks(text, members = [], senderId = null) {
  const lines = String(text || '').split(/\n+/).map(l => l.trim()).filter(Boolean);
  let head, items;
  if (lines.length >= 3 || (lines.length === 2 && LIST_LINE.test(lines[1]))) {
    const bulleted = lines.slice(1).filter(l => LIST_LINE.test(l));
    if (bulleted.length < 1 && lines.length < 3) return null;
    if (bulleted.length && bulleted.length < lines.length - 1) return null;   // mixed prose: leave it
    [head, ...items] = lines;
  } else {
    // inline: "Anbarda bunları say: un, şəkər, yağ"
    const m = String(text).match(/^(.{3,}?)(?<!\d):(?!\d)\s*(.+)$/s);
    if (!m) return null;
    const parts = m[2].split(/\s*(?:,|;|\s(?:və|ve|and|и)\s)\s*/).map(x => x.trim()).filter(Boolean);
    if (parts.length < 2) return null;
    [head, items] = [m[1], parts];
  }
  const firsts = members.filter(mm => mm.id !== senderId).map(mm => norm(mm.full_name).split(/\s+/)[0]).filter(f => f.length >= 3);
  if (items.some(it => firsts.some(f => new RegExp(`(?<=^|[^a-z])${f}`).test(norm(it))))) return null;
  items = cleanSubtasks(items);
  return items.length >= 2 ? { head: head.replace(/[:\s]+$/, ''), items } : null;
}

export function ruleParseMany(text, members, senderId, now = new Date()) {
  const segs = splitTasks(text, members, senderId);
  if (segs.length < 2) {
    const list = listSubtasks(text, members, senderId);
    if (list) return [{ ...ruleParse(list.head, members, senderId, now), subtasks: list.items }];
    return [ruleParse(text, members, senderId, now)];
  }
  const drafts = segs.map(sg => ruleParse(sg, members, senderId, now));
  // a time said once at the end ("... sabah 18:00-a qədər") belongs to every task
  const timed = drafts.filter(d => d.due_at || d.remind_at);
  const tail = drafts[drafts.length - 1];
  if (timed.length === 1 && timed[0] === tail)
    for (const d of drafts) { d.due_at ||= tail.due_at; d.remind_at ||= tail.remind_at; }
  return drafts;
}

// ── AI providers. cfg = { provider: 'anthropic'|'openai', base_url, api_key, model } (from ai_settings or env)
export const DEFAULT_BASE = { anthropic: 'https://api.anthropic.com', openai: 'https://api.openai.com/v1' };
export const DEFAULT_MODEL = { anthropic: 'claude-haiku-5-5' };

// key prefix -> where it belongs (only used when the owner left the endpoint empty)
const KEY_HINTS = [
  [/^gcli_/, 'anthropic', 'https://ghostcli.cloud', 'GhostCLI'],
  [/^sk-ant-/, 'anthropic', 'https://api.anthropic.com', 'Anthropic'],
  [/^sk-or-/, 'openai', 'https://openrouter.ai/api/v1', 'OpenRouter'],
  [/^gsk_/, 'openai', 'https://api.groq.com/openai/v1', 'Groq'],
  [/^sk-/, 'openai', 'https://api.openai.com/v1', 'OpenAI'],
];
export const keyHint = k => KEY_HINTS.find(([re]) => re.test(k || '')) || null;
export const cleanKey = k => (k == null ? k : String(k).replace(/\s+/g, ''));   // a pasted space is the classic 401

// "smart endpoint": guess provider and normalise the base URL from what the owner typed.
// Anthropic format: base WITHOUT /v1 (we append /v1/messages). OpenAI format: base WITH /v1.
export function detectProvider({ provider, base_url, api_key }) {
  const url = String(base_url || '').trim().replace(/\/+$/, '');
  const hint = keyHint(cleanKey(api_key));
  let p = provider;
  if (!p || p === 'auto') p = /anthropic\.com/.test(url) ? 'anthropic' : url ? 'openai' : hint?.[1] || 'anthropic';
  let base = url || (hint && hint[1] === p ? hint[2] : DEFAULT_BASE[p]);
  const fixes = [];
  if (p === 'anthropic') { const b = base.replace(/\/v1(\/messages)?$/, ''); if (b !== base) fixes.push('/v1 silindi'); base = b; }
  else {
    const b = base.replace(/\/chat\/completions$/, ''); if (b !== base) fixes.push('/chat/completions silindi'); base = b;
    if (/ghostcli\.cloud$/.test(base)) { base += '/v1'; fixes.push('/v1 əlavə edildi'); }
  }
  return { provider: p, base_url: base, fixes };
}

// provider error -> what the owner should do (status table in the spirit of ghostcli.cloud/docs "common errors")
export function explainError(e, cfg = {}) {
  const raw = String(e?.message || e);
  const st = e?.status, body = (e?.body || '').toLowerCase();
  let hint;
  if (e instanceof BlockedEndpoint) hint = raw;
  else if (e?.name === 'TimeoutError' || /aborted|timeout/i.test(raw)) hint = `Provayder vaxtında cavab vermədi (${e?.attempts || 1} cəhd). Bir az sonra yenidən yoxlayın və ya daha sürətli model seçin.`;
  else if (!st && /fetch failed|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|certificate/i.test(raw + (e?.cause?.code || ''))) hint = 'Serverə qoşulmaq olmadı. Ünvanı yoxlayın: https:// ilə, port olmadan yazın.';
  else if (st === 401) hint = 'Açar yanlışdır və ya ləğv olunub. Açarı yenidən kopyalayın və ya yeni açar yaradın.';
  else if (st === 402) hint = 'Bu açarda API girişi alınmayıb və ya müddəti bitib. Provayder panelində API əlavəsini alın/yeniləyin.';
  else if (st === 403) hint = /ip/.test(body) ? 'Bu serverin IP ünvanına icazə verilməyib. Provayder panelində IP-ni təsdiqləyin.' : 'Giriş qadağandır (403). Açarın hüquqlarını və ya IP icazəsini yoxlayın.';
  else if (st === 404) hint = /model/.test(body) ? 'Model tapılmadı. Siyahıdan başqa model seçin.' : 'Endpoint tapılmadı (404). Anthropic formatında ünvan /v1 ilə bitməməlidir, OpenAI formatında isə /v1 olmalıdır.';
  else if (st === 429) hint = (e?.attempts > 1 ? `${e.attempts} cəhddən sonra da ` : '') + 'Limit dolub. Planı yoxlayın və ya bir az sonra yenidən yoxlayın.';
  else if (st === 400 && /model/.test(body)) hint = 'Bu model bu açar və ya planla işləmir. Başqa model seçin.';
  else if (st >= 500) hint = `Provayder tərəfində xəta (${st}${e?.attempts > 1 ? ', ' + e.attempts + ' cəhd' : ''}). Bir az sonra yenidən yoxlayın.`;
  return { error: hint || raw.slice(0, 200), detail: raw.slice(0, 300), status: st || null };
}
async function fail(r, provider) {
  const body = (await r.text()).slice(0, 300);
  return Object.assign(new Error(`${provider} ${r.status}: ${body.slice(0, 200)}`), { status: r.status, body, retryAfter: r.headers.get('retry-after') });
}

export function envConfig() {
  return process.env.ANTHROPIC_API_KEY ? { provider: 'anthropic', base_url: process.env.ANTHROPIC_BASE_URL || DEFAULT_BASE.anthropic, api_key: process.env.ANTHROPIC_API_KEY, model: process.env.LEYLA_MODEL || DEFAULT_MODEL.anthropic } : null;
}

function systemPrompt(members, senderId, now, tasks = [], history = [], image = false) {
  const local = toLocal(now).toISOString().replace('Z', '+04:00');
  const list = members.map(m => `- ${m.id}: ${m.full_name}${m.branch ? ' (' + m.branch + ')' : ''}${m.id === senderId ? ' [sender]' : ''}`).join('\n');
  return `You are Leyla, the task assistant of a company. You read a manager's chat message (Azerbaijani, Turkish, Russian or English) and turn it into task drafts, changes to existing tasks, or a short reply.
Current time in Asia/Baku: ${local}. Workday ends 18:00; if only a day is given use 18:00.
Company members (id: name (branch)):\n${list}
${tasks.length ? `Open tasks the sender can see (id: title · assignee ids · due):\n${tasks.slice(0, 80).map(t => `- ${t.id}: ${t.title} · ${(t.assignee_ids || []).join(',') || '-'} · ${t.due_at || '-'}`).join('\n')}\nIf the message asks to change these (move, shift by time, delete, mark done), fill edits and leave tasks empty. Never put a new task in edits.\n` : ''}If the message holds several separate tasks (e.g. different people with different jobs), return one item per task; a list of steps or items for ONE job and the same people (bullets, numbers, lines, "un, şəkər və yağı say") is ONE task with those items in subtasks; a time said once for all applies to each. Max 20 tasks (a multi-week plan such as "4-week running plan, mornings, longer each week" becomes one task per session with growing duration_min). When tasks are given in sequence ("then", "afterward", "ondan sonra", "ardınca"), each next task starts when the previous one ends: due_at = previous due_at + previous duration_min. Title says what to remind or do (never just \"Xatırlatma\"). Match names even with suffixes (Rəşada, Leylaya, Əliyə). If a name fits several members and the message does not tell which, leave them out of assignee_ids and list them in ambiguous_ids. Never invent ids. If no time is mentioned, due_at is null.
Reminders: "N gün xatırlat" = one reminder a day for N days; "X-ə xatırlat ki ..." = task for X with a reminder. A reminder with no time goes at 10:00; if that is already past today, start tomorrow.
${image ? `A PHOTO comes with this message: a picture or scan of a paper to-do list, planner page, whiteboard or note (handwritten or printed). Read it carefully. Every separate item becomes one task (max 10); ticked or crossed-out items are skipped; a time, date or name written next to an item belongs to that item; indented or bulleted lines under a heading are subtasks of that heading. The text message is the manager's instruction for the photo (who does it, when, what to skip) and wins over the picture. If the photo has no readable tasks, reply and say so.\n` : ''}Reply instead of drafting (tasks and edits empty, text in "reply", in the sender's language, one or two short sentences, friendly):
- the message is not a task or change: greeting, thanks, small talk, a question about Leyla or how to use it;
- the message is a task but the essential WHAT is missing (e.g. "Nurlana 3 gün xatırlatma yarat" without saying what about): ask exactly one question, e.g. "Nurlana nəyi xatırladım?". Do not ask about missing times or people; leave those empty.
${history.length ? `Recent conversation (oldest first). If your last reply asked a question, the new message is the answer: combine it with the earlier request and draft the full task.\n${history.map(h => `${h.who}: ${h.text}`).join('\n')}\n` : ''}`;
}
const ITEM = { ...TOOL.input_schema, properties: { ...TOOL.input_schema.properties, ambiguous_ids: { type: 'array', items: { type: 'string' }, description: 'member ids that match an unclear name' } } };
const EDIT = { type: 'object', properties: {
  action: { type: 'string', enum: ['shift', 'move', 'cancel', 'complete'], description: 'shift: move by an amount; move: to a new date/time; cancel: delete; complete: mark done' },
  task_ids: { type: 'array', items: { type: 'string' }, description: 'ids from the open task list only' },
  shift_minutes: { type: ['integer', 'null'], description: 'for shift: minutes to add (negative = earlier)' },
  due_at: { type: ['string', 'null'], description: 'for move: new ISO 8601 time with offset' } }, required: ['action', 'task_ids'] };
const SCHEMA = { type: 'object', properties: {
  reply: { type: ['string', 'null'], description: 'short answer or ONE clarifying question when there is nothing to draft yet; else null' },
  tasks: { type: 'array', items: ITEM, description: 'new tasks; one item per separate task; usually one. Split only when the message gives different work to different people or lists separate jobs' },
  edits: { type: 'array', items: EDIT, description: 'changes to EXISTING open tasks when the message asks to move, shift, delete or complete them; empty otherwise' } }, required: ['tasks'] };
const taskList = out => (Array.isArray(out?.tasks) ? out.tasks : out?.title ? [out] : []).filter(t => t && t.title);
const editList = out => (Array.isArray(out?.edits) ? out.edits : []).filter(e => e && ['shift', 'move', 'cancel', 'complete'].includes(e.action) && Array.isArray(e.task_ids));

// provider calls: per-attempt timeout + retry with backoff on timeout, network errors, 429 and 5xx (never on 400/401/403/404).
// The whole call stays under AI_DEADLINE_MS so the chat request ends before the tunnel's 100 s limit.
const AI_TIMEOUT_MS = +process.env.AI_TIMEOUT_MS || 40_000;
const AI_RETRIES = Math.max(0, +(process.env.AI_RETRIES ?? 2));
const AI_DEADLINE_MS = +process.env.AI_DEADLINE_MS || 85_000;
const retryable = e => e?.status ? (e.status === 429 || e.status >= 500) : (e?.name === 'TimeoutError' || e?.name === 'AbortError' || e instanceof TypeError);
export async function fetchRetry(url, opts, provider, { timeout = AI_TIMEOUT_MS, retries = AI_RETRIES, deadline = AI_DEADLINE_MS, sleep = ms => new Promise(r => setTimeout(r, ms)), signal = null } = {}) {
  const end = Date.now() + deadline;
  for (let attempt = 0; ; attempt++) {
    const left = end - Date.now();
    try {
      if (signal?.aborted) throw Object.assign(new Error('cancelled'), { name: 'CancelledError' });
      const t = AbortSignal.timeout(Math.max(1000, Math.min(timeout, left)));
      const r = await fetch(url, { ...opts, signal: signal ? AbortSignal.any([t, signal]) : t });
      if (!r.ok) throw await fail(r, provider);
      return Object.assign(r, { attempts: attempt + 1 });
    } catch (err) {
      let e = err;
      if (e?.name === 'TimeoutError') e = Object.assign(new Error(`${provider}: ${Math.round(Math.max(1000, Math.min(timeout, left)) / 1000)} san. ərzində cavab gəlmədi`), { name: 'TimeoutError' });
      const ra = +(e?.retryAfter || 0) * 1000;
      const wait = Math.min(ra || 1000 * 3 ** attempt, 8000);     // 1 s, 3 s, (9 s → 8 s)
      if (signal?.aborted) throw Object.assign(new Error('cancelled'), { name: 'CancelledError' });
      if (attempt >= retries || !retryable(e) || Date.now() + wait + 2000 > end) { e.attempts = attempt + 1; throw e; }
      await sleep(wait);
    }
  }
}

// hedged call: the provider's answer time varies a lot (3–40 s for the same request), so if the first call is still
// running after AI_HEDGE_MS a second identical call starts; the first good answer wins and the other is cancelled.
const AI_HEDGE_MS = +(process.env.AI_HEDGE_MS ?? 8000);
export async function hedged(run, delay = AI_HEDGE_MS) {
  if (!(delay > 0)) return run(null);
  const ctl = [new AbortController(), new AbortController()];
  let timer, done = false;
  const one = i => run(ctl[i].signal).then(v => { done = true; clearTimeout(timer); ctl[1 - i].abort(); return v; });
  const first = one(0);
  // a fast failure (bad key, 404) is not retried here: fetchRetry already retried what can be retried
  const second = new Promise((res, rej) => { timer = setTimeout(() => (done ? rej(new Error('not needed')) : one(1).then(res, rej)), delay); first.catch(() => { if (timer) clearTimeout(timer); rej(new Error('not needed')); }); });
  try { return await Promise.any([first, second]); }
  catch (agg) { throw agg.errors?.find(e => e?.name !== 'CancelledError' && e?.message !== 'not needed') || agg.errors?.[0] || agg; }
}
async function callModel(cfg, system, text, image) { return hedged(signal => callModelOnce(cfg, system, text, signal, image)); }
// image = { mime, data (base64) }: a photo or scan goes next to the text, in each provider's own block format
export const userContent = (provider, text, image) => !image ? text : provider === 'anthropic'
  ? [{ type: 'image', source: { type: 'base64', media_type: image.mime, data: image.data } }, { type: 'text', text }]
  : [{ type: 'text', text }, { type: 'image_url', image_url: { url: `data:${image.mime};base64,${image.data}` } }];
async function callModelOnce(cfg, system, text, signal, image) {
  const { provider, base_url } = detectProvider(cfg);
  const model = cfg.model || DEFAULT_MODEL[provider];
  if (!model) throw new Error('model seçilməyib');
  await checkEndpoint(base_url);
  const t0 = Date.now();
  if (provider === 'anthropic') {
    const r = await fetchRetry(base_url + '/v1/messages', {
      method: 'POST', redirect: 'error',
      headers: { 'content-type': 'application/json', 'x-api-key': cleanKey(cfg.api_key) || '', 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model, max_tokens: image ? 3000 : 1500, system, tools: [{ ...TOOL, input_schema: SCHEMA }], tool_choice: { type: 'tool', name: TOOL.name }, messages: [{ role: 'user', content: userContent('anthropic', text, image) }] }),
    }, provider, { signal });
    const j = await r.json();
    const out = j.content?.find(c => c.type === 'tool_use')?.input;
    if (!out) throw new Error('model cavabında tapşırıq yoxdur');
    return { out, model: j.model || model, provider, ms: Date.now() - t0, attempts: r.attempts };
  }
  const r = await fetchRetry(base_url + '/chat/completions', {
    method: 'POST', redirect: 'error',
    headers: { 'content-type': 'application/json', ...(cfg.api_key ? { authorization: 'Bearer ' + cleanKey(cfg.api_key) } : {}) },
    body: JSON.stringify({ model, max_tokens: image ? 3000 : 1500, temperature: 0,
      messages: [{ role: 'system', content: system }, { role: 'user', content: userContent('openai', text, image) }],
      tools: [{ type: 'function', function: { name: TOOL.name, description: TOOL.description, parameters: SCHEMA } }],
      tool_choice: { type: 'function', function: { name: TOOL.name } } }),
  }, provider, { signal });
  const j = await r.json();
  const msg = j.choices?.[0]?.message;
  let out = null;
  try { out = JSON.parse(msg?.tool_calls?.[0]?.function?.arguments || 'null') || JSON.parse((msg?.content || '').replace(/^```(json)?|```$/g, '')); } catch { /* handled below */ }
  if (!out) throw new Error('model cavabında tapşırıq yoxdur');
  return { out, model: j.model || model, provider, ms: Date.now() - t0, attempts: r.attempts };
}

export async function aiParse(text, members, senderId, cfg, now = new Date(), tasks = [], history = [], image = null) {
  if (!cfg) return null;
  if (!cfg.api_key && detectProvider(cfg).provider === 'anthropic') return null;   // local OpenAI-compatible servers (Ollama) may need no key
  const { out, model } = await callModel(cfg, systemPrompt(members, senderId, now, tasks, history, !!image), text, image);
  const ids = new Set(tasks.map(t => t.id));
  const edits = editList(out).map(e => ({ kind: 'edit', action: e.action === 'move' && e.shift_minutes ? 'shift' : e.action, task_ids: e.task_ids.filter(id => ids.has(id)),
    shift_minutes: Number.isFinite(+e.shift_minutes) && e.shift_minutes ? Math.round(+e.shift_minutes) : undefined, due_at: e.due_at && !isNaN(new Date(e.due_at)) ? new Date(e.due_at).toISOString() : undefined, source: 'ai', model }))
    .map(e => (e.action === 'move' ? { ...e, action: 'shift' } : e));
  const list = taskList(out);
  if (!list.length && !edits.length) {
    if (typeof out?.reply === 'string' && out.reply.trim()) return [{ kind: 'reply', text: out.reply.trim().slice(0, 500), source: 'ai', model }];
    throw new Error('model cavabında tapşırıq yoxdur');
  }
  return [...edits.slice(0, 5), ...list.slice(0, 20).map(t => finishDraft(toDraft(t, text, members, model)))];
}
function toDraft(out, text, members, model) {
  const ids = new Set(members.map(m => m.id));
  const iso = v => { const d = v ? new Date(v) : null; return d && !isNaN(d) ? d.toISOString() : null; };
  const amb = (out.ambiguous_ids || []).filter(id => ids.has(id));
  return {
    title: String(out.title || text).slice(0, 140), description: out.description || null,
    icon: typeof out.icon === 'string' && [...out.icon].length <= 3 ? out.icon : null,
    assignee_ids: (out.assignee_ids || []).filter(id => ids.has(id)),
    ambiguous: amb.length ? [{ name: members.find(m => m.id === amb[0])?.full_name.split(/\s+/)[0] || '?', ids: amb }] : [],
    due_at: iso(out.due_at), remind_at: iso(out.remind_at), duration_min: cleanDuration(out.duration_min),
    priority: ['low', 'normal', 'high', 'urgent'].includes(out.priority) ? out.priority : 'normal', source: 'ai', model,
    repeat: cleanRepeat(out.repeat || (+out.repeat_days >= 2 ? { every: 'day', count: +out.repeat_days } : null)),
    subtasks: cleanSubtasks(out.subtasks),
  };
}
// repeat from the AI or the card, made safe: every day|week|month, 1..60 reminders, weekdays 0..6, month_day 1..31
export function cleanRepeat(r) {
  if (!r || !['day', 'week', 'month'].includes(r.every)) return null;
  const count = Math.min(Math.max(parseInt(r.count, 10) || 1, 1), 60);
  if (count < 2) return null;
  const out = { every: r.every, count };
  const wd = Array.isArray(r.weekdays) ? [...new Set(r.weekdays.map(Number).filter(x => Number.isInteger(x) && x >= 0 && x <= 6))].sort() : [];
  if (r.every === 'week' && wd.length) out.weekdays = wd;
  if (r.every === 'month' && +r.month_day >= 1 && +r.month_day <= 31) out.month_day = Math.round(+r.month_day);
  return out;
}
export function finishDraft(d, now = new Date()) {
  if (d.repeat && !d.remind_at) {   // the model gave a repeat but no first time: take the hour from due_at, else 10:00
    const dl = d.due_at ? toLocal(new Date(d.due_at)) : null;
    d.remind_at = firstOccurrence(now, d.repeat, 0, dl ? dl.getUTCHours() : 10, dl ? dl.getUTCMinutes() : 0)?.toISOString() || null;
    if (d.remind_at) d.due_at = null;
  }
  if (d.repeat && d.remind_at && !d.due_at) { const all = repeatTimes(d.remind_at, d.repeat); d.due_at = all[all.length - 1].toISOString(); }
  return d;
}

// cheap connectivity check used by the settings panel
export async function testModel(cfg) {
  const members = [{ id: 'u1', full_name: 'Rəşad Məmmədov' }, { id: 'u0', full_name: 'Test' }];
  const r = await callModel(cfg, systemPrompt(members, 'u0', new Date()), 'Rəşad sabah saat 15:00-a qədər depo sayımını bitirsin');
  const { model, provider, ms } = r, out = taskList(r.out)[0];
  if (!out) throw new Error('model cavabında tapşırıq yoxdur');
  return { ok: true, provider, model, ms, sample: { title: out.title, assignee_ok: (out.assignee_ids || []).includes('u1'), due_at: out.due_at } };
}

// ── speech-to-text (L-010): OpenAI-compatible /audio/transcriptions (OpenAI, Groq, local whisper servers)
export const STT_PRESETS = { groq: { base_url: 'https://api.groq.com/openai/v1', model: 'whisper-large-v3-turbo' }, openai: { base_url: 'https://api.openai.com/v1', model: 'whisper-1' } };
// order: server env STT_* → the company's own "Səs" settings → the chat AI if it is OpenAI format
export function sttConfigs(company, stt = null) {
  const out = [];
  if (process.env.STT_BASE_URL) out.push({ base_url: process.env.STT_BASE_URL.replace(/\/+$/, ''), api_key: process.env.STT_API_KEY || '', model: process.env.STT_MODEL || 'whisper-1', source: 'server' });
  const own = sttConfig(company, stt, false);
  if (own) out.push(own);
  return out;
}
export function sttConfig(company, stt = null, useServer = true) {
  if (useServer && process.env.STT_BASE_URL) return { base_url: process.env.STT_BASE_URL.replace(/\/+$/, ''), api_key: process.env.STT_API_KEY || '', model: process.env.STT_MODEL || 'whisper-1', source: 'server' };
  if (stt?.base_url && stt?.api_key) return { base_url: stt.base_url.replace(/\/+$/, ''), api_key: stt.api_key, model: stt.model || (/groq\.com/.test(stt.base_url) ? 'whisper-large-v3-turbo' : 'whisper-1'), source: 'stt' };
  if (company && detectProvider(company).provider === 'openai') {
    const { base_url } = detectProvider(company);
    return { base_url, api_key: company.api_key || '', model: /groq\.com/.test(base_url) ? 'whisper-large-v3-turbo' : 'whisper-1', source: 'ai' };
  }
  return null;
}
// Whisper often hears the Azerbaijani imperative as past tense ("xatırlat" → "xatırladı"); a task message is a command
const W = w => new RegExp('(?<![\\p{L}])' + w + '(?![\\p{L}])', 'giu');
export function fixTranscript(t, lang = 'az') {
  if (lang && lang !== 'az') return t;
  return t.replace(W('xatırladı'), 'xatırlat').replace(W('tapışır'), 'tapşır');
}
export async function transcribe(cfg, audio, mime = 'audio/webm', lang = '', prompt = '') {
  if (cfg.source !== 'server') await checkEndpoint(cfg.base_url); // server STT is our own container (set by the operator, not a user)
  const fd = new FormData();
  fd.append('file', new Blob([audio], { type: mime }), 'voice.' + (mime.split('/')[1] || 'webm').split(';')[0]);
  fd.append('model', cfg.model);
  if (lang) fd.append('language', lang);
  if (prompt) fd.append('prompt', prompt.slice(0, 600));
  const r = await fetch(cfg.base_url + '/audio/transcriptions', { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(90_000),
    headers: cfg.api_key ? { authorization: 'Bearer ' + cleanKey(cfg.api_key) } : {}, body: fd });
  if (!r.ok) throw await fail(r, 'stt');
  return String((await r.json()).text || '').trim();
}

export async function listModels(cfg) {
  const { provider, base_url } = detectProvider(cfg);
  await checkEndpoint(base_url);
  const r = await fetch(base_url + (provider === 'anthropic' ? '/v1/models?limit=100' : '/models'), {
    redirect: 'error', signal: AbortSignal.timeout(15_000),
    headers: provider === 'anthropic' ? { 'x-api-key': cleanKey(cfg.api_key) || '', 'anthropic-version': '2023-06-01' } : (cfg.api_key ? { authorization: 'Bearer ' + cleanKey(cfg.api_key) } : {}),
  });
  if (!r.ok) throw await fail(r, provider);
  const j = await r.json();
  return (j.data || j.models || []).map(m => m.id || m.name).filter(Boolean).sort();
}

// always returns a list of drafts (one per task in the message)
// greetings / thanks that are not tasks (used when there is no AI or it failed)
const SMALL_TALK = /^(salam|salamlar|sagol|sag ol|tesekkur|tesekkurler|cox sagol|merhaba|selam|tesekkur ederim|hi|hello|hey|thanks|thank you|ok|okay|oldu|yaxsi|privet|spasibo|zdravstvuyte)[\s!.,)]*$/;
export function smallTalk(text) {
  const n = norm(text).replace(/привет|здравствуйте/g, 'privet').replace(/спасибо/g, 'spasibo').trim();
  if (!SMALL_TALK.test(n)) return null;
  return { kind: 'reply', source: 'rules', text: /sag|tesekkur|thank|spasibo/.test(n) ? 'Buyurun! Başqa nə tapşırım?' : 'Salam! Kimə nə tapşırım? Məsələn: "Rəşad sabah 15:00-a qədər hesabatı göndərsin".' };
}
// a photo can only be read by a model: no rule fallback, a clear reply instead
const NO_VISION = 'Şəkli oxumaq üçün AI ayarlarında şəkil oxuya bilən model qoşulmalıdır (məsələn Claude və ya GPT-4o). İndilik siyahını mətn kimi yaza bilərsiniz.';
async function parseImage(text, members, senderId, log, cfg, tasks, history, image) {
  if (!cfg || (!cfg.api_key && detectProvider(cfg).provider === 'anthropic')) return [{ kind: 'reply', source: 'rules', text: NO_VISION }];
  try { return await aiParse(text, members, senderId, cfg, new Date(), tasks, history, image) || [{ kind: 'reply', source: 'rules', text: NO_VISION }]; }
  catch (e) {
    log?.warn(`AI image parse failed: ${e.message}`);
    const why = e.status === 400 ? 'Bu model şəkil qəbul etmir və ya şəkil oxunmadı. Şəkil oxuyan model seçin (AI ayarları) və ya siyahını mətn kimi yazın.' : explainError(e).error;
    return [{ kind: 'reply', source: 'rules', text: `Şəkli oxuya bilmədim. ${why}`.slice(0, 400), ai_error: explainError(e).error.slice(0, 200) }];
  }
}
export async function parseMessage(text, members, senderId, log, cfg = envConfig(), tasks = [], history = [], image = null) {
  if (image) return parseImage(text, members, senderId, log, cfg, tasks, history, image);
  const rules = () => { const t = smallTalk(text); if (t) return [t]; const e = ruleEdit(text, tasks, members, senderId); return e ? [e] : ruleParseMany(text, members, senderId); };
  const quick = smallTalk(text); if (quick) return [quick];   // "Salam" / "Sağ ol": answered at once, no AI wait
  try { const r = await aiParse(text, members, senderId, cfg, new Date(), tasks, history); if (r) return r; }
  catch (e) { log?.warn(`AI parse failed after ${e.attempts || 1} attempt(s), using rules: ${e.message}`); const ai_error = explainError(e).error.slice(0, 200); return rules().map(d => ({ ...d, ai_error })); }
  return rules();
}
