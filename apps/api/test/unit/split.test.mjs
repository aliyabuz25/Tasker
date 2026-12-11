import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitTasks, ruleParseMany, ruleParse } from '../../src/parse.js';

const M = [{ id: 'o', full_name: 'Ali Owner' }, { id: 'r', full_name: 'Rəşad Məmmədov' }, { id: 'l', full_name: 'Leyla Əliyeva' }, { id: 'n', full_name: 'Nurlan Həsənov' }];
const NOW = new Date('2026-12-07T08:00:00Z');   // 12:00 Baku
const many = t => ruleParseMany(t, M, 'o', NOW);

test('L-020: three people, three jobs, one shared deadline', () => {
  const d = many('Rəşad depo sayımı, Leyla vitrin düzəltsin, Nurlan hesabatı hazırlasın sabah 18:00-a qədər');
  assert.equal(d.length, 3);
  assert.deepEqual(d.map(x => x.assignee_ids), [['r'], ['l'], ['n']]);
  assert.ok(d.every(x => x.due_at === '2026-12-08T14:00:00.000Z'));
});
test('L-020: new lines and "və" split, own times kept', () => {
  assert.deepEqual(splitTasks('Rəşad depo\nLeyla vitrin', M, 'o'), ['Rəşad depo', 'Leyla vitrin']);
  const d = many('Rəşad sabah depoya baxsın və Leyla bu gün vitrini yeniləsin');
  assert.equal(d.length, 2);
  assert.equal(d[0].due_at, '2026-12-08T14:00:00.000Z');
  assert.equal(d[1].due_at, '2026-12-07T14:00:00.000Z');
});
test('L-020: one job for several people stays one task', () => {
  assert.equal(many('Nurlan, Rəşad və Leyla toplantıya gəlsin').length, 1);
  assert.deepEqual(many('Rəşad və Leyla sabah anbarı yığışdırsın')[0].assignee_ids.sort(), ['l', 'r']);
  assert.equal(many('Rəşada de ki, sabah 10-da gəlsin').length, 1);
});
test('L-023: bare hour with suffix', () => {
  assert.equal(ruleParse('Rəşad sabah 10-da gəlsin', M, 'o', NOW).due_at, '2026-12-08T06:00:00.000Z');
  assert.equal(ruleParse('Rəşad 15-ə qədər hesabatı versin', M, 'o', NOW).due_at, '2026-12-07T11:00:00.000Z');
  assert.equal(ruleParse('Rəşad 2-ci mərtəbəni təmizləsin', M, 'o', NOW).due_at, null);
});
test('L-040 slice: daily repeat for reminders', () => {
  const d = ruleParse('Nurlana 3 gün xatırlatma yarat', M, 'o', NOW);
  assert.deepEqual(d.repeat, { every: 'day', count: 3 });
  assert.equal(d.remind_at, '2026-12-08T06:00:00.000Z');          // 10:00 Baku tomorrow (it is 12:00 now)
  assert.equal(d.due_at, '2026-12-10T06:00:00.000Z');             // last day
  assert.equal(ruleParse('Nurlana hər gün saat 9-da xatırlat ki hesabatı göndərsin', M, 'o', NOW).repeat.count, 7);
  assert.equal(ruleParse('Nurlan 3 gün sonra xatırlat', M, 'o', NOW).repeat, null);
  assert.equal(ruleParse('Nurlan 3 gün ərzində bitirsin, xatırlat', M, 'o', NOW).repeat, null);
  assert.equal(ruleParse('remind Nurlan every day for 5 days', M, 'o', NOW).repeat.count, 5);
});
import { ruleEdit } from '../../src/parse.js';
test('L-022: change commands for existing tasks', () => {
  const T = [{ id: 't1', title: 'Depo sayımı', due_at: '2026-12-07T14:00:00Z', assignee_ids: ['r'] },
    { id: 't2', title: 'Vitrin düzəltsin', due_at: '2026-12-08T10:00:00Z', assignee_ids: ['l'] }, { id: 't3', title: 'Hesabat', due_at: '2026-12-07T11:00:00Z', assignee_ids: ['r'] }];
  const E = t => ruleEdit(t, T, M, 'o', NOW);
  assert.deepEqual(E('hamısını 1 saat sürüşdür'), { kind: 'edit', action: 'shift', task_ids: ['t1', 't2', 't3'], source: 'rules', shift_minutes: 60 });
  const mv = E('Rəşadın bugünkü tapşırıqlarını sabaha keçir');
  assert.deepEqual(mv.task_ids, ['t1', 't3']); assert.equal(mv.keep_time, true);
  assert.deepEqual(E('depo tapşırığını sil').task_ids, ['t1']);
  assert.equal(E('vitrin tapşırığı tamamlandı').action, 'complete');
  assert.equal(E('Rəşad vitrini silsin'), null);
  assert.equal(E('Leyla sabah depoya baxsın'), null);
});
import { repeatTimes, cleanRepeat } from '../../src/parse.js';
test('L-040: weekly and monthly repeats', () => {
  const w = ruleParse('Nurlana hər bazar ertəsi və cümə xatırlat ki kassanı yoxlasın', [...M, { id: 'nu', full_name: 'Nurlan X' }], 'o', NOW);
  assert.deepEqual(w.repeat, { every: 'week', count: 8, weekdays: [1, 5] });
  assert.equal(w.remind_at, '2026-12-11T06:00:00.000Z');          // Friday 10:00 Baku comes first
  assert.equal(w.title, 'Kassanı yoxlasın');
  const m = ruleParse('hər ayın 1-i kirayəni xatırlat', M, 'o', NOW);
  assert.deepEqual(repeatTimes(m.remind_at, m.repeat).map(d => d.toISOString().slice(0, 10)), ['2027-01-01', '2027-02-01', '2027-03-01']);
  assert.equal(ruleParse('Rəşad hər şeyi yoxlasın', M, 'o', NOW).title, 'Hər şeyi yoxlasın');
  assert.equal(cleanRepeat({ every: 'year', count: 3 }), null);
  assert.deepEqual(cleanRepeat({ every: 'week', count: 999, weekdays: [9, 2, 2] }), { every: 'week', count: 60, weekdays: [2] });
  // month end: the 31st becomes the last day of shorter months
  assert.deepEqual(repeatTimes('2027-01-31T06:00:00Z', { every: 'month', count: 3, month_day: 31 }).map(d => d.toISOString().slice(0, 10)), ['2027-01-31', '2027-02-28', '2027-03-31']);
});
import { finishDraft } from '../../src/parse.js';
test('AI repeat without a first time gets one (next matching day, 10:00 Baku)', () => {
  const d = finishDraft({ title: 'Kassa', repeat: { every: 'week', count: 4, weekdays: [1, 5] }, remind_at: null, due_at: null }, NOW);
  assert.equal(d.remind_at, '2026-12-11T06:00:00.000Z');
  const h = finishDraft({ title: 'Kassa', repeat: { every: 'week', count: 2, weekdays: [1] }, remind_at: null, due_at: '2026-12-14T05:00:00.000Z' }, NOW);
  assert.equal(h.remind_at, '2026-12-14T05:00:00.000Z');            // hour taken from due_at (09:00)
  assert.equal(h.due_at, '2026-12-21T05:00:00.000Z');
});

import { fixTranscript } from '../../src/parse.js';
test('fixTranscript turns Whisper past tense back into a command (az only)', () => {
  assert.equal(fixTranscript('Aysel saat 3-də xatırladı.', 'az'), 'Aysel saat 3-də xatırlat.');
  assert.equal(fixTranscript('hesabatı tapışır', 'az'), 'hesabatı tapşır');
  assert.equal(fixTranscript('xatırladım', 'az'), 'xatırladım');
  assert.equal(fixTranscript('xatırladı', 'tr'), 'xatırladı');
});
