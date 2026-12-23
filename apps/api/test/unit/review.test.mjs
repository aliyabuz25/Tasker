// the check of the AI's answer: mistakes that code can prove, and changes to saved tasks made safe
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { reviewAnswer, cleanEdits, countUntil, cleanRepeat, notSavedYet, firstTen, askedHour, toCard, surelyAz } from '../../src/parse.js';

const now = new Date('2026-12-22T10:00:00+04:00');
const members = [{ id: 'me', full_name: 'Murat Aydın' }, { id: 'can', full_name: 'Can Öztürk' }];
const tasks = [{ id: 't1', title: 'Teklifi hazırla', due_at: '2026-12-23T05:00:00Z', duration_min: 60, assignee_ids: ['me'] }];
const reminders = [{ id: 's1', note: 'İlacını al', remind_at: '2026-12-23T13:00:00Z', mine: 1 }, { id: 's2', note: 'x', task_title: 'Teklifi hazırla', remind_at: '2026-12-23T04:00:00Z' }];
const ctx = { members, senderId: 'me', now, tasks, reminders };
const T = x => ({ title: 'Rapor yaz', assignee_ids: ['me'], reminders: [], ...x });
const check = (x, reply = 'Tamam.') => reviewAnswer({ reply, tasks: [], ...x }, ctx);

