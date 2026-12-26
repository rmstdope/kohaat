import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDatabase } from "./db";

/** The quizzes table as it was before sharing existed. */
const firstQuizzes = `CREATE TABLE quizzes (
  id INTEGER PRIMARY KEY, owner_id INTEGER, title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '', questions TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT`;

test("quizzes from before sharing existed become shared; later ones start private", () => {
  const dataDir = mkdtempSync(join(tmpdir(), "kohaat-"));
  try {
    // The quizzes table as the release before sharing left it.
    const old = new Database(join(dataDir, "kohaat.sqlite"), { create: true });
    old.run(firstQuizzes);
    old.run(`INSERT INTO quizzes (title) VALUES ('Gammalt')`);
    old.run(`CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT NOT NULL) STRICT`);
    old.run("PRAGMA user_version = 3");
    old.close();

    const db = openDatabase(dataDir);
    db.run(`INSERT INTO quizzes (title) VALUES ('Nytt')`);
    expect(db.query("SELECT title, shared FROM quizzes ORDER BY id").all()).toEqual([
      { title: "Gammalt", shared: 1 },
      { title: "Nytt", shared: 0 },
    ]);
    db.close();
  } finally {
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test("assistants connected before they could change anything can still only read", () => {
  const dataDir = mkdtempSync(join(tmpdir(), "kohaat-"));
  try {
    // The connections table as the release that could only read left it.
    const old = new Database(join(dataDir, "kohaat.sqlite"), { create: true });
    old.run(`CREATE TABLE connections (id INTEGER PRIMARY KEY, name TEXT) STRICT`);
    old.run(`INSERT INTO connections (name) VALUES ('Gammal')`);
    old.run(`CREATE TABLE users (id INTEGER PRIMARY KEY) STRICT`);
    old.run(firstQuizzes);
    old.run("ALTER TABLE quizzes ADD COLUMN shared INTEGER NOT NULL DEFAULT 0");
    old.run("PRAGMA user_version = 7");
    old.close();

    const db = openDatabase(dataDir);
    // As a restored previous release inserts, without the column.
    db.run(`INSERT INTO connections (name) VALUES ('Återställd')`);
    expect(db.query("SELECT name, can_change FROM connections ORDER BY id").all()).toEqual([
      { name: "Gammal", can_change: 0 },
      { name: "Återställd", can_change: 0 },
    ]);
    db.close();
  } finally {
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test("quizzes keep their numbers and contents, and a deleted one's number is not used again", () => {
  const dataDir = mkdtempSync(join(tmpdir(), "kohaat-"));
  try {
    // The database as the release before this left it.
    const first = openDatabase(dataDir);
    first.run("DROP TABLE quizzes");
    first.run(firstQuizzes);
    first.run("ALTER TABLE quizzes ADD COLUMN shared INTEGER NOT NULL DEFAULT 0");
    first.run("INSERT INTO users (id, username, password_hash) VALUES (1, 'maja', '')");
    first.run(`INSERT INTO quizzes VALUES (7, 1, 'Djur', 'Om djur', '[{}]', '2026-01-01', '2026-02-02', 1)`);
    first.run("PRAGMA user_version = 8");
    first.close();

    const db = openDatabase(dataDir);
    expect(db.query("SELECT * FROM quizzes").all()).toEqual([
      { id: 7, owner_id: 1, title: "Djur", description: "Om djur", questions: "[{}]", created_at: "2026-01-01", updated_at: "2026-02-02", shared: 1 },
    ]);
    db.run("DELETE FROM quizzes");
    db.run("INSERT INTO quizzes (title) VALUES ('Nytt')");
    expect(db.query("SELECT id FROM quizzes").all()).toEqual([{ id: 8 }]);
    db.close();
  } finally {
    rmSync(dataDir, { recursive: true, force: true });
  }
});
