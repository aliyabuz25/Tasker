import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const uuid = () => crypto.randomUUID();
export const nowIso = (offsetMs = 0) => new Date(Date.now() + offsetMs).toISOString();

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS companies (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS branches (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  phone TEXT UNIQUE,
  telegram_chat_id INTEGER UNIQUE,
  language TEXT NOT NULL DEFAULT 'tr' CHECK (language IN ('tr','az','en','ru')),
  timezone TEXT NOT NULL DEFAULT 'Asia/Baku',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS members (
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  branch_id TEXT REFERENCES branches(id) ON DELETE SET NULL,
  role TEXT NOT NULL DEFAULT 'employee' CHECK (role IN ('owner','manager','employee')),
  PRIMARY KEY (company_id, user_id)
);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id TEXT REFERENCES branches(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  description TEXT,
  created_by TEXT NOT NULL REFERENCES profiles(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  parent_task_id TEXT REFERENCES tasks(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo','in_progress','review','done','cancelled')),
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','urgent')),
  due_at TEXT,
  icon TEXT,
  postponed INTEGER NOT NULL DEFAULT 0,
  duration_min INTEGER CHECK (duration_min IS NULL OR (duration_min > 0 AND duration_min <= 1440)),
  created_by TEXT NOT NULL REFERENCES profiles(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_tasks_project ON tasks(project_id);
CREATE INDEX IF NOT EXISTS idx_tasks_parent ON tasks(parent_task_id);
CREATE INDEX IF NOT EXISTS idx_tasks_due ON tasks(due_at) WHERE status NOT IN ('done','cancelled');

-- a repeating task: the rule and what every new occurrence is made from. The occurrences themselves are rows in tasks (series_id)
CREATE TABLE IF NOT EXISTS task_series (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  created_by TEXT NOT NULL REFERENCES profiles(id),
  rule TEXT NOT NULL,
  first_at TEXT NOT NULL,
  made_until TEXT,                        -- occurrences up to this moment exist
  template TEXT NOT NULL,
  ended INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS task_assignees (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES profiles(id),
  assigned_by TEXT NOT NULL REFERENCES profiles(id),
  state TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active','handed_off','removed')),
  handed_off_to TEXT REFERENCES profiles(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ended_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS task_assignees_one_active ON task_assignees(task_id, user_id) WHERE state = 'active';
CREATE INDEX IF NOT EXISTS idx_task_assignees_user ON task_assignees(user_id) WHERE state = 'active';

CREATE TABLE IF NOT EXISTS task_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  actor_id TEXT REFERENCES profiles(id),
  type TEXT NOT NULL CHECK (type IN ('created','updated','status_changed','assigned','handed_off','unassigned','subtask_added','comment','due_changed','reminder_set')),
  data TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_task_events_task ON task_events(task_id, id);

-- texts of the company in other languages: each is translated once
CREATE TABLE IF NOT EXISTS translations (
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  lang TEXT NOT NULL,
  hash TEXT NOT NULL,
  text TEXT NOT NULL,
  PRIMARY KEY (company_id, lang, hash)
);

CREATE TABLE IF NOT EXISTS reminders (
  id TEXT PRIMARY KEY,
  task_id TEXT REFERENCES tasks(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES profiles(id),
  created_by TEXT NOT NULL REFERENCES profiles(id),
  note TEXT,
  remind_at TEXT NOT NULL,
  sent_at TEXT,
  series TEXT,                            -- same value on every row that was set as one reminder (its repeats and its people)
  personal INTEGER NOT NULL DEFAULT 0,    -- 1: set for chosen people, so somebody who joins the task later does not get it
  sound TEXT,                             -- nudge (null), chime, urgent, silent
  nag INTEGER NOT NULL DEFAULT 0,         -- 1: rings again until it is answered
  rang INTEGER NOT NULL DEFAULT 0,        -- how often it has rung
  ring_at TEXT,                           -- when it rings again
  acked_at TEXT,                          -- answered: seen, put off or done
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_reminders_due ON reminders(remind_at) WHERE sent_at IS NULL;

-- programs of the team: everybody in the company sees them, people join by themselves and tick their own days
CREATE TABLE IF NOT EXISTS programs (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  created_by TEXT NOT NULL REFERENCES profiles(id),
  title TEXT NOT NULL,
  description TEXT,
  icon TEXT,
  color TEXT,
  start_day TEXT NOT NULL,                -- YYYY-MM-DD, Baku
  end_day TEXT NOT NULL,
  weekdays TEXT,                          -- '1,3,5' (0 = Sunday); null: every day
  start_time TEXT,                        -- HH:MM; null: no hour, no alarms
  end_time TEXT,
  step_min INTEGER,                       -- an alarm every so many minutes between the two hours; null: one at the start
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_programs_company ON programs(company_id);
CREATE TABLE IF NOT EXISTS program_members (
  program_id TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES profiles(id),
  alarms INTEGER NOT NULL DEFAULT 1,
  joined_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (program_id, user_id)
);
CREATE TABLE IF NOT EXISTS program_days (
  program_id TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES profiles(id),
  day TEXT NOT NULL,
  PRIMARY KEY (program_id, user_id, day)
);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES profiles(id),
  sender TEXT NOT NULL CHECK (sender IN ('user','ai')),
  kind TEXT NOT NULL DEFAULT 'text' CHECK (kind IN ('text','voice','system','ai')),
  channel TEXT NOT NULL DEFAULT 'app' CHECK (channel IN ('app','telegram','whatsapp')),
  body TEXT,
  audio_path TEXT,
  detected_lang TEXT,
  proposal TEXT,
  proposal_state TEXT CHECK (proposal_state IS NULL OR proposal_state IN ('pending','confirmed','rejected')),
  has_image INTEGER NOT NULL DEFAULT 0,
  chat_id TEXT,                           -- the conversation it was said in; null: outside a conversation (alarms, news)
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_messages_user ON messages(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS message_images (
  message_id TEXT PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
  mime TEXT NOT NULL,
  data BLOB NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- what a person hands in with a finished task: a few words, a photo or both
CREATE TABLE IF NOT EXISTS task_proofs (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES profiles(id),
  note TEXT,
  mime TEXT,
  data BLOB,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_task_proofs_task ON task_proofs(task_id, created_at);

CREATE TABLE IF NOT EXISTS otp_codes (
  phone TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);

-- people who asked to join from the sign-in page; the row goes when an owner has decided
CREATE TABLE IF NOT EXISTS join_requests (
  id TEXT PRIMARY KEY,
  phone TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  note TEXT,
  lang TEXT NOT NULL DEFAULT 'az',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS login_links (
  user_id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  created_by TEXT NOT NULL,
  hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_settings (
  company_id TEXT PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'anthropic' CHECK (provider IN ('anthropic','openai')),
  base_url TEXT,
  api_key TEXT,
  model TEXT,
  effort TEXT,
  stt_base_url TEXT,
  stt_api_key TEXT,
  stt_model TEXT,
  updated_by TEXT REFERENCES profiles(id),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_ok_at TEXT
);
CREATE INDEX IF NOT EXISTS push_subscriptions_user ON push_subscriptions(user_id);

CREATE TABLE IF NOT EXISTS app_kv (
  k TEXT PRIMARY KEY,
  v TEXT NOT NULL
);

CREATE TRIGGER IF NOT EXISTS trg_tasks_ins AFTER INSERT ON tasks
BEGIN
  INSERT INTO task_events(task_id, actor_id, type, data)
    VALUES (NEW.id, NEW.created_by, 'created', json_object('title', NEW.title));
  INSERT INTO task_events(task_id, actor_id, type, data)
    SELECT NEW.parent_task_id, NEW.created_by, 'subtask_added', json_object('subtask_id', NEW.id, 'title', NEW.title)
    WHERE NEW.parent_task_id IS NOT NULL;
END;

CREATE TRIGGER IF NOT EXISTS trg_assignees_ins AFTER INSERT ON task_assignees
BEGIN
  INSERT INTO task_events(task_id, actor_id, type, data)
    VALUES (NEW.task_id, NEW.assigned_by, 'assigned', json_object('user_id', NEW.user_id));
END;
`;

function bindValue(v) {
  if (v === undefined || v === null) return null;
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (Buffer.isBuffer(v) || v instanceof Uint8Array) return v;
  if (typeof v === 'object') return JSON.stringify(v);
  return v;
}

function compileSql(sql, params = []) {
  if (!sql.includes('$')) return { sql, args: params.map(bindValue) };
  const args = [];
  const out = sql.replace(/\$(\d+)/g, (_, idx) => {
    args.push(bindValue(params[Number(idx) - 1]));
    return '?';
  });
  return { sql: out, args };
}

function hydrateRow(row) {
  if (!row || typeof row !== 'object') return row;
  const r = { ...row };
  if (typeof r.proposal === 'string') {
    try { r.proposal = JSON.parse(r.proposal); } catch {}
  }
  if (typeof r.data === 'string' && !Buffer.isBuffer(r.data)) {
    try { r.data = JSON.parse(r.data); } catch {}
  }
  if (typeof r.assignees === 'string') {
    try { r.assignees = JSON.parse(r.assignees); } catch {}
  }
  for (const k of ['rule', 'template']) if (typeof r[k] === 'string') { try { r[k] = JSON.parse(r[k]); } catch {} }
  if (typeof r.all_day === 'number') r.all_day = Boolean(r.all_day);
  if (typeof r.has_image === 'number') r.has_image = Boolean(r.has_image);
  return r;
}

export function createDb(filePath) {
  if (filePath !== ':memory:') {
    fs.mkdirSync(path.dirname(path.resolve(filePath)), { recursive: true });
  }
  const sqlite = new DatabaseSync(filePath);
  sqlite.exec(SCHEMA);
  // columns added after the first release: CREATE TABLE IF NOT EXISTS does not touch an existing table
  if (!sqlite.prepare('PRAGMA table_info(ai_settings)').all().some(c => c.name === 'effort')) sqlite.exec('ALTER TABLE ai_settings ADD COLUMN effort TEXT');
  const remCols = sqlite.prepare('PRAGMA table_info(reminders)').all().map(c => c.name);
  if (!remCols.includes('series')) sqlite.exec('ALTER TABLE reminders ADD COLUMN series TEXT');
  if (!remCols.includes('personal')) sqlite.exec('ALTER TABLE reminders ADD COLUMN personal INTEGER NOT NULL DEFAULT 0');
  for (const [name, type] of [['sound', 'TEXT'], ['nag', 'INTEGER NOT NULL DEFAULT 0'], ['rang', 'INTEGER NOT NULL DEFAULT 0'], ['ring_at', 'TEXT']])
    if (!remCols.includes(name)) sqlite.exec(`ALTER TABLE reminders ADD COLUMN ${name} ${type}`);
  // what rang before answers existed counts as answered
  if (!remCols.includes('acked_at')) sqlite.exec('ALTER TABLE reminders ADD COLUMN acked_at TEXT; UPDATE reminders SET acked_at=sent_at WHERE sent_at IS NOT NULL');
  sqlite.exec('CREATE INDEX IF NOT EXISTS idx_reminders_open ON reminders(user_id, sent_at) WHERE sent_at IS NOT NULL AND acked_at IS NULL');
  // rows from before the column: what was set together on a task (its repeats and people share task, author and text) is one reminder
  sqlite.exec(`UPDATE reminders SET series = (SELECT min(g.id) FROM reminders g WHERE g.task_id=reminders.task_id AND g.created_by=reminders.created_by AND coalesce(g.note,'')=coalesce(reminders.note,''))
    WHERE series IS NULL AND task_id IS NOT NULL`);

  if (!sqlite.prepare('PRAGMA table_info(messages)').all().some(c => c.name === 'chat_id')) {
    sqlite.exec('ALTER TABLE messages ADD COLUMN chat_id TEXT');
    // what was said before conversations existed: a pause of two hours starts a new one
    const put = sqlite.prepare('UPDATE messages SET chat_id=? WHERE id=?');
    let who = null, at = 0, chat = null;
    sqlite.exec('BEGIN');
    for (const m of sqlite.prepare("SELECT id, user_id, created_at FROM messages WHERE kind <> 'system' ORDER BY user_id, created_at").all()) {
      const t = +new Date(m.created_at);
      if (m.user_id !== who || t - at > 2 * 3600e3) chat = uuid();
      put.run(chat, m.id); who = m.user_id; at = t;
    }
    sqlite.exec('COMMIT');
  }
  sqlite.exec('CREATE INDEX IF NOT EXISTS idx_messages_chat ON messages(user_id, chat_id, created_at)');

  // colour, all-day, energy and repeating tasks (2026-12-22)
  const taskCols = sqlite.prepare('PRAGMA table_info(tasks)').all().map(c => c.name);
  for (const [name, type] of [['color', 'TEXT'], ['all_day', 'INTEGER NOT NULL DEFAULT 0'], ['energy', 'INTEGER'], ['series_id', 'TEXT'], ['occurrence_at', 'TEXT'], ['detached', 'INTEGER NOT NULL DEFAULT 0']])
    if (!taskCols.includes(name)) sqlite.exec(`ALTER TABLE tasks ADD COLUMN ${name} ${type}`);
  if (!sqlite.prepare('PRAGMA table_info(profiles)').all().some(c => c.name === 'energy_limit')) sqlite.exec('ALTER TABLE profiles ADD COLUMN energy_limit INTEGER');
  if (!sqlite.prepare('PRAGMA table_info(profiles)').all().some(c => c.name === 'tour_seen')) sqlite.exec('ALTER TABLE profiles ADD COLUMN tour_seen INTEGER');   // the first tour was finished
  sqlite.exec('CREATE INDEX IF NOT EXISTS idx_tasks_series ON tasks(series_id, occurrence_at); CREATE INDEX IF NOT EXISTS idx_reminders_task ON reminders(task_id)');

  const client = {
    async query(sql, params = []) {
      const { sql: q, args } = compileSql(sql, params);
      const stmt = sqlite.prepare(q);
      const trimmed = q.trimStart().toUpperCase();
      const returnsRows = trimmed.startsWith('SELECT') || /\bRETURNING\b/i.test(q);
      if (returnsRows) {
        const rows = stmt.all(...args).map(hydrateRow);
        return { rows, rowCount: rows.length };
      }
      const res = stmt.run(...args);
      return { rows: [], rowCount: Number(res.changes || 0) };
    },
    sqlite,
  };

  let txDepth = 0;
  async function tx(uid, fn) {
    const nested = txDepth > 0;
    const sp = nested ? `sp_${txDepth}` : null;
    if (nested) sqlite.exec(`SAVEPOINT ${sp}`);
    else sqlite.exec('BEGIN IMMEDIATE');
    txDepth++;
    try {
      const res = await fn(client);
      txDepth--;
      if (nested) sqlite.exec(`RELEASE SAVEPOINT ${sp}`);
      else sqlite.exec('COMMIT');
      return res;
    } catch (e) {
      txDepth--;
      try {
        if (nested) sqlite.exec(`ROLLBACK TO SAVEPOINT ${sp}; RELEASE SAVEPOINT ${sp}`);
        else sqlite.exec('ROLLBACK');
      } catch {}
      throw e;
    }
  }

  /** Empties the system after writing a copy of it. */
  async function reset(copyPath) {
    for (let i = 0; txDepth > 0 && i < 100; i++) await new Promise(r => setTimeout(r, 50));
    if (txDepth > 0) throw new Error('the database is busy');
    // no await from here on, so no other request can write in between
    sqlite.prepare('VACUUM INTO ?').run(copyPath);   // fails if the file exists, and then nothing is deleted
    fs.chmodSync(copyPath, 0o600);
    const fk = sqlite.prepare('PRAGMA foreign_keys').get()?.foreign_keys;
    sqlite.exec('PRAGMA foreign_keys=OFF; BEGIN IMMEDIATE');
    try {
      // app_kv holds the push keys of the server, not data of people
      for (const { name } of sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name <> 'app_kv'").all()) sqlite.exec(`DELETE FROM "${name}"`);
      sqlite.exec('COMMIT');
    } catch (e) {
      sqlite.exec('ROLLBACK');
      throw e;
    } finally {
      if (fk) sqlite.exec('PRAGMA foreign_keys=ON');
    }
  }

  return {
    query: client.query,
    tx,
    reset,
    close: () => sqlite.close(),
    path: filePath,
  };
}
