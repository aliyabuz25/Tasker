// SQLite database layer using Node's built-in node:sqlite (zero native npm deps).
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

CREATE TABLE IF NOT EXISTS reminders (
  id TEXT PRIMARY KEY,
  task_id TEXT REFERENCES tasks(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES profiles(id),
  created_by TEXT NOT NULL REFERENCES profiles(id),
  note TEXT,
  remind_at TEXT NOT NULL,
  sent_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_reminders_due ON reminders(remind_at) WHERE sent_at IS NULL;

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
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_messages_user ON messages(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS message_images (
  message_id TEXT PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
  mime TEXT NOT NULL,
  data BLOB NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS otp_codes (
  phone TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS ai_settings (
  company_id TEXT PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'anthropic' CHECK (provider IN ('anthropic','openai')),
  base_url TEXT,
  api_key TEXT,
  model TEXT,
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

// Convert $1, $2... positional placeholders (which may repeat) to SQLite ? placeholders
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
  if (typeof r.has_image === 'number') r.has_image = Boolean(r.has_image);
  return r;
}

export function createDb(filePath) {
  if (filePath !== ':memory:') {
    fs.mkdirSync(path.dirname(path.resolve(filePath)), { recursive: true });
  }
  const sqlite = new DatabaseSync(filePath);
  sqlite.exec(SCHEMA);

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

  return {
    query: client.query,
    tx,
    close: () => sqlite.close(),
    path: filePath,
  };
}
