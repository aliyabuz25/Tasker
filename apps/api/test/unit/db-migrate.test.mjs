import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { createDb } from '../../src/db.js';

test('an older database gets the new reminder columns; reminders set together become one', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'tasker-db-')), file = path.join(dir, 't.sqlite');
  const old = new DatabaseSync(file);
  old.exec("PRAGMA foreign_keys=OFF; CREATE TABLE reminders (id TEXT PRIMARY KEY, task_id TEXT, user_id TEXT NOT NULL, created_by TEXT NOT NULL, note TEXT, remind_at TEXT NOT NULL, sent_at TEXT, created_at TEXT NOT NULL DEFAULT '')");
  const add = old.prepare('INSERT INTO reminders(id,task_id,user_id,created_by,note,remind_at) VALUES (?,?,?,?,?,?)');
  for (const [id, task, note] of [['1', 't', 'x'], ['2', 't', 'x'], ['3', 't', 'x · 5'], ['4', null, 'x'], ['5', null, 'x']]) add.run(id, task, 'u', 'u', note, '2027-01-0' + id);
  old.close();
  createDb(file); createDb(file);   // the second start changes nothing
  const rows = new DatabaseSync(file).prepare('SELECT id, series, personal FROM reminders ORDER BY id').all().map(r => [r.id, r.series, r.personal]);
  assert.deepEqual(rows, [['1', '1', 0], ['2', '1', 0], ['3', '3', 0], ['4', null, 0], ['5', null, 0]]);
  rmSync(dir, { recursive: true, force: true });
});

test('older chat messages are put into conversations: a two-hour pause starts a new one, alarms stay outside', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'tasker-db-')), file = path.join(dir, 't.sqlite');
  createDb(file);
  const old = new DatabaseSync(file);
  old.exec('PRAGMA foreign_keys=OFF; DROP INDEX idx_messages_chat; ALTER TABLE messages DROP COLUMN chat_id');
  const add = old.prepare("INSERT INTO messages(id,company_id,user_id,sender,kind,body,created_at) VALUES (?,'c',?,'user',?,'x',?)");
  for (const [id, u, kind, t] of [['1', 'a', 'text', '10:00'], ['2', 'a', 'ai', '11:30'], ['3', 'a', 'system', '12:00'], ['4', 'a', 'text', '14:00'], ['5', 'b', 'text', '14:01']]) add.run(id, u, kind, `2026-12-20T${t}:00.000Z`);
  old.close();
  createDb(file); createDb(file);
  const c = Object.fromEntries(new DatabaseSync(file).prepare('SELECT id, chat_id FROM messages').all().map(r => [r.id, r.chat_id]));
  assert.ok(c[1] && c[1] === c[2] && c[3] === null && c[4] && c[4] !== c[1] && c[5] && c[5] !== c[4]);
  rmSync(dir, { recursive: true, force: true });
});

test('an older task table gets colour, all-day, energy and series; its tasks stay', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'tasker-db-')), file = path.join(dir, 't.sqlite');
  createDb(file).close();
  const old = new DatabaseSync(file);
  old.exec("PRAGMA foreign_keys=OFF; DROP INDEX idx_tasks_series; DROP TABLE task_series; ALTER TABLE profiles DROP COLUMN energy_limit");
  for (const k of ['color', 'all_day', 'energy', 'series_id', 'occurrence_at', 'detached']) old.exec(`ALTER TABLE tasks DROP COLUMN ${k}`);
  old.exec("DROP TRIGGER trg_tasks_ins; INSERT INTO tasks(id,company_id,project_id,title,created_by) VALUES ('1','c','p','x','u')");
  old.close();
  createDb(file).close(); createDb(file).close();
  const r = new DatabaseSync(file).prepare('SELECT title, color, all_day, detached, series_id FROM tasks').get();
  assert.deepEqual({ ...r }, { title: 'x', color: null, all_day: 0, detached: 0, series_id: null });
  rmSync(dir, { recursive: true, force: true });
});
