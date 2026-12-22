// End-to-end chat → task test. Needs a running API with DEV_SHOW_OTP=1 and a short REMINDER_POLL_MS (e.g. 2000).
// API=http://localhost:3100 node test/chat.mjs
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
const ali = await login('+99455' + sfx + '1', 'Əli');
const co = (await call('POST', '/companies', { name: 'Leyla Test ' + sfx }, ali.token)).body;
const br = (await call('POST', `/companies/${co.id}/branches`, { name: 'Gəncə' }, ali.token)).body;
const resad = (await call('POST', `/companies/${co.id}/members`, { full_name: 'Rəşad Məmmədov', phone: '+99455' + sfx + '2', branch_id: br.id }, ali.token)).body;
const leyla = (await call('POST', `/companies/${co.id}/members`, { full_name: 'Leyla Həsənova', phone: '+99455' + sfx + '3', branch_id: br.id }, ali.token)).body;
ok((await call('GET', '/', null)).status === 200, 'UI served at /');

// 1) one assignee, due time, reminder
let r = await call('POST', '/messages', { body: 'Rəşad sabah saat 15:00-a qədər Gəncə filialında depo sayımını bitirsin, 30 dəqiqə əvvəl xatırlat' }, ali.token);
let draft = r.body[1];
console.log('     draft:', JSON.stringify(draft.proposal));
ok(r.status === 200 && draft.proposal_state === 'pending', 'message -> pending draft');
ok(JSON.stringify(draft.proposal.assignee_ids) === JSON.stringify([resad.id]), 'assigned to Rəşad');
const due = new Date(draft.proposal.due_at), bakuHour = (due.getUTCHours() + 4) % 24;
ok(bakuHour === 15 && due > new Date(), 'due tomorrow 15:00 Baku');
ok(!draft.proposal.kind && due - new Date(draft.proposal.reminders[0].remind_at) === 30 * 60e3, 'a task with one reminder, 30 minutes before');
const c1 = await call('POST', `/messages/${draft.id}/confirm`, {}, ali.token);
ok(c1.status === 200 && c1.body.task.id, 'confirm creates task');
ok((await call('POST', `/messages/${draft.id}/confirm`, {}, ali.token)).status === 404, 'double confirm rejected');

// 2) two assignees, edited on the card before confirming
r = await call('POST', '/messages', { body: 'Leylaya və Rəşada de ki, bu gün mağazanın vitrinini yeniləsinlər, təcilidir' }, ali.token);
draft = r.body[1];
console.log('     draft:', JSON.stringify(draft.proposal));
ok([resad.id, leyla.id].every(id => draft.proposal.assignee_ids.includes(id)), 'two assignees found');
const c2 = await call('POST', `/messages/${draft.id}/confirm`, { title: 'Vitrini yenilə' }, ali.token);
ok(c2.body.task.title === 'Vitrini yenilə', 'card edit applied');

// 3) reject
r = await call('POST', '/messages', { body: 'Leyla hesabatı göndərsin' }, ali.token);
ok((await call('POST', `/messages/${r.body[1].id}/reject`, {}, ali.token)).status === 200, 'draft can be cancelled');

// board
const tasks = (await call('GET', '/tasks', null, ali.token)).body;
const t1 = tasks.find(t => t.id === c1.body.task.id), t2 = tasks.find(t => t.id === c2.body.task.id);
ok(t1 && t1.assignees.map(a => a.name).join() === 'Rəşad Məmmədov', 'board shows task 1 with Rəşad');
ok(t2 && t2.assignees.length === 2, 'board shows task 2 with two people');
ok(tasks.length === 2, 'cancelled draft created no task');
ok((await call('PATCH', `/tasks/${t1.id}`, { status: 'in_progress' }, ali.token)).body.status === 'in_progress', 'status change from board');

// worker sees it: log in as Rəşad
const rLogin = await login(resad.phone, 'x');
ok((await call('GET', '/tasks?mine=1', null, rLogin.token)).body.length === 2, "Rəşad sees both tasks in 'mine'");

// 4) reminder delivered into chat
r = await call('POST', '/messages', { body: '1 dəqiqə sonra mənə xatırlat ki, banka zəng edim' }, ali.token);
draft = r.body[1];
await call('POST', `/messages/${draft.id}/confirm`, { remind_at: new Date(Date.now() + 1500).toISOString() }, ali.token);
await new Promise(res => setTimeout(res, +process.env.REMINDER_WAIT_MS || 6000));   // live server polls slower: REMINDER_WAIT_MS=65000
const msgs = (await call('GET', '/messages', null, ali.token)).body;
ok(msgs.some(m => m.body.startsWith('⏰ Xatırlatma')), 'reminder arrived in chat');
const events = (await call('GET', `/tasks/${t1.id}/events`, null, ali.token)).body.map(e => e.type);
ok(events.includes('reminder_set') && events.includes('assigned'), 'history: ' + events.join(','));

