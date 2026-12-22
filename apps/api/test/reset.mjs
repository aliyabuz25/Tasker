// Starting over: only with the server's token, as often as asked, and with a copy of what was there.
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
const API = process.env.API, TOKEN = 'r'.repeat(40), dir = path.dirname(process.env.SQLITE_PATH);
const call = async (method, p, body, token) => {
  const r = await fetch(API + p, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
const reset = async (t, method = 'POST') => { const r = await fetch(API + '/auth/reset', { method, headers: t === undefined ? {} : { 'x-reset-token': t } }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
const ok = (cond, msg) => { if (!cond) { console.error('FAIL:', msg); process.exit(1); } console.log('ok  ', msg); };
const setup = n => call('POST', '/auth/setup-admin', { company_name: 'Firma ' + n, full_name: 'Admin ' + n, phone: '+90532000030' + n });
const backups = () => readdirSync(dir).filter(f => f.startsWith('backup-'));

const a = (await setup(1)).body, co = a.company.id;
await call('POST', `/companies/${co}/members`, { full_name: 'Isci', phone: '+905320000309', role: 'employee' }, a.token);
const pr = (await call('GET', `/projects?company_id=${co}`, null, a.token)).body[0].id;
ok((await call('POST', '/tasks', { project_id: pr, title: 'Kohne is' }, a.token)).status === 200, 'there is something to lose');
const key = (await call('GET', '/push/key')).body;
for (const t of [undefined, '', 'x', TOKEN + 'r', TOKEN.slice(1)]) ok((await reset(t)).status === 403, 'refused with a wrong token: ' + JSON.stringify(t)?.slice(0, 6));
ok((await reset(TOKEN, 'GET')).status !== 200, 'opening the address in a browser does nothing');
ok((await call('GET', '/auth/setup-status')).body.needs_setup === false && !backups().length, 'nothing changed so far');

const r = await reset(TOKEN);
ok(r.status === 200 && r.body.ok, 'the right token resets');
ok((await call('GET', '/auth/setup-status')).body.needs_setup === true, 'the first setup opens again');
const db = new DatabaseSync(process.env.SQLITE_PATH, { readOnly: true });
const full = db.prepare("select name from sqlite_master where type='table' and name not like 'sqlite_%' and name<>'app_kv'").all().filter(t => db.prepare(`select count(*) n from "${t.name}"`).get().n);
ok(!full.length, 'every table is empty');
const old = new DatabaseSync(path.join(dir, r.body.backup), { readOnly: true });
ok(old.prepare("select count(*) n from tasks where title='Kohne is'").get().n === 1 && old.prepare('select count(*) n from profiles').get().n === 2, 'the copy has the old data');
ok((statSync(path.join(dir, r.body.backup)).mode & 0o077) === 0, 'only the server can read the copy');
ok(!(await call('GET', '/me', null, a.token)).body.user, 'an old session has no account any more');
ok(JSON.stringify((await call('GET', '/push/key')).body) === JSON.stringify(key), 'the push keys stay');

const b = await setup(2);
ok(b.status === 200 && (await call('GET', '/me', null, b.body.token)).body.companies.length === 1, 'a new admin can start');
const again = await reset(TOKEN);
ok(again.status === 200 && (await call('GET', '/auth/setup-status')).body.needs_setup === true, 'the same token works again');
ok(again.body.backup !== r.body.backup && backups().length === 2, 'with a copy of its own');
ok((await setup(3)).status === 200 && (await reset('x')).status === 403 && (await call('GET', '/auth/setup-status')).body.needs_setup === false, 'a wrong token still does nothing');
