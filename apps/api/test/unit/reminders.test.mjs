import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanRepeat, finishDraft, repeatTimes, ruleParse, toCard } from '../../src/parse.js';
import { reminderTimes } from '../../../web/lib/reminders.ts';

test('the chat card shows the same reminder times the server saves', () => {
  const repeats = [null, { every: 'day', count: 7 }, { every: 'day', count: 60 }, { every: 'week', count: 4 }, { every: 'week', count: 5, weekdays: [1, 3] },
    { every: 'month', count: 3 }, { every: 'month', count: 14, month_day: 31 }, { every: 'day', count: 1 }];
  for (const first of ['2026-12-23T04:45:00.000Z', '2027-01-31T20:30:00.000Z', '2028-02-29T06:00:00.000Z'])
    for (const r of repeats) assert.deepEqual(reminderTimes(first, r).map(d => d.toISOString()), repeatTimes(first, r).map(d => d.toISOString()), JSON.stringify([first, r]));
});

test('a repeated job is due with its last reminder', () => {
  const now = new Date('2026-12-22T08:00:00Z'), d = (due, remind, repeat) => { const x = { due_at: due, remind_at: remind, repeat }; finishDraft(x, now); return x.due_at; };
  const five = { every: 'day', count: 5 };
  assert.equal(d('2026-12-23T05:00:00.000Z', '2026-12-23T05:00:00.000Z', five), '2026-12-27T05:00:00.000Z');
  assert.equal(d('2026-12-23T05:00:00.000Z', '2026-12-23T04:45:00.000Z', five), '2026-12-27T05:00:00.000Z');
  assert.equal(d(null, '2026-12-23T05:00:00.000Z', five), '2026-12-27T05:00:00.000Z');
  assert.equal(d('2026-12-31T05:00:00.000Z', '2026-12-23T05:00:00.000Z', five), '2026-12-31T05:00:00.000Z');
  assert.equal(d('2026-12-23T05:00:00.000Z', '2026-12-23T04:45:00.000Z', null), '2026-12-23T05:00:00.000Z');
});

test('reminders inside a day: every N hours or minutes, a window, a safe gap', () => {
  const at = new Date('2026-12-22T06:00:00Z'), times = r => repeatTimes(r.remind_at, r.repeat).map(d => new Date(+d + 4 * 3600e3).toISOString().slice(5, 16).replace('T', ' '));
  const say = t => toCard(ruleParse(t, [{ id: 'me', full_name: 'Me' }], 'me', at), at);
  assert.deepEqual(times(say('Bugün 14:00-18:00 her 2 saatte bir kasayı hatırlat').reminders[0]), ['12-22 14:00', '12-22 16:00', '12-22 18:00']);
  assert.deepEqual(times(say('hər 30 dəqiqədən bir 3 dəfə xatırlat ki su iç').reminders[0]), ['12-22 10:30', '12-22 11:00', '12-22 11:30']);
  assert.deepEqual(say('remind me every 3 hours to stretch').reminders[0].repeat, { every: 'hour', count: 5, step: 3 });
  assert.deepEqual(cleanRepeat({ every: 'minute', count: 99, step: 1 }), { every: 'minute', count: 60, step: 5 });
  assert.deepEqual(cleanRepeat({ every: 'hour', count: 3, step: 'x' }), { every: 'hour', count: 3, step: 1 });
  for (const r of [{ every: 'hour', count: 5, step: 2 }, { every: 'hour', count: 3 }, { every: 'minute', count: 4, step: 45 }])
    assert.deepEqual(reminderTimes('2026-12-31T19:00:00.000Z', r).map(String), repeatTimes('2026-12-31T19:00:00.000Z', r).map(String));
});

test('an exam: once a day before it, every hour on the day, none after it starts', () => {
  const at = new Date('2026-12-22T06:00:00Z');
  const c = toCard(ruleParse('31 Aralık-ta 14:00-da Sertifika sınavım var. Her gün bir kez, sınav günü saat başı hatırlatma ayarla', [], 'me', at), at);
  assert.equal(c.due_at, '2026-12-31T10:00:00.000Z');
  assert.ok(c.kind !== 'reminder' && /^Sertifika sınavım/.test(c.title));
  const all = c.reminders.flatMap(r => repeatTimes(r.remind_at, r.repeat).map(d => d.toISOString()));
  assert.equal(all.length, 13);
  assert.equal(all.at(-1), '2026-12-31T09:00:00.000Z');
});

test('dates with a month name', () => {
  const at = new Date('2026-12-22T06:00:00Z'), due = t => ruleParse(t, [], 'me', at).due_at;
  assert.equal(due('5 yanvar 11:00 iclas'), '2027-01-05T07:00:00.000Z');
  assert.equal(due('31 Aralık 14:00 sınav'), '2026-12-31T10:00:00.000Z');
  assert.equal(due('December 31 call the bank'), '2026-12-31T14:00:00.000Z');
  assert.equal(due('31 декабря в 14:00 позвонить'), '2026-12-31T10:00:00.000Z');
  assert.equal(due('Yarın 15:00 Mart raporunu hazırla'), '2026-12-23T11:00:00.000Z');
});
