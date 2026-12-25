// Making, changing, repeating and copying tasks. Every way in (task window, chat card, day plan) goes through here,
// so a colour, an all-day task or "this and all later ones" means the same everywhere.
import { uuid, nowIso } from './db.js';
import { cleanDuration, cleanStyle, cleanSubtasks, cleanReminders, repeatTimes } from './parse.js';
import { HORIZON_DAYS, cleanColor, cleanEnergy, cleanIcon, cleanRule, dayDelta, dayKey, endOfDay, firstTime, isDay, sameTimeOn, timesBetween } from './series.js';

const OPEN = "('todo','in_progress','review')";
const MAX_ROWS = 400;
export const SCOPES = ['one', 'future', 'all'];
const minutes = (from, to) => Math.round((+new Date(to) - +new Date(from)) / 60e3);

/** alarms from a form: [{ offset_min, label? }], minutes from the start; up to 31 days before and a day after */
export const cleanAlarms = list => (Array.isArray(list) ? list : []).slice(0, 60).map(a => ({ offset_min: Math.round(Number(a?.offset_min)), ...(Number.isInteger(a?.run) && { run: a.run }), ...(a?.label && { label: String(a.label).slice(0, 60) }), ...(Array.isArray(a?.users) && a.users.length && { users: a.users }), ...cleanStyle(a) }))
  .filter(a => Number.isFinite(a.offset_min) && a.offset_min >= -44640 && a.offset_min <= 1440);
/** reminders with a date → minutes from the task, so every occurrence gets its own; one that repeats is spread out first */
export const alarmsFrom = (list, due) => cleanAlarms(list.flatMap((r, i) => repeatTimes(r.remind_at, r.repeat).map(at => ({ offset_min: minutes(due, at), ...(r.repeat && { run: i }), users: r.user_ids, ...cleanStyle(r) }))));

