// The database panel must stay closed to everyone but this machine. API=http://localhost:3100 node test/guard.mjs
import http from 'node:http';
const API = new URL(process.env.API || 'http://localhost:3000');
const hit = (path, headers = {}, method = 'POST', body = '{"sql":"select 1"}') => new Promise((res, rej) => {
  const r = http.request({ host: API.hostname, port: API.port, path, method, headers: { 'content-type': 'application/json', ...headers } }, x => { x.resume(); x.on('end', () => res(x.statusCode)); });
  r.on('error', rej); r.end(method === 'POST' ? body : undefined);
});
const ok = (c, m) => { if (!c) { console.error('FAIL:', m); process.exit(1); } console.log('ok  ', m); };
const q = '/phpmyadmin/api/query';
ok(await hit(q) === 200, 'panel works on this machine');
ok(await hit(q, { 'x-forwarded-for': '127.0.0.1' }) === 403, 'faked local address refused');
ok(await hit(q, { 'cf-connecting-ip': '1.2.3.4' }) === 403, 'tunnel traffic refused');
ok(await hit(q, { host: 'tasker.example.com' }) === 403, 'foreign host name refused');
for (const p of ['/%70hpmyadmin/api/query', '/phpmyadmin/api/%71uery']) ok([401, 403, 404].includes(await hit(p, { 'x-forwarded-for': '127.0.0.1' })), `encoded path refused: ${p}`);
ok(await hit('/phpmyadmin/api/download', { 'x-forwarded-for': '127.0.0.1' }, 'GET') === 403, 'database download refused');
let codes = [];
for (let i = 0; i < 18; i++) codes.push(await hit(i % 2 ? '/auth/verify' : '/auth/%76erify', { 'x-forwarded-for': '10.0.0.1' }, 'POST', '{"phone":"+994500000000","code":"000000"}'));
ok(codes.at(-1) === 429, 'login code guesses are limited, also with an encoded path');
