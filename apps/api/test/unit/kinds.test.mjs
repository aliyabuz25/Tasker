import test from 'node:test';
import assert from 'node:assert/strict';
import { ruleParse, ruleTaskReminder, toCard, remindersOf, cleanReminders } from '../../src/parse.js';

const M = [{ id: 'o', full_name: 'Ali Yabuz' }, { id: 'n', full_name: 'Nurlan Əliyev' }, { id: 'a', full_name: 'Ayşe Kaya' }];
const NOW = new Date('2026-12-22T08:00:00Z');   // 12:00 in Baku
const kind = s => ruleParse(s, M, 'o', NOW).kind || 'task';

test('a message that only asks for a ping is a reminder', () => {
  for (const s of ["bana 17:00'de ilacımı hatırlat", 'mənə xatırlat ki banka zəng edim', 'Nurlana 3 gün xatırlatma yarat', 'yarın saat 9\'da su almamı hatırlat',
    'süt, ekmek almayı hatırlat', 'remind me to call the bank tomorrow at 10:00', 'remind Nurlan every day for 5 days', 'напомни мне позвонить завтра в 10:00', 'Nurlana hər ayın 1-i kirayəni xatırlat'])
    assert.equal(kind(s), 'reminder', s);
});
test('work stays a task, with or without a reminder on it', () => {
  for (const s of ['Nurlan sabah saat 15:00-a qədər depo sayımını bitirsin, 30 dəqiqə əvvəl xatırlat', 'Nurlan anbarı yığışdırsın, xatırlat', 'Ayşe raporu hazırlasın ve sabah hatırlat',
    'Nurlan hesabatı göndərsin', 'yarın 10:00 toplantı görevi oluştur, 1 saat önce hatırlat', 'hər gün kassanı yoxla'])
    assert.equal(kind(s), 'task', s);
});
test('a reminder card has no deadline, length or steps', () => {
  const c = toCard({ ...ruleParse("yarın ilacımı hatırlat", M, 'o', NOW), subtasks: ['su al'] }, NOW);
  assert.deepEqual(Object.keys(c).filter(k => ['due_at', 'duration_min', 'subtasks', 'priority', 'remind_at', 'repeat'].includes(k)), []);
  assert.equal(c.reminders[0].remind_at, '2026-12-23T06:00:00.000Z');   // no hour said: 10:00
  assert.equal(c.description, 'su al');
});
test('a task gets no reminder nobody asked for, and keeps several', () => {
  assert.deepEqual(toCard(ruleParse('Nurlan sabah 15:00-a qədər sayımı bitirsin', M, 'o', NOW), NOW).reminders, []);
  const c = toCard({ title: 'T', due_at: '2026-12-25T10:00:00.000Z', reminders: [{ remind_at: '2026-12-25T09:00:00Z', user_ids: ['o'] }, { remind_at: '2026-12-24T10:00:00Z' }, { remind_at: '2026-12-24T10:00:00Z' }, { remind_at: 'x' }] }, NOW);
  assert.deepEqual(c.reminders, [{ remind_at: '2026-12-24T10:00:00.000Z', repeat: null }, { remind_at: '2026-12-25T09:00:00.000Z', repeat: null, user_ids: ['o'] }]);
  assert.equal(c.due_at, '2026-12-25T10:00:00.000Z');
});
test('cards saved in the old shape still have their reminder', () => {
  assert.deepEqual(remindersOf({ remind_at: '2026-12-24T10:00:00Z', repeat: { every: 'day', count: 3 } }), [{ remind_at: '2026-12-24T10:00:00.000Z', repeat: { every: 'day', count: 3 } }]);
  assert.deepEqual(remindersOf({ due_at: '2026-12-24T10:00:00Z', remind_at: null }), []);
  assert.equal(cleanReminders(Array.from({ length: 30 }, (_, i) => ({ remind_at: new Date(1e12 + i * 1e6) }))).length, 10);
});
test('a reminder for a task that is already open', () => {
  const T = [{ id: 't1', title: 'Depo sayımı', due_at: '2026-12-24T11:00:00.000Z' }, { id: 't2', title: 'Kassa hesabatı', due_at: null }];
  const r = s => ruleTaskReminder(s, T, M, 'o', NOW);
  const c = r('depo sayımı görevine yarın 9:00 için hatırlatma ekle');
  assert.deepEqual([c.kind, c.task_id, c.title, c.reminders[0].remind_at], ['reminder', 't1', 'Depo sayımı', '2026-12-23T05:00:00.000Z']);
  assert.equal(r('depo sayımı tapşırığına 1 saat əvvəl xatırlatma əlavə et').reminders[0].remind_at, '2026-12-24T10:00:00.000Z');
  assert.equal(r('yeni görev oluştur: depo sayımı, yarın hatırlat'), null);
  assert.equal(r('vitrin görevine yarın hatırlatma ekle'), null);
  assert.equal(r('bana depo sayımını hatırlat'), null);
});

import { groupReminders, shiftReminders } from '../../../web/lib/reminders.ts';
test('screens: a moved task takes its reminders along, a daily one keeps its hour', () => {
  const l = shiftReminders([{ remind_at: '2026-12-24T09:00:00.000Z' }, { remind_at: '2026-12-23T05:00:00.000Z', repeat: { every: 'day', count: 3 } }], '2026-12-24T10:00:00Z', '2026-12-25T12:00:00Z');
  assert.deepEqual(l.map(r => r.remind_at), ['2026-12-25T11:00:00.000Z', '2026-12-24T05:00:00.000Z']);
});
test('screens: rows set as one reminder are one line', () => {
  const row = (id, user_name, remind_at, series) => ({ id, user_name, remind_at, series });
  const g = groupReminders([row(1, 'A', '2', 's'), row(2, 'B', '1', 's'), row(3, 'A', '1', 's'), row(4, 'B', '2', 's'), row(5, 'A', '9', null)]);
  assert.deepEqual(g.map(x => [x.count, x.remind_at, x.last, x.people.length]), [[2, '1', '2', 2], [1, '9', '9', 1]]);
});
