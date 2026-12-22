// Conversations: every opening of the chat is a new one, older ones can be opened and continued. Needs DEV_SHOW_OTP=1 and the mock AI.
const API = process.env.API || 'http://localhost:3000', MOCK_URL = process.env.MOCK_URL || 'http://127.0.0.1:18777/v1';
const call = async (method, path, body, token) => {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
const ok = (cond, msg) => { if (!cond) { console.error('FAIL:', msg); process.exit(1); } console.log('ok  ', msg); };
const sfx = Date.now().toString().slice(-6), ph = n => '+99451' + sfx + n;
const login = async (phone, name) => { const { body } = await call('POST', '/auth/request', { phone }); return (await call('POST', '/auth/verify', { phone, code: body.dev_code, full_name: name })).body.token; };
const a = await login(ph(1), 'Ali'), co = (await call('POST', '/companies', { name: 'Chats ' + sfx }, a)).body;
await call('POST', `/companies/${co.id}/members`, { full_name: 'Ayşe Kaya', phone: ph(2) }, a);
const b = await login(ph(2), 'x');
const chats = async t => (await call('GET', '/chats', null, t)).body, read = async (id, t) => (await call('GET', '/messages?chat_id=' + id, null, t)).body;
const send = (body, chat_id, t = a) => call('POST', '/messages', { body, chat_id, lang: 'tr' }, t);

ok((await chats(a)).length === 0, 'nothing said yet: no conversations');
let r = await send('Ayşe yarın 15:00 stok sayımını bitirsin', 'new');
const c1 = r.body[0].chat_id, card = r.body.find(m => m.proposal);
ok(c1 && r.body.every(m => m.chat_id === c1), 'a new conversation gets an id, the answer is in it');
r = await send('Bugün 23:00 ilacımı hatırlat', 'new');
const c2 = r.body[0].chat_id;
ok(c2 && c2 !== c1, 'the next opening is another conversation');
let list = await chats(a);
ok(list.length === 2 && list[0].id === c2 && /stok/.test(list[1].title) && list[1].pending === 1, 'the list: newest first, named after the first message, open cards counted');
ok((await read(c1, a)).every(m => m.chat_id === c1) && (await read(c1, a)).length === 2, 'reading one conversation gives only that one');
await call('POST', `/messages/${card.id}/confirm`, { lang: 'tr' }, a);
const old = await read(c1, a);
ok(old.length === 3 && old.find(m => m.id === card.id).proposal_state === 'confirmed' && (await read(c2, a)).length === 2, 'a card of an older conversation can still be accepted; the note about it stays there');
await send('teşekkürler', c1);
list = await chats(a);
ok(list[0].id === c1 && list.length === 2, 'continuing an older conversation moves it to the top');

// only my own
ok((await chats(b)).length === 0 && (await read(c1, b)).length === 0, 'a colleague sees none of it');
ok((await send('merhaba', c1, b)).status === 404 && (await send('merhaba', 'nope')).status === 404, "nobody writes into someone else's or an unknown conversation");
r = await send('Bugün 23:30 kapıyı hatırlat');
ok(r.status === 200 && r.body[0].chat_id === null && (await chats(a)).length === 2, 'a client without conversations still works');

// the AI reads the conversation it is in and no other
await call('PUT', `/companies/${co.id}/ai`, { provider: 'openai', base_url: MOCK_URL, api_key: 'test-key-123', model: 'mock-small' }, a);
r = await send('#ask', 'new');
const c3 = r.body[0].chat_id;
r = await send('hesabatı', 'new');
ok(!/combined/.test(r.body[1].proposal?.title), 'a new conversation does not know the question of another one');
r = await send('hesabatı', c3);
ok(/MOCK combined: hesabatı/.test(r.body[1].proposal?.title), 'back in the older one, the answer is read together with its question');

// every few hours: saved one by one
await call('PUT', `/companies/${co.id}/ai`, { provider: 'openai', base_url: MOCK_URL, api_key: 'wrong', model: 'mock-small' }, a);
r = await send('Yarın 10:00-18:00 her 2 saatte bir su içmeyi hatırlat', 'new');
const water = r.body.find(m => m.proposal);
ok(water.proposal.kind === 'reminder' && water.proposal.reminders[0].repeat.every === 'hour' && water.proposal.reminders[0].repeat.count === 5, 'every 2 hours in a window: 5 times');
r = await call('POST', `/messages/${water.id}/confirm`, { lang: 'tr' }, a);
const hours = (await call('GET', '/reminders', null, a)).body.filter(x => /su iç/i.test(x.note || '')).map(x => new Date(x.remind_at).getUTCHours() + 4);
ok(hours.join() === '10,12,14,16,18', 'saved for 10, 12, 14, 16 and 18: ' + hours.join());
ok(/2 saat ×5/.test(r.body.message.body), 'the note says how often');
console.log('ALL PASSED');