test('a good answer passes', () => {
  assert.deepEqual(check({ tasks: [T({ due_at: '2026-12-23T11:00:00+04:00', duration_min: 60, reminders: [{ remind_at: '2026-12-23T10:30:00+04:00' }] })] }), []);
  assert.deepEqual(check({}), []);
  assert.deepEqual(check({ tasks: [T({ kind: 'reminder', due_at: null, reminders: [{ remind_at: '2026-12-22T17:00:00+04:00' }] })] }), []);
});
test('times already past are found', () => {
  assert.match(check({ tasks: [T({ due_at: '2026-12-22T08:00:00+04:00' })] })[0], /already past/);
  assert.match(check({ tasks: [T({ reminders: [{ remind_at: '2026-12-22T09:00:00+04:00' }] })] })[0], /already past/);
  assert.match(check({ edits: [{ action: 'move', task_ids: ['t1'], due_at: '2026-12-21T09:00:00+04:00' }] })[0], /already past/);
});
test('a repeating reminder that started earlier today and goes on is fine', () => {
  assert.deepEqual(check({ tasks: [T({ kind: 'reminder', reminders: [{ remind_at: '2026-12-22T09:00:00+04:00', repeat: { every: 'hour', step: 1, count: 5 } }] })] }), []);
});
test('a reminder after its task is found', () => {
  assert.match(check({ tasks: [T({ due_at: '2026-12-31T14:00:00+04:00', reminders: [{ remind_at: '2026-12-31T09:00:00+04:00', repeat: { every: 'hour', step: 1, count: 8 } }] })] })[0], /after the task itself/);
});
test('overlaps of one person are found, not those of two people, and not when the reply already says so', () => {
  const a = T({ title: 'A', due_at: '2026-12-24T10:00:00+04:00', duration_min: 60 }), b = T({ title: 'B', due_at: '2026-12-24T10:30:00+04:00', duration_min: 30 });
  assert.match(check({ tasks: [a, b] })[0], /overlap/);
  assert.deepEqual(check({ tasks: [a, { ...b, assignee_ids: ['can'] }] }), []);
  assert.deepEqual(check({ tasks: [a, b] }, 'İkisi çakışıyor, haberin olsun.'), []);
  assert.match(check({ tasks: [T({ due_at: '2026-12-23T09:30:00+04:00', duration_min: 60 })] })[0], /open task/);
  assert.deepEqual(check({ tasks: [T({ due_at: '2026-12-23T09:30:00+04:00', duration_min: 60 })], edits: [{ action: 'cancel', task_ids: ['t1'] }] }), []);
});
test('a job that is already open at the same time is found', () => {
  assert.match(check({ tasks: [T({ title: 'Teklifi bitir', due_at: '2026-12-23T09:00:00+04:00' })] })[0], /looks like the open task t1/);
  // a repeating job with a name of its own is a new one, even at the same hour
  assert.ok(!check({ tasks: [T({ title: 'Teklifi gözden geçir', due_at: '2026-12-23T09:00:00+04:00', repeat: { every: 'week', weekdays: [3] } })] }).some(w => /looks like the open task/.test(w)));
});
test('changes with a wrong id, no effect or an unknown person are found', () => {
  assert.match(check({ edits: [{ action: 'cancel', task_ids: ['nope'] }] })[0], /not in the open task list/);
  assert.match(check({ edits: [{ action: 'cancel', task_ids: [] }] })[0], /task_ids is empty/);
  assert.match(check({ edits: [{ action: 'update', task_ids: ['t1'], set: {} }] })[0], /says nothing/);
  assert.match(check({ edits: [{ action: 'move', task_ids: ['t1'], due_at: '2026-12-23T09:00:00+04:00' }] })[0], /changes nothing/);
  assert.ok(check({ edits: [{ action: 'update', task_ids: ['t1'], set: { assignee_ids: ['x9'] } }] }).some(x => /not a member/.test(x)));
  assert.match(check({ tasks: [T({ assignee_ids: ['x9'] })] })[0], /not a member/);
});
test('changes are made safe', () => {
  const run = e => cleanEdits({ edits: [e] }, ctx);
  assert.deepEqual(run({ action: 'update', task_ids: ['t1', 't1', 'zz'], set: { priority: 'urgent', status: 'done', assignee_ids: ['can', 'x9'], title: ' ' } }), [{ kind: 'edit', action: 'update', task_ids: ['t1'], set: { priority: 'urgent', assignee_ids: ['can'] } }]);
  assert.deepEqual(run({ action: 'move', task_ids: ['t1'], due_at: '2026-12-24T09:00:00+04:00', set: { title: 'Yeni' } })[0].set, { title: 'Yeni', due_at: '2026-12-24T05:00:00.000Z' });
  assert.deepEqual(run({ action: 'update', task_ids: ['t1'], set: { reminders: [] } })[0].set, { reminders: [] });
  assert.deepEqual(run({ action: 'update', task_ids: ['t1'], set: { reminders: [{ remind_at: 'bozuk' }] } }), [], 'a broken list must not wipe the saved reminders');
  assert.deepEqual(run({ action: 'shift', task_ids: ['s1'], shift_minutes: 60 }), [{ kind: 'edit', action: 'shift', task_ids: ['s1'], shift_minutes: 60 }]);
  assert.deepEqual(run({ action: 'cancel', task_ids: ['s2'] }), [], 'a reminder of a task is changed on the task');
  assert.deepEqual(run({ action: 'complete', task_ids: ['s1'] }), []);
});
test('a wrong answer gets one correction round; a failed round keeps the first answer', async () => {
  process.env.AI_ALLOW_PRIVATE = '1';
  const { aiParse } = await import('../../src/parse.js');
  const asked = []; let second = 'good';
  const srv = http.createServer((q, s) => { let b = ''; q.on('data', d => (b += d)).on('end', () => {
    const sys = JSON.parse(b).messages[0].content, again = sys.includes('YOUR FIRST ANSWER'); asked.push(again);
    if (again && second === 'fail') { s.writeHead(400); return s.end('{}'); }
    const out = { reply: 'Hazır.', tasks: [T({ due_at: again ? '2026-12-23T08:00:00+04:00' : '2026-12-22T08:00:00+04:00' })] };
    s.writeHead(200, { 'content-type': 'application/json' }); s.end(JSON.stringify({ choices: [{ message: { tool_calls: [{ function: { arguments: JSON.stringify(out) } }] } }] }));
  }); }).listen(0, '127.0.0.1');
  await new Promise(r => srv.once('listening', r));
  const cfg = { provider: 'openai', base_url: `http://127.0.0.1:${srv.address().port}`, api_key: 'k', model: 'm' };
  const run = () => aiParse('sabah 8de rapor', members, 'me', cfg, now, tasks);
  try {
    assert.equal((await run()).find(x => x.title).due_at, '2026-12-23T04:00:00.000Z');
    assert.deepEqual(asked, [false, true]);
    second = 'fail';
    assert.equal((await run()).find(x => x.title).due_at, '2026-12-22T04:00:00.000Z');
  } finally { srv.close(); }
});
test('until decides how many pings there are', () => {
  const n = (remind_at, repeat) => countUntil({ tasks: [T({ reminders: [{ remind_at, repeat }] })] }, now).tasks[0].reminders[0].repeat.count;
  assert.equal(n('2026-12-31T09:00:00+04:00', { every: 'hour', step: 1, count: 4, until: '2026-12-31T13:59:00+04:00' }), 5);
  assert.equal(n('2026-12-23T10:00:00+04:00', { every: 'day', count: 7, until: '2026-12-30T23:59:00+04:00' }), 8);
  assert.equal(n('2026-12-23T10:00:00+04:00', { every: 'week', weekdays: [1, 3, 5], count: 2, until: '2027-01-05T00:00:00+04:00' }), 6);
  assert.equal(n('2026-12-23T10:00:00+04:00', { every: 'day', count: 3 }), 3, 'no end: the count stays');
  assert.equal(n('2026-12-23T10:00:00+04:00', { every: 'day', count: 3, until: '2026-12-01T00:00:00+04:00' }), 3, 'an end before the start is ignored');
});
test('every weekday stays off the weekend', () => {
  assert.deepEqual(cleanRepeat({ every: 'day', count: 10, weekdays: [1, 2, 3, 4, 5] }), { every: 'week', count: 10, weekdays: [1, 2, 3, 4, 5] });
  assert.equal(cleanRepeat({ every: 'day', count: 10, weekdays: [0, 1, 2, 3, 4, 5, 6] }).every, 'day');
});
test('the reply does not call a draft saved', () => {
  assert.equal(notSavedYet('Saat başı hatırlatmayı ekledim; hazır.'), 'Saat başı hatırlatmayı hazırladım; hazır.');
  assert.equal(notSavedYet('Xatırlatma əlavə etdim.'), 'Xatırlatma hazırladım.');
  assert.equal(notSavedYet('Toplantıya seni ekledim.'), 'Toplantıya seni ekledim.');
});
test('a weekday alone is the nearest one', () => {
  const run = (text, due_at) => reviewAnswer({ reply: 'ok', tasks: [T({ due_at })] }, { ...ctx, text });
  assert.match(run('bazar ertəsi 15:00-da görüş', '2027-01-11T15:00:00+04:00')[0], /meant is Mon 2026-12-28T15:00/);
  assert.deepEqual(run('bazar ertəsi 15:00-da görüş', '2026-12-28T15:00:00+04:00'), []);
  assert.deepEqual(run('11 yanvar bazar ertəsi görüş', '2027-01-11T15:00:00+04:00'), []);
  assert.match(run('haftaya pazartesi görüşme', '2027-01-11T15:00:00+04:00')[0], /meant is Mon 2026-12-28/);
  assert.match(run('haftaya cuma görüşme', '2027-01-08T15:00:00+04:00')[0], /meant is Fri 2027-01-01/);
  assert.deepEqual(run('haftaya cuma görüşme', '2027-01-01T15:00:00+04:00'), []);
  assert.deepEqual(run('2 hafta sonra pazartesi görüşme', '2027-01-04T15:00:00+04:00'), []);
});
test('handing over an open task is not a new task', () => {
  assert.match(check({ tasks: [T({ title: 'Teklifi hazırla', due_at: '2026-12-23T09:00:00+04:00', assignee_ids: ['can'] })] })[0], /open task t1/);
});
test('the reply and the drafts have to agree', () => {
  const x = T({ due_at: '2026-12-24T09:30:00+04:00' });
  assert.match(check({ tasks: [x] }, 'Saat 11:00-a hazırladım.')[0], /names 11:00/);
  assert.deepEqual(check({ tasks: [x] }, 'Saat 9.30 için hazırladım, 24.12.2026 günü.'), []);
  assert.deepEqual(check({ tasks: [{ ...x, duration_min: 45 }] }, '09:30–10:15 arası hazırladım.'), []);
  assert.deepEqual(check({ edits: [{ action: 'shift', task_ids: ['t1'], shift_minutes: 90 }] }, '10:30’a kayacak.'), []);
  assert.deepEqual(check({ tasks: [T({ due_at: '2026-12-24T15:30:00+04:00' })] }, 'At 3:30 p.m., prepared.'), []);
  assert.match(check({}, 'Hatırlatma taslağa dahil.')[0], /tasks and edits are empty/);
  assert.deepEqual(check({}, 'İstersen hazırlayabilirim, saat kaçta?'), []);
});
test('a plan of N weeks has all its sessions', () => {
  const week = i => T({ title: 'Koşu ' + i, due_at: new Date(+now + (i + 1) * 864e5).toISOString() });
  const run = n => reviewAnswer({ reply: 'ok', tasks: Array.from({ length: n }, (_, i) => week(i)) }, { ...ctx, text: '4 haftalık koşu planı, haftada 3 gün' });
  assert.match(run(11)[0], /12 sessions, the answer has 11/); assert.deepEqual(run(12), []);
});
test('in two hours is counted from now, over midnight too', () => {
  const late = new Date('2026-12-22T23:30:00+04:00');
  const run = (text, at) => reviewAnswer({ reply: 'ok', tasks: [T({ kind: 'reminder', due_at: null, reminders: [{ remind_at: at }] })] }, { ...ctx, now: late, text });
  assert.match(run('2 saat sonra fırını kapatmayı hatırlat', '2026-12-23T00:30:00+04:00')[0], /is Wed 2026-12-23T01:30/);
  assert.deepEqual(run('2 saat sonra fırını kapatmayı hatırlat', '2026-12-23T01:30:00+04:00'), []);
  assert.deepEqual(run('toplantıdan 2 saat sonra hatırlat', '2026-12-23T12:00:00+04:00'), []);
});
test('a move and new reminders in one answer fit together', () => {
  assert.deepEqual(check({ edits: [{ action: 'move', task_ids: ['t1'], due_at: '2026-12-23T16:00:00+04:00' }, { action: 'update', task_ids: ['t1'], set: { reminders: [{ remind_at: '2026-12-23T15:45:00+04:00' }] } }] }), []);
});

