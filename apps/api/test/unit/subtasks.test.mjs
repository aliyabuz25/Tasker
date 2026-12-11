import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listSubtasks, cleanSubtasks, ruleParseMany } from '../../src/parse.js';

const M = [{ id: 'r', full_name: 'Rəşad Məmmədov' }, { id: 'l', full_name: 'Leyla Həsənova' }, { id: 's', full_name: 'Əli' }];

test('bulleted list under a head becomes subtasks', () => {
  assert.deepEqual(listSubtasks('Rəşad anbarı saysın:\n- un\n- şəkər\n- yağ', M, 's'), { head: 'Rəşad anbarı saysın', items: ['un', 'şəkər', 'yağ'] });
  assert.deepEqual(listSubtasks('Açılış\n1. vitrin\n2) kassa', M, 's').items, ['vitrin', 'kassa']);
});
test('inline list after a colon (not a time)', () => {
  assert.deepEqual(listSubtasks('Rəşad sabah 15:00 bunları alsın: un, şəkər və yağ', M, 's').items, ['un', 'şəkər', 'yağ']);
  assert.equal(listSubtasks('Rəşad sabah 15:00 hesabat versin', M, 's'), null);
});
test('lines that name people are separate tasks, not subtasks', () => {
  assert.equal(listSubtasks('Bu gün:\n- Rəşad depo\n- Leyla vitrin', M, 's'), null);
  assert.equal(ruleParseMany('Rəşad depo\nLeyla vitrin', M, 's').length, 2);
});
test('one item is not a list', () => assert.equal(listSubtasks('Rəşad: hesabat', M, 's'), null));
test('rules: head keeps person and time, items become subtasks', () => {
  const [d] = ruleParseMany('Rəşad sabah 16:00 açılışa hazırlaşsın:\n- vitrini sil\n- kassanı aç', M, 's');
  assert.deepEqual(d.assignee_ids, ['r']); assert.ok(d.due_at); assert.deepEqual(d.subtasks, ['vitrini sil', 'kassanı aç']);
});
test('cleanSubtasks strips markers, blanks and duplicates, max 12', () => {
  assert.deepEqual(cleanSubtasks(['- a', ' ', '2. b', 'A', '[x] c']), ['a', 'b', 'c']);
  assert.equal(cleanSubtasks(Array.from({ length: 20 }, (_, i) => 'x' + i)).length, 12);
  assert.deepEqual(cleanSubtasks('nope'), []);
});
test('"açılış" is not the Turkish "acil" (urgent)', () => {
  assert.equal(ruleParseMany('Rəşad sabah açılışa hazırlaşsın', M, 's')[0].priority, 'normal');
  assert.equal(ruleParseMany('Rəşad acil hesabat versin', M, 's')[0].priority, 'urgent');
});
test('photo goes to each provider in its own block format', async () => {
  const { userContent } = await import('../../src/parse.js');
  const img = { mime: 'image/jpeg', data: 'AAA' };
  assert.equal(userContent('anthropic', 'hi', null), 'hi');
  assert.deepEqual(userContent('anthropic', 'hi', img)[0], { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'AAA' } });
  assert.equal(userContent('openai', 'hi', img)[1].image_url.url, 'data:image/jpeg;base64,AAA');
});

test('duration: explicit length and time range (Structured tips)', async () => {
  const { ruleParseMany: rp, cleanDuration } = await import('../../src/parse.js');
  const d = t => rp(t, M, 's')[0];
  assert.equal(d('Rəşad səhər 8:00-da yarım saat səhər yeməyi yesin').duration_min, 30);
  assert.equal(d('Rəşad hər cümə axşamı 17:00-dan 18:00-dək idman dərsinə getsin').duration_min, 60);
  assert.equal(d('Rəşad sabah 14:00-15:30 iclas').duration_min, 90);
  assert.equal(d('Rəşad sabah 2 saat anbar sayımı etsin').duration_min, 120);
  assert.equal(d('Rəşad hesabat versin, 30 dəqiqə əvvəl xatırlat').duration_min, null);   // "before" is a reminder offset
  assert.equal(d('Rəşad 1 saat sonra zəng etsin').duration_min, null);                    // "in 1 hour" is a start time
  assert.equal(d('Rəşad sabah 15:00-a qədər hesabat versin').duration_min, null);
  assert.equal(cleanDuration(0), null); assert.equal(cleanDuration(1441), null); assert.equal(cleanDuration('45'), 45);
  assert.ok(new Date(d('Rəşad sabah 14:00-15:30 iclas').due_at).getUTCHours() === 10, 'start stays the first time');
});
