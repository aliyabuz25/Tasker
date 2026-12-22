import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
process.env.AI_ALLOW_PRIVATE = '1';
const { modelRules, aiParse } = await import('../../src/parse.js');
const { createDb } = await import('../../src/db.js');

let srv, base, last, answer;
before(async () => {
  srv = http.createServer((req, res) => { let b = ''; req.on('data', c => b += c); req.on('end', () => { last = { url: req.url, body: JSON.parse(b) }; res.end(JSON.stringify(answer)); }); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${srv.address().port}`;
});
after(() => { srv.closeAllConnections(); srv.close(); });
const M = [{ id: 'u1', full_name: 'Rəşad Test' }];
const task = { tasks: [{ title: 'Depo sayımı', assignee_ids: ['u1'], due_at: null, remind_at: null, priority: 'normal' }] };
const ask = (cfg) => aiParse('Rəşad depo sayımı', M, 'u1', { api_key: 'k', ...cfg });

test('Opus 5.6 high, Anthropic format: effort set, no forced tool, no temperature', async () => {
  answer = { stop_reason: 'tool_use', content: [{ type: 'thinking', thinking: '' }, { type: 'tool_use', input: task }] };
  const r = await ask({ provider: 'anthropic', base_url: base, model: 'claude-opus-5-6', effort: 'high' });
  assert.equal(r[0].title, 'Depo sayımı');
  assert.equal(last.url, '/v1/messages');
  assert.deepEqual(last.body.output_config, { effort: 'high' });
  assert.deepEqual(last.body.tool_choice, { type: 'auto' });
  assert.equal(last.body.max_tokens, 16000);
  assert.ok(!('temperature' in last.body)); assert.match(last.body.system, /exactly once/);
});
test('a plain-text answer becomes a reply; a cut answer is an error', async () => {
  const cfg = { provider: 'anthropic', base_url: base, model: 'claude-opus-5-6', effort: 'high' };
  answer = { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Nəyi xatırladım?' }] };
  assert.deepEqual((await ask(cfg)).map(x => [x.kind, x.text]), [['reply', 'Nəyi xatırladım?']]);
  answer = { stop_reason: 'max_tokens', content: [{ type: 'tool_use', input: { tasks: [] } }] };
  await assert.rejects(ask(cfg), /yarımçıq/);
});
test('OpenAI format: effort for Opus 5.6, older models keep the forced tool and temperature 0', async () => {
  answer = { choices: [{ message: { tool_calls: [{ function: { arguments: JSON.stringify(task) } }] } }] };
  await ask({ provider: 'openai', base_url: base, model: 'claude-opus-5.6', effort: 'high' });
  assert.equal(last.body.reasoning_effort, 'high'); assert.equal(last.body.tool_choice, 'auto'); assert.ok(!('temperature' in last.body));
  await ask({ provider: 'openai', base_url: base, model: 'gpt-4o-mini' });
  assert.equal(last.body.temperature, 0); assert.equal(last.body.tool_choice.type, 'function'); assert.equal(last.body.max_tokens, 4000); assert.ok(!('reasoning_effort' in last.body));
});
test('deep effort waits longer before it asks a second time', () => {
  const hi = modelRules('claude-opus-5-6', 'high'), lo = modelRules('claude-haiku-5-5', null);
  assert.equal(hi.hedge, 40_000); assert.ok(hi.timeout > lo.timeout); assert.equal(lo.hedge, 8000); assert.equal(lo.forceTool, true);
  assert.equal(modelRules('claude-3-5-haiku-latest').temperature, true);
});
test('an existing database gets the effort column', () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'leyla-')), 't.sqlite');
  const old = new DatabaseSync(f); old.exec('CREATE TABLE ai_settings (company_id TEXT PRIMARY KEY, provider TEXT, model TEXT)'); old.close();
  createDb(f); createDb(f);
  assert.ok(new DatabaseSync(f).prepare('PRAGMA table_info(ai_settings)').all().some(c => c.name === 'effort'));
});
const { parseMessage } = await import('../../src/parse.js');
const { chatText, CHAT_LANGS, shiftLabel } = await import('../../src/chat-lang.js');
const opus = () => ({ provider: 'anthropic', base_url: base, api_key: 'k', model: 'claude-opus-5-6', effort: 'high' });

test('the reply comes with the drafts, in the app language', async () => {
  answer = { stop_reason: 'tool_use', content: [{ type: 'tool_use', input: { ...task, reply: 'Yarın için ayarladım.', replaces_draft: true } }] };
  const r = await parseMessage('Rəşad depo sayımı', M, 'u1', null, opus(), [], [], null, 'tr');
  assert.equal(r[0].kind, 'reply'); assert.equal(r[0].replaces_draft, true); assert.equal(r[1].title, 'Depo sayımı');
  assert.match(last.body.system, /in Turkish: that is the language chosen/);
});
test('with AI a greeting goes to the model; without it the fixed line is in the app language', async () => {
  answer = { stop_reason: 'tool_use', content: [{ type: 'tool_use', input: { tasks: [], reply: 'Hi there!' } }] };
  assert.equal((await parseMessage('Salam', M, 'u1', null, opus(), [], [], null, 'en'))[0].text, 'Hi there!');
  assert.equal((await parseMessage('Salam', M, 'u1', null, null, [], [], null, 'de'))[0].text, chatText('de').hello);
});
test('every language has every chat line', () => {
  for (const l of Object.keys(CHAT_LANGS)) {
    assert.deepEqual(Object.keys(chatText(l)), Object.keys(chatText('az')), l);
    for (const a of ['shift', 'cancel', 'complete']) assert.ok(!/undefined/.test(chatText(l).edit(2, a, shiftLabel(60, l)) + chatText(l).done(1, a)));
  }
  assert.equal(chatText('__proto__').hello, chatText('az').hello);
});

test('a question never becomes a task when the AI fails or is missing', async () => {
  const none = await parseMessage('merhaba sen hangi modelsin?', M, 'u1', null, null, [], [], null, 'tr');
  assert.equal(none[0].kind, 'reply'); assert.equal(none[0].text, chatText('tr').noAi);
  const { explainError } = await import('../../src/parse.js');
  const credit = Object.assign(new Error('anthropic 400: {"error":"x"}'), { status: 400, body: '{"message":"Your credit balance is too low to access the API"}' });
  for (const l of Object.keys(CHAT_LANGS)) {
    const e = explainError(credit, {}, l);
    assert.equal(e.code, 'credit'); assert.equal(e.error, chatText(l).errors.credit); assert.ok(!e.error.includes('{'));
  }
  assert.equal((await parseMessage('test tapşırıq yarat', M, 'u1', null, null))[0].kind, undefined);
});
test('the prompt gives local times, draft states and the model name', async () => {
  answer = { stop_reason: 'tool_use', content: [{ type: 'tool_use', input: { tasks: [], reply: 'ok' } }] };
  await parseMessage('ne var', M, 'u1', null, opus(), [{ id: 't1', title: 'Teklif', assignee_ids: ['u1'], due_at: '2020-01-01T05:00:00.000Z', duration_min: 60 }],
    [{ who: 'Leyla', text: 'Kart', state: 'discarded' }], null, 'tr');
  const s = last.body.system;
  assert.match(s, /t1: Teklif · u1 \[sender\] · Wed 2020-01-01T09:00\+04:00 for 60 min OVERDUE/);
  assert.match(s, /Leyla: Kart \[discarded\]/); assert.match(s, /claude-opus-5-6/); assert.ok(!/undefined|\[object/.test(s));
});
