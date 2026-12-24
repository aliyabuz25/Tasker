// Skipping the sign-in: a full space of one's own that touches nobody else.
import { spawnSync } from 'node:child_process';
const API = process.env.API;
const call = async (method, path, body, token) => {
  const r = await fetch(API + path, { method, headers: { 'accept-language': 'tr', ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  if (/guest-[0-9a-f]/.test(text)) { console.error('FAIL: the inner spelling of a number leaked:', path); process.exit(1); }
  return { status: r.status, body: JSON.parse(text || '{}') };
};
const ok = (cond, msg) => { if (!cond) { console.error('FAIL:', msg); process.exit(1); } console.log('ok  ', msg); };
const skip = async () => (await call('POST', '/auth/skip', {})).body.token;
const me = async t => (await call('GET', '/me', null, t)).body;

const st = (await call('GET', '/auth/setup-status')).body;
ok(st.needs_setup && st.skip, 'an empty system offers the setup and the skip');
const g = await skip(), G = await me(g), gc = G.companies[0].id;
ok(G.guest === true && G.companies.length === 1 && G.companies[0].role === 'owner' && G.user.full_name === 'Misafir' && G.user.phone === '', 'a guest owns a space of their own');
ok((await call('GET', '/whatsapp/status', null, g)).status === 200, 'with no real owner yet a guest may link WhatsApp');
ok((await call('GET', '/auth/setup-status')).body.needs_setup === true, 'a guest does not close the first setup');
ok((await call('POST', '/auth/join', { full_name: 'Too Early', phone: '+905320000409' })).status === 403, 'and does not count as an owner to ask');

const P = '+905320000401', E = '+905320000402';
const o = (await call('POST', '/auth/setup-admin', { company_name: 'Firma', full_name: 'Owner', phone: P })).body;
ok(o.token && (await me(o.token)).guest === false, 'the real owner can still sign up');
const emp = (await call('POST', `/companies/${o.company.id}/members`, { full_name: 'Real', phone: E }, o.token)).body;

// everything inside works
ok(!G.user.tour_seen && (await call('PATCH', '/me', { tour_seen: true }, g)).status === 200 && (await call('PATCH', '/me', { language: 'tr' }, g)).body.tour_seen === 1, 'the finished tour stays with the account');
const pr = (await call('GET', `/projects?company_id=${gc}`, null, g)).body[0];
const br = (await call('POST', `/companies/${gc}/branches`, { name: 'Depo' }, g)).body;
const m = (await call('POST', `/companies/${gc}/members`, { full_name: 'Yardımcı', phone: E, branch_id: br.id }, g)).body;
ok(m.id && m.id !== emp.id && m.phone === E, 'the same number added by a guest is another person');
ok((await call('POST', `/companies/${gc}/members`, { full_name: 'Yardımcı', phone: E }, g)).body.id === m.id, 'adding it again finds the same one');
const t = await call('POST', '/tasks', { project_id: pr.id, title: 'İş', assignees: [m.id], due_at: new Date(Date.now() + 864e5).toISOString() }, g);
ok(t.status === 200 && (await call('PATCH', '/tasks/' + t.body.id, { status: 'done' }, g)).status === 200, 'tasks are given and finished');
ok((await call('POST', '/reminders', { note: 'Su iç', remind_at: new Date(Date.now() + 36e5).toISOString() }, g)).status === 200, 'reminders are set');
ok((await call('POST', '/messages', { body: 'yarın 10:00 toplantı' }, g)).status === 200, 'Tasker AI answers');
const link = (await call('POST', `/companies/${gc}/members/${m.id}/invite`, {}, g)).body.token;
const inv = (await call('POST', '/auth/invite', { token: link, enter: true })).body;
ok(inv.user.id === m.id && (await me(inv.token)).companies.length === 1, 'a sign-in link opens the guest\'s own person');

// and reaches nobody else
ok((await me(o.token)).companies.length === 1 && (await call('GET', `/companies/${o.company.id}/members`, null, o.token)).body.length === 2, 'the real company is unchanged');
const closed = await Promise.all([call('GET', `/companies/${o.company.id}/members`, null, g), call('GET', `/projects?company_id=${o.company.id}`, null, g), call('POST', `/companies/${o.company.id}/members/${emp.id}/invite`, {}, g), call('GET', `/companies/${o.company.id}/ai`, null, g)]);
ok(closed.every(r => r.status >= 400 || (Array.isArray(r.body) && !r.body.length)), 'a guest sees nothing of it');
await call('POST', '/auth/join', { full_name: 'Aday', phone: '+905320000403' });
const req = (await call('GET', `/companies/${o.company.id}/join-requests`, null, o.token)).body;
ok(req.length === 1 && (await call('GET', `/companies/${gc}/join-requests`, null, g)).body.length === 0, 'requests to join reach only the real owner');
ok((await call('POST', `/companies/${gc}/join-requests/${req[0].id}`, { approve: true }, g)).status === 404, 'a guest cannot take them');
const wa = await Promise.all([call('GET', '/whatsapp/status', null, g), call('POST', '/whatsapp/connect', {}, g), call('POST', '/whatsapp/disconnect', {}, g), call('POST', '/whatsapp/test', { phone: P }, g), call('POST', '/whatsapp/document', { phone: P }, g)]);
ok(wa.every(r => r.status === 403), 'the WhatsApp of the real company is out of reach');
const g2 = await skip();
ok((await me(g2)).user.id !== G.user.id && (await call('GET', `/companies/${gc}/members`, null, g2)).status === 404, 'every guest has a separate space');
ok((await call('POST', '/companies', { name: 'İkinci' }, g)).status === 200 && (await call('GET', '/whatsapp/status', null, g)).status === 403, 'a second company does not make a guest a real owner');
const cli = spawnSync(process.execPath, ['src/owner-link.js'], { env: { PATH: process.env.PATH, SQLITE_PATH: process.env.SQLITE_PATH, PUBLIC_URL: 'https://t.example/' }, encoding: 'utf8' });
ok(cli.status === 0 && !/Misafir/.test(cli.stdout), 'the owner link command knows only the real owner');
console.log('skip ok');
