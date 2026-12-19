import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import * as schema from './schema';
import * as fs from 'fs';
import * as path from 'path';

const dbPath = process.env['DB_PATH'] ?? './data/audiovault.db';

// Ensure directory exists
const dbDir = path.dirname(dbPath);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

const sqlite = new Database(dbPath);

// Enable WAL mode and foreign keys
sqlite.pragma('journal_mode = WAL');
sqlite.pragma('foreign_keys = ON');

// Create tables if they don't exist (migrations in production would use drizzle-kit)
sqlite.exec(`
  CREATE TABLE IF NOT EXISTS records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    original_name TEXT NOT NULL,
    display_name TEXT,
    recorded_at INTEGER NOT NULL,
    file_path TEXT NOT NULL,
    audio_deleted INTEGER NOT NULL DEFAULT 0,
    transcription TEXT,
    summary TEXT,
    notes TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    transcribed_at INTEGER,
    processed_at INTEGER,
    duration_seconds INTEGER,
    created_at INTEGER NOT NULL DEFAULT (unixepoch()),
    updated_at INTEGER NOT NULL DEFAULT (unixepoch())
  );

  CREATE TABLE IF NOT EXISTS tags (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL,
    parent_id INTEGER REFERENCES tags(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS record_tags (
    record_id INTEGER NOT NULL REFERENCES records(id) ON DELETE CASCADE,
    tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (record_id, tag_id)
  );

  CREATE TABLE IF NOT EXISTS processing_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    record_id INTEGER NOT NULL REFERENCES records(id) ON DELETE CASCADE,
    action TEXT NOT NULL,
    triggered_by TEXT NOT NULL,
    status TEXT NOT NULL,
    error_msg TEXT,
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
  );

  CREATE TABLE IF NOT EXISTS daily_limits (
    date TEXT PRIMARY KEY,
    llm_count INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    tag_mode TEXT NOT NULL DEFAULT 'or',
    tag_query TEXT,
    report TEXT,
    notes TEXT,
    report_period_start INTEGER,
    report_period_end INTEGER,
    last_generated_at INTEGER,
    last_error TEXT,
    created_at INTEGER NOT NULL DEFAULT (unixepoch()),
    updated_at INTEGER NOT NULL DEFAULT (unixepoch())
  );

  CREATE TABLE IF NOT EXISTS project_tags (
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (project_id, tag_id)
  );

  CREATE TABLE IF NOT EXISTS project_records (
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    record_id INTEGER NOT NULL REFERENCES records(id) ON DELETE CASCADE,
    state TEXT NOT NULL,
    updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
    PRIMARY KEY (project_id, record_id)
  );

  CREATE TABLE IF NOT EXISTS contacts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    role TEXT,
    email TEXT,
    phone TEXT,
    notes TEXT,
    created_at INTEGER NOT NULL DEFAULT (unixepoch()),
    updated_at INTEGER NOT NULL DEFAULT (unixepoch())
  );

  CREATE TABLE IF NOT EXISTS project_contacts (
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
    PRIMARY KEY (project_id, contact_id)
  );

  CREATE TABLE IF NOT EXISTS project_folders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
  );

  CREATE TABLE IF NOT EXISTS record_contacts (
    record_id INTEGER NOT NULL REFERENCES records(id) ON DELETE CASCADE,
    contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
    PRIMARY KEY (record_id, contact_id)
  );

  CREATE TABLE IF NOT EXISTS project_documents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    original_name TEXT NOT NULL,
    stored_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
  );
`);

// Idempotent column additions for existing databases
try {
  sqlite.exec(`ALTER TABLE tags ADD COLUMN parent_id INTEGER REFERENCES tags(id) ON DELETE SET NULL`);
} catch (_e) {
  // Column already exists
}

try {
  sqlite.exec(`ALTER TABLE projects ADD COLUMN notes TEXT`);
} catch (_e) {
  // Column already exists
}

try {
  sqlite.exec(`ALTER TABLE projects ADD COLUMN tag_query TEXT`);
} catch (_e) {
  // Column already exists
}

try {
  sqlite.exec(`ALTER TABLE projects ADD COLUMN folder_id INTEGER REFERENCES project_folders(id) ON DELETE SET NULL`);
} catch (_e) {
  // Column already exists
}

// Convert legacy projects (flat project_tags + tag_mode) to the boolean tag_query format.
{
  const legacy = sqlite
    .prepare(`SELECT id, tag_mode FROM projects WHERE tag_query IS NULL`)
    .all() as Array<{ id: number; tag_mode: string }>;
  const tagIdsOf = sqlite.prepare(`SELECT tag_id FROM project_tags WHERE project_id = ?`);
  const setQuery = sqlite.prepare(`UPDATE projects SET tag_query = ? WHERE id = ?`);
  for (const p of legacy) {
    const tagIds = (tagIdsOf.all(p.id) as Array<{ tag_id: number }>).map((r) => r.tag_id);
    const query = {
      type: 'group',
      op: p.tag_mode === 'and' ? 'and' : 'or',
      not: false,
      children: tagIds.map((tag_id) => ({ type: 'tag', tag_id, not: false })),
    };
    setQuery.run(JSON.stringify(query), p.id);
  }
}

// Create FTS5 virtual table for full-text search
try {
  sqlite.exec(`
    CREATE VIRTUAL TABLE IF NOT EXISTS records_fts USING fts5(
      transcription,
      summary,
      content='records',
      content_rowid='id'
    );

    CREATE TRIGGER IF NOT EXISTS records_ai AFTER INSERT ON records BEGIN
      INSERT INTO records_fts(rowid, transcription, summary)
      VALUES (new.id, new.transcription, new.summary);
    END;

    CREATE TRIGGER IF NOT EXISTS records_ad AFTER DELETE ON records BEGIN
      INSERT INTO records_fts(records_fts, rowid, transcription, summary)
      VALUES ('delete', old.id, old.transcription, old.summary);
    END;

    CREATE TRIGGER IF NOT EXISTS records_au AFTER UPDATE ON records BEGIN
      INSERT INTO records_fts(records_fts, rowid, transcription, summary)
      VALUES ('delete', old.id, old.transcription, old.summary);
      INSERT INTO records_fts(rowid, transcription, summary)
      VALUES (new.id, new.transcription, new.summary);
    END;
  `);
} catch (_e) {
  // FTS5 triggers may already exist
}

export const db = drizzle(sqlite, { schema });
export { sqlite };

export default db;