test('a repeat never starts with a ping that is already over', () => {
  const r = { remind_at: '2026-12-22T09:00:00+04:00', repeat: { every: 'day', weekdays: [1, 2, 3, 4, 5], count: 11, until: '2027-01-05T09:00:00+04:00' } };
  const out = countUntil({ tasks: [T({ kind: 'reminder', reminders: [r] })] }, now).tasks[0].reminders[0];
  assert.equal(new Date(out.remind_at).toISOString(), '2026-12-23T05:00:00.000Z');
  assert.equal(out.repeat.count, 10);
  assert.match(check({ tasks: [T({ kind: 'reminder', reminders: [{ remind_at: '2026-12-22T09:00:00+04:00', repeat: { every: 'day', count: 5 } }] })] })[0], /first reminder.*already past/);
});
test('a block the user gave with start and end stays whole', () => {
  const B = (due_at, duration_min) => T({ title: 'Derin çalışma', due_at, duration_min }), run = l => reviewAnswer({ reply: 'Çakışıyor.', tasks: l }, { ...ctx, text: 'yarın 09:00-12:00 derin çalışma' });
  assert.match(run([B('2026-12-23T09:00:00+04:00', 60), B('2026-12-23T10:30:00+04:00', 90)])[0], /cut into pieces/);
  assert.deepEqual(run([B('2026-12-23T09:00:00+04:00', 180)]), []);
  assert.deepEqual(run([B('2026-12-23T09:00:00+04:00', 180), B('2026-12-24T09:00:00+04:00', 180)]), [], 'the same block on two days is no cut');
});

