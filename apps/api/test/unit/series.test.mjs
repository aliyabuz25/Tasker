import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanRule, ruleTimes, timesBetween, foldSeries, endOfDay, sameTimeOn, cleanColor, cleanEnergy, cleanIcon } from '../../src/series.js';
import { cleanEdits, reviewAnswer } from '../../src/parse.js';
import { ruleText } from '../../src/chat-lang.js';

const B = s => new Date(s + ':00+04:00');
const loc = d => new Date(+d + 4 * 3600e3).toISOString().slice(0, 16);
const take = (rule, first, n) => { const out = []; for (const t of ruleTimes(cleanRule(rule), B(first))) { out.push(loc(t).slice(0, 10)); if (out.length === n) break; } return out; };

test('rules: daily, every second day, weekdays, every second week', () => {
  assert.deepEqual(take({ every: 'day' }, '2026-12-30T09:00', 3), ['2026-12-30', '2026-12-31', '2027-01-01']);
  assert.deepEqual(take({ every: 'day', interval: 2 }, '2026-12-30T09:00', 3), ['2026-12-30', '2027-01-01', '2027-01-03']);
  assert.deepEqual(take({ every: 'day', weekdays: [1, 2, 3, 4, 5] }, '2026-12-24T09:00', 4), ['2026-12-24', '2026-12-25', '2026-12-28', '2026-12-29']);
  assert.deepEqual(take({ every: 'week', interval: 2, weekdays: [1, 5] }, '2026-12-23T09:00', 4), ['2026-12-25', '2027-01-04', '2027-01-08', '2027-01-18']);
});
test('Sunday belongs to the end of its week', () => assert.deepEqual(take({ every: 'week', interval: 2, weekdays: [0, 1] }, '2026-12-21T09:00', 4), ['2026-12-21', '2026-12-27', '2027-01-04', '2027-01-10']));
test('the 31st falls on the last day of shorter months; a leap day in other years on 28 February', () => {
  assert.deepEqual(take({ every: 'month' }, '2027-01-31T10:00', 4), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
  assert.deepEqual(take({ every: 'year' }, '2028-02-29T10:00', 2), ['2028-02-29', '2029-02-28']);
  assert.deepEqual(take({ every: 'month', month_day: 1 }, '2026-12-22T10:00', 2), ['2027-01-01', '2027-02-01']);
});
test('until and count end a rule; the hour is Baku time also after midnight', () => {
  assert.equal([...ruleTimes(cleanRule({ every: 'day', until: '2026-12-25' }), B('2026-12-22T01:30'))].map(loc).join(), '2026-12-22T01:30,2026-12-23T01:30,2026-12-24T01:30,2026-12-25T01:30');
  assert.equal([...ruleTimes(cleanRule({ every: 'week', count: 3 }), B('2026-12-22T23:30'))].length, 3);
  assert.deepEqual(timesBetween({ every: 'day', interval: 1 }, B('2026-12-22T09:00'), B('2026-12-23T23:59'), B('2026-12-25T23:59')).map(loc), ['2026-12-24T09:00', '2026-12-25T09:00']);
});
test('a rule from outside is made safe', () => {
  assert.equal(cleanRule({ every: 'hour' }), null); assert.equal(cleanRule('day'), null); assert.equal(cleanRule(null), null);
  assert.deepEqual(cleanRule({ every: 'week', interval: -3, weekdays: [9, 2, 2, 'x'], until: 'never' }), { every: 'week', interval: 1, weekdays: [2] });
  assert.equal(cleanColor('red'), null); assert.equal(cleanColor('mint'), 'mint');
  assert.deepEqual([-1, 0, 3, 4, null, '', 1.5].map(cleanEnergy), [-1, 0, 3, null, null, null, null]);
  assert.deepEqual(['📊', '👩‍💻', 'abc', '<b>', '7', ''].map(cleanIcon), ['📊', '👩‍💻', null, null, null, null]);
});
test('days and hours', () => {
  assert.equal(loc(new Date(endOfDay(B('2026-12-22T00:10')))), '2026-12-22T23:59');
  assert.equal(loc(new Date(sameTimeOn('2027-01-05', B('2026-12-22T02:15')))), '2027-01-05T02:15');
});
test('a series is one line: today counts, else the last missed one, else the next one', () => {
  const s = (id, d) => ({ id, series_id: 's', due_at: B(d).toISOString() }), other = { id: 'x', due_at: null };
  const all = [s('a', '2026-12-21T09:00'), other, s('b', '2026-12-22T09:00'), s('c', '2026-12-23T09:00')];
  const at = t => foldSeries(all, B(t)).map(x => x.id).join();
  assert.equal(at('2026-12-22T08:00'), 'b,x'); assert.equal(at('2026-12-22T15:00'), 'b,x'); assert.equal(at('2026-12-20T08:00'), 'a,x');
  assert.equal(foldSeries([s('a', '2026-12-21T09:00'), s('c', '2026-12-28T09:00')], B('2026-12-23T08:00'))[0].id, 'a');
  assert.equal(foldSeries(all, B('2026-12-22T08:00'))[0].occ.length, 3);
});
test('the rule in words', () => {
  assert.equal(ruleText({ every: 'week', interval: 1, weekdays: [1, 2, 3, 4, 5] }, 'tr'), 'Hafta içi her gün');
  assert.equal(ruleText({ every: 'day', interval: 3, until: '2027-01-31' }, 'en'), 'Every 3 days, until 31.01.2027');
  assert.equal(ruleText({ every: 'week', interval: 1, weekdays: [1] }, 'az'), 'Hər həftə (B.e.)');
});

const now = B('2026-12-22T10:00'), members = [{ id: 'u1', full_name: 'Ali' }];
const occ = ['22', '23', '24', '25'].map(d => ({ id: 'o' + d, title: 'Kasa', due_at: B(`2026-12-${d}T17:00`).toISOString(), duration_min: 30 }));
const tasks = [{ id: 'o22', title: 'Kasa', due_at: occ[0].due_at, duration_min: 30, assignee_ids: ['u1'], series_id: 's', rule: { every: 'day', interval: 1 }, occ }, { id: 't1', title: 'Rapor', due_at: B('2026-12-23T12:00').toISOString(), assignee_ids: ['u1'], color: 'mint' }];
const edits = e => cleanEdits({ edits: [e] }, { members, tasks, now });
test('AI: days of a repeating task become the ids of those days', () => {
  assert.deepEqual(edits({ action: 'cancel', task_ids: ['o22'], days: { from: '2026-12-23', to: '2026-12-24' }, scope: 'all' }), [{ kind: 'edit', action: 'cancel', task_ids: ['o23', 'o24'] }]);
  assert.deepEqual(edits({ action: 'cancel', task_ids: ['o22', 't1'], scope: 'all' }), [{ kind: 'edit', action: 'cancel', task_ids: ['o22', 't1'], scope: 'all' }]);
  assert.deepEqual(edits({ action: 'cancel', task_ids: ['t1'], scope: 'all' }), [{ kind: 'edit', action: 'cancel', task_ids: ['t1'] }]);
});
test('AI: colour, energy, steps, all-day and the rule can be changed; nonsense is left out', () => {
  assert.deepEqual(edits({ action: 'update', task_ids: ['t1'], set: { color: 'sky', energy: 3, icon: '📊', subtasks: ['A', 'a', 'B'], all_day: true, repeat: { every: 'week', weekdays: [3] } } })[0].set,
    { all_day: true, icon: '📊', color: 'sky', energy: 3, subtasks: ['A', 'B'], repeat: { every: 'week', interval: 1, weekdays: [3] } });
  assert.deepEqual(edits({ action: 'update', task_ids: ['t1'], set: { color: null } })[0].set, { color: null });
  assert.deepEqual(edits({ action: 'update', task_ids: ['o22'], scope: 'future', set: { repeat: null } }), [{ kind: 'edit', action: 'update', task_ids: ['o22'], set: { repeat: null }, scope: 'future' }]);
  assert.deepEqual(edits({ action: 'update', task_ids: ['t1'], set: { color: 'red', energy: 9, repeat: null, all_day: false } }), []);
});
const check = out => reviewAnswer(out, { members, senderId: 'u1', tasks, now });
const job = x => ({ reply: 'Hazır.', tasks: [{ kind: 'task', title: 'Toplantı', assignee_ids: ['u1'], priority: 'normal', reminders: [], due_at: '2026-12-28T10:00:00+04:00', ...x }] });
test('AI check: the first day of a repeating task fits its rule, and other days of a series are busy too', () => {
  assert.deepEqual(check(job({ repeat: { every: 'week', weekdays: [1] } })), []);
  assert.match(check(job({ repeat: { every: 'week', weekdays: [2] } })).join(), /repeats only on Tuesday/);
  assert.match(check(job({ repeat: { every: 'week', weekdays: [1], until: '2026-12-01' } })).join(), /before the first occurrence/);
  assert.match(check(job({ due_at: null, repeat: { every: 'day' } })).join(), /no due_at/);
  assert.match(check(job({ due_at: '2026-12-24T17:00:00+04:00', duration_min: 60 })).join(), /overlap/);
  assert.deepEqual(check(job({ due_at: '2026-12-24T17:00:00+04:00', duration_min: 60, all_day: true })), []);
  assert.match(check({ reply: 'Tamam.', tasks: [], edits: [{ action: 'cancel', task_ids: ['o22'], days: { from: '2027-03-01', to: '2027-03-02' } }] }).join(), /no open occurrence/);
});
test('AI check: another day of a series is named by days, and a series does not lose its date', () => {
  const edit = e => check({ reply: 'Tamam.', tasks: [], edits: [{ task_ids: ['o22'], ...e }] }).join();
  assert.match(edit({ action: 'move', due_at: '2026-12-23T19:00:00+04:00' }), /add days/);
  assert.equal(edit({ action: 'move', due_at: '2026-12-23T19:00:00+04:00', days: { from: '2026-12-23', to: '2026-12-23' } }), '');
  assert.match(edit({ action: 'update', scope: 'all', set: { no_date: true } }), /cannot lose its date/);
});
test('AI check: a new job does not rename one that only sounds like it', () => {
  const answer = { reply: 'Tamam.', tasks: [], edits: [{ action: 'update', task_ids: ['t1'], set: { title: 'Haftalık rapor' } }] };
  const said = text => reviewAnswer(answer, { members, senderId: 'u1', tasks, now, text }).join();
  assert.match(said('her pazartesi haftalık rapor, 45 dk'), /did not ask for a new name/);
  assert.equal(said('raporun adını haftalık rapor yap'), '');
});
