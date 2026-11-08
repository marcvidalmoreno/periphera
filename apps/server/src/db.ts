/**
 * SQLite storage for the event log.
 *
 * We use Node's built-in `node:sqlite` (no native module to compile on
 * Windows). The log is a single table. Append-only is enforced by the
 * DATABASE, not by convention: two triggers abort any UPDATE or DELETE.
 * Even a buggy future feature cannot rewrite history.
 */
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS events (
    seq        INTEGER PRIMARY KEY AUTOINCREMENT, -- the log's own counter: 1, 2, 3...
    id         TEXT    NOT NULL UNIQUE,
    ts         TEXT    NOT NULL,                  -- ISO 8601, for humans
    v          INTEGER NOT NULL,                  -- schema version
    session_id TEXT    NOT NULL,
    task_id    TEXT,
    agent_id   TEXT,
    type       TEXT    NOT NULL,
    payload    TEXT    NOT NULL                   -- JSON
  );

  CREATE INDEX IF NOT EXISTS events_by_session ON events (session_id, seq);

  CREATE TRIGGER IF NOT EXISTS events_are_append_only_update
  BEFORE UPDATE ON events
  BEGIN SELECT RAISE(ABORT, 'events are append-only'); END;

  CREATE TRIGGER IF NOT EXISTS events_are_append_only_delete
  BEFORE DELETE ON events
  BEGIN SELECT RAISE(ABORT, 'events are append-only'); END;
`;

/** Open (or create) the database. Pass ':memory:' in tests. */
export function openDatabase(file: string): DatabaseSync {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL;'); // readers never block the writer
  db.exec(SCHEMA);
  return db;
}
