import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { sampleSecrets } from '../../src/security.js';

test('sample secrets are recognised, real and empty ones are not', () => {
  assert.deepEqual(sampleSecrets({ JWT_SECRET: 'change-me-jwt-secret', AI_KEY_SECRET: 'change-me-long-random' }), ['JWT_SECRET', 'AI_KEY_SECRET']);
  assert.deepEqual(sampleSecrets({ JWT_SECRET: '9f2c1e', AI_KEY_SECRET: 'Change-Me' }), ['AI_KEY_SECRET']);
  assert.deepEqual(sampleSecrets({ JWT_SECRET: '9f2c1e' }), []);
});

test('the server does not start with a sample secret and does not touch the database', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'tasker-secret-')), db = path.join(dir, 't.sqlite');
  for (const [env, name] of [[{ JWT_SECRET: 'change-me-jwt-secret' }, /JWT_SECRET/], [{ JWT_SECRET: 'x1', AI_KEY_SECRET: 'change-me-ai-key-secret' }, /AI_KEY_SECRET/], [{ JWT_SECRET: ' ' }, /JWT_SECRET is required/]]) {
    const r = spawnSync(process.execPath, ['src/server.js'], { env: { PATH: process.env.PATH, PORT: '0', SQLITE_PATH: db, ...env }, encoding: 'utf8', timeout: 15000 });
    assert.equal(r.status, 1);
    assert.match(r.stderr, name);
    assert.doesNotMatch(r.stderr, /change-me-/);   // the value itself is not logged
  }
  assert.equal(existsSync(db), false);
  rmSync(dir, { recursive: true, force: true });
});
