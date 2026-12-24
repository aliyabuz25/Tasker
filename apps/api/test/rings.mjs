// An alarm that has rung stays open until its person answers it, on whichever device.
import { DatabaseSync } from 'node:sqlite';
import { io } from '../../web/node_modules/socket.io-client/build/esm-debug/index.js';
import jwt from 'jsonwebtoken';
const API = process.env.API;
const call = async (method, path, body, token) => {
  const r = await fetch(API + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
const ok = (cond, msg) => { if (!cond) { console.error('FAIL:', msg); process.exit(1); } console.log('ok  ', msg); };
setInterval(() => {}, 50);   // Node 26 under load: an idle test process with open sockets may sleep through its own request until the next socket ping (25 s)
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, ms = 8000) => { for (const t = Date.now(); Date.now() - t < ms; await wait(60)) { const x = await f(); if (x) return x; } return null; };
const soon = (ms = 150) => new Date(Date.now() + ms).toISOString(), at = h => new Date(Date.now() + h * 3600e3).toISOString();
const login = async (phone, name) => (await call('POST', '/auth/verify', { phone, code: '000000', full_name: name })).body;
const { token: a } = await login('+905320000401', 'Ali');
const co = (await call('POST', '/companies', { name: 'Rings' }, a)).body;
const ayse = (await call('POST', `/companies/${co.id}/members`, { full_name: 'Ayşe', phone: '+905320000402' }, a)).body;
const { token: b } = await login('+905320000402');
const pr = (await call('GET', `/projects?company_id=${co.id}`, null, a)).body[0] || (await call('POST', '/projects', { company_id: co.id, name: 'P' }, a)).body;
const db = new DatabaseSync(process.env.SQLITE_PATH); db.exec('pragma busy_timeout=3000');
const heard = [], off = [], news = [];
const sock = io(API, { auth: { token: b }, transports: ['websocket'] }), sockA = io(API, { auth: { token: a }, transports: ['websocket'] });
sock.on('alarm', x => heard.push(x)); sock.on('alarm-off', x => off.push(x)); sockA.on('assigned', x => news.push(x));
await until(() => sock.connected && sockA.connected);
const post = (x, t = b) => call('POST', '/reminders', x, t), ringing = async (t = b) => (await call('GET', '/reminders/ringing', null, t)).body;
const answer = (id, x, t = b) => call('POST', `/reminders/${id}/answer`, x, t);

// seen
const t0 = Date.now();
await post({ note: 'Su iç', remind_at: soon(), sound: 'urgent' });
const t1 = Date.now();
const one = await until(() => heard[0]);
if (!one || one.nag !== false || Date.now() - t0 >= 5000) console.error(`rings after ${Date.now() - t0} ms (the request took ${t1 - t0} ms), nag ${one?.nag}`);
ok(one && one.title === 'Su iç' && one.sound === 'urgent' && one.nag === false && Date.now() - t0 < 5000, 'it rings on time, with its own sound');
ok((await ringing()).length === 1 && (await ringing(a)).length === 0, 'it stays open for its person only');
ok((await answer(one.ring, { action: 'ok' }, a)).status === 404 && (await answer(one.ring, { action: 'x' })).status === 400, 'nobody else answers it, and only with a known answer');
await answer(one.ring, { action: 'ok' });
ok((await ringing()).length === 0 && await until(() => off.some(x => x.rings.includes(one.ring))), 'seen: it closes on every device');
await wait(1500);
ok(heard.length === 1, 'an ordinary one rings once');

// later
await post({ note: 'Zəng', remind_at: soon(), nag: true, sound: 'chime' });
const z = await until(() => heard[1]);
ok((await answer(z.ring, { action: 'snooze', minutes: -1 })).status === 400 && (await answer(z.ring, { action: 'snooze', until: at(24 * 40) })).status === 400 && (await ringing()).length === 1, 'a bad time does not lose it');
ok((await answer(z.ring, { action: 'snooze', minutes: 10 })).status === 200 && (await answer(z.ring, { action: 'snooze', minutes: 10 })).body.already, 'put off once, although two devices answer');
const next = (await call('GET', '/reminders', null, b)).body;
ok(next.length === 1 && next[0].nag === 1 && next[0].sound === 'chime' && Math.abs(new Date(next[0].remind_at) - Date.now() - 600e3) < 5000 && (await ringing()).length === 0, 'it comes back in ten minutes, ringing the same way');
await call('DELETE', `/reminders/${next[0].id}?all=1`, null, b);

// until answered
heard.length = 0;
await post({ note: 'Qapını bağla', user_ids: [ayse.id], remind_at: soon(), nag: true }, a);
ok(await until(() => heard.length >= 3), 'an insistent one rings again and again');
ok(new Set(heard.map(x => x.ring)).size === 1 && heard[2].n === 3 && (await call('GET', '/messages', null, b)).body.filter(m => /Qapını bağla/.test(m.body)).length === 1, 'the same one, with one line in the chat');
ok(await until(() => news.some(x => /Ayşe.*Qapını bağla/.test(x.title)), 12000), 'nobody answers: its author is told');
await wait(1500);
ok(heard.length === 6 && news.filter(x => /Qapını/.test(x.title)).length === 1 && (await ringing()).length === 1, 'then it is quiet, but still open');
await answer(heard[0].ring, { action: 'ok' });

// a task: done from the alarm
heard.length = 0;
const task = (await call('POST', '/tasks', { project_id: pr.id, title: 'Sayım', assignees: [ayse.id], due_at: new Date(Date.now() + 60e3 + 400).toISOString(), alarms: [{ offset_min: -1, nag: true, sound: 'urgent' }, { offset_min: 0 }] }, a)).body;
const s = await until(() => heard[0]);
ok(s?.task_id === task.id && s.nag && s.sound === 'urgent', 'an alarm of the task form keeps its sound and insistence');
ok((await answer(s.ring, { action: 'done' })).status === 200 && (await call('GET', `/tasks/${task.id}`, null, a)).body.status === 'done' && (await call('GET', `/reminders?task_id=${task.id}`, null, a)).body.length === 0, 'done from the alarm: the task is done and rings no more');
const n = heard.length; await wait(1500);
ok(heard.length === n, 'no more rings after that');

// buttons of a notification
heard.length = 0;
await post({ note: 'Push', remind_at: soon() });
const p = await until(() => heard[0]);
const key = (rid, secret = process.env.JWT_SECRET + ':ring') => jwt.sign({ sub: ayse.id, rid }, secret, { expiresIn: '1d' });
ok((await call('POST', '/ring', { token: b, action: 'ok' })).status === 401 && (await call('POST', '/ring', { token: key(p.ring, process.env.JWT_SECRET), action: 'ok' })).status === 401 && (await call('POST', '/ring', {})).status === 401, 'a session is no key for a notification');
ok((await call('GET', '/me', null, key(p.ring))).status === 401, 'and the key of a notification opens no account');
ok((await call('POST', '/ring', { token: key(p.ring), action: 'ok' })).status === 200 && (await ringing()).length === 0, 'answered on the notification, without a session');

// style of a task
const later = (await call('POST', '/tasks', { project_id: pr.id, title: 'Uzaq', assignees: [ayse.id], due_at: at(48), repeat: { every: 'day', interval: 1 }, alarms: [{ offset_min: -30 }] }, a)).body;
const styles = () => db.prepare("select r.sound, r.nag from reminders r join tasks t on t.id=r.task_id where t.title='Uzaq'").all();
ok((await call('PUT', `/tasks/${later.id}/alarm-style`, { sound: 'silent', nag: true, scope: 'all' }, a)).body.changed > 10 && styles().every(x => x.sound === 'silent' && x.nag === 1), 'the way of ringing changes for the whole series');
await post({ task_id: later.id, remind_at: at(40), user_ids: [ayse.id] }, a);
ok(styles().every(x => x.sound === 'silent' && x.nag === 1), 'a reminder added later rings like the others');

// after a pause of the server
heard.length = 0;
const ins = db.prepare("insert into reminders(id,user_id,created_by,note,remind_at,series) values (?,?,?,'Hər saat',?,'S')");
db.exec('begin immediate'); for (let i = 5; i > 0; i--) ins.run('late' + i, ayse.id, ayse.id, at(-i)); db.exec('commit');
await until(() => heard.length); await wait(900);
ok(heard.length === 1 && heard[0].ring === 'late1' && (await ringing()).length === 1, 'five missed hours ring once, with the latest');
sock.close(); sockA.close();
// the same reminder set twice from the chat rings once
const say = async () => { const c = (await call('POST', '/messages', { body: 'sabah saat 9-da dərman içməyi xatırlat', chat_id: 'new' }, b)).body.find(m => m.proposal); return call('POST', `/messages/${c.id}/confirm`, {}, b); };
const twice = [await say(), await say()];
const same = db.prepare("select count(*) n from reminders where sent_at is null and task_id is null and note like '%ərman%'").get().n;
ok(twice.every(r => r.status === 200) && same === 1, 'the same words at the same minute are kept once');
process.exit(0);