test('the hour the user wrote has to be used', () => {
  const run = (text, due_at, more) => reviewAnswer({ reply: 'Tamam.', tasks: [T({ due_at, ...more })] }, { ...ctx, tasks: [], text });
  assert.match(run('Mehmetə tapşır ki sabah saat 10-a qədər maşını yusun', '2026-12-23T17:30:00+04:00')[0], /user wrote 10:00/);
  assert.match(run('rapor yarın 14:30 olsun', '2026-12-23T16:00:00+04:00')[0], /user wrote 14:30/);
  assert.deepEqual(run('sabah saat 10-a qədər', '2026-12-23T10:00:00+04:00'), []);
  assert.deepEqual(run('axşam saat 7də', '2026-12-23T19:00:00+04:00'), [], 'evening hours');
  assert.deepEqual(run('yarın 2 saat 30 dakika rapor yaz', '2026-12-23T11:00:00+04:00'), [], 'a length is no hour');
  assert.deepEqual(run('rapor 31.12 tarihine, 3 gün içinde', '2026-12-31T11:00:00+04:00'), [], 'a date is no hour');
});

test('the model sees short codes instead of long ids, and its answer is turned back', async () => {
  const { shortIds } = await import('../../src/parse.js');
  const a = '10530cef-7a46-435c-8c6e-fa140071b51f', b = 'e7d48308-e8d0-4258-ae2e-ae21ddf7a5e6', x = shortIds([{ id: a }], [{ id: b }], []);
  assert.equal(x.short(`- ${b}: Hesabat · ${a}`), '- t1: Hesabat · p1');
  assert.deepEqual(x.long({ reply: 't1', tasks: [{ title: 'p1', assignee_ids: ['p1'] }], edits: [{ task_ids: ['T1', 'zz'], set: { reminders: [{ user_ids: ['p1'] }] } }] }),
    { reply: 't1', tasks: [{ title: 'p1', assignee_ids: [a] }], edits: [{ task_ids: [b, 'zz'], set: { reminders: [{ user_ids: [a] }] } }] });
});

