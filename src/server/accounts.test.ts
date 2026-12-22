import { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Browser, type Person, admin, loggedIn, maja, testGoogle } from "../dev/signIn";
import type { AccountSummary, User } from "../shared/api";
import type { Quiz, QuizSummary } from "../shared/quiz";
import { SESSION_LIFETIME_MS } from "./accounts";
import { type App, type AppOptions, startApp } from "./app";

let dataDir: string;
let app: App;
let clock: number;

const start = (options: Partial<AppOptions> = {}) =>
  startApp({ port: 0, dataDir, revision: "test", google: testGoogle, adminEmail: admin.email, now: () => clock, ...options });

beforeEach(async () => {
  dataDir = mkdtempSync(join(tmpdir(), "kohaat-"));
  clock = 1_700_000_000_000;
  app = await start();
});

afterEach(async () => {
  await app.stop();
  rmSync(dataDir, { recursive: true, force: true });
});

const browser = (address?: string) => new Browser(app.url, address);
const as = (person: Person) => loggedIn(app.url, person);
async function read<Body>(who: Browser, path: string): Promise<Body> {
  return (await (await who.fetch(path)).json()) as Body;
}
const me = async (who: Browser) => (await read<{ user: User | null }>(who, "/api/me")).user;
const accounts = async (who: Browser) => (await read<{ accounts: AccountSummary[] }>(who, "/api/users")).accounts;
const quizzes = async (who: Browser) => (await read<{ quizzes: QuizSummary[] }>(who, "/api/quizzes")).quizzes;
const location = (response: Response) => response.headers.get("Location");

async function makeQuiz(who: Browser, title: string, shared = false): Promise<number> {
  const created = await who.fetch("/api/quizzes", { method: "POST", body: { title, description: "", questions: [] } });
  const { quiz } = (await created.json()) as { quiz: Quiz };
  if (shared) await who.fetch(`/api/quizzes/${quiz.id}/shared`, { method: "PUT", body: { shared: true } });
  return quiz.id;
}

