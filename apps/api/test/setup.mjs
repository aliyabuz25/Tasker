// First start with an empty system, and the way back in for an owner without WhatsApp. No code here connects to WhatsApp.
import { spawnSync } from 'node:child_process';
const API = process.env.API;
const call = async (method, path, body, token) => {
  const r = await fetch(API + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
const ok = (cond, msg) => { if (!cond) { console.error('FAIL:', msg); process.exit(1); } console.log('ok  ', msg); };
const cli = (...args) => { const r = spawnSync(process.execPath, ['src/owner-link.js', ...args], { env: { PATH: process.env.PATH, SQLITE_PATH: process.env.SQLITE_PATH, PUBLIC_URL: 'https://t.example/' }, encoding: 'utf8' }); return { code: r.status, out: r.stdout + r.stderr, token: r.stdout.match(/https:\/\/t\.example\/#invite=([\w-]+)/)?.[1] }; };
const enter = token => call('POST', '/auth/invite', { token, enter: true });

ok((await call('GET', '/auth/setup-status')).body.needs_setup === true, 'an empty system asks for the setup');
ok(cli().code === 1 && /no owner yet/i.test(cli().out), 'the command makes nothing while there is no owner');
const s = await call('POST', '/auth/setup-admin', { company_name: 'Firma', full_name: 'Ilk Admin', phone: '+905320000201' });
ok(s.status === 200 && s.body.token, 'the first person becomes the admin and is signed in');
ok((await call('GET', '/me', null, s.body.token)).body.companies[0].role === 'owner', 'as the owner of the company');
const wa = await call('GET', '/whatsapp/status', null, s.body.token);
ok(wa.status === 200 && wa.body.linked === false && wa.body.status === 'disconnected', 'the owner sees that no WhatsApp is linked');
ok((await call('GET', '/whatsapp/status')).status === 401 && (await call('POST', '/whatsapp/connect', {})).status === 401, 'nobody gets the QR without signing in');
ok((await call('GET', '/auth/setup-status')).body.needs_setup === false && (await call('POST', '/auth/setup-admin', { company_name: 'X2', full_name: 'Second', phone: '+905320000202' })).status === 403, 'the setup is closed after that');

ok((await fetch(API + '/auth/reset', { method: 'POST', headers: { 'x-reset-token': '' } })).status === 404, 'the reset address is closed when no token is set on the server');

const l = cli();
ok(l.code === 0 && l.token, 'a locked-out owner gets a link');
const r = await enter(l.token);
ok(r.status === 200 && r.body.user.full_name === 'Ilk Admin', 'the link signs the owner in');
ok((await enter(l.token)).status === 403, 'it works once');
ok(cli('+905320000203').code === 1, 'an unknown number is not added without a name');
ok(cli('123').code === 1, 'a bad number is refused');
const n = cli('0532 000 02 03', 'Yeni Admin'), e = await enter(n.token);
ok(e.status === 200 && (await call('GET', '/me', null, e.body.token)).body.companies[0].role === 'owner', 'a new number can be added as an owner');
ok(cli().code === 1 && /Several owners/.test(cli().out), 'with several owners it asks which one');
ok(cli('+905320000203').token && !/Added/.test(cli('+905320000203').out), 'an existing owner is not added again');
const last = cli('+905320000203').token, id = e.body.user.id, co = (await call('GET', '/me', null, s.body.token)).body.companies[0].id;
await call('DELETE', `/companies/${co}/members/${id}`, null, s.body.token);
ok((await enter(last)).status === 403, 'a link of a removed owner is dead');
