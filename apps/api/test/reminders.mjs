// Tasks and reminders are separate things; a task can have several reminders.
const { API, MOCK_URL } = process.env;
const call = async (method, path, body, token) => {
  const r = await fetch(API + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
const ok = (cond, msg) => { if (!cond) { console.error('FAIL:', msg); process.exit(1); } console.log('ok  ', msg); };
const login = async (phone, name) => (await call('POST', '/auth/verify', { phone, code: '000000', full_name: name })).body;
const at = h => new Date(Date.now() + h * 3600e3).toISOString();
const wait = ms => new Promise(r => setTimeout(r, ms));

const { token: a, user } = await login('+905320000101', 'Ali');
const co = (await call('POST', '/companies', { name: 'Reminders' }, a)).body;
const add = (full_name, phone) => call('POST', `/companies/${co.id}/members`, { full_name, phone }, a).then(r => r.body);
const ayse = await add('Ayşe Kaya', '+905320000102'), can = await add('Can Öztürk', '+905320000103'), ece = await add('Ece Şen', '+905320000104');
const [tA, tC, tE] = await Promise.all(['102', '103', '104'].map(async x => (await login('+905320000' + x)).token));
const board = async t => (await call('GET', '/tasks', null, t)).body;
const list = async (t, q = '') => (await call('GET', '/reminders' + q, null, t)).body;

// chat: a reminder is saved without a task
let r = await call('POST', '/messages', { body: "Bana yarın 17:00'de ilacımı hatırlat", lang: 'tr' }, a);
let card = r.body[1];
ok(card.proposal.kind === 'reminder' && !('due_at' in card.proposal) && /^Hatırlatma hazır/.test(card.body), 'chat: a reminder card');
let c = await call('POST', `/messages/${card.id}/confirm`, { lang: 'tr' }, a);
ok(c.status === 200 && !c.body.task && /Hatırlatma kuruldu/.test(c.body.message.body) && !/🗓/.test(c.body.message.body), 'confirmed as a reminder');
ok((await board(a)).length === 0 && (await list(a)).length === 1 && (await list(a))[0].task_id === null, 'nothing on the board, one reminder');
ok((await call('POST', `/messages/${card.id}/confirm`, {}, a)).status === 404, 'a second confirm is refused');
r = await call('POST', '/messages', { body: 'Ayşeye sabah 9:00 xatırlat ki hesabatı göndərsin' }, a);
await call('POST', `/messages/${r.body[1].id}/confirm`, {}, a);
ok((await list(tA)).length === 1 && (await list(a)).length === 1 && (await list(a, '?scope=all')).length === 2, 'a reminder for Ayşe reaches only Ayşe; its author can still see it');
r = await call('POST', '/messages', { body: "Bana yarın 12:00'de bankayı hatırlat" }, a);
ok((await call('POST', `/messages/${r.body[1].id}/confirm`, { reminders: [{ remind_at: at(-3) }] }, a)).status === 400 && (await list(a)).length === 1, 'a reminder in the past is refused and the card stays');
c = await call('POST', `/messages/${r.body[1].id}/confirm`, { as: 'task' }, a);
ok(c.body.task?.due_at === r.body[1].proposal.reminders[0].remind_at && (await board(a)).length === 1, 'the card can be made a task instead');

// "every day, 10 minutes apart": one reminder with a run on every day
r = await call('POST', '/messages', { body: "Her gün 18:00-19:00 arası 10 dakikada bir İngilizce çalışmayı hatırlat, 3 gün boyunca", lang: 'tr' }, tE);
let runs = r.body[1]?.proposal?.reminders?.[0]?.repeat;
ok(runs?.step === 10 && runs.count === 7 && runs.days === 3 && /×7 · 3 gün/.test(r.body[1].body), 'chat: every 10 minutes on three days is one entry');
c = await call('POST', `/messages/${r.body[1].id}/confirm`, { lang: 'tr' }, tE);
runs = await list(tE);
ok(c.status === 200 && runs.length >= 14 && runs.length <= 21 && new Set(runs.map(x => x.series)).size === 1 && new Set(runs.map(x => x.remind_at)).size === runs.length, 'every ping is saved, all of one reminder');
ok((await call('DELETE', `/reminders/${runs[0].id}?all=1`, null, tE)).status === 200 && (await list(tE)).length === 0, 'and deleted together');

// chat: a task without a reminder gets none
r = await call('POST', '/messages', { body: 'Ayşe yarın 15:00 stok sayımını bitirsin' }, a);
c = await call('POST', `/messages/${r.body[1].id}/confirm`, {}, a);
const stok = c.body.task;
ok(r.body[1].proposal.reminders.length === 0 && (await list(a, `?task_id=${stok.id}`)).length === 0, 'no reminder nobody asked for');
r = await call('POST', '/messages', { body: 'Ayşe yarın 16:00 vitrini düzeltsin' }, a);
c = await call('POST', `/messages/${r.body[1].id}/confirm`, { reminders: [{ remind_at: at(1) }, { remind_at: at(2), repeat: { every: 'day', count: 2 }, user_ids: [user.id] }, { remind_at: at(-9) }] }, a);
let of = await list(a, `?task_id=${c.body.task.id}`);
ok(of.length === 4 && new Set(of.map(x => x.series)).size === 2, 'several reminders on one card: everybody ×1, only me ×2, the past one left out');
ok((await list(tA)).filter(x => x.task_id === c.body.task.id).length === 1, 'Ayşe gets only the one for everybody');
// "remind her": her alone, also when the task is handed to somebody else on the card
r = await call('POST', '/messages', { body: 'Ayşe yarın 17:00 sunum yapsın, ona 1 saat önce hatırlat' }, a);
ok(r.body[1].proposal.only_them === true && r.body[1].proposal.reminders.length === 1, 'the card knows that only she is reminded');
c = await call('POST', `/messages/${r.body[1].id}/confirm`, {}, a);
of = (await list(a, `?task_id=${c.body.task.id}`));
ok(of.length === 1 && of[0].user_id === ayse.id, '"ona hatırlat" reaches only Ayşe');
r = await call('POST', '/messages', { body: 'Ayşe yarın 18:00 vitrini silsin, ona 1 saat önce hatırlat' }, a);
c = await call('POST', `/messages/${r.body[1].id}/confirm`, { assignee_ids: [can.id] }, a);
of = (await list(a, `?task_id=${c.body.task.id}`));
ok(of.length === 1 && of[0].user_id === can.id, 'handed to Can on the card: Can is reminded instead');

// chat: a reminder for a task that is already open
r = await call('POST', '/messages', { body: `${stok.title} görevine yarın 9:00 için hatırlatma ekle` }, a);
card = r.body[1].proposal;
ok(card.kind === 'reminder' && card.task_id === stok.id && card.assignee_ids[0] === ayse.id, 'chat: a reminder for an open task goes to the people of that task');
const tasksBefore = (await board(a)).length;
await call('POST', `/messages/${r.body[1].id}/confirm`, {}, a);
ok((await board(a)).length === tasksBefore && (await list(a, `?task_id=${stok.id}`)).length === 1, 'it joins the task, no new task');

// screens: several reminders per task, for everybody or chosen people
const post = (b, t = a) => call('POST', '/reminders', b, t);
await call('POST', `/tasks/${stok.id}/assign`, { user_id: can.id }, a);
const every = (await post({ task_id: stok.id, everyone: true, remind_at: at(5), repeat: { every: 'day', count: 3 } })).body;
const one = (await post({ task_id: stok.id, user_ids: [can.id], remind_at: at(6), note: 'Can için' })).body;
of = await list(a, `?task_id=${stok.id}`);
ok(every.count === 6 && of.filter(x => x.series === every.series).length === 6 && of.find(x => x.id === one.id).user_name === 'Can Öztürk' && of[0].task_title === stok.title, 'one for all (×3 each), one for Can');
await call('POST', `/tasks/${stok.id}/assign`, { user_id: ece.id }, a);
ok((await list(tE)).length === 3, 'who joins later gets the shared reminders, not the personal ones');
ok((await post({ remind_at: 'x' })).status === 400 && (await post({ remind_at: at(-1) })).status === 400 && (await post({ remind_at: at(1), user_ids: ['00000000-0000-4000-8000-000000000000'] })).status >= 400, 'bad time, past time and outsiders refused');
const due = await call('PATCH', `/tasks/${stok.id}`, { due_at: new Date(+new Date(stok.due_at) + 2 * 3600e3).toISOString() }, a);
ok(due.status === 200 && +new Date((await list(a, `?task_id=${stok.id}`)).find(x => x.id === one.id).remind_at) - +new Date(one.remind_at) === 2 * 3600e3, 'reminders move with the task');
ok((await list(a, `?task_id=${stok.id}`)).filter(x => x.series === every.series)[0].remind_at === of.filter(x => x.series === every.series)[0].remind_at, 'a daily reminder keeps its hour');
ok((await list(a)).find(x => !x.task_id), 'a reminder without a task stays where it is');

// deleting
const mineC = (await list(tC)).find(x => x.series === every.series);
ok((await call('DELETE', `/reminders/${mineC.id}`, null, tC)).status === 200 && (await list(tC)).filter(x => x.series === every.series).length === 2, 'one ping can be deleted');
const own = (await list(a)).find(x => !x.task_id);
ok((await call('DELETE', `/reminders/${own.id}?all=1`, null, tC)).status === 404, "somebody else's reminder cannot be deleted");
const left = (await list(a, `?task_id=${stok.id}`)).find(x => x.series === every.series);
ok((await call("DELETE", `/reminders/${left.id}?all=1`, null, a)).status === 200, "its author deletes it");
ok((await list(a, `?task_id=${stok.id}`)).every(x => x.series !== every.series) && (await list(a, `?task_id=${stok.id}`)).length === 2, 'the whole reminder goes at once, the others stay');
await call('PATCH', `/tasks/${stok.id}`, { status: 'done' }, a);
ok((await list(a, `?task_id=${stok.id}`)).length === 0 && (await list(a)).some(x => !x.task_id), 'a finished task needs no reminders; separate ones stay');
ok((await post({ task_id: stok.id, remind_at: at(1) })).status === 400, 'a closed task takes no reminder');

// delivery
await call('PATCH', '/me', { language: 'tr' }, tA);
await post({ note: 'Kapıyı kilitle', user_ids: [ayse.id], remind_at: new Date(Date.now() + 500).toISOString() });
await wait(5000);
ok((await call('GET', '/messages', null, tA)).body.some(m => /⏰ Hatırlatma: Kapıyı kilitle\n— Ali/.test(m.body)), 'a separate reminder arrives in the language of the person and says who set it');
const nos = (await call('GET', '/tasks', null, a)).body;
ok(new Set(nos.map(t => t.no)).size === nos.length && [...nos].sort((x, y) => x.no - y.no).every((t, i, l) => !i || l[i - 1].created_at <= t.created_at), 'every task has its own number, in the order of creation');

// AI answers in the new shape
await call('PUT', `/companies/${co.id}/ai`, { provider: 'openai', base_url: MOCK_URL, api_key: 'test-key-123', model: 'mock-small' }, a);
const pr = (await call('GET', `/projects?company_id=${co.id}`, null, a)).body[0];
const say = (await call('POST', '/tasks', { project_id: pr.id, title: 'Sayım ', assignees: [can.id] }, a)).body;
r = await call('POST', '/messages', { body: 'Ayşe #kinds' }, a);
const [teklif, ilac, sayim, sade] = r.body.slice(2).map(m => m.proposal);
ok(!teklif.kind && teklif.reminders.length === 2 && teklif.reminders[1].user_ids[0] === user.id, 'AI: a task with two reminders, one only for me');
ok(ilac.kind === 'reminder' && !('due_at' in ilac) && ilac.reminders[0].repeat.count === 3 && ilac.assignee_ids[0] === user.id, 'AI: a separate reminder, without deadline or length');
ok(sayim.task_id === say.id && sayim.task_title === 'Sayım' && sayim.assignee_ids[0] === can.id, 'AI: a reminder for an open task');
ok(sade.reminders.length === 0, 'AI: a task without reminders');
const n0 = (await board(a)).length;
c = await call('POST', `/messages/batch/${r.body[0].id}/confirm`, {}, a);
ok(c.body.tasks.length === 2 && (await board(a)).length === n0 + 2 && (c.body.message.body.match(/⏰ Xatırlatma quruldu/g) || []).length === 2, 'accept all: two tasks on the board, two reminders set');
