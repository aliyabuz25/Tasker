import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanProgram, dayAlarms, programDays, progressOf } from '../../src/programs.js';
import { ruleProgram } from '../../src/parse.js';
const now = new Date('2026-12-25T12:00:00+04:00');   // a Friday
const pick = p => p && [p.title, p.start_day, p.end_day, p.weekdays, p.start_time, p.end_time, p.step_min];

test('days and alarms of a program', () => {
  const p = cleanProgram({ title: ' SSP ', start_day: '2026-12-28', end_day: '2027-01-08', weekdays: [1, 3, 5], start_time: '18:00', end_time: '19:00', step_min: 10 }, now);
  assert.deepEqual(programDays(p), ['2026-12-28', '2026-12-30', '2027-01-01', '2027-01-04', '2027-01-06', '2027-01-08']);
  assert.deepEqual([dayAlarms(p, '2026-12-28').length, dayAlarms(p, '2026-12-28')[0].toISOString()], [7, '2026-12-28T14:00:00.000Z']);
  assert.equal(dayAlarms({ ...p, step_min: null }, '2026-12-28').length, 1);
  assert.equal(dayAlarms({ ...p, start_time: null }, '2026-12-28').length, 0);
});
test('what is not a program is refused', () => {
  for (const b of [{}, { title: 'x', start_day: '2027-01-02', end_day: '2027-01-01' }, { title: 'x', start_day: '2027-01-02', end_day: '2029-01-01' }, { title: 'x', start_day: '2026-12-28', end_day: '2026-12-28', weekdays: [0] },
    { title: 'x', start_day: '2027-01-01', end_day: '2027-12-01', start_time: '08:00', end_time: '20:00', step_min: 5 }]) assert.throws(() => cleanProgram(b, now), e => e.statusCode === 400);
  assert.deepEqual(pick(cleanProgram({ title: 'x', start_time: '25:00', end_time: '10:00', step_min: 1 }, now)), ['x', '2026-12-25', '2027-01-23', null, null, null, null]);
});
test('progress: today does not break the row until it is over', () => {
  const days = ['2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26'];
  assert.deepEqual(progressOf(days, ['2026-12-23', '2026-12-24'], '2026-12-25'), { done: 2, passed: 4, total: 5, streak: 2, today: false });
  assert.equal(progressOf(days, ['2026-12-22', '2026-12-24', '2026-12-25'], '2026-12-25').streak, 2);
});
test('a program said in words, without a model', () => {
  assert.deepEqual(pick(ruleProgram('Ekip için 30 günlük SSP çalışma programı oluştur, her gün 18:00-19:00 arası 10 dakikada bir', 'me', now)), ['SSP çalışma', '2026-12-25', '2027-01-23', null, '18:00', '19:00', 10]);
  assert.deepEqual(pick(ruleProgram('Ortak spor programı kur her pazartesi ve çarşamba 08:00', 'me', now)).slice(1, 6), ['2026-12-28', '2027-01-26', [1, 3], '08:00', null]);
  assert.deepEqual(pick(ruleProgram('Komanda üçün ingilis dili proqramı yarat', 'me', now)).slice(1), ['2026-12-25', '2027-01-23', null, null, null, null]);
  for (const t of ['Bugünkü programım ne', 'SSP programına çalış yarın 10:00', 'Yarın 9:00 program toplantısı']) assert.equal(ruleProgram(t, 'me', now), null, t);
});
