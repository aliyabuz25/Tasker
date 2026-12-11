// Task creation like Structured's guide: photo/scan of a paper list → cards, edit the request → regenerate,
// note on the card, 2000-character limit. Needs DEV_SHOW_OTP=1, AI_ALLOW_PRIVATE=1 and the mock (node test/mock-ai.mjs) at MOCK_URL.
// API=http://localhost:3100 node test/create.mjs
const API = process.env.API || 'http://localhost:3000', MOCK = process.env.MOCK_URL || 'http://127.0.0.1:18777/v1';
const call = async (method, path, body, token) => {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
const ok = (cond, msg) => { if (!cond) { console.error('FAIL:', msg); process.exit(1); } console.log('ok  ', msg); };
const login = async (phone, name) => { const { body } = await call('POST', '/auth/request', { phone }); return (await call('POST', '/auth/verify', { phone, code: body.dev_code, full_name: name })).body; };
const sfx = Date.now().toString().slice(-6);
const t = (await login('+99470' + sfx + '1', 'Əli')).token;
const co = (await call('POST', '/companies', { name: 'Create Test ' + sfx }, t)).body;
const r1 = (await call('POST', `/companies/${co.id}/members`, { full_name: 'Rəşad Məmmədov', phone: '+99470' + sfx + '2' }, t)).body;
const rid = r1.user_id || r1.id;
// 1x1 white JPEG
const JPG = '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';

// no model: a photo gets a clear reply, not a rule-made card
let r = await call('POST', '/messages', { body: '', image: { mime: 'image/jpeg', data: JPG } }, t);
ok(r.status === 200 && r.body[0].has_image && r.body[0].body === 'Şəkildəki tapşırıqları yarat', 'photo without text is stored with a default instruction');
ok(!r.body[1].proposal && /model/.test(r.body[1].body), 'no AI model → reply explains that a vision model is needed');
ok((await call('POST', '/messages', { body: 'x', image: { mime: 'application/pdf', data: JPG } }, t)).status === 400, 'non-image refused');
ok((await call('POST', '/messages', { body: 'a'.repeat(2001) }, t)).status === 400, 'more than 2000 characters refused');
ok((await call('POST', '/messages', { body: 'Rəşad ' + 'a'.repeat(1990) }, t)).status === 200, '2000 characters accepted');

// with a vision model (mock): one photo → three cards, one with subtasks
ok((await call('PUT', `/companies/${co.id}/ai`, { provider: 'openai', base_url: MOCK, api_key: 'test-key-123', model: 'mock-vision' }, t)).status === 200, 'AI settings → mock');
r = await call('POST', '/messages', { body: 'Rəşad etsin, sabaha', image: { mime: 'image/jpeg', data: JPG } }, t);
const cards = r.body.slice(1).filter(m => m.proposal);
ok(cards.length === 3 && cards.every(c => c.proposal.from_image && c.proposal.assignee_ids.includes(rid)), 'photo → 3 cards for Rəşad, marked "from photo"');
ok(cards[1].proposal.subtasks.join() === 'un,şəkər', 'a list on the paper → subtasks');
const batch = r.body[0].id;
// regenerate reads the stored photo again
r = await call('POST', `/messages/batch/${batch}/regenerate`, {}, t);
ok(r.status === 200 && r.body.filter(m => m.proposal).length === 3, '↻ reads the photo again (image kept with the message)');
// edit the request and regenerate
r = await call('POST', `/messages/batch/${batch}/regenerate`, { body: 'Bunları Rəşad bu gün etsin' }, t);
ok(r.status === 200 && r.body[0].body === 'Bunları Rəşad bu gün etsin' && r.body.slice(1).filter(m => m.proposal).length === 3, 'edited request saved and cards made again');
const msgs = (await call('GET', '/messages', null, t)).body;
ok(msgs.filter(m => m.proposal?.batch === batch && m.proposal_state === 'pending').length === 3, 'only the newest 3 cards stay pending');
ok((await call('POST', `/messages/batch/${batch}/regenerate`, { body: ' ' }, t)).status === 400, 'empty edited request refused');
// text-only request edit
r = await call('POST', '/messages', { body: 'Rəşad hesabat versin' }, t);
const b2 = r.body[0].id;
r = await call('POST', `/messages/batch/${b2}/regenerate`, { body: 'Rəşad kassanı yoxlasın' }, t);
ok(/MOCK: Rəşad kassanı/.test(r.body[1].proposal.title), 'text request edit goes to the AI with the new text');
// note from the card is kept
const c = await call('POST', `/messages/${r.body[1].id}/confirm`, { description: 'Kassa kitabını da yoxla' }, t);
ok((await call('GET', `/tasks/${c.body.task.id}`, null, t)).body.description === 'Kassa kitabını da yoxla', 'note from the card saved on the task');

// duration (Structured tips: "8:00 for half an hour", "3 PM - 4 PM")
r = await call('POST', '/messages', { body: 'Rəşad sabah 14:00-15:30 iclas' }, t);
const dc = r.body[1];
const mock = (await call('GET', '/messages', null, t)).body; // rule path is skipped by the mock; the rule parser is covered by unit tests
ok(dc.proposal, 'message → card');
const dcc = await call('POST', `/messages/${dc.id}/confirm`, { duration_min: 90, due_at: new Date(Date.now() + 864e5).toISOString() }, t);
ok(dcc.body.task.duration_min === 90, 'duration saved on the task');
ok((await call('GET', `/tasks/${dcc.body.task.id}`, null, t)).body.duration_min === 90, 'task returns duration_min');
const cc = await call('POST', `/messages/${(await call('POST', '/messages', { body: 'Rəşad iclas' }, t)).body[1].id}/confirm`, { duration_min: 99999, due_at: new Date(Date.now() + 2 * 864e5).toISOString() }, t);
ok(cc.body.task.duration_min === null, 'absurd duration dropped');
console.log('ALL PASSED');
