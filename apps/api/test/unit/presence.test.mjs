import test from 'node:test';
import assert from 'node:assert/strict';
import { createPresence } from '../../src/presence.js';

const make = t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const log = [];
  const p = createPresence({ onChange: u => log.push([u, p.isOnline(u)]), goneMs: 100, hiddenMs: 1000 });
  return { p, log, pass: ms => t.mock.timers.tick(ms) };
};

test('two pages are one person; offline after the last one closes', t => {
  const { p, log, pass } = make(t);
  p.seen('a', 1); p.seen('a', 2);
  p.gone('a', 1); pass(5000);
  assert.deepEqual(log, [['a', true]]);
  p.gone('a', 2); pass(99);
  assert.equal(p.isOnline('a'), true);
  pass(1);
  assert.deepEqual(log, [['a', true], ['a', false]]);
});

test('a reload is not a goodbye', t => {
  const { p, log, pass } = make(t);
  p.seen('a', 1); p.gone('a', 1); pass(50); p.seen('a', 2); pass(5000);
  assert.deepEqual(log, [['a', true]]);
});

test('out of sight waits longer, closing it then ends sooner', t => {
  const { p, pass } = make(t);
  p.seen('a', 1); p.hidden('a', 1); pass(900);
  assert.equal(p.isOnline('a'), true);
  p.gone('a', 1); pass(100);
  assert.equal(p.isOnline('a'), false);
  p.gone('a', 1); p.hidden('b', 9); pass(5000);
  assert.equal(p.isOnline('b'), false);
});