// 5) L-020/L-021: one message, three tasks; discard one, accept the rest at once; regenerate
const nurlan = (await call('POST', `/companies/${co.id}/members`, { full_name: 'Nurlan Əliyev', phone: '+99455' + sfx + '4', branch_id: br.id }, ali.token)).body;
r = await call('POST', '/messages', { body: 'Rəşad depo sayımı, Leyla vitrin düzəltsin, Nurlan hesabatı hazırlasın sabah 18:00-a qədər' }, ali.token);
const cards = r.body.slice(1);
console.log('     cards:', cards.map(c => c.proposal.title + '→' + c.proposal.assignee_ids.length).join(' | '));
ok(cards.length === 3 && cards.every(c => c.proposal.batch === r.body[0].id), 'one message -> 3 draft cards in one batch');
ok(JSON.stringify(cards.map(c => c.proposal.assignee_ids[0])) === JSON.stringify([resad.id, leyla.id, nurlan.id]), 'each card has its own person');
ok(cards.every(c => c.proposal.due_at === cards[2].proposal.due_at && c.proposal.due_at), 'shared deadline on every card');
ok((await call('POST', `/messages/${cards[1].id}/reject`, {}, ali.token)).status === 200, 'discard one card');
const before = (await call('GET', '/tasks', null, ali.token)).body.length;
const all = await call('POST', `/messages/batch/${r.body[0].id}/confirm`, { edits: { [cards[2].id]: { title: 'Aylıq hesabat' } } }, ali.token);
ok(all.status === 200 && all.body.tasks.length === 2, 'accept all creates the other 2');
ok(all.body.tasks.some(t => t.title === 'Aylıq hesabat'), 'accept all keeps card edits');
ok((await call('GET', '/tasks', null, ali.token)).body.length === before + 2, 'board has exactly 2 new tasks');
ok((await call('POST', `/messages/batch/${r.body[0].id}/confirm`, {}, ali.token)).status === 404, 'second accept all rejected');
ok((await call('POST', '/messages/batch/not-a-uuid/confirm', {}, ali.token)).status === 404, 'bad batch id -> 404');
r = await call('POST', '/messages', { body: 'Rəşad anbarı yığışdırsın\nLeyla qiymətləri yeniləsin' }, ali.token);
const regen = await call('POST', `/messages/batch/${r.body[0].id}/regenerate`, {}, ali.token);
ok(regen.status === 200 && regen.body.length === 2 && regen.body.every(c => c.proposal_state === 'pending'), 'regenerate makes fresh cards');
const after = (await call('GET', '/messages', null, ali.token)).body.filter(m => m.proposal?.batch === r.body[0].id);
ok(after.filter(m => m.proposal_state === 'rejected').length === 2 && after.filter(m => m.proposal_state === 'pending').length === 2, 'old cards closed, new ones pending');
ok((await call('POST', `/messages/batch/${r.body[0].id}/regenerate`, {}, rLogin.token)).status === 404, "someone else's message cannot be regenerated");

// 6) daily repeat: "Nurlana 3 gün xatırlatma yarat" -> one reminder per day for 3 days
r = await call('POST', '/messages', { body: 'Nurlana 3 gün xatırlatma yarat' }, ali.token);
const rp = r.body[1].proposal;
ok(rp.kind === 'reminder' && rp.due_at === undefined && rp.reminders[0].repeat?.count === 3 && rp.assignee_ids[0] === nurlan.id, 'draft: daily reminder × 3 for Nurlan');
const rc = await call('POST', `/messages/${r.body[1].id}/confirm`, {}, ali.token);
const nLogin = await login(nurlan.phone, 'x');
const mineOf = async res => { const ids = res.body.reminders.map(x => x.series); return (await call('GET', '/reminders', null, nLogin.token)).body.filter(x => ids.includes(x.series) && !x.task_id); };
ok(!rc.body.task, 'a reminder makes no task');
const nRem = await mineOf(rc);
const days = nRem.map(x => new Date(x.remind_at).getTime()).sort();
ok(nRem.length === 3 && days[1] - days[0] === 864e5 && days[2] - days[1] === 864e5, 'Nurlan gets 3 reminders, one day apart');
ok(/3 gün hər gün/.test(rc.body.message.body), 'confirmation says 3 days');
r = await call('POST', '/messages', { body: 'Nurlan 3 gün sonra xatırlat' }, ali.token);
ok(!r.body[1].proposal.reminders[0].repeat, '"3 gün sonra" stays a one-off reminder');
const one = await call('POST', `/messages/${r.body[1].id}/confirm`, { repeat: { every: 'day', count: 99 } }, ali.token);
ok((await mineOf(one)).length === 60, 'repeat capped at 60 reminders');

