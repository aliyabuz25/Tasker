import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
process.env.AI_ALLOW_PRIVATE = '1';
const { listModels } = await import('../../src/parse.js');
let reply;
const srv = http.createServer((q, r) => { const [status, body] = reply(q.headers); r.writeHead(status, { 'content-type': 'application/json' }); r.end(JSON.stringify(body)); });
await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
after(() => srv.close());
const cfg = { provider: 'anthropic', base_url: `http://127.0.0.1:${srv.address().port}`, api_key: 'k' };

test('an empty Anthropic-style list falls back to the OpenAI-style one', async () => {
  reply = h => [200, h['anthropic-version'] ? { data: [] } : { object: 'list', data: h.authorization === 'Bearer k' ? [{ id: 'b' }, { id: 'a' }] : [] }];
  assert.deepEqual(await listModels(cfg), ['a', 'b']);
});
test('a gateway that only knows Bearer still lists its models', async () => {
  reply = h => (h.authorization ? [200, { models: ['m1'] }] : [401, { error: 'no' }]);
  assert.deepEqual(await listModels(cfg), ['m1']);
});
test('no models at all is an empty list, a refused key is an error', async () => {
  reply = () => [200, { data: null }];
  assert.deepEqual(await listModels(cfg), []);
  reply = () => [401, { error: 'Invalid API key' }];
  await assert.rejects(listModels(cfg), e => e.status === 401);
});
