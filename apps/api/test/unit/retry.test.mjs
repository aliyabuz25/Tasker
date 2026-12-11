// fetchRetry: timeouts, 429 and 5xx are retried with backoff; 4xx auth errors are not (L-027 follow-up)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { fetchRetry, explainError } from '../../src/parse.js';

let srv, base, hits = {};
const plan = { slow: ['hang', 'hang', 'hang'], flaky: [503, 502, 200], auth: [401, 200], limit: [429, 200], slowthenok: ['hang', 200] };
before(async () => {
  srv = http.createServer((req, res) => {
    const k = req.url.slice(1); const step = plan[k][hits[k] = (hits[k] || 0)]; hits[k]++;
    if (step === 'hang') return setTimeout(() => res.end('{}'), 3000);
    res.statusCode = step; if (step === 429) res.setHeader('retry-after', '0');
    res.end(JSON.stringify({ ok: step === 200 }));
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${srv.address().port}/`;
});
after(() => { srv.closeAllConnections(); srv.close(); });
const fast = { timeout: 300, retries: 2, deadline: 20_000, sleep: async () => {} };

test('5xx twice, then success on the 3rd attempt', async () => {
  const r = await fetchRetry(base + 'flaky', {}, 'p', fast);
  assert.equal(r.attempts, 3); assert.equal((await r.json()).ok, true);
});
test('timeout is retried and can recover', async () => {
  const r = await fetchRetry(base + 'slowthenok', {}, 'p', fast);
  assert.equal(r.attempts, 2);
});
test('all attempts time out -> clear error with attempt count', async () => {
  await assert.rejects(fetchRetry(base + 'slow', {}, 'p', fast), e => e.attempts === 3 && /cəhd/.test(explainError(e).error));
  assert.equal(hits.slow, 3);
});
test('401 is not retried', async () => {
  await assert.rejects(fetchRetry(base + 'auth', {}, 'p', fast), e => e.status === 401 && e.attempts === 1);
  assert.equal(hits.auth, 1);
});
test('429 is retried', async () => {
  assert.equal((await fetchRetry(base + 'limit', {}, 'p', fast)).attempts, 2);
});

import { hedged } from '../../src/parse.js';
const wait = (ms, signal) => new Promise((res, rej) => { const t = setTimeout(res, ms); signal?.addEventListener('abort', () => { clearTimeout(t); rej(Object.assign(new Error('cancelled'), { name: 'CancelledError' })); }); });
test('hedged: a slow first call is overtaken by the second, which cancels the first', async () => {
  let n = 0, cancelled = 0;
  const t0 = Date.now();
  const v = await hedged(async signal => { const i = n++; try { await wait(i === 0 ? 2000 : 50, signal); return 'call' + i; } catch (e) { cancelled++; throw e; } }, 100);
  assert.equal(v, 'call1'); assert.ok(Date.now() - t0 < 600); assert.equal(cancelled, 1);
});
test('hedged: a fast answer starts no second call', async () => {
  let n = 0;
  assert.equal(await hedged(async () => { n++; return 'ok'; }, 100), 'ok');
  await wait(150); assert.equal(n, 1);
});
test('hedged: a fast failure is reported as it is, without a second call', async () => {
  let n = 0;
  await assert.rejects(hedged(async () => { n++; throw Object.assign(new Error('anthropic 401'), { status: 401 }); }, 100), /401/);
  await wait(150); assert.equal(n, 1);
});