describe("logging in with Google", () => {
  test("the first time makes an account and says so; later times go straight in", async () => {
    const first = browser();
    expect(await me(first)).toBeNull();
    expect(location(await first.logIn(maja))).toBe("/quizzes?welcome");
    expect(await me(first)).toMatchObject({ name: "Maja", isAdmin: false });

    const second = browser();
    expect(location(await second.logIn(maja))).toBe("/quizzes");
    expect((await me(second))?.id).toBe((await me(first))?.id);
  });

  test("the session cookie is closed to scripts, lasts 30 days and is Secure behind the proxy", async () => {
    const start = await browser().fetch("/api/auth/google", { headers: { "X-Forwarded-Proto": "https" } });
    expect(start.status).toBe(302);
    expect(new URL(location(start)!).searchParams.get("redirect_uri")).toBe(`https://${app.url.host}/api/auth/google/callback`);
    expect(start.headers.get("Set-Cookie")).toMatch(/HttpOnly.*SameSite=Lax.*Secure/);

    const who = browser();
    const done = await who.logIn(maja);
    const session = done.headers.getSetCookie().find((cookie) => cookie.startsWith("kohaat_session="));
    expect(session).toContain("HttpOnly");
    expect(session).toContain("SameSite=Lax");
    expect(session).toContain(`Max-Age=${SESSION_LIFETIME_MS / 1000}`);
    expect(session).not.toContain("Secure");

    clock += SESSION_LIFETIME_MS - 1;
    expect(await me(who)).not.toBeNull();
    clock += 1;
    expect(await me(who)).toBeNull();
  });

  test("the name and address follow Google's", async () => {
    await as({ ...maja, sub: "7" });
    const renamed = await as({ sub: "7", email: "ny@example.com", name: "Mia Ek", given_name: "Mia" });
    expect(await me(renamed)).toMatchObject({ name: "Mia" });
    expect(await accounts(await as(admin))).toContainEqual(expect.objectContaining({ fullName: "Mia Ek", email: "ny@example.com" }));
  });

  test("the admin is the account with the address from the settings, whatever its case", async () => {
    const who = await as({ ...admin, email: "Sam.Berg@Example.com" });
    expect(await me(who)).toMatchObject({ isAdmin: true });
  });

  test("there is only one admin, also when the address moves to another Google account", async () => {
    const before = await as({ ...admin, sub: "old" });
    const now = await as({ ...admin, sub: "new" });
    expect(await me(now)).toMatchObject({ isAdmin: true });
    expect(await me(before)).toMatchObject({ isAdmin: false });
    expect((await accounts(now)).filter((account) => account.isAdmin)).toHaveLength(1);
  });

  test("changing one's mind at Google says nothing and makes no account", async () => {
    const who = browser();
    await who.fetch("/api/auth/google");
    const back = await who.fetch("/api/auth/google/callback?error=access_denied&state=x");
    expect(location(back)).toBe("/login");
    expect(await accounts(await as(admin))).toHaveLength(1);
  });

  test("a return that does not match what was started is refused", async () => {
    const who = browser();
    await who.fetch("/api/auth/google");
    expect(location(await who.fetch("/api/auth/google/callback?code=abc&state=wrong"))).toBe("/login?error=google");
    expect(location(await browser().fetch("/api/auth/google/callback?code=abc&state=x"))).toBe("/login?error=google");
    expect(await me(who)).toBeNull();
  });

  test("an unreachable Google, or none set up, is said on the login page", async () => {
    await app.stop();
    app = await start({ google: { ...testGoogle, tokenUrl: "http://127.0.0.1:1/token" } });
    expect(location(await browser().logIn(maja))).toBe("/login?error=google");
    await app.stop();
    app = await start({ google: undefined });
    expect(location(await browser().fetch("/api/auth/google"))).toBe("/login?error=google");
  });

  test("repeated failures from one address are rate-limited; other addresses are not", async () => {
    const attacker = browser("10.0.0.66");
    for (let i = 0; i < 10; i++) {
      expect(location(await attacker.fetch("/api/auth/google/callback?code=abc&state=x"))).toBe("/login?error=google");
    }
    expect(location(await attacker.fetch("/api/auth/google/callback?code=abc&state=x"))).toBe("/login?error=rate-limited");
    expect(location(await attacker.logIn(maja))).toBe("/login?error=rate-limited");
    expect(location(await browser("10.0.0.2").logIn(maja))).toBe("/quizzes?welcome");
    clock += 5 * 60 * 1000;
    expect(location(await attacker.logIn(maja))).toBe("/quizzes");
  });

  test("logging out ends the session on the server", async () => {
    const who = await as(maja);
    const stolen = who.cookie;
    await who.fetch("/api/logout", { method: "POST", body: {} });
    expect(await me(who)).toBeNull();
    expect((await browser().fetch("/api/quizzes", { headers: { Cookie: stolen } })).status).toBe(401);
  });

  test("requests from another site's page are refused", async () => {
    const who = await as(maja);
    const response = await who.fetch("/api/logout", { method: "POST", body: {}, headers: { Origin: "https://evil.example" } });
    expect(response.status).toBe(403);
  });
});

describe("the old username and password accounts", () => {
  /** A database as the release before this one left it, with quizzes of two accounts. */
  async function startOnOldData() {
    await app.stop();
    rmSync(dataDir, { recursive: true, force: true });
    mkdirSync(dataDir);
    const db = new Database(join(dataDir, "kohaat.sqlite"), { create: true });
    for (const statement of [
      "CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT",
      `CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, password_hash TEXT NOT NULL,
         is_admin INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP) STRICT`,
      `CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
         expires_at INTEGER NOT NULL) STRICT`,
      `CREATE TABLE quizzes (id INTEGER PRIMARY KEY, owner_id INTEGER REFERENCES users (id) ON DELETE SET NULL,
         title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', questions TEXT NOT NULL DEFAULT '[]',
         created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
         shared INTEGER NOT NULL DEFAULT 0) STRICT`,
      "INSERT INTO users (id, username, password_hash, is_admin) VALUES (1, 'Henrik', 'x', 1), (2, 'Olle', 'x', 0)",
      "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ('t', 1, 9999999999999)",
      "INSERT INTO quizzes (owner_id, title, shared) VALUES (1, 'Delat', 1), (2, 'Privat', 0)",
      "PRAGMA user_version = 4",
    ]) {
      db.run(statement);
    }
    db.close();
    app = await start();
  }

  test("are removed, and their quizzes wait for the admin, shared ones without a name", async () => {
    await startOnOldData();
    const other = await as(maja);
    expect(await quizzes(other)).toEqual([expect.objectContaining({ title: "Delat", ownerName: null, shared: true })]);

    const boss = await as(admin);
    expect(await quizzes(boss)).toEqual([
      expect.objectContaining({ title: "Delat", ownerName: "Sam", shared: true, own: true }),
      expect.objectContaining({ title: "Privat", ownerName: "Sam", shared: false, own: true }),
    ]);
    expect((await accounts(boss)).map((account) => account.fullName)).toEqual(["Sam Berg", "Maja Ek"]);
  });

  test("go to an admin who already has an account", async () => {
    await as(admin);
    await app.stop();
    const db = new Database(join(dataDir, "kohaat.sqlite"));
    db.run("INSERT INTO quizzes (owner_id, title) VALUES (NULL, 'Gammalt')");
    db.close();
    app = await start();
    expect(await quizzes(await as(admin))).toEqual([expect.objectContaining({ title: "Gammalt", own: true })]);
  });
});

