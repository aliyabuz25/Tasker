// Who is online: colleagues see it at once, strangers never.
import { createRequire } from 'node:module';
const { io } = createRequire(new URL('../../web/package.json', import.meta.url))('socket.io-client');
const { API } = process.env;
const call = async (method, path, body, token) => {
  const r = await fetch(API + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
const ok = (cond, msg) => { if (!cond) { console.error('FAIL:', msg); process.exit(1); } console.log('ok  ', msg); };
const login = async (phone, name) => (await call('POST', '/auth/verify', { phone, code: '000000', full_name: name })).body;
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async f => { for (let i = 0; i < 100 && !f(); i++) await wait(30); return Boolean(f()); };
const open = async token => {
  const s = io(API, { auth: { token }, transports: ['websocket'], forceNew: true, reconnection: false });
  const page = { s, log: [], list: null, last: id => page.log.filter(p => p.id === id).at(-1)?.online };
  s.on('presence', p => page.log.push(p)); s.on('online', l => { page.list = l; });
  await new Promise((r, no) => { s.on('connect', r); s.on('connect_error', no); });
  return page;
};
const ask = async p => { p.list = null; p.s.emit('online'); await until(() => p.list); return p.list; };

const { token: a, user } = await login('+905320000911', 'Ali');
const co = (await call('POST', '/companies', { name: 'Presence' }, a)).body;
const ayse = (await call('POST', `/companies/${co.id}/members`, { full_name: 'Ayşe Kaya', phone: '+905320000912' }, a)).body;
const tA = (await login('+905320000912')).token;
const { token: x, user: stranger } = await login('+905320000919', 'Yabancı'); await call('POST', '/companies', { name: 'Başka' }, x);

const A = await open(a), X = await open(x);
ok((await ask(A)).join() === user.id, 'the list has only colleagues, not a stranger who is online');
const B = await open(tA);
ok(await until(() => A.last(ayse.id) === true), 'a colleague coming online is told at once');
ok((await ask(B)).length === 2, 'the newcomer sees who is there');
const B2 = await open(tA);
B.s.disconnect(); await wait(800);
ok(A.last(ayse.id) === true, 'still online while a second page is open');
B2.s.disconnect();
ok(await until(() => A.last(ayse.id) === false) && (await ask(A)).length === 1, 'offline after the last page closes');
ok(!X.log.some(p => p.id !== stranger.id) && (await ask(X)).join() === stranger.id, 'a stranger hears nothing about them');
const B3 = await open(tA); await until(() => A.last(ayse.id) === true);
await call('DELETE', `/companies/${co.id}/members/${ayse.id}`, null, a);
ok((await ask(B3)).length === 0 && (await ask(A)).join() === user.id, 'somebody removed from the company sees nobody and is not seen');
ok(await open('bad').then(() => false, () => true), 'no list without signing in');
process.exit(0);
