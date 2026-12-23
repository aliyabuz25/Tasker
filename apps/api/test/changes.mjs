// Changing saved tasks from the chat: every field, what the card says, what is saved, who is told, who is allowed.
const API = process.env.API;
const call = async (method, path, body, token) => {
  const r = await fetch(API + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), 'accept-language': 'tr', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
const ok = (cond, msg) => { if (!cond) { console.error('FAIL:', msg); process.exit(1); } console.log('ok  ', msg); };
const login = async (phone, name) => (await call('POST', '/auth/verify', { phone, code: '000000', full_name: name })).body.token;
const wait = ms => new Promise(r => setTimeout(r, ms));
const a = await login('+905320000011', 'Ali');
const co = (await call('POST', '/companies', { name: 'Changes' }, a)).body;
const add = (full_name, phone) => call('POST', `/companies/${co.id}/members`, { full_name, phone }, a).then(r => r.body);
const ayse = await add('Ayşe Kaya', '+905320000012'), can = await add('Can Demir', '+905320000013');
const tA = await login('+905320000012'), tC = await login('+905320000013');
ok((await call('PUT', `/companies/${co.id}/ai`, { provider: 'openai', base_url: process.env.MOCK_URL, api_key: 'test-key-123', model: 'mock-small' }, a)).status === 200, 'the mock AI is connected');
const pr = (await call('POST', '/projects', { company_id: co.id, name: 'P' }, a)).body;
const hour = Math.ceil(Date.now() / 3600e3) * 3600e3;   // once: the test may run across a full hour
const at = h => new Date(hour + h * 3600e3).toISOString();
const make = (title, x = {}) => call('POST', '/tasks', { project_id: pr.id, title, due_at: at(48), assignees: [ayse.id], ...x }, a).then(r => r.body);
const teklif = await make('Teklif', { alarms: [{ offset_min: -30 }] }), sayim = await make('Depo sayımı'), afis = await make('Afiş');
let chat = 'new';
const say = async (answer, token = a) => { const r = await call('POST', '/messages', { body: '#answer ' + JSON.stringify(answer), lang: 'tr', ...(token === a && { chat_id: chat }) }, token); if (token === a) chat = r.body[0]?.chat_id ?? chat; return r.body.slice(1); };
const cards = ms => ms.filter(m => m.proposal);
const press = (m, token = a) => call('POST', `/messages/${m.id}/confirm`, { lang: 'tr' }, token);
const get = async (t, token = a) => (await call('GET', '/tasks', null, token)).body.find(x => x.id === t.id);
const rem = async (token, t) => (await call('GET', '/reminders', null, token)).body.filter(r => r.task_id === (t?.id ?? null));
const people = t => (t.assignees || []).map(x => x.id || x.user_id).sort().join();

let ms = await say({ reply: 'Tamam.', tasks: [], edits: [{ action: 'update', task_ids: ['{{Teklif}}'], due_at: at(72), set: { title: 'Teklif v2', priority: 'urgent', duration_min: 90, description: 'Kısa olsun', status: 'in_progress', assignee_ids: ['{{@Can}}'], reminders: [{ remind_at: at(70), repeat: null }] } }] });
ok(cards(ms).length === 1 && ms[0].body === 'Tamam.' && /güncellenecek/.test(cards(ms)[0].body), 'one card, in the chosen language');
ok((await get(teklif)).title === 'Teklif', 'nothing is changed before the button is pressed');
ok((await press(cards(ms)[0])).status === 200, 'the change is applied');
let t = await get(teklif);
ok(t.title === 'Teklif v2' && t.priority === 'urgent' && t.duration_min === 90 && t.description === 'Kısa olsun' && t.status === 'in_progress', 'title, priority, length, notes and status are saved');
ok(new Date(t.due_at).toISOString() === at(72), 'the new time is saved');
ok(people(t) === can.id, 'the task went from Ayşe to Can');
ok((await rem(tA, teklif)).length === 0 && (await rem(tC, teklif)).map(r => new Date(r.remind_at).toISOString()).join() === at(70), 'only Can has a reminder now, the new one');
await wait(300);
ok((await call('GET', '/messages', null, tC)).body.some(m => m.body.startsWith('📋') && m.body.includes('Teklif v2')), 'Can is told about the task');

ms = await say({ reply: 'Kalksın.', tasks: [], edits: [{ action: 'update', task_ids: ['{{Teklif v2}}'], set: { reminders: [] } }] });
await press(cards(ms)[0]);
ok((await rem(tC, teklif)).length === 0 && (await get(teklif)).title === 'Teklif v2', 'all reminders are removed, the rest stays');
ms = await say({ reply: 'Tarihsiz.', tasks: [], edits: [{ action: 'update', task_ids: ['{{Teklif v2}}'], set: { no_date: true } }] });
await press(cards(ms)[0]);
ok((await get(teklif)).due_at === null, 'the date is taken off');

ms = await say({ reply: 'İkisi de.', tasks: [], edits: [{ action: 'move', task_ids: ['{{Depo sayımı}}'], due_at: at(100) }, { action: 'shift', task_ids: ['{{Afiş}}'], shift_minutes: 60 }] });
ok(cards(ms).length === 1 && cards(ms)[0].proposal.items.length === 2, 'two moves are one card');
await press(cards(ms)[0]);
ok(new Date((await get(sayim)).due_at).toISOString() === at(100) && new Date((await get(afis)).due_at).toISOString() === at(49), 'each task got its own time');

const one = cards(await say({ reply: 'Can.', tasks: [], edits: [{ action: 'update', task_ids: ['{{Afiş}}'], set: { assignee_ids: ['{{@Can}}'] } }] }))[0];
const two = cards(await say({ reply: 'Ali.', tasks: [], edits: [{ action: 'update', task_ids: ['{{Afiş}}'], set: { priority: 'high' } }] }))[0];
ok(two.proposal.replaces?.[0] === one.id && (await press(one)).status === 404, 'a second try takes the place of the first card');
await call('POST', `/messages/${two.id}/reject`, null, a);

ms = await say({ reply: 'Yapamadım.', tasks: [], edits: [{ action: 'cancel', task_ids: ['11111111-1111-4111-8111-111111111111'] }] });
ok(!cards(ms).length, 'an unknown task gives no card');
ms = await say({ reply: 'Kuruyorum.', edits: [], tasks: [{ kind: 'reminder', title: 'İlaç', assignee_ids: [], due_at: null, priority: 'normal', reminders: [{ remind_at: at(5), repeat: { every: 'day', count: 3 } }] }] });
await press(cards(ms)[0]);
ms = await say({ reply: 'Kayıyor.', tasks: [], edits: [{ action: 'shift', task_ids: ['{{!İlaç}}'], shift_minutes: 60 }] });
await press(cards(ms)[0]);
ok((await rem(a)).map(r => new Date(r.remind_at).toISOString()).sort().join() === [6, 30, 54].map(at).join(), 'a separate reminder moves with all its repeats');
ms = await say({ reply: 'Gidiyor.', tasks: [], edits: [{ action: 'cancel', task_ids: ['{{!İlaç}}'] }] });
await press(cards(ms)[0]);
ok(!(await rem(a)).length, 'and can be deleted');

ms = await say({ reply: 'Devret.', tasks: [], edits: [{ action: 'update', task_ids: ['{{Afiş}}'], set: { assignee_ids: ['{{@Can}}'] } }] }, tC);
ok(!cards(ms).length, 'an employee cannot change a task they do not see');
ms = await say({ reply: 'Bitti.', tasks: [], edits: [{ action: 'complete', task_ids: ['{{Afiş}}'] }] });
await press(cards(ms)[0]);
ok((await get(afis)).status === 'done', 'done from the chat');
