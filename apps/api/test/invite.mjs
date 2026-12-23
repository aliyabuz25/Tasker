// One-time sign-in links: no code needed, but only for the right person, made by the right person, once.
const API = process.env.API;
const call = async (method, path, body, token) => {
  const r = await fetch(API + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
const ok = (cond, msg) => { if (!cond) { console.error('FAIL:', msg); process.exit(1); } console.log('ok  ', msg); };
const login = async (phone, name) => (await call('POST', '/auth/verify', { phone, code: '000000', full_name: name })).body.token;
const a = await login('+905320000001', 'Owner A'), co = (await call('POST', '/companies', { name: 'Firma A' }, a)).body;
const add = async (n, role = 'employee', c = co, t = a) => (await call('POST', `/companies/${c.id}/members`, { full_name: 'P' + n, phone: '+90532000000' + n, role }, t)).body;
const emp = await add(2), emp2 = await add(3), mgr = await add(4, 'manager'), own2 = await add(5, 'owner');
const inv = (u, t = a, c = co) => call('POST', `/companies/${c.id}/members/${u.id}/invite`, {}, t);
const use = (token, enter = true) => call('POST', '/auth/invite', { token, enter });

const l = (await inv(emp)).body.token;
ok((await use(l, false)).body.full_name === 'P2' && !(await use(l, false)).body.token, 'looking at a link shows the name and does not use it up');
const s = await use(l);
ok(s.status === 200 && (await call('GET', '/me', null, s.body.token)).body.user.id === emp.id, 'the link signs that person in without a code');
ok((await use(l)).status === 403, 'a link works once');
const old = (await inv(emp2)).body.token, fresh = (await inv(emp2)).body.token;
ok((await use(old)).status === 403 && (await use(fresh)).status === 200, 'a new link replaces the old one');
for (const t of ['', null, 'x', { a: 1 }]) ok((await use(t)).status === 403, 'a made-up link is refused: ' + JSON.stringify(t));
ok((await inv(emp2, s.body.token)).status === 403, 'an employee cannot make links');
const tm = await login('+905320000004');
ok((await inv(emp2, tm)).status === 200, 'a manager can invite an employee');
const me = (await call('GET', '/me', null, a)).body.user;
ok((await inv(me, tm)).status === 403 && (await inv(own2, tm)).status === 403, 'a manager cannot make a link into an owner account');
for (const [t, u, who] of [[a, me, 'an owner'], [tm, mgr, 'a manager']]) {
  const r = await inv(u, t), left = new Date(r.body.expires_at) - Date.now();
  ok(r.status === 200 && left > 0 && left <= 3600e3, who + ' can make a link for themselves, for at most an hour');
  const own = await use(r.body.token);
  ok(own.status === 200 && (await call('GET', '/me', null, own.body.token)).body.user.id === u.id, who + "'s own link opens their own account");
  ok((await use(r.body.token)).status === 403, who + "'s own link works once");
}
await add(6);
const e6 = await login('+905320000006'), e6me = (await call('GET', '/me', null, e6)).body.user;
ok((await inv(e6me, e6)).status === 403, 'an employee cannot make a link for themselves');
const mine = (await inv(mgr, tm)).body.token;
await add(4, 'employee');
ok((await use(mine)).status === 403, "a manager's own link dies when they become an employee");
await add(4, 'manager');
ok((await inv(emp2, null)).status === 401, 'no link without signing in');
const pend = (await inv(emp2, tm)).body.token;
await add(3, 'owner');
ok((await use(pend)).status === 403, "a manager's link dies when the person becomes an owner");
const gone = (await inv(emp)).body.token;
await call('DELETE', `/companies/${co.id}/members/${emp.id}`, null, a);
ok((await use(gone)).status === 403, 'a removed person cannot use a link');
const b = await login('+905320000009', 'Owner B'), coB = (await call('POST', '/companies', { name: 'Firma B' }, b)).body;
await add(1, 'employee', coB, b);
ok((await inv(me, b, coB)).status === 403, "another company cannot add an owner's number and get into that account");
