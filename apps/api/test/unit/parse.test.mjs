// Unit tests for the rule parser and provider helpers: `npm test` (node --test)
import test from 'node:test';
import assert from 'node:assert/strict';
import { ruleParse, detectProvider, explainError, cleanKey } from '../../src/parse.js';

const NOW = new Date('2026-12-07T08:00:00Z');                 // Monday 12:00 in Baku (UTC+4)
const M = [
  { id: 'r', full_name: 'Rəşad Məmmədov' }, { id: 'l', full_name: 'Leyla Həsənova' },
  { id: 'n1', full_name: 'Nurlan Əliyev' }, { id: 'n2', full_name: 'Nurlan Quliyev' },
  { id: 'e', full_name: 'Rashad Mammadov' }, { id: 'o', full_name: 'Əli Vəliyev' },
];
const P = t => ruleParse(t, M, 'o', NOW);
const bakuHour = iso => (new Date(iso).getUTCHours() + 4) % 24;

test('az: assignee with suffix, tomorrow 15:00, reminder 30 min before', () => {
  const d = P('Rəşad sabah saat 15:00-a qədər depo sayımını bitirsin, 30 dəqiqə əvvəl xatırlat');
  assert.deepEqual(d.assignee_ids, ['r']);
  assert.equal(d.title, 'Depo sayımını bitirsin');
  assert.equal(d.due_at, '2026-12-08T11:00:00.000Z');
  assert.equal(d.remind_at, '2026-12-08T10:30:00.000Z');
});
test('az: two people with suffixes, today, urgent', () => {
  const d = P('Leylaya və Rəşada de ki, bu gün vitrini yeniləsinlər, təcilidir');
  assert.deepEqual(d.assignee_ids.sort(), ['l', 'r']);
  assert.equal(d.priority, 'urgent');
  assert.equal(bakuHour(d.due_at), 18);
});
test('az: same first name is ambiguous, surname resolves it', () => {
  assert.deepEqual(P('Nurlan hesabatı göndərsin').ambiguous, [{ name: 'Nurlan', ids: ['n1', 'n2'] }]);
  const d = P('Nurlan Quliyev 3 gün sonra anbarı yoxlasın');
  assert.deepEqual(d.assignee_ids, ['n2']);
  assert.equal(d.title, 'Anbarı yoxlasın');
  assert.equal(d.due_at, '2026-12-10T14:00:00.000Z');
});
test('az: "xatırlat ki" keeps the real task as title', () => {
  const d = P('1 saat sonra mənə xatırlat ki banka zəng edim');
  assert.equal(d.title, 'Banka zəng edim');
  assert.equal(d.remind_at, '2026-12-07T09:00:00.000Z');
});
test('az: weekday and past hour rolls to tomorrow', () => {
  assert.equal(P('Leyla cümə günü hesabatı göndərsin').due_at, '2026-12-11T14:00:00.000Z');
  assert.equal(P('saat 9-da toplantı').due_at, '2026-12-08T05:00:00.000Z');
});
test('tr: spelling drift Reşat → Rəşad, yarın 10:00', () => {
  const d = P('Reşat yarın saat 10da toplantıya gelsin');
  assert.deepEqual(d.assignee_ids, ['r']);
  assert.equal(d.due_at, '2026-12-08T06:00:00.000Z');
});
test('en: tomorrow at 15:00, reminder minutes before', () => {
  const d = P('Rashad tomorrow at 15:00 finish the stock count, remind me 30 minutes before');
  assert.deepEqual(d.assignee_ids, ['e']);
  assert.equal(d.title, 'Finish the stock count');
  assert.equal(d.remind_at, '2026-12-08T10:30:00.000Z');
  assert.equal(P('Leyla in 3 days send the report').due_at, '2026-12-10T14:00:00.000Z');
});
test('ru: завтра в 10:00, напомни за 15 минут, через 2 часа', () => {
  const d = P('Rashad завтра в 10:00 проверить склад, напомни за 15 минут, срочно');
  assert.equal(d.title, 'Проверить склад');
  assert.equal(d.due_at, '2026-12-08T06:00:00.000Z');
  assert.equal(d.remind_at, '2026-12-08T05:45:00.000Z');
  assert.equal(d.priority, 'urgent');
  assert.equal(P('через 2 часа напомни позвонить в банк').due_at, '2026-12-07T10:00:00.000Z');
});
test('sender and phone-like names are never assignees', () => {
  const d = ruleParse('Əli sabah yoxlasın', [...M, { id: 'p', full_name: '+994551234567' }], 'o', NOW);
  assert.deepEqual(d.assignee_ids, []);
});

test('detectProvider: key prefixes and /v1 rules', () => {
  assert.deepEqual(detectProvider({ api_key: 'gcli_abc' }).base_url, 'https://ghostcli.cloud');
  assert.equal(detectProvider({ api_key: 'sk-or-x' }).base_url, 'https://openrouter.ai/api/v1');
  const a = detectProvider({ provider: 'anthropic', base_url: 'https://ghostcli.cloud/v1/' });
  assert.equal(a.base_url, 'https://ghostcli.cloud'); assert.deepEqual(a.fixes, ['/v1 silindi']);
  assert.equal(detectProvider({ provider: 'openai', base_url: 'https://x.ai/v1/chat/completions' }).base_url, 'https://x.ai/v1');
  assert.equal(cleanKey(' sk-ant- 12 '), 'sk-ant-12');
});
test('explainError maps statuses to Azerbaijani hints', () => {
  const e = s => explainError(Object.assign(new Error('x'), { status: s, body: '' })).error;
  assert.match(e(401), /Açar yanlışdır/);
  assert.match(e(402), /API girişi/);
  assert.match(e(429), /Limit/);
  assert.match(explainError(Object.assign(new Error('x'), { status: 403, body: 'IP not authorized' })).error, /IP/);
});
test('a word starting with "de" after the time keeps its first letters', async () => {
  const { parseMessage } = await import('../../src/parse.js');
  for (const [msg, title] of [['sabah 11:00-da depo sayımını bitir', /^depo sayımını/i], ['sabah saat 11-də dəftər al', /^dəftər/i]])
    assert.match((await parseMessage(msg, [], 'u1', null, null))[0].title, title);
});