// 6b) weekly and monthly repeats
r = await call('POST', '/messages', { body: 'Nurlana hər bazar ertəsi və cümə saat 9-da xatırlat ki kassanı yoxlasın' }, ali.token);
const wp = r.body[1].proposal;
const wq = wp.reminders[0].repeat;
ok(wq?.every === 'week' && JSON.stringify(wq.weekdays) === '[1,5]' && wq.count === 8, 'weekly: Mon+Fri, 8 reminders');
const wc = await call('POST', `/messages/${r.body[1].id}/confirm`, {}, ali.token);
const wr = await mineOf(wc);
const bakuDow = x => new Date(new Date(x.remind_at).getTime() + 4 * 3600e3);
ok(wr.length === 8 && wr.every(x => [1, 5].includes(bakuDow(x).getUTCDay()) && bakuDow(x).getUTCHours() === 9), 'weekly reminders land on Mon/Fri 09:00');
r = await call('POST', '/messages', { body: 'Nurlana hər ayın 1-i kirayəni xatırlat' }, ali.token);
const mc = await call('POST', `/messages/${r.body[1].id}/confirm`, {}, ali.token);
const mr = await mineOf(mc);
ok(mr.length === 3 && mr.every(x => bakuDow(x).getUTCDate() === 1), 'monthly: 3 reminders on the 1st');
r = await call('POST', '/messages', { body: 'Nurlan anbarı yığışdırsın, xatırlat' }, ali.token);
const ed = await call('POST', `/messages/${r.body[1].id}/confirm`, { repeat: { every: 'week', count: 3, weekdays: [9, 2] } }, ali.token);
ok((await call('GET', '/reminders', null, nLogin.token)).body.filter(x => x.task_id === ed.body.task.id).length === 3, 'card can switch a one-off into weekly; bad weekdays dropped');

// 7) L-022: change existing tasks from chat (rules path in this test company)
const tasksNow = async tok => (await call('GET', '/tasks', null, tok || ali.token)).body;
const depo = (await tasksNow()).find(t => t.title === 'Depo sayımı' && t.status !== 'cancelled');
const dueBefore = new Date(depo.due_at).getTime();
r = await call('POST', '/messages', { body: 'Rəşadın tapşırıqlarını 2 saat sürüşdür' }, ali.token);
let ec = r.body[1];
console.log('     edit card:', ec.body);
ok(ec.proposal?.kind === 'edit' && ec.proposal.action === 'shift' && ec.proposal.items.some(x => x.id === depo.id), 'shift card lists Rəşad\'s task');
const untick = ec.proposal.items.filter(x => x.id !== depo.id).map(x => x.id);
let ap = await call('POST', `/messages/${ec.id}/confirm`, { ids: [depo.id] }, ali.token);
ok(ap.status === 200 && ap.body.edited.length === 1, 'confirm applies only the ticked task');
ok(new Date((await tasksNow()).find(t => t.id === depo.id).due_at).getTime() - dueBefore === 2 * 3600e3, 'due moved +2 hours');
const ev = (await call('GET', `/tasks/${depo.id}/events`, null, ali.token)).body.map(e => e.type);
ok(ev.includes('due_changed'), 'history records due_changed');
r = await call('POST', '/messages', { body: 'depo tapşırığını sil' }, ali.token);
ok(r.body[1].proposal?.action === 'cancel' && r.body[1].proposal.items.some(x => x.id === depo.id) && r.body[1].proposal.items.every(x => /depo/i.test(x.title)), 'delete card finds the tasks by title');
await call('POST', `/messages/${r.body[1].id}/confirm`, { ids: [depo.id] }, ali.token);
ok((await tasksNow()).find(t => t.id === depo.id).status === 'cancelled', 'task cancelled (kept in history)');
r = await call('POST', '/messages', { body: 'Rəşad vitrini silsin' }, ali.token);
ok(!r.body[1].proposal?.kind, '"vitrini silsin" is a new task, not a delete');
// an employee cannot cancel someone else's task through chat
const hes = (await tasksNow()).find(t => t.title === 'Aylıq hesabat');
r = await call('POST', '/messages', { body: 'hesabat tapşırığını sil' }, rLogin.token);
ok(!r.body[1].proposal || !r.body[1].proposal.items?.some(x => x.id === hes.id), "employee's chat cannot target a task they can't change");
// small talk is answered, not turned into a task
r = await call('POST', '/messages', { body: 'Salam' }, ali.token);
ok(r.body.length === 2 && !r.body[1].proposal && /Salam/.test(r.body[1].body), '"Salam" → reply, no task card');
// two people with the same first name: after one pick, the next card takes the same person
const n1 = (await call('POST', `/companies/${co.id}/members`, { full_name: 'Kamran Məmmədov', phone: '+99455' + sfx + '7' }, ali.token)).body;
await call('POST', `/companies/${co.id}/members`, { full_name: 'Kamran Quliyev', phone: '+99455' + sfx + '8' }, ali.token);
r = await call('POST', '/messages', { body: 'Kamran kassanı yoxlasın' }, ali.token);
ok(r.body[1].proposal.ambiguous.length === 1 && !r.body[1].proposal.ambiguous[0].picked, 'first time: asks which Kamran');
await call('POST', `/messages/${r.body[1].id}/confirm`, { assignee_ids: [n1.user_id || n1.id] }, ali.token);
r = await call('POST', '/messages', { body: 'Kamran anbarı saysın' }, ali.token);
ok(r.body[1].proposal.ambiguous[0].picked === (n1.user_id || n1.id) && r.body[1].proposal.assignee_ids.includes(n1.user_id || n1.id), 'next time: the last chosen Kamran is preselected');
console.log('ALL PASSED');