test('a clash that does not exist is not reported to the user', () => {
  const sport = T({ title: 'Spor', due_at: '2026-12-22T18:30:00+04:00', duration_min: 60, repeat: { every: 'week', weekdays: [2, 4] } }), says = 'Hazırladım; sporla 30 dakikalık çakışma var.';
  const move = { action: 'move', task_ids: ['t1'], due_at: '2026-12-23T18:00:00+04:00' };
  assert.match(check({ tasks: [sport], edits: [move] }, says)[0], /nothing overlaps/);
  assert.deepEqual(check({ tasks: [sport], edits: [move] }, 'Hazırladım, çakışma yok.'), []);
  assert.deepEqual(check({ tasks: [sport], edits: [{ ...move, due_at: '2026-12-24T18:00:00+04:00' }] }, says), [], 'Thursday 18:00 to 19:00 does meet the sport of 18:30');
  assert.deepEqual(check({ tasks: [T({ due_at: '2026-12-23T09:30:00+04:00', duration_min: 60 })] }, 'Teklifle çakışıyor.'), []);
});

test('an event with a time is drafted without a question', () => {
  const ask = (text, reply = 'Kimlerle?') => reviewAnswer({ reply, tasks: [], edits: [] }, { ...ctx, text });
  assert.match(ask('yarın 9da toplantı')[0], /names an event and a time/);
  assert.deepEqual(ask('toplantıyı 10a al'), []);
  assert.deepEqual(ask('yarın toplantı', 'Saat kaçta?'), []);
});

test('a day of the month that is still ahead means this month', () => {
  const on = (text, due_at) => reviewAnswer({ reply: 'Tamam.', tasks: [T({ due_at })] }, { ...ctx, text });
  assert.match(on('ayın 31inde saat 9da muayene', '2027-01-31T09:00:00+04:00')[0], /still ahead in this month: 2026-12-31/);
  assert.deepEqual(on('ayın 31inde saat 9da muayene', '2026-12-31T09:00:00+04:00'), []);
  assert.deepEqual(on('gelecek ayın 31inde muayene', '2027-01-31T09:00:00+04:00'), []);
  assert.deepEqual(on('ayın 5inde muayene', '2027-01-05T09:00:00+04:00'), []);
});

