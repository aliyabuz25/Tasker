// what the exam with a real model taught: how it rings, how often, and questions that only hold things up
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanRepeat, cleanEdits, reviewAnswer, ringAsAsked } from '../../src/parse.js';
const now = new Date('2026-12-22T12:00:00+04:00'), members = [{ id: 'me', full_name: 'Ali' }];
const tasks = [{ id: 't1', title: 'Hesabat', due_at: '2026-12-23T07:00:00.000Z', assignee_ids: ['me'] }, { id: 't2', title: 'Vitrin', due_at: '2026-12-24T07:00:00.000Z', assignee_ids: ['me'] }];
const check = (out, text) => reviewAnswer({ reply: '', tasks: [], edits: [], ...out }, { members, senderId: 'me', now, tasks, reminders: [{ id: 'r1', note: 'Dərman', remind_at: '2026-12-23T17:00:00.000Z' }], text }).join('\n');
const ping = (remind_at, more = {}) => ({ kind: 'reminder', title: 'X', assignee_ids: ['me'], due_at: null, reminders: [{ remind_at, ...more }] });

test('insistence and loudness come from the words, not only from the model', () => {
  for (const [text, nag, sound] of [['susana kadar çalsın', true], ['cavab verənə qədər xatırlat', true], ['keep ringing until I answer', true], ['sessiz hatırlat', undefined, 'silent'], ['yarın 9da hatırlat', undefined]]) {
    const out = { tasks: [ping('2026-12-23T09:00:00+04:00')] };
    ringAsAsked(out, text);
    assert.equal(out.tasks[0].reminders[0].nag, nag, text); assert.equal(out.tasks[0].reminders[0].sound, sound, text);
  }
  const two = { tasks: [ping('2026-12-23T09:00:00+04:00'), ping('2026-12-23T10:00:00+04:00')] };
  ringAsAsked(two, 'biri ısrarla');
  assert.equal(two.tasks[1].reminders[0].nag, undefined);
});
test('a rule without a number goes on; one that says 1 is a single ping', () => {
  assert.equal(cleanRepeat({ every: 'week', weekdays: [1, 2, 3, 4, 5] }).count, 20);
  assert.equal(cleanRepeat({ every: 'day' }).count, 7);
  assert.equal(cleanRepeat({ every: 'day', count: 1 }), null);
});
test('needless questions, lost repeats and lost reminders are found', () => {
  assert.match(check({ reply: 'Saat neçədə?' }, '1 saat 20 dk sonraya alarm kur, çamaşır'), /that is enough/);
  assert.equal(check({ reply: 'Nə vaxt?' }, 'bana ilaç hatırlat'), '');
  assert.match(check({ tasks: [ping('2026-12-22T18:00:00+04:00')] }, 'every weekday at 6pm remind me to log hours'), /no repeat/);
  assert.match(check({ tasks: [{ title: 'Filtr', assignee_ids: ['me'], due_at: '2026-12-31T18:00:00+04:00', reminders: [] }] }, 'ayda bir filtre değişimi hatırlat, her ayın 31i'), /no draft holds a reminder/);
});
test('hours: 10 to 13 is 12:50, and no hour is 10:00', () => {
  assert.match(check({ tasks: [ping('2026-12-23T13:00:00+04:00')] }, 'yarın saat 13e 10 kala ilaç hatırlat'), /12:50|0:50/);
  assert.equal(check({ tasks: [ping('2026-12-23T12:50:00+04:00')] }, 'yarın saat 13e 10 kala ilaç hatırlat'), '');
  assert.match(check({ tasks: [ping('2026-12-22T21:00:00+04:00', { repeat: { every: 'day', count: 7 } })] }, 'her gün hatırlat su iç'), /comes at 10:00/);
});
test('all of tomorrow leaves the day after alone', () => {
  const edit = ids => ({ edits: [{ action: 'shift', task_ids: ids, shift_minutes: 60 }] });
  assert.match(check(edit(['t1', 't2']), 'yarınki bütün işleri 1 saat ileri al'), /leave these out: "Vitrin"/);
  assert.equal(check(edit(['t1']), 'yarınki bütün işleri 1 saat ileri al'), '');
});
test('a reminder on its own is moved, also when the model calls it an update', () => {
  const [e] = cleanEdits({ edits: [{ action: 'update', task_ids: ['r1'], due_at: '2026-12-23T22:00:00+04:00' }] }, { members, tasks, reminders: [{ id: 'r1' }], now });
  assert.equal(e.action, 'shift'); assert.equal(e.due_at, '2026-12-23T18:00:00.000Z');
});