describe("account administration", () => {
  test("lists the admin first, then A–Ö, with each account's quizzes", async () => {
    await as({ email: "o@example.com", name: "Örjan Ås" });
    const eva = await as({ email: "eva@example.com", name: "Eva Lind", given_name: "Eva" });
    await makeQuiz(eva, "Ett", true);
    await makeQuiz(eva, "Två");
    await as({ email: "a@example.com", name: "Åke Ek" });
    const boss = await as(admin);

    const list = await accounts(boss);
    expect(list.map((account) => account.fullName)).toEqual(["Sam Berg", "Eva Lind", "Åke Ek", "Örjan Ås"]);
    expect(list[1]).toEqual({
      id: expect.any(Number),
      name: "Eva",
      fullName: "Eva Lind",
      email: "eva@example.com",
      isAdmin: false,
      quizCount: 2,
      sharedCount: 1,
    });
    expect(list[0]).toMatchObject({ isAdmin: true, quizCount: 0, sharedCount: 0 });
  });

  test("deleting an account deletes its quizzes and sessions, and it can come back empty", async () => {
    const who = await as(maja);
    await makeQuiz(who, "Delat", true);
    await makeQuiz(who, "Privat");
    const boss = await as(admin);
    const id = (await me(who))!.id;

    expect((await boss.fetch(`/api/users/${id}`, { method: "DELETE" })).status).toBe(200);
    expect(await me(who)).toBeNull();
    expect((await who.fetch("/api/quizzes")).status).toBe(401);
    expect(await quizzes(boss)).toEqual([]);
    expect((await boss.fetch(`/api/users/${id}`, { method: "DELETE" })).status).toBe(404);

    const again = browser();
    expect(location(await again.logIn(maja))).toBe("/quizzes?welcome");
    expect((await accounts(boss))[1]).toMatchObject({ quizCount: 0 });
  });

  test("the admin cannot delete themselves", async () => {
    const boss = await as(admin);
    const response = await boss.fetch(`/api/users/${(await me(boss))!.id}`, { method: "DELETE" });
    expect(await response.json()).toEqual({ error: "cannot-delete-self" });
  });

  test("is for the admin only", async () => {
    const who = await as(maja);
    expect((await who.fetch("/api/users")).status).toBe(403);
    expect((await who.fetch("/api/users/1", { method: "DELETE" })).status).toBe(403);
    expect((await browser().fetch("/api/users")).status).toBe(401);
  });

  test("there is no way to make an account or set a password", async () => {
    const boss = await as(admin);
    expect((await boss.fetch("/api/users", { method: "POST", body: {} })).status).toBe(404);
    expect((await boss.fetch("/api/login", { method: "POST", body: {} })).status).toBe(404);
  });
});

test("the contact address comes from the settings", async () => {
  const contact = async () => (await (await browser().fetch("/api/contact")).json()) as unknown;
  expect(await contact()).toEqual({ email: null });
  await app.stop();
  app = await start({ contactEmail: "kontakt@example.com" });
  expect(await contact()).toEqual({ email: "kontakt@example.com" });
});
