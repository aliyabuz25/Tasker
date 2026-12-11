// Run against a running API: API=http://localhost:3000 node test/smoke.mjs
// Needs the server's log to read OTP codes, so it passes OTP via TEST_OTP_FILE-free approach:
// the server prints "DEV OTP for <phone>: <code>" to stdout; set OTP_LOG to that log file path.
import fs from 'node:fs';
const API = process.env.API || 'http://localhost:3000';
const LOG = process.env.OTP_LOG;
const call = async (method, path, body, token) => {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  return { status: r.status, body: j };
};
const ok = (cond, msg) => { if (!cond) { console.error('FAIL:', msg); process.exit(1); } console.log('ok  ', msg); };
const otp = phone => { const m = [...fs.readFileSync(LOG, 'utf8').matchAll(new RegExp('DEV OTP for ' + phone.replace('+', '\\+') + ': (\\d+)', 'g'))]; return m.at(-1)[1]; };
const login = async (phone, name) => { await call('POST', '/auth/request', { phone }); await new Promise(r => setTimeout(r, 200));
  const r = await call('POST', '/auth/verify', { phone, code: otp(phone), full_name: name }); return r.body; };

const sfx = Date.now().toString().slice(-6);
const ali = await login('+99450' + sfx + '1', 'Ali'), resad = await login('+99450' + sfx + '2', 'Resad'), leyla = await login('+99450' + sfx + '3', 'Leyla');
ok(ali.token && resad.token, 'login works');
ok((await call('GET', '/me')).status === 401, 'no token -> 401');

const co = (await call('POST', '/companies', { name: 'Test Co' }, ali.token)).body;
const br = (await call('POST', `/companies/${co.id}/branches`, { name: 'Baki' }, ali.token)).body;
for (const u of [resad, leyla]) await call('POST', `/companies/${co.id}/members`, { phone: u.user.phone, role: 'employee', branch_id: br.id }, ali.token);
ok((await call('GET', `/companies/${co.id}/members`, null, ali.token)).body.length === 3, '3 members');
ok((await call('POST', `/companies/${co.id}/members`, { phone: '+1999' }, resad.token)).status === 403, 'employee cannot add members');

const pr = (await call('POST', '/projects', { company_id: co.id, name: 'Depo' }, ali.token)).body;
const t = (await call('POST', '/tasks', { project_id: pr.id, title: 'Depo sayimi', assignees: [resad.user.id], due_at: new Date(Date.now() + 864e5).toISOString() }, ali.token)).body;
ok(t.id, 'task created');
const sub = (await call('POST', '/tasks', { project_id: pr.id, parent_task_id: t.id, title: 'Raf A', assignees: [leyla.user.id] }, resad.token)).body;
ok(sub.parent_task_id === t.id, 'subtask created by an assignee');
ok((await call('GET', '/tasks?mine=1', null, resad.token)).body.some(x => x.id === t.id), "Resad sees task in 'mine'");
ok((await call('POST', `/tasks/${t.id}/handoff`, { to: leyla.user.id }, ali.token)).status === 403, 'non-assignee cannot hand off');
ok((await call('POST', `/tasks/${t.id}/handoff`, { to: leyla.user.id }, resad.token)).status === 200, 'handoff works');
await call('PATCH', `/tasks/${t.id}`, { status: 'done' }, leyla.token);
const ev = (await call('GET', `/tasks/${t.id}/events`, null, ali.token)).body.map(e => e.type);
ok(['created', 'subtask_added', 'assigned', 'handed_off', 'status_changed'].every(x => ev.includes(x)), 'history: ' + ev.join(','));
const stranger = await login('+99451' + sfx + '9', 'Stranger');
ok((await call('GET', `/tasks/${t.id}`, null, stranger.token)).status === 404, 'outsider cannot see task');
ok((await call('POST', '/reminders', { task_id: t.id, remind_at: new Date(Date.now() + 36e5).toISOString(), note: 'x' }, resad.token)).status === 200, 'reminder created');
ok((await call('POST', '/messages', { body: 'merhaba' }, ali.token)).status === 200, 'chat message stored');
console.log('ALL PASSED');
