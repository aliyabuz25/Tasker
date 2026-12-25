import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanRepeat, countUntil, repeatTimes, reviewAnswer, ruleParse, runAsAsked, toCard } from '../../src/parse.js';
import { reminderTimes } from '../../../web/lib/reminders.ts';

const now = new Date('2026-12-25T11:00:00Z');   // Friday, 15:00 in Baku
const local = d => new Date(+d + 4 * 3600e3).toISOString().slice(5, 16);
const run = r => repeatTimes(r.remind_at, cleanRepeat(r.repeat)).map(local);
const fix = r => { const out = { tasks: [{ kind: 'reminder', title: 'Çalış', reminders: [r] }] }; countUntil(out, now); return out.tasks[0].reminders[0]; };

test('a run of pings comes back on every day, the same in the app and on the server', () => {
  const r = { every: 'minute', step: 10, count: 7, days: 8 }, first = '2026-12-25T14:00:00.000Z';
  const all = repeatTimes(first, r).map(local);
  assert.equal(all.length, 56);
  assert.deepEqual([all[0], all[6], all[7], all.at(-1)], ['12-25T18:00', '12-25T19:00', '12-26T18:00', '01-01T19:00']);
  for (const x of [r, { ...r, weekdays: [1, 3, 5], days: 5 }, { every: 'hour', step: 2, count: 4, days: 3 }]) assert.deepEqual(reminderTimes(first, x).map(String), repeatTimes(first, x).map(String));
  assert.deepEqual([...new Set(repeatTimes(first, { ...r, weekdays: [1, 3, 5], days: 4 }).map(d => local(d).slice(0, 5)))], ['12-25', '12-28', '12-30', '01-01']);
});
test('a run is kept inside its day and within reason', () => {
  assert.deepEqual(cleanRepeat({ every: 'minute', step: 10, days: 8 }), { every: 'minute', count: 7, step: 10, days: 8 });   // no end: one hour
  assert.equal(cleanRepeat({ every: 'hour', step: 6, count: 20, days: 3 }).count, 4);
  assert.deepEqual(cleanRepeat({ every: 'hour', step: 13, count: 5, days: 3 }), { every: 'day', count: 3 });
  const big = cleanRepeat({ every: 'minute', step: 5, count: 60, days: 60 });
  assert.ok(big.count * big.days <= 600);
  assert.deepEqual(cleanRepeat({ every: 'minute', step: 30, count: 4 }), { every: 'minute', count: 4, step: 30 });
});
test('the model names the last day, code counts', () => {
  const r = fix({ remind_at: '2026-12-25T18:00:00+04:00', repeat: { every: 'minute', step: 10, until: '2026-12-25T19:00:00+04:00', last_day: '2027-01-01' } });
  assert.equal(run(r).length, 56); assert.equal(run(r).at(-1), '01-01T19:00');
  // the hour has passed today: from tomorrow on, the last day stays
  const late = run(fix({ remind_at: '2026-12-25T10:00:00+04:00', repeat: { every: 'minute', step: 10, last_day: '2027-01-01' } }));
  assert.deepEqual([late[0], late.at(-1), late.length], ['12-26T10:00', '01-01T11:00', 49]);
  // an end a week ahead without last_day is no week of pings day and night
  const wild = run(fix({ remind_at: '2026-12-25T18:00:00+04:00', repeat: { every: 'minute', step: 10, until: '2027-01-01T19:00:00+04:00' } }));
  assert.deepEqual([wild.length, wild.at(-1)], [56, '01-01T19:00']);
  // two days around the clock stay as they are
  assert.equal(run(fix({ remind_at: '2026-12-25T18:00:00+04:00', repeat: { every: 'hour', step: 6, until: '2026-12-27T18:00:00+04:00' } })).length, 9);
  // working days
  const wd = run(fix({ remind_at: '2026-12-26T09:00:00+04:00', repeat: { every: 'hour', step: 1, until: '2026-12-26T11:00:00+04:00', last_day: '2026-12-31', weekdays: [1, 2, 3, 4, 5] } }));
  assert.deepEqual([wd[0], wd.at(-1), wd.length], ['12-28T09:00', '12-31T11:00', 12]);
});
test('without an AI: "every day, 10 minutes apart, until next Friday"', () => {
  for (const [t, days, step, count] of [
    ["her gün 10'ar dakika aralarla SSP çalışmam için alarmlar tekrarlar kur haftaya cumaya kadar", 7, 10, 7],   // 10:00 has passed today: tomorrow to 1 January
    ['Her gün 18:00-19:00 arası 10 dakikada bir İngilizce çalışmayı hatırlat', 7, 10, 7],
    ['hər gün 15 dəqiqədən bir su içməyi xatırlat, 3 gün ərzində', 3, 15, 5],
  ]) {
    const c = toCard(ruleParse(t, [], 'me', now), now), r = c.reminders[0];
    assert.equal(c.kind, 'reminder', t);
    assert.deepEqual([r.repeat.every, r.repeat.step, r.repeat.count, r.repeat.days], ['minute', step, count, days], t + JSON.stringify(c));
  }
  const c = toCard(ruleParse("her gün 10'ar dakika aralarla SSP çalışmam için alarmlar tekrarlar kur haftaya cumaya kadar", [], 'me', now), now);
  assert.deepEqual([run(c.reminders[0])[0], run(c.reminders[0]).at(-1)], ['12-26T10:00', '01-01T11:00']);
});
test('an answer that only talks about the repetition is sent back', () => {
  const text = "ssp sertifika programına her gün 10'ar dakika aralarla çalışmam için alarmlar tekrarlar kur, haftaya cumaya kadar";
  const ctx = { members: [{ id: 'me', full_name: 'Ali' }], senderId: 'me', now, text };
  const task = { kind: 'task', title: 'SSP çalış', assignee_ids: ['me'], due_at: '2027-01-01T18:00:00+04:00', priority: 'normal', reminders: [], description: 'her gün 10 dakika tekrar' };
  assert.ok(reviewAnswer({ reply: 'Hazırladım', tasks: [task] }, ctx).some(w => /every 10 minutes/.test(w)));
  const one = r => ({ reply: 'Hazırladım', tasks: [{ kind: 'reminder', title: 'SSP çalış', assignee_ids: ['me'], due_at: null, priority: 'normal', reminders: [r] }] });
  assert.ok(reviewAnswer(one({ remind_at: '2026-12-25T18:00:00+04:00', repeat: { every: 'minute', step: 10, count: 7 } }), ctx).some(w => /last_day/.test(w)));
  assert.deepEqual(reviewAnswer(one({ remind_at: '2026-12-25T18:00:00+04:00', repeat: { every: 'minute', step: 10, count: 7, days: 8 } }), ctx), []);
});
test('every occurrence of a repeating task has its own run', () => {
  const c = toCard({ kind: 'task', title: 'Çalış', due_at: '2026-12-25T14:00:00.000Z', repeat: { every: 'day', interval: 1 }, assignee_ids: ['me'], reminders: [{ remind_at: '2026-12-25T14:00:00.000Z', repeat: { every: 'minute', step: 10, count: 7, days: 8 } }] }, now);
  assert.equal(c.reminders[0].repeat.days, undefined); assert.equal(c.reminders[0].repeat.count, 7);
});
test('what the model leaves out twice is set from the words', () => {
  const text = "Her gün 10'ar dakika aralarla SSP çalışmam için alarmlar kur, haftaya cumaya kadar", out = { reply: 'x', tasks: [{ kind: 'task', title: 'SSP çalış', due_at: '2027-01-01T18:00:00+04:00', assignee_ids: ['me'], reminders: [] }] };
  runAsAsked(out, { text, senderId: 'me' }, now);
  const c = toCard(out.tasks[0], now);
  assert.deepEqual([c.kind, c.title, run(c.reminders[0]).length, run(c.reminders[0]).at(-1)], ['reminder', 'SSP çalış', 49, '01-01T11:00']);
  // a job that is right, or no such wish, stays as it is
  for (const [t, task] of [['her gün kelimeleri 10 dakika tekrar etmemi hatırlat', { kind: 'reminder', title: 'Kelime tekrarı', reminders: [{ remind_at: '2026-12-26T10:00:00+04:00', repeat: { every: 'day', count: 7 } }] }],
    [text, { kind: 'reminder', title: 'SSP', reminders: [{ remind_at: '2026-12-25T18:00:00+04:00', repeat: { every: 'minute', step: 10, count: 4, days: 8 } }] }]]) {
    const o = { tasks: [structuredClone(task)] }; runAsAsked(o, { text: t, senderId: 'me' }, now); assert.deepEqual(o.tasks[0], task, t);
  }
});
