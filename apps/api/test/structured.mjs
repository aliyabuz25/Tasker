// E2E for the Structured-inspired features: subtasks from a list (L-024), time conflict warning (L-025),
// Replan with four actions, chat card and postponement count (L-042/L-043).
// API=http://localhost:3100 node test/structured.mjs  (needs DEV_SHOW_OTP=1)
const API = process.env.API || 'http://localhost:3000';
const call = async (method, path, body, token) => {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
const ok = (cond, msg) => { if (!cond) { console.error('FAIL:', msg); process.exit(1); } console.log('ok  ', msg); };
const login = async (phone, name) => {
  const { body } = await call('POST', '/auth/request', { phone });
  return (await call('POST', '/auth/verify', { phone, code: body.dev_code, full_name: name })).body;
};
const sfx = Date.now().toString().slice(-6);
const ali = await login('+99477' + sfx + '1', 'Əli');
const co = (await call('POST', '/companies', { name: 'Structured Test ' + sfx }, ali.token)).body;
const resad = (await call('POST', `/companies/${co.id}/members`, { full_name: 'Rəşad Məmmədov', phone: '+99477' + sfx + '2' }, ali.token)).body;
const rid = resad.user_id || resad.id;
const rTok = (await login(resad.phone || '+99477' + sfx + '2', 'x')).token;

// L-024: a list for one job → one task with subtasks
let r = await call('POST', '/messages', { body: 'Rəşad sabah 16:00 açılışa hazırlaşsın:\n- vitrini sil\n- kassanı aç\n- işıqları yoxla' }, ali.token);
let card = r.body[1];
ok(r.body.length === 2 && card.proposal.subtasks?.length === 3, 'list message → one card with 3 subtasks');
ok(JSON.stringify(card.proposal.assignee_ids) === JSON.stringify([rid]), 'card assigned to Rəşad');
let c = await call('POST', `/messages/${card.id}/confirm`, { subtasks: ['vitrini sil', 'kassanı aç', 'işıqları yoxla', 'qapını aç'] }, ali.token);
ok(c.status === 200 && /4 addım/.test(c.body.message.body), 'card edit can add a subtask; chat line says 4 steps');
const parentId = c.body.task.id;
let list = (await call('GET', '/tasks', null, ali.token)).body;
ok(list.length === 1 && list[0].sub_total === 4 && list[0].sub_done === 0, 'board lists only the parent, with 0/4 progress');
const det = (await call('GET', `/tasks/${parentId}`, null, ali.token)).body;
ok(det.subtasks.length === 4, 'task detail returns 4 subtasks');
ok((await call('PATCH', `/tasks/${det.subtasks[0].id}`, { status: 'done' }, rTok)).status === 200, 'the assignee can tick a subtask');
ok((await call('GET', '/tasks', null, ali.token)).body[0].sub_done === 1, 'progress becomes 1/4');

// L-025: same person, within an hour → warning on the new card
r = await call('POST', '/messages', { body: 'Rəşad sabah 16:30 hesabat göndərsin' }, ali.token);
ok(r.body[1].proposal.conflicts?.length === 1 && r.body[1].proposal.conflicts[0].task_id === parentId, 'conflict warning names the 16:00 task');
await call('POST', `/messages/${r.body[1].id}/reject`, {}, ali.token);
r = await call('POST', '/messages', { body: 'Rəşad sabah 11:00 zəng etsin' }, ali.token);
ok(!r.body[1].proposal.conflicts?.length, 'no warning five hours apart');
await call('POST', `/messages/${r.body[1].id}/reject`, {}, ali.token);

// conflict by length: a 3-hour task at 16:00 overlaps an 18:00 one even though they start 2 h apart
const long = await call('POST', '/messages', { body: 'Rəşad sabah 20:00 inventar' }, ali.token);
const lc = await call('POST', `/messages/${long.body[1].id}/confirm`, { duration_min: 180 }, ali.token);
ok(lc.body.task.duration_min === 180, 'task confirmed with a 3 h length');
r = await call('POST', '/messages', { body: 'Rəşad sabah 22:00 zəng etsin' }, ali.token);
ok(r.body[1].proposal.conflicts?.some(x => x.task_id === lc.body.task.id), 'overlap by length warns (starts 2 h apart)');
await call('POST', `/messages/${r.body[1].id}/reject`, {}, ali.token);
r = await call('POST', '/messages', { body: 'Rəşad sabah 23:30 zəng etsin' }, ali.token);
ok(!r.body[1].proposal.conflicts?.some(x => x.task_id === lc.body.task.id), 'no warning after the task has ended');
await call('POST', `/messages/${r.body[1].id}/reject`, {}, ali.token);

// L-042: Replan
r = await call('POST', '/messages', { body: 'gecikənlər' }, ali.token);
ok(!r.body[1].proposal && /yoxdur/.test(r.body[1].body), '"gecikənlər" with nothing late → short reply');
const pr = (await call('GET', `/projects?company_id=${co.id}`, null, ali.token)).body[0];
const past = h => new Date(Date.now() - h * 3600e3).toISOString();
const mk = async (title, h) => (await call('POST', '/tasks', { project_id: pr.id, title, due_at: past(h), assignees: [rid] }, ali.token)).body;
const [a, b, d, e] = [await mk('Kassa hesabatı', 3), await mk('Rəf etiketləri', 5), await mk('Köhnə sifariş', 7), await mk('Anbar sayımı', 26)];
const own = (await call('POST', '/tasks', { project_id: pr.id, title: 'Sahibin işi', due_at: past(2) }, ali.token)).body;
await call('POST', '/reminders', { task_id: a.id, user_id: rid, remind_at: new Date(Date.now() + 3600e3).toISOString(), note: 'x' }, ali.token);
r = await call('POST', '/messages', { body: 'Gecikənləri göstər' }, ali.token);
card = r.body[1];
ok(card.proposal?.kind === 'replan' && card.proposal.items.length === 5, 'owner gets a Replan card with all 5 late tasks');
const rr = (await call('POST', '/messages', { body: 'gecikənlər' }, rTok)).body[1];
ok(rr.proposal.items.length === 4 && !rr.proposal.items.some(x => x.id === own.id), "employee's card has only their own 4 tasks");
ok((await call('POST', `/tasks/${own.id}/replan`, { action: 'complete' }, rTok)).status === 404, "employee cannot replan the owner's task");

let x = await call('POST', `/tasks/${a.id}/replan`, { action: 'reschedule', message_id: card.id }, ali.token);
const to = new Date(x.body.task.due_at);
ok(x.status === 200 && to > new Date() && (to - new Date(a.due_at)) % 864e5 === 0, 'reschedule → same time on the next day still ahead');
ok(x.body.task.postponed === 1, 'postponed = 1');
const rem = (await call('GET', '/reminders', null, rTok)).body.find(q => q.task_id === a.id);
ok(rem && new Date(rem.remind_at) - new Date(Date.now() + 3600e3) > 20 * 3600e3, 'unsent reminder moved with the task');
x = await call('POST', `/tasks/${b.id}/replan`, { action: 'inbox', message_id: card.id }, ali.token);
ok(x.body.task.due_at === null && x.body.task.postponed === 1, 'inbox → no date');
x = await call('POST', `/tasks/${d.id}/replan`, { action: 'delete', message_id: card.id }, ali.token);
ok(x.body.task.status === 'cancelled', 'delete → cancelled (kept in history)');
x = await call('POST', `/tasks/${e.id}/replan`, { action: 'complete', message_id: card.id }, ali.token);
ok(x.body.task.status === 'done', 'complete → done');
const when = new Date(Date.now() + 2 * 864e5).toISOString();
x = await call('POST', `/tasks/${own.id}/replan`, { action: 'reschedule', due_at: when, message_id: card.id }, ali.token);
ok(new Date(x.body.task.due_at).toISOString() === when, 'reschedule to a picked time');
const msgs = (await call('GET', '/messages', null, ali.token)).body, cm = msgs.find(m => m.id === card.id);
ok(cm.proposal_state === 'confirmed' && cm.proposal.items.every(i => i.done), 'card closes when every task has a decision');
ok((await call('POST', `/tasks/${a.id}/replan`, { action: 'nope' }, ali.token)).status === 400, 'unknown action refused');
// postponed badge comes from the counter
await call('POST', `/tasks/${a.id}/replan`, { action: 'reschedule' }, ali.token);
x = await call('POST', `/tasks/${a.id}/replan`, { action: 'reschedule' }, ali.token);
ok(x.body.task.postponed === 3, 'third postponement counted (badge shows from 3)');
const evs = (await call('GET', `/tasks/${a.id}/events`, null, ali.token)).body.filter(q => q.type === 'due_changed');
ok(evs.length === 3, 'history has every due change');
console.log('ALL PASSED');
