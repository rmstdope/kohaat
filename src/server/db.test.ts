import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDatabase } from "./db";

test("quizzes from before sharing existed become shared; later ones start private", () => {
  const dataDir = mkdtempSync(join(tmpdir(), "kohaat-"));
  try {
    // The quizzes table as the release before sharing left it.
    const old = new Database(join(dataDir, "kohaat.sqlite"), { create: true });
    old.run(`CREATE TABLE quizzes (id INTEGER PRIMARY KEY, title TEXT NOT NULL) STRICT`);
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
