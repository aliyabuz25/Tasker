import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanRepeat, finishDraft, onlyThem, remindsThem, repeatTimes, ruleParse, toCard } from '../../src/parse.js';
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
  assert.ok(c.kind !== 'reminder' && c.title === 'Sertifika sınavı');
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

test('the exam request without an AI, in every way it is written', () => {
  const at = new Date('2026-12-23T08:30:00+04:00'), local = d => new Date(+d + 4 * 3600e3).toISOString().slice(5, 16);
  const run = (t, now = at) => { const c = toCard(ruleParse(t, [], 'me', now), now); return [c.title, local(new Date(c.due_at)), ...c.reminders.flatMap(r => repeatTimes(r.remind_at, r.repeat).map(local))]; };
  for (const t of ['31 dekabrda 14:00-da Sertifikat imtahanım var.\nHər gün bir dəfə, imtahan günü  saat başı xatırlatma ayarla ', '31 dekabrda saat 14 de Sertifikat imtahanım var her gun bir defe imtahan gunu saat basi xatirlatma qur']) {
    const [title, due, ...p] = run(t);
    assert.deepEqual([title, due, p.length, p[0], p[7], p[8], p.at(-1)], ['Sertifikat imtahanı', '12-31T14:00', 13, '12-23T10:00', '12-30T10:00', '12-31T09:00', '12-31T13:00']);
  }
  const own = run('31 dekabrda 14:00-da Sertifikat imtahanım var. Hər gün saat 20:00-da bir dəfə, imtahan günü səhər 8-dən saat başı xatırlat');
  assert.deepEqual([own[2], own[9], own[10], own.at(-1)], ['12-23T20:00', '12-30T20:00', '12-31T08:00', '12-31T13:00']);
  assert.equal(run('I have a certificate exam on December 31 at 14:00. Remind me once a day, and every hour on the exam day').length, 15);
  assert.equal(run('31 декабря в 14:00 у меня экзамен на сертификат. Напоминай раз в день, а в день экзамена каждый час').length, 15);
  // on the day itself only the hours that are left
  assert.deepEqual(run('31 dekabrda 14:00-da Sertifikat imtahanım var. Hər gün bir dəfə, imtahan günü saat başı xatırlat', new Date('2026-12-31T10:20:00+04:00')).slice(2), ['12-31T11:00', '12-31T12:00', '12-31T13:00']);
});

test('"remind her" reaches her, not the person who wrote it', () => {
  for (const s of ['Ayşe Kaya 29 dekabrda 15:00-da təqdimat edəcək. Ona hər gün bir dəfə xatırlatma ayarla', 'Ayşe yarın sunum yapacak, ona 1 saat önce hatırlat', 'Ayşe presents tomorrow at 3. Remind her every day', 'Айше завтра в 15 выступает. Напомни ей за час'])
    assert.ok(remindsThem(s), s);
  for (const s of ['Ayşe raporu hazırlasın, 1 saat önce hatırlat', 'Ayşe sunum yapacak. Ona da bana da hatırlat', 'Her gün 9da hatırlat', 'Remind me every day', 'Ayşe ona rapor versin. Bana hatırlat', 'Hər gün mənə xatırlat'])
    assert.ok(!remindsThem(s), s);
  const card = (o = {}) => ({ title: 'Sunum', assignee_ids: ['a'], reminders: [{ remind_at: '2026-12-29T10:00:00.000Z', repeat: null }], ...o }), said = 'Ayşe sunum yapacak, ona hatırlat';
  assert.equal(onlyThem([card()], said, 'me')[0].only_them, true);
  assert.equal(onlyThem([card()], 'Ayşe sunum yapacak, hatırlat', 'me')[0].only_them, undefined);
  assert.equal(onlyThem([card({ assignee_ids: ['a', 'me'] })], said, 'me')[0].only_them, undefined);
  assert.equal(onlyThem([card(), card({ title: 'B' })], said, 'me')[0].only_them, undefined);   // two jobs: the AI says which one
  const M = [{ id: 'a', full_name: 'Ayşe Kaya' }, { id: 'e', full_name: 'Elif Çelik' }, { id: 'me', full_name: 'Murat Aydın' }];
  const two = s => onlyThem([card(), card({ title: 'B', assignee_ids: ['e'] }), card({ title: 'C', assignee_ids: ['me'] })], s, 'me', [], M).map(d => Boolean(d.only_them));
  assert.deepEqual(two('Ayşe sabah hesabatı yazsın, ona xatırlat. Elif vitrini düzəltsin, 1 saat əvvəl xatırlat. Mənə də iclası xatırlat'), [true, false, false]);
  assert.deepEqual(two('Ayşe rapor yazsın. Ona hatırlat. Elif vitrini düzeltsin, ona 2 saat önce hatırlat'), [true, true, false]);
  const exact = onlyThem([card({ reminders: [{ remind_at: 'x', user_ids: ['a'] }] }), card()], '', 'me');
  assert.deepEqual([exact[0].only_them, exact[0].reminders, exact[1].only_them], [true, [{ remind_at: 'x' }], undefined]);
  const mixed = onlyThem([card({ reminders: [{ remind_at: 'x', user_ids: ['a'] }, { remind_at: 'y', user_ids: ['me'] }] })], said, 'me')[0];
  assert.deepEqual([mixed.only_them, mixed.reminders[1].user_ids], [undefined, ['me']]);
  assert.deepEqual(onlyThem([{ kind: 'edit', task_ids: ['t'], set: { reminders: [{ remind_at: 'x' }] } }], said, 'me', [{ id: 't', assignee_ids: ['a'] }])[0].set.reminders, [{ remind_at: 'x', user_ids: ['a'] }]);
});