export function taskOps({ fail, saveReminders, moveReminders, joinTask, leaveTask, assertUserInCompany, noteDone }) {
  const event = (c, id, uid, type, data) => c.query('insert into task_events(task_id,actor_id,type,data) values ($1,$2,$3,$4)', [id, uid, type, data]);
  const active = async (c, id) => (await c.query("select user_id from task_assignees where task_id=$1 and state='active' order by created_at", [id])).rows.map(r => r.user_id);

  async function saveAlarms(c, t, alarms, people, uid) {
    if (!t.due_at || !alarms.length) return;
    let n = 0;
    const runs = {};   // the pings of one reminder stay one reminder
    for (const a of alarms) {
      const at = new Date(+new Date(t.due_at) + a.offset_min * 60e3);
      if (+at <= Date.now() - 60e3) continue;
      const series = a.run === undefined ? uuid() : (runs[a.run] ||= uuid()), note = a.label ? `${t.title} · ${a.label}` : t.title;
      for (const u of a.users || people) await c.query('insert into reminders(id,task_id,user_id,created_by,note,remind_at,series,personal,sound,nag) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', [uuid(), t.id, u, uid, note, at.toISOString(), series, a.users ? 1 : 0, a.sound || null, a.nag ? 1 : 0]);
      n++;
    }
    if (n) await event(c, t.id, uid, 'reminder_set', { count: n });
  }

  /** one task row with its people, steps and alarms */
  async function insertTask(c, x) {
    const allDay = Boolean(x.all_day && x.due_at), due = !x.due_at ? null : allDay ? endOfDay(x.due_at) : new Date(x.due_at).toISOString();
    const t = (await c.query(`insert into tasks(id,company_id,project_id,parent_task_id,title,description,status,priority,due_at,duration_min,created_by,icon,color,all_day,energy,series_id,occurrence_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) returning *`,
      [uuid(), x.company_id, x.project_id, x.parent_task_id || null, x.title, x.description || null, x.status || 'todo', x.priority || 'normal', due, cleanDuration(x.duration_min), x.uid,
        cleanIcon(x.icon), cleanColor(x.color), allDay, cleanEnergy(x.energy), x.series_id || null, x.series_id ? due : null])).rows[0];
    for (const u of x.assignees || []) await c.query('insert into task_assignees(id,task_id,user_id,assigned_by) values ($1,$2,$3,$4)', [uuid(), t.id, u, x.uid]);
    await addSteps(c, t, x.subtasks || [], x.uid, x.assignees || []);
    await saveAlarms(c, t, x.alarms || [], x.remind_creator ? [...new Set([x.uid, ...(x.assignees || [])])] : x.assignees?.length ? x.assignees : [x.uid], x.uid);
    return t;
  }

  // steps carry the people of the task, so the workers can tick them; created_at + i ms keeps the order of the list
  async function addSteps(c, t, titles, uid, people) {
    for (const [i, title] of titles.entries()) {
      const s = (await c.query('insert into tasks(id,company_id,project_id,parent_task_id,title,due_at,created_by,created_at) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id', [uuid(), t.company_id, t.project_id, t.id, title, t.due_at, uid, nowIso(i)])).rows[0];
      for (const u of people) await c.query('insert into task_assignees(id,task_id,user_id,assigned_by) values ($1,$2,$3,$4)', [uuid(), s.id, u, uid]);
    }
  }

  // ── series ────────────────────────────────────────────────────────────────
  /** make the occurrences that are missing up to the horizon; the first one always exists, however far it is */
  async function extend(c, s, { now = new Date(), max = MAX_ROWS } = {}) {
    if (s.ended) return [];
    const to = endOfDay(new Date(+now + HORIZON_DAYS * 864e5));
    let times = timesBetween(s.rule, s.first_at, s.made_until, to, max);
    if (!s.made_until && !times.length) { const f = firstTime(s.rule, s.first_at); if (f) times = [f]; }
    const made = [];
    for (const at of times) made.push(await insertTask(c, { ...s.template, uid: s.created_by, company_id: s.company_id, project_id: s.project_id, due_at: at.toISOString(), series_id: s.id }));
    const upTo = times.length >= max ? times.at(-1) : new Date(Math.max(+new Date(to), +(times.at(-1) || 0)));
    await c.query('update task_series set made_until=$2 where id=$1', [s.id, endOfDay(upTo)]);
    return made;
  }
  /** a new repeating task; returns its first occurrences */
  async function createSeries(c, x, rule) {
    if (!x.due_at) throw fail(400, 'Təkrar üçün tarix seçin');
    if (rule.until && rule.until < dayKey(x.due_at)) throw fail(400, 'Təkrarın son günü başlanğıcdan əvvəldir');
    const { uid, company_id, project_id, due_at, ...template } = x;
    const s = (await c.query('insert into task_series(id,company_id,project_id,created_by,rule,first_at,template) values ($1,$2,$3,$4,$5,$6,$7) returning *',
      [uuid(), company_id, project_id, uid, rule, new Date(due_at).toISOString(), template])).rows[0];
    return extend(c, s);
  }
  async function extendAll(c) {
    const near = endOfDay(new Date(Date.now() + (HORIZON_DAYS - 1) * 864e5));
    let n = 0;
    for (const s of (await c.query('select * from task_series where ended=0 and made_until < $1', [near])).rows) n += (await extend(c, s)).length;
    return n;
  }
  const seriesOf = async (c, t) => (t.series_id ? (await c.query('select * from task_series where id=$1', [t.series_id])).rows[0] : null);
  const saveSeries = (c, s) => c.query('update task_series set rule=$2, first_at=$3, made_until=$4, template=$5, ended=$6 where id=$1', [s.id, s.rule, s.first_at, s.made_until, s.template, s.ended ? 1 : 0]);
  /** the open occurrences a scope means; those changed on their own (detached) stay out, unless it is the one in hand */
  const scopeRows = async (c, t, scope, detached = false) => scope === 'one' || !t.series_id ? [t] : (await c.query(`select * from tasks where series_id=$1 and (id=$2 or (status in ${OPEN} and ($3=1 or detached=0) and ($4='all' or occurrence_at >= $5))) order by occurrence_at`,
    [t.series_id, t.id, detached ? 1 : 0, scope, t.occurrence_at])).rows;
  // later occurrences nobody has touched: safe to make again from the rule
  const dropLater = (c, t) => c.query(`delete from tasks where series_id=$1 and id<>$2 and status='todo' and detached=0 and occurrence_at > $3
    and not exists (select 1 from task_events e where e.task_id=tasks.id and e.type='comment')`, [t.series_id, t.id, t.occurrence_at]);
  async function templateOf(c, t) {
    const people = await active(c, t.id), rem = t.due_at ? (await c.query('select remind_at, max(sound) as sound, max(nag) as nag from reminders where task_id=$1 group by remind_at', [t.id])).rows : [];
    return { title: t.title, description: t.description, priority: t.priority, duration_min: t.duration_min, icon: t.icon, color: t.color, energy: t.energy, all_day: t.all_day, assignees: people,
      subtasks: (await c.query("select title from tasks where parent_task_id=$1 and status<>'cancelled' order by created_at", [t.id])).rows.map(r => r.title), alarms: cleanAlarms(rem.map(r => ({ offset_min: minutes(t.due_at, r.remind_at), sound: r.sound, nag: Boolean(r.nag) }))) };
  }
  /** set, change or end the repetition, from this occurrence on */
  async function setRule(c, id, uid, rule) {
    const t = (await c.query('select * from tasks where id=$1', [id])).rows[0], s = await seriesOf(c, t);
    if (!rule) {
      if (!s) return;
      await dropLater(c, t);
      await saveSeries(c, { ...s, ended: true });
      await c.query('update tasks set series_id=null, occurrence_at=null, detached=0 where id=$1', [id]);
      return;
    }
    if (!t.due_at) throw fail(400, 'Təkrar üçün tarix seçin');
    if (rule.until && rule.until < dayKey(t.due_at)) throw fail(400, 'Təkrarın son günü başlanğıcdan əvvəldir');
    // this occurrence stays where it is and counts as the first one
    const first = rule.weekdays?.length || rule.month_day ? t.due_at : (firstTime(rule, t.due_at) || new Date(t.due_at)).toISOString();
    const made_until = t.due_at;
    let row = s;
    if (s) { await dropLater(c, t); row = { ...s, rule, first_at: first, made_until, template: await templateOf(c, t), ended: false }; await saveSeries(c, row); }
    else row = (await c.query('insert into task_series(id,company_id,project_id,created_by,rule,first_at,made_until,template) values ($1,$2,$3,$4,$5,$6,$7,$8) returning *', [uuid(), t.company_id, t.project_id, t.created_by, rule, first, made_until, await templateOf(c, t)])).rows[0];
    await c.query('update tasks set series_id=$2, occurrence_at=due_at, detached=0 where id=$1', [id, row.id]);
    await extend(c, row);
  }

  // ── changes ───────────────────────────────────────────────────────────────
  /** one row. set: only the fields that change; due_at null = no date. Returns true when anything but the status is different now */
  async function changeOne(c, req, old, set, { co, role, uid }) {
    const has = k => Object.hasOwn(set, k) && set[k] !== undefined, id = old.id;
    const allDay = has('all_day') ? Boolean(set.all_day) : Boolean(old.all_day);
    let due = has('due_at') ? (set.due_at ? new Date(set.due_at).toISOString() : null) : old.due_at;
    if (due && allDay) due = endOfDay(due);
    if (due && !allDay && old.all_day && !(has('due_at') && set.due_at)) throw fail(400, 'Saat seçin');
    const val = { title: set.title || old.title, description: has('description') ? set.description || null : old.description, status: set.status || old.status, priority: set.priority || old.priority,
      duration_min: cleanDuration(set.duration_min) || old.duration_min, icon: has('icon') ? cleanIcon(set.icon) : old.icon, color: has('color') ? cleanColor(set.color) : old.color, energy: has('energy') ? cleanEnergy(set.energy) : old.energy };
    const later = old.due_at && due && +new Date(due) > +new Date(old.due_at) && set.postpone;
    await c.query(`update tasks set title=$2, description=$3, status=$4, priority=$5, duration_min=$6, icon=$7, color=$8, energy=$9, due_at=$10, all_day=$11, completed_at=$12, updated_at=$13, postponed=postponed+$14 where id=$1`,
      [id, val.title, val.description, val.status, val.priority, val.duration_min, val.icon, val.color, val.energy, due, allDay && due ? 1 : 0, val.status === old.status ? old.completed_at : val.status === 'done' ? nowIso() : null, nowIso(), later ? 1 : 0]);
    const fields = ['title', 'description', 'priority', 'duration_min', 'icon', 'color', 'energy'].some(k => val[k] !== old[k]);
    if (fields) await event(c, id, uid, 'updated', { title: val.title, priority: val.priority });
    if (val.status !== old.status) {
      await event(c, id, uid, 'status_changed', { from: old.status, to: val.status });
      if (val.status === 'done' && !old.parent_task_id) noteDone(req, id, uid);
      if (['done', 'cancelled'].includes(val.status)) await c.query('delete from reminders where task_id=$1 and sent_at is null', [id]);
    }
    if (due !== old.due_at) {
      await event(c, id, uid, 'due_changed', { from: old.due_at, to: due });
      if (due) await moveReminders(c, id, old.due_at, due); else await c.query('delete from reminders where task_id=$1 and sent_at is null', [id]);
    }
    if (set.assignee_ids) {
      const now = await active(c, id), out = now.filter(u => !set.assignee_ids.includes(u)), add = set.assignee_ids.filter(u => !now.includes(u));
      if (out.some(u => u !== uid) && role === 'employee') throw fail(403, 'Bu tapşırıqdan adam çıxarmağa icazəniz yoxdur');
      for (const u of add) {
        await assertUserInCompany(c, co, u);
        await c.query('insert into task_assignees(id,task_id,user_id,assigned_by) values ($1,$2,$3,$4) on conflict do nothing', [uuid(), id, u, uid]);
        await joinTask(c, req, id, u);
      }
      for (const u of out) {
        await c.query("update task_assignees set state='removed', ended_at=$3 where task_id=$1 and user_id=$2 and state='active'", [id, u, nowIso()]);
        await event(c, id, uid, 'unassigned', { user_id: u });
        await leaveTask(c, id, u);
      }
    }
    if (set.subtasks?.length) {
      const there = new Set((await c.query("select title from tasks where parent_task_id=$1 and status<>'cancelled'", [id])).rows.map(r => r.title.toLowerCase()));
      await addSteps(c, { ...old, due_at: due }, set.subtasks.filter(s => !there.has(s.toLowerCase())), uid, await active(c, id));
    }
    if (set.reminders) {
      await c.query('delete from reminders where task_id=$1 and sent_at is null', [id]);
      const saved = await saveReminders(c, { list: cleanReminders(set.reminders), users: [uid, ...await active(c, id)], co, taskId: id, note: val.title, uid });
      if (set.reminders.length && !saved.length) throw fail(400, 'Xatırlatma vaxtı artıq keçib. Yeni vaxt seçin.');
    }
    return fields || due !== old.due_at || Boolean(set.assignee_ids || set.reminders || set.subtasks?.length);
  }

  /** scope 'future': this occurrence and the later ones; 'all': every open one. Returns how many rows changed. */
  async function changeTask(c, req, id, set, ctx, scope = 'one') {
    const t = (await c.query('select * from tasks where id=$1', [id])).rows[0], s = await seriesOf(c, t);
    const noDate = Object.hasOwn(set, 'due_at') && set.due_at === null;
    if (!s || !['future', 'all'].includes(scope) || noDate) {
      if (await changeOne(c, req, t, set, ctx) && s) await c.query('update tasks set detached=1 where id=$1', [id]);
      return 1;
    }
    if (set.status && set.status !== 'cancelled') {   // "done" is always about one day; the other fields go on
      const { status, ...others } = set, n = Object.keys(others).length ? await changeTask(c, req, id, others, ctx, scope) : 1;
      if (status !== t.status) await changeOne(c, req, (await c.query('select * from tasks where id=$1', [id])).rows[0], { status }, ctx);
      return n;
    }
    if (set.status === 'cancelled') {
      const rows = await scopeRows(c, t, scope, true);
      for (const r of rows) await changeOne(c, req, r, { status: 'cancelled' }, ctx);
      await saveSeries(c, { ...s, ended: true });
      return rows.length;
    }
    const { due_at, reminders, assignee_ids, subtasks, postpone, ...rest } = set;
    const goal = due_at ? new Date(due_at).toISOString() : t.due_at, shift = t.due_at ? dayDelta(t.due_at, goal) : 0;
    const template = { ...s.template, ...rest };
    if (assignee_ids) template.assignees = assignee_ids;
    if (subtasks) template.subtasks = cleanSubtasks([...(s.template.subtasks || []), ...subtasks]);
    if (reminders) { template.alarms = alarmsFrom(cleanReminders(reminders), template.all_day ? endOfDay(goal) : goal); template.remind_creator = true; }
    if (shift) {   // moved to another day: the rule moves along and the later ones are made again
      await changeOne(c, req, t, set, ctx);
      const rule = { ...s.rule }, now = new Date(+new Date(goal) + 4 * 3600e3), was = new Date(+new Date(t.due_at) + 4 * 3600e3);
      if (rule.weekdays?.length) rule.weekdays = [...new Set(rule.weekdays.map(w => (w === was.getUTCDay() ? now.getUTCDay() : w)))].sort();
      if (rule.month_day) rule.month_day = now.getUTCDate();
      await dropLater(c, t);
      const row = (await c.query('update tasks set occurrence_at=due_at, detached=0 where id=$1 returning due_at', [id])).rows[0];
      const next = { ...s, rule, template, first_at: row.due_at, made_until: endOfDay(row.due_at), ended: false };
      await saveSeries(c, next);
      return 1 + (await extend(c, next)).length;
    }
    const rows = await scopeRows(c, t, scope);
    for (const r of rows) {
      const to = due_at || rest.all_day !== undefined ? sameTimeOn(r.due_at, goal) : undefined;
      await changeOne(c, req, r, { ...rest, ...(assignee_ids && { assignee_ids }), ...(subtasks && { subtasks }), ...(to && { due_at: to }),
        ...(reminders && { reminders: cleanReminders(reminders).map(x => ({ ...x, remind_at: new Date(+new Date(x.remind_at) + dayDelta(t.due_at, r.due_at) * 864e5).toISOString() })).filter(x => +new Date(x.remind_at) > Date.now()) }) }, ctx);
      if (to) await c.query('update tasks set occurrence_at=due_at where id=$1', [r.id]);
    }
    await saveSeries(c, { ...s, template, first_at: due_at || rest.all_day !== undefined ? sameTimeOn(s.first_at, template.all_day ? endOfDay(goal) : goal) : s.first_at });
    return rows.length;
  }

  /** people of a series change with a scope too; returns the rows it means */
  async function scoped(c, id, scope, edit) {
    const t = (await c.query('select * from tasks where id=$1', [id])).rows[0], s = await seriesOf(c, t);
    if (!s || !['future', 'all'].includes(scope)) return [t];
    if (edit) await saveSeries(c, { ...s, template: edit({ ...s.template }) });
    return scopeRows(c, t, scope);
  }

  /** copies of tasks: on the given days at the same hour, or once without days. Steps start unticked, people and reminders come along */
  async function copyTasks(c, ids, days, uid, canSee) {
    const made = [];
    if (ids.length * Math.max(days.length, 1) > 200) throw fail(400, 'Bir dəfəyə ən çox 200 surət yaradıla bilər');
    for (const id of ids) {
      await canSee(id);
      const t = (await c.query('select * from tasks where id=$1', [id])).rows[0], tpl = await templateOf(c, t);
      if (t.parent_task_id) throw fail(400, 'Alt addımın surəti olmur');
      for (const day of days.length ? days : [null]) {
        if (day && !isDay(day)) throw fail(400, 'Gün düzgün deyil');
        const due_at = !day ? t.due_at : t.due_at ? sameTimeOn(day, t.due_at) : endOfDay(day);
        made.push(await insertTask(c, { ...tpl, all_day: t.all_day || Boolean(day && !t.due_at), uid, company_id: t.company_id, project_id: t.project_id, due_at }));
      }
    }
    return made;
  }

  return { insertTask, createSeries, extend, extendAll, setRule, changeTask, scoped, copyTasks };
}
