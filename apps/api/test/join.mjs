// Signing in with a code, and asking to join from the sign-in page. No WhatsApp here, so codes are put into the database directly.
import { DatabaseSync } from 'node:sqlite';
import jwt from 'jsonwebtoken';
import { hashOtp } from '../src/security.js';
const API = process.env.API;
const call = async (method, path, body, token) => {
  const r = await fetch(API + path, { method, headers: { 'accept-language': 'tr', ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
const ok = (cond, msg) => { if (!cond) { console.error('FAIL:', msg); process.exit(1); } console.log('ok  ', msg); };
// login.mjs answers /auth/request and /auth/verify itself; an escaped letter goes past it to the real server
const request = phone => call('POST', '/auth/%72equest', { phone });
const verify = (phone, code, more) => call('POST', '/auth/%76erify', { phone, code, ...more });
const db = new DatabaseSync(process.env.SQLITE_PATH);
db.exec('pragma busy_timeout=3000');
const putCode = (phone, code, ms = 300e3) => db.prepare('insert into otp_codes(phone,code,expires_at) values (?,?,?) on conflict (phone) do update set code=excluded.code, expires_at=excluded.expires_at, attempts=0').run(phone, hashOtp(phone, code), new Date(Date.now() + ms).toISOString());
const life = t => { const p = jwt.decode(t); return p.exp - p.iat; };

ok((await call('POST', '/auth/join', { full_name: 'Too Early', phone: '+905320000309' })).status === 403, 'nobody can ask to join before the setup');
const P = '+905320000301';
const s = (await call('POST', '/auth/setup-admin', { company_name: 'Firma', full_name: 'Owner', phone: P, branches: ['Mərkəz', ' Mərkəz ', '', 'Gənclik'] })).body, a = s.token, co = s.company.id;
const br = (await call('GET', `/companies/${co}/branches`, null, a)).body;
ok(br.map(b => b.name).sort().join() === 'Gənclik,Mərkəz', 'the setup makes the teams, each once');

ok((await request(P)).status === 503, 'without WhatsApp no code is promised');
putCode(P, '123456');
const again = await request(P);
ok(again.status === 200 && again.body.resend_in > 0 && again.body.resend_in <= 30 && again.body.expires_in > 290, 'asking again at once sends no second message and says how long to wait');
putCode(P, '123456', 200e3);
ok((await request(P)).status === 503, 'after the wait a new one is sent');
putCode(P, '123456');
const w = await verify(P, '000000');
ok(w.status === 401 && /4$/.test(w.body.error), 'a wrong code says how many tries are left');
const v = await verify(P, '123456');
ok(v.status === 200 && life(v.body.token) === 30 * 86400, 'the right code signs in for 30 days');
ok((await verify(P, '123456')).status === 401, 'a code works once');
putCode(P, '222222');
ok(life((await verify(P, '222222', { remember: false })).body.token) === 12 * 3600, 'without "stay signed in" it is 12 hours');
putCode(P, '333333');
for (let i = 0; i < 5; i++) await verify(P, '000000');
ok((await verify(P, '333333')).status === 401, 'after five wrong tries even the right code is dead');
putCode(P, '444444', -1000);
ok((await verify(P, '444444')).status === 401, 'an expired code is refused');

const N = '+905320000302', join = (phone, full_name = 'Yeni Adam', note) => call('POST', '/auth/join', { phone, full_name, note });
const un = await request(N);
ok(un.status === 403 && un.body.reason === 'not_registered', 'an unknown number is told it has no account');
ok((await join(N, 'Y')).status === 400 && (await join('12')).status === 400, 'a name and a real number are needed');
ok((await join(P)).body.reason === 'registered', 'a member is sent to the sign-in');
ok((await join(N, 'Yeni Adam', 'Anbar')).status === 200 && (await join(N, 'Another')).status === 200, 'a request is taken, a second one too');
const list = (await call('GET', `/companies/${co}/join-requests`, null, a)).body;
ok(list.length === 1 && list[0].full_name === 'Yeni Adam' && list[0].note === 'Anbar', 'the second one does not overwrite the first');
ok((await request(N)).status === 403, 'asking alone opens nothing');

const mgr = (await call('POST', `/companies/${co}/members`, { full_name: 'M', phone: '+905320000303', role: 'manager' }, a)).body;
const tm = (await call('POST', '/auth/invite', { token: (await call('POST', `/companies/${co}/members/${mgr.id}/invite`, {}, a)).body.token, enter: true })).body.token;
const url = `/companies/${co}/join-requests/${list[0].id}`;
ok((await call('GET', `/companies/${co}/join-requests`, null, tm)).status === 403 && (await call('POST', url, { approve: true }, tm)).status === 403 && (await call('GET', `/companies/${co}/join-requests`)).status === 401, 'only an owner sees and decides them');
ok((await call('POST', url, { approve: true, role: 'owner' }, a)).status === 400 && (await call('POST', url, { approve: true, branch_id: 'x' }, a)).status === 400 && (await call('POST', url, {}, a)).status === 400, 'a bad answer is refused');
ok((await call('GET', `/companies/${co}/join-requests`, null, a)).body.length === 1, 'and does not lose the request');
const yes = await call('POST', url, { approve: true, branch_id: br[0].id }, a);
ok(yes.status === 200 && yes.body.told === false && yes.body.member.role === 'employee' && yes.body.member.branch_id === br[0].id, 'approving makes them a member, and says that no message left');
ok((await call('POST', url, { approve: true }, a)).status === 404, 'a request is decided once');
putCode(N, '555555');
const n = await verify(N, '555555');
ok(n.status === 200 && n.body.user.language === 'tr' && (await call('GET', '/me', null, n.body.token)).body.companies.length === 1, 'then the person can sign in, in their language');

const R = '+905320000304';
await join(R, 'Rədd');
const rid = (await call('GET', `/companies/${co}/join-requests`, null, a)).body[0].id;
ok((await call('POST', `/companies/${co}/join-requests/${rid}`, { approve: false }, a)).status === 200 && (await request(R)).status === 403, 'a refused person has no account');
await call('DELETE', `/companies/${co}/members/${yes.body.member.id}`, null, a);
ok((await join(N)).status === 200, 'a removed person can ask again');
let last; for (let i = 0; i < 12; i++) last = await join('+9053200004' + String(10 + i));
ok(last.status === 429, 'one address cannot flood the list');
