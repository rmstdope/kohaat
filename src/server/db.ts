import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

/**
 * Migrations are applied in order at startup, one transaction each. They must
 * stay backward-compatible: the previous release may be restored against a
 * database that a newer release has already migrated. Never edit a migration
 * that has been deployed; add a new one.
 */
const migrations: string[][] = [
  [`CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT`],
  [
    `CREATE TABLE users (
       id INTEGER PRIMARY KEY,
       username TEXT NOT NULL UNIQUE COLLATE NOCASE,
       password_hash TEXT NOT NULL,
       is_admin INTEGER NOT NULL DEFAULT 0,
       created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
     ) STRICT`,
    `CREATE TABLE sessions (
       token_hash TEXT PRIMARY KEY,
       user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
       expires_at INTEGER NOT NULL
     ) STRICT`,
  ],
  [
    // Questions are stored as one JSON document: a quiz is always read and saved whole.
    `CREATE TABLE quizzes (
       id INTEGER PRIMARY KEY,
       owner_id INTEGER REFERENCES users (id) ON DELETE SET NULL,
       title TEXT NOT NULL,
       description TEXT NOT NULL DEFAULT '',
       questions TEXT NOT NULL DEFAULT '[]',
       created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
       updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
     ) STRICT`,
  ],
  [
    // A new quiz is private. Those from before sharing existed stay visible to everyone.
    `ALTER TABLE quizzes ADD COLUMN shared INTEGER NOT NULL DEFAULT 0`,
    `UPDATE quizzes SET shared = 1`,
  ],
  [
    // Accounts come from Google. The username and password columns stay, so the
    // previous release can still read the table; a Google account leaves the password empty.
    `ALTER TABLE users ADD COLUMN google_sub TEXT`,
    `ALTER TABLE users ADD COLUMN email TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE users ADD COLUMN full_name TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE users ADD COLUMN first_name TEXT NOT NULL DEFAULT ''`,
    `CREATE UNIQUE INDEX users_google_sub ON users (google_sub)`,
  ],
  [
    // Accounts with email and password. The password goes in users.password_hash, and an
    // account without Google has google_sub 'none:…': the previous release deletes those
    // without one. A name the person chose is not overwritten by Google's.
    `ALTER TABLE users ADD COLUMN own_name INTEGER NOT NULL DEFAULT 0`,
    // Sign-ups waiting for their code. One for each attempt, not for each address, so
    // that a code only confirms the name and password it was sent for.
    `CREATE TABLE signups (
       id INTEGER PRIMARY KEY,
       email TEXT NOT NULL,
       name TEXT NOT NULL,
       password_hash TEXT NOT NULL,
       code_hash TEXT NOT NULL,
       old_code_hashes TEXT NOT NULL DEFAULT '[]',
       wrong_tries INTEGER NOT NULL DEFAULT 0,
       sent_at INTEGER NOT NULL,
       created_at INTEGER NOT NULL
     ) STRICT`,
    `CREATE TABLE signup_browsers (
       token_hash TEXT PRIMARY KEY,
       signup_id INTEGER NOT NULL REFERENCES signups (id) ON DELETE CASCADE
     ) STRICT`,
  ],
  [
    // AI assistants a creator has let in, and the hashes of the tokens they read with.
    `CREATE TABLE connections (
       id INTEGER PRIMARY KEY,
       user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
       client_id TEXT NOT NULL,
       name TEXT,
       created_at INTEGER NOT NULL,
       last_used_at INTEGER
     ) STRICT`,
    `CREATE TABLE connection_tokens (
       token_hash TEXT PRIMARY KEY,
       connection_id INTEGER NOT NULL REFERENCES connections (id) ON DELETE CASCADE,
       kind TEXT NOT NULL,
       expires_at INTEGER,
       used_at INTEGER
     ) STRICT`,
  ],
  [
    // An assistant let in while it could only read stays so. The previous release
    // inserts without the column, and it asked only about reading.
    `ALTER TABLE connections ADD COLUMN can_change INTEGER NOT NULL DEFAULT 0`,
  ],
  [
    // A deleted quiz's number is never given to another one: an editor or an assistant
    // that still holds it must find nothing. SQLite only promises that of a table
    // created so, which is why it is copied. The columns stay as they were.
    `CREATE TABLE quizzes_numbered (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       owner_id INTEGER REFERENCES users (id) ON DELETE SET NULL,
       title TEXT NOT NULL,
       description TEXT NOT NULL DEFAULT '',
       questions TEXT NOT NULL DEFAULT '[]',
       created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
       updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
       shared INTEGER NOT NULL DEFAULT 0
     ) STRICT`,
    `INSERT INTO quizzes_numbered (id, owner_id, title, description, questions, created_at, updated_at, shared)
     SELECT id, owner_id, title, description, questions, created_at, updated_at, shared FROM quizzes`,
    `DROP TABLE quizzes`,
    `ALTER TABLE quizzes_numbered RENAME TO quizzes`,
  ],
];

export function openDatabase(dataDir: string): Database {
  mkdirSync(dataDir, { recursive: true });
  const db = new Database(join(dataDir, "kohaat.sqlite"), { create: true, strict: true });
  db.run("PRAGMA journal_mode = WAL");
  db.run("PRAGMA foreign_keys = ON");
  db.run("PRAGMA busy_timeout = 5000");
  migrate(db);
  return db;
}

function migrate(db: Database): void {
  const { user_version: current } = db.query("PRAGMA user_version").get() as { user_version: number };
  for (let version = current; version < migrations.length; version++) {
    db.transaction(() => {
      for (const statement of migrations[version]!) db.run(statement);
      db.run(`PRAGMA user_version = ${version + 1}`);
    })();
  }
}

/** Increments and returns the persisted start counter. */
export function recordStart(db: Database): number {
  const row = db
    .query(
      `INSERT INTO meta (key, value) VALUES ('starts', '1')
       ON CONFLICT (key) DO UPDATE SET value = CAST(value AS INTEGER) + 1
       RETURNING value`,
    )
    .get() as { value: string };
  return Number(row.value);
}
