// Runs every e2e suite, each against its own server and empty temporary database. node test/run-e2e.mjs [suite …]
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
const RESET = 'r'.repeat(40);   // the token that test/reset.mjs sends
const suites = process.argv.length > 2 ? process.argv.slice(2) : ['chat', 'isolation', 'structured', 'push', 'guard', 'create', 'voice', 'assign', 'invite', 'join', 'skip', 'rings', 'proof', 'reminders', 'programs', 'presence', 'chats', 'changes', 'tasks', 'setup', 'reset', 'reset-hash'];
const base = +(process.env.E2E_PORT || 4400), mockPort = base + 50;
// no AI or voice keys from the shell: the tests must never reach a real provider
const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(ANTHROPIC|OPENAI|LEYLA|AI|STT|GROQ|TRANSLATE)_/.test(k)));
const run = (args, env) => { const p = spawn(process.execPath, args, { env: { ...clean, ...env } }); p.out = ''; for (const s of [p.stdout, p.stderr]) s.on('data', d => { p.out += d; }); p.done = new Promise(r => p.on('exit', r)); return p; };
const mock = run(['test/mock-ai.mjs'], { MOCK_PORT: String(mockPort) });
const results = await Promise.all(suites.map(async (name, i) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'tasker-e2e-')), API = `http://127.0.0.1:${base + i}`;
  const env = { PORT: String(base + i), SQLITE_PATH: path.join(dir, 't.sqlite'), JWT_SECRET: 'e2e', AI_KEY_SECRET: 'e2e', REMINDER_POLL_MS: name === 'rings' ? '250' : '2000', RING_AGAIN_MS: '700', PRESENCE_GONE_MS: '400', AI_ALLOW_PRIVATE: '1', AI_RETRIES: '1', TRANSLATE_URL: `http://127.0.0.1:${mockPort}/translate`, RESET_TOKEN: name === 'reset' ? RESET : '', RESET_SHA256: name === 'reset-hash' ? createHash('sha256').update(RESET).digest('hex') : '', API, MOCK_URL: `http://127.0.0.1:${mockPort}/v1` };
  const server = run(['src/server.js'], env);
  for (let n = 0; n < 160; n++) { if (await fetch(API + '/health').then(r => r.ok, () => false)) break; await new Promise(r => setTimeout(r, 250)); }
  const test = run(['--import', './test/login.mjs', `test/${name.split('-')[0]}.mjs`], env);
  const code = await test.done;
  server.kill(); await server.done; rmSync(dir, { recursive: true, force: true });
  console.log(`${code ? 'FAIL' : 'pass'}  ${name} (${(test.out.match(/^ok/gm) || []).length} checks)`);
  if (code) console.log(test.out.split('\n').filter(l => !/^ok/.test(l)).slice(0, 14).join('\n'));
  return code;
}));
mock.kill();
process.exit(results.some(Boolean) ? 1 : 0);
