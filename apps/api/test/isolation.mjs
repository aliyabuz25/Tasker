// Cross-company isolation, employee visibility and role checks (L-006, L-009). Needs DEV_SHOW_OTP=1.
// API=http://localhost:3100 node test/isolation.mjs
const API = process.env.API || 'http://localhost:3000';
const call = async (method, path, body, token) => {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
const ok = (cond, msg) => { if (!cond) { console.error('FAIL:', msg); process.exit(1); } console.log('ok  ', msg); };
const login = async (phone, name) => {
  const { body } = await call('POST', '/auth/request', { phone });
  return (await call('POST', '/auth/verify', { phone, code: body.dev_code, full_name: name })).body.token;
};
const sfx = Date.now().toString().slice(-6), ph = n => '+99450' + sfx + n;

// company A: owner, two branches, two employees, one manager
const a = await login(ph(1), 'Owner A');
const coA = (await call('POST', '/companies', { name: 'Iso A ' + sfx }, a)).body;
const b1 = (await call('POST', `/companies/${coA.id}/branches`, { name: 'B1' }, a)).body;
const b2 = (await call('POST', `/companies/${coA.id}/branches`, { name: 'B2' }, a)).body;
const e1 = (await call('POST', `/companies/${coA.id}/members`, { full_name: 'Elvin One', phone: ph(2), branch_id: b1.id }, a)).body;
const e2 = (await call('POST', `/companies/${coA.id}/members`, { full_name: 'Elvin Two', phone: ph(3), branch_id: b1.id }, a)).body;
const e3 = (await call('POST', `/companies/${coA.id}/members`, { full_name: 'Elvin Three', phone: ph(4), branch_id: b2.id }, a)).body;
const mgr = (await call('POST', `/companies/${coA.id}/members`, { full_name: 'Manager', phone: ph(5), role: 'manager' }, a)).body;
const pr = (await call('POST', '/projects', { company_id: coA.id, name: 'P' }, a)).body;
const mk = async (title, assignees) => (await call('POST', '/tasks', { project_id: pr.id, title, assignees }, a)).body;
const tE1 = await mk('for e1', [e1.id]), tE2 = await mk('for e2', [e2.id]), tE3 = await mk('for e3', [e3.id]), tNone = await mk('nobody', []);

// company B: another owner with an AI key
const b = await login(ph(6), 'Owner B');
const coB = (await call('POST', '/companies', { name: 'Iso B ' + sfx }, b)).body;
await call('PUT', `/companies/${coB.id}/ai`, { provider: 'anthropic', api_key: 'sk-ant-isolation-test-key-000000', model: 'x' }, b);

// cross-company reads/writes are refused
ok((await call('GET', `/tasks/${tE1.id}`, null, b)).status === 404, 'B cannot read A task');
ok((await call('PATCH', `/tasks/${tE1.id}`, { status: 'done' }, b)).status === 404, 'B cannot change A task');
ok((await call('GET', `/tasks/${tE1.id}/events`, null, b)).status === 404, 'B cannot read A history');
ok(!(await call('GET', '/tasks', null, b)).body.some(t => t.company_id === coA.id), 'B task list has no A tasks');
ok((await call('GET', `/companies/${coA.id}/members`, null, b)).status === 404, 'B cannot list A members');
ok((await call('POST', `/companies/${coA.id}/members`, { full_name: 'x', phone: ph(7) }, b)).status === 403, 'B cannot add A members');
ok((await call('GET', `/companies/${coB.id}/ai`, null, a)).status === 404, 'A cannot read B AI settings');
ok((await call('POST', `/companies/${coB.id}/ai/test`, {}, a)).status === 404, 'A cannot test with B key');
const aiB = (await call('GET', `/companies/${coB.id}/ai`, null, b)).body;
ok(aiB.has_key && !JSON.stringify(aiB).includes('isolation-test-key'), 'owner sees only a masked key');
ok((await call('POST', '/projects', { company_id: coA.id, name: 'x', branch_id: b1.id }, b)).status === 403, 'B cannot create project in A');

// employee visibility
const t1 = await login(ph(2), 'x'), t3 = await login(ph(4), 'x'), tm = await login(ph(5), 'x');
const ids = async tok => (await call('GET', '/tasks', null, tok)).body.map(t => t.id);
const v1 = await ids(t1);
ok(v1.includes(tE1.id) && v1.includes(tE2.id), 'employee sees own and same-branch tasks');
ok(!v1.includes(tE3.id) && !v1.includes(tNone.id), 'employee does not see other-branch or unassigned tasks');
ok((await call('GET', `/tasks/${tE3.id}`, null, t1)).status === 404, 'employee cannot open other-branch task');
ok((await ids(t3)).join() === tE3.id, 'B2 employee sees only own task');
ok((await ids(tm)).length === 4 && (await ids(a)).length === 4, 'manager and owner see all');

// roles
ok((await call('POST', `/companies/${coA.id}/members`, { full_name: 'Sneaky', phone: ph(8), role: 'owner' }, tm)).status === 403, 'manager cannot add an owner');
ok((await call('POST', `/companies/${coA.id}/members`, { full_name: 'Elvin One', phone: ph(2), role: 'owner' }, t1)).status === 403, 'employee cannot promote self');
ok((await call('POST', `/companies/${coA.id}/members`, { full_name: 'x', phone: ph(9), branch_id: (await call('POST', `/companies/${coB.id}/branches`, { name: 'BB' }, b)).body.id }, a)).status === 400, 'foreign branch id refused');
console.log('ALL PASSED');