test('a change to a saved reminder that stands on its own becomes a new reminder', async () => {
  const { renewed } = await import('../../src/parse.js');
  const reminders = [{ id: 'r', note: 'Oyan\nsu iç', remind_at: '2027-01-01T03:30:00.000Z', n: 1, nag: 1 }], ctx = { reminders, senderId: 'me' };
  const one = set => renewed({ reply: '', edits: [{ action: 'update', task_ids: ['r'], set }] }, ctx);
  const daily = one({ repeat: { every: 'day', count: 7 } });
  assert.equal(daily.edits.length, 0);
  assert.equal(daily.tasks[0].instead, 'r');
  assert.equal(daily.tasks[0].title, 'Oyan');
  assert.deepEqual(daily.tasks[0].reminders[0].repeat, { every: 'day', count: 7 });
  assert.equal(daily.tasks[0].reminders[0].nag, true);
  assert.equal(one({ assignee_ids: ['me', 'you'] }).tasks[0].instead, 'r');
  assert.equal(one({ assignee_ids: ['you'] }).tasks[0].instead, undefined);   // only for somebody else: mine stays
  const move = { edits: [{ action: 'move', task_ids: ['r'], due_at: '2027-01-01T04:00:00.000Z', set: null }] };
  assert.equal(renewed(move, ctx), move);
});
test('the hour that was named is the hour of the reminder', () => {
  assert.match(check({ tasks: [ping('2026-12-28T10:00:00+04:00')] }, 'pazartesi sabah 8’de çöp hatırlat'), /named the hour 8/);
  assert.doesNotMatch(check({ tasks: [ping('2026-12-28T08:00:00+04:00')] }, 'pazartesi sabah 8’de çöp hatırlat'), /named the hour/);
  assert.doesNotMatch(check({ tasks: [ping('2026-12-28T20:00:00+04:00')] }, "akşam 8'de hatırlat"), /named the hour/);
});
test('later from now, days in all, and an hour the reply denies', async () => {
  const { countAsAsked } = await import('../../src/parse.js');
  assert.match(check({ tasks: [ping('2026-12-23T14:30:00+04:00')] }, '2,5 saat sonra kurutucuyu boşalt hatırlat'), /2026-12-22T14:30/);
  assert.match(check({ tasks: [ping('2026-12-23T10:00:00+04:00')] }, 'ping me in 90 minutes about the oven'), /2026-12-22T13:30/);
  assert.match(check({ tasks: [ping('2026-12-28T10:00:00+04:00')] }, 'haftaya bugün 10:00 doktor için hatırlat'), /a week from today is 2026-12-29/);
  assert.doesNotMatch(check({ tasks: [ping('2026-12-22T14:30:00+04:00')] }, '2,5 saat sonra kurutucuyu boşalt hatırlat'), /from now/);
  assert.match(check({ reply: 'Saat belirtilmediği için 10:00 varsaydım.', tasks: [ping('2026-12-23T10:00:00+04:00')] }, '3e çeyrek kala hatırlat yarın toplantı linki at'), /names one/);
  const week = { tasks: [ping('2026-12-23T18:00:00+04:00', { repeat: { every: 'day', count: 8 } })] };
  countAsAsked(week, 'her gün 18:00de depoyu kilitlemesini hatırlat 1 hafta');
  assert.equal(week.tasks[0].reminders[0].repeat.count, 7);
});
test('a new hour that the model put into set is found', () => {
  const [e] = cleanEdits({ edits: [{ action: 'update', task_ids: ['t1'], set: { due_at: '2026-12-28T11:00+04:00' } }] }, { members, tasks, now });
  assert.equal(e.due_at || e.set?.due_at, '2026-12-28T07:00:00.000Z');
});