test("a colleague's job is not told as the sender's own", () => {
  const c = { ...ctx, tasks: [...tasks, { id: 't2', title: 'Sunucu yedeğini kontrol et', due_at: '2026-12-24T10:00:00Z', assignee_ids: ['can'] }] };
  const ask = (text, reply) => reviewAnswer({ reply, tasks: [], edits: [] }, { ...c, text });
  assert.match(ask('Perşembe neler var bende?', '14.00te sunucu yedeğini kontrol etmen var.')[0], /belong to other people/);
  assert.deepEqual(ask('Perşembe neler var bende?', 'Perşembe boşsun.'), []);
  assert.deepEqual(ask('Yarın neler var bende?', 'Teklifi hazırlaman var.'), []);
  assert.deepEqual(ask('Perşembe neler var bende?', 'Sende iş yok; sunucu yedeğini kontrol Can yapacak.'), []);
  assert.deepEqual(ask('Perşembe ekipte neler var?', 'Sunucu yedeği kontrol edilecek.'), []);
});
test('"every day until the exam" begins today while its hour is still to come', () => {
  const exam = (first, nowAt, reply = 'Hazırladım.', text = 'Hər gün bir dəfə xatırlat') => reviewAnswer({ reply, tasks: [T({ due_at: '2026-12-31T14:00:00+04:00', reminders: [{ remind_at: first, repeat: { every: 'day', until: '2026-12-30T23:59:00+04:00', count: 8 } }] })] }, { ...ctx, now: new Date(nowAt), text });
  assert.match(exam('2026-12-24T10:00:00+04:00', '2026-12-23T08:30:00+04:00')[0], /begins today/);
  assert.deepEqual(exam('2026-12-23T10:00:00+04:00', '2026-12-23T08:30:00+04:00'), []);
  assert.deepEqual(exam('2026-12-24T10:00:00+04:00', '2026-12-23T11:00:00+04:00'), []);
  assert.deepEqual(exam('2026-12-24T10:00:00+04:00', '2026-12-23T08:30:00+04:00', 'Hazırladım.', 'Sabahdan hər gün xatırlat'), []);
  assert.match(exam('2026-12-23T10:00:00+04:00', '2026-12-23T08:30:00+04:00', 'Sabahdan hər gün xatırladacağam.')[0], /reply says/);
});
test('a reminder at this very moment is found, unless it was asked for', () => {
  const x = { tasks: [T({ due_at: '2026-12-23T14:00:00+04:00', reminders: [{ remind_at: '2026-12-22T10:00:00+04:00' }] })] };
  assert.match(check(x)[0], /this very moment/);
  assert.deepEqual(reviewAnswer({ reply: 'Tamam.', ...x }, { ...ctx, text: 'indi də xatırlat' }), []);
});
test('the next 10:00 is worked out by code', () => {
  assert.equal(firstTen(new Date('2026-12-23T08:30:00+04:00')), '2026-12-23T10:00+04:00 (today)');
  assert.equal(firstTen(new Date('2026-12-31T20:00:00+04:00')), '2027-01-01T10:00+04:00 (tomorrow)');
});
test('weekly reminders start on the nearest asked day and count whole weeks', () => {
  const w = (first, count) => reviewAnswer({ reply: 'Tamam.', tasks: [T({ kind: 'reminder', due_at: null, reminders: [{ remind_at: first, repeat: { every: 'week', weekdays: [1, 4], count } }] })] }, { ...ctx, text: 'her pazartesi ve perşembe 9:30da hatırlat, 4 hafta' });
  assert.deepEqual(w('2026-12-24T09:30:00+04:00', 8), []);
  assert.match(w('2026-12-28T09:30:00+04:00', 8)[0], /comes earlier/);
  assert.match(w('2026-12-24T09:30:00+04:00', 9)[0], /are 8 reminders/);
});
test('"am I free at 10" is looked up by code', () => {
  const t = [{ id: 'a', title: 'Ekip özetini yaz', due_at: '2026-12-23T10:00:00+04:00', duration_min: 30, assignee_ids: ['me'] }, { id: 'b', title: 'Başkasının işi', due_at: '2026-12-23T12:00:00+04:00', duration_min: 60, assignee_ids: ['can'] }];
  assert.match(askedHour('yarın saat 10 boş muyum', t, 'me', now), /NOT free, there is "Ekip özetini yaz" 10:00-10:30/);
  assert.match(askedHour('yarın 10:15-də boşam?', t, 'me', now), /NOT free/);
  assert.match(askedHour('yarın saat 12 boş muyum', t, 'me', now), /nothing at that time/);
  assert.equal(askedHour('yarın boş muyum', t, 'me', now), '');
  assert.equal(askedHour('yarın saat 10 toplantı ekle', t, 'me', now), '');
});
test('a daily series may end early when the message names that day', () => {
  const t = T({ title: 'İmtahan', due_at: '2026-12-31T14:00:00+04:00', reminders: [{ remind_at: '2026-12-22T20:00:00+04:00', repeat: { every: 'day', count: 8 } }] });
  const say = text => reviewAnswer({ reply: 'Tamam.', tasks: [t] }, { ...ctx, text });
  assert.deepEqual(say('31 dekabrda 14:00-da imtahanım var. 29 dekabradək hər gün 20:00-da xatırlat'), []);
  assert.match(say('31 dekabrda 14:00-da imtahanım var. Hər gün 20:00-da xatırlat')[0] || '', /daily reminder ends/);
});
test('an hour that was asked for and forgotten is found', () => {
  const due = '2026-12-31T14:00:00+04:00', day = h => ({ remind_at: `2026-12-22T${h}:00+04:00`, repeat: { every: 'day', count: 9 } });
  const say = (text, reminders) => reviewAnswer({ reply: 'Tamam.', tasks: [T({ title: 'İmtahan', due_at: due, reminders })] }, { ...ctx, text }).filter(w => /names/.test(w));
  const both = '31 dekabrda 14:00-da imtahanım var. Hər gün 12:00 və 20:00-da xatırlat';
  assert.deepEqual(say(both, [day('12:00'), day('20:00')]), []);
  assert.match(say(both, [day('12:00')])[0], /20:00/);
  assert.deepEqual(say('31 dekabrda 14:00-da imtahanım var. Hər gün 12:00-dan 21:00-dək 2 saatdan bir xatırlat', [day('12:00')]), []);
  assert.deepEqual(say('31 dekabrda 13:00 yox 14:00-da imtahanım var, 12:00-da xatırlat', [day('12:00')]), []);
});
test('hourly pings stop before the event itself', () => {
  const card = (count, kind) => toCard({ title: 'x', kind, due_at: '2026-12-31T10:00:00.000Z', reminders: [{ remind_at: '2026-12-31T08:00:00.000Z', repeat: { every: 'hour', step: 1, count } }] }, now).reminders[0].repeat;
  assert.equal(card(3).count, 2);
  assert.equal(card(2).count, 2);
});
const asks = (text, list) => reviewAnswer({ reply: 'Tamam.', tasks: list.map(T) }, { ...ctx, text }).filter(w => /asks for|stop at|already past/.test(w));
const ping = (remind_at, every, count, step) => ({ remind_at: remind_at + ':00+04:00', ...(every && { repeat: { every, count, ...(step && { step }) } }) });
test('"1 day before" that no task has is found', () => {
  const due_at = '2026-12-28T11:00:00+04:00', text = 'Can 28 dekabr 11:00-da hesabatı göndərsin, ona 3 gün əvvəl, 1 gün əvvəl və 1 saat əvvəl xatırlat';
  const all = [ping('2026-12-25T11:00'), ping('2026-12-27T10:00'), ping('2026-12-28T10:00')];
  assert.deepEqual(asks(text, [{ due_at, reminders: all }]), []);
  assert.match(asks(text, [{ due_at, reminders: [all[0], all[2]] }])[0], /1 day\(s\) before/);
  assert.match(asks('28 dekabr 11:00-da iclas var, 30 və 10 dəqiqə qalmış xatırlat', [{ due_at, reminders: [ping('2026-12-28T10:50')] }])[0], /30 minutes before/);
  assert.deepEqual(asks('2 gün əvvəl yazdığım hesabatı 28 dekabr 11:00-a qədər göndərim', [{ due_at }]), []);
});
test('a monthly task keeps "3 days before" although it is late for this month', () => {
  const x = { due_at: '2026-12-24T16:00:00+04:00', repeat: { every: 'month', month_day: 24 } }, text = 'Hər ayın 24-ü 16:00-da kirayəni ödəməliyəm, 3 gün əvvəl və 1 gün əvvəl xatırlat';
  assert.deepEqual(asks(text, [{ ...x, reminders: [ping('2026-12-21T16:00'), ping('2026-12-23T16:00')] }]), []);
  assert.match(asks(text, [{ ...x, reminders: [ping('2026-12-23T16:00')] }])[0], /3 day/);
  assert.match(asks(text, [{ ...x, repeat: null, reminders: [ping('2026-12-21T16:00'), ping('2026-12-23T16:00')] }])[0], /already past/);
});
test('"at 9 and 18" needs both hours although an hourly series passes one of them', () => {
  const due_at = '2027-01-09T22:00:00+04:00', text = 'Keçid 9 yanvar 22:00-dadır. 4 yanvardan 8 yanvaradək hər gün 09:00 və 18:00-da, keçid günü 12:00-dan saat başı xatırlat';
  const nine = ping('2027-01-04T09:00', 'day', 5), six = ping('2027-01-04T18:00', 'day', 5), hourly = ping('2027-01-09T12:00', 'hour', 10, 1);
  assert.deepEqual(asks(text, [{ due_at, reminders: [nine, six, hourly] }]), []);
  assert.match(asks(text, [{ due_at, reminders: [nine, hourly] }])[0], /09:00 and 18:00/);
});
test('"every two hours" goes on until the task', () => {
  const due_at = '2026-12-31T18:00:00+04:00', s = n => [ping('2026-12-31T09:00', 'hour', n, 2)];
  const text = 'Can 30 dekabr 15:00-a qədər MM dövrünü bağlasın. Selin 31 dekabr 18:00-a qədər FI dövrünü bağlasın, ona son gün 09:00-dan 2 saatdan bir xatırlat';
  assert.match(asks(text, [{ due_at, reminders: s(4) }])[0], /stop at 15:00/);
  assert.deepEqual(asks(text, [{ due_at, reminders: s(5) }]), []);
  assert.deepEqual(asks('31 dekabr 18:00-da imtahan var, 09:00-dan 15:00-dək 2 saatdan bir xatırlat', [{ due_at, reminders: s(4) }]), []);
  assert.deepEqual(asks('31 dekabr 18:00-da imtahan var, 09:00-dan 2 saatdan bir 4 dəfə xatırlat', [{ due_at, reminders: s(4) }]), []);
});
test('words are not taken for numbers, and a monthly task starts this month', () => {
  assert.deepEqual(asks('28 dekabr 11:00-da iclas var, saat başı, həmçinin 30 və 10 dəqiqə qalmış xatırlat', [{ due_at: '2026-12-28T11:00:00+04:00', reminders: [ping('2026-12-28T08:00', 'hour', 3, 1), ping('2026-12-28T10:30'), ping('2026-12-28T10:50')] }]), []);
  assert.deepEqual(asks('28 dekabr 20:00-da buraxılış var, 10:00-dan 2 saatdan bir və 15 dəqiqə qalmış xatırlat', [{ due_at: '2026-12-28T20:00:00+04:00', reminders: [ping('2026-12-28T10:00', 'hour', 5, 2), ping('2026-12-28T19:45')] }]), []);
  assert.match(asks('28 dekabr 20:00-da buraxılış var, bir gün əvvəl xatırlat', [{ due_at: '2026-12-28T20:00:00+04:00', reminders: [ping('2026-12-28T19:45')] }])[0], /1 day/);
  const first = due_at => reviewAnswer({ reply: 'Tamam.', tasks: [T({ due_at, repeat: { every: 'month', month_day: 25 } })] }, { ...ctx, text: 'Hər ayın 25-i 16:00-da səlahiyyətləri yoxla' }).filter(w => /first occurrence/.test(w));
  assert.deepEqual(first('2026-12-25T16:00:00+04:00'), []);
  assert.match(first('2027-01-25T16:00:00+04:00')[0], /2026-12-25/);
});
test('a series that stands in the reply only is found', () => {
  const text = 'Can bu gün 16:00-a qədər servisi bərpa etsin, ona 14:00-dan 15 dəqiqədən bir xatırlat. Mənə bu gün 14:00-dan 18:00-dək yarım saatdan bir status toplantısını xatırlat';
  const job = { due_at: '2026-12-22T16:00:00+04:00', assignee_ids: ['can'], reminders: [ping('2026-12-22T14:00', 'minute', 8, 15)] }, status = { kind: 'reminder', due_at: null, title: 'Status', reminders: [ping('2026-12-22T14:00', 'minute', 9, 30)] };
  assert.match(asks(text, [job])[0], /every 30 minutes/);
  assert.deepEqual(asks(text, [job, status]), []);
  assert.deepEqual(asks('Hər saat su içməyi xatırlat', [{ kind: 'reminder', due_at: null, reminders: [ping('2026-12-22T11:00', 'hour', 8, 1)] }]), []);
  assert.deepEqual(asks('4 yanvardan iki həftədən bir 11:00-da planlama, 30 dəqiqə əvvəl xatırlat', [{ due_at: '2027-01-04T11:00:00+04:00', repeat: { every: 'week', interval: 2, weekdays: [1] }, reminders: [ping('2027-01-04T10:30')] }]), []);
});
test('Azerbaijani is recognised by its own letter, names aside', () => {
  assert.equal(surelyAz('SM37 fon işlərini yoxla'), true);
  assert.equal(surelyAz('Call Nərgiz about the invoice'), false);
  assert.equal(surelyAz('Teklifi hazırla'), false);
});
