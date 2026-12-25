import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Browser, type Person, admin, loggedIn, maja, testGoogle } from "../dev/signIn";
import type { AccountDetails, AccountSummary, User } from "../shared/api";
import type { Quiz, QuizSummary } from "../shared/quiz";
import { type App, startApp } from "./app";

const MINUTE = 60 * 1000;
let dataDir: string;
let app: App;
let clock: number;
let mails: { to: string; code?: string }[];

beforeEach(async () => {
  dataDir = mkdtempSync(join(tmpdir(), "kohaat-"));
  clock = 1_700_000_000_000;
  mails = [];
  app = await startApp({
    port: 0,
    dataDir,
    revision: "test",
    google: testGoogle,
    adminEmail: admin.email,
    now: () => clock,
    mailer: {
      sendCode: async (to, code) => void mails.push({ to, code }),
      sendResetCode: async (to, code) => void mails.push({ to, code }),
      sendNoAccount: async (to) => void mails.push({ to }),
    },
  });
});

afterEach(async () => {
  await app.stop();
  rmSync(dataDir, { recursive: true, force: true });
});

const karin = { name: "Karin", email: "karin.holm@example.com", password: "hemligt123" };
const NEW = "nytt-losen-9";
const browser = (address?: string) => new Browser(app.url, address);
const as = (person: Person) => loggedIn(app.url, person);
const errorOf = async (response: Response) => ((await response.json()) as { error?: string }).error;
const me = async (who: Browser) => ((await (await who.fetch("/api/me")).json()) as { user: User | null }).user;
const details = async (who: Browser) => (await (await who.fetch("/api/account")).json()) as AccountDetails;
const rename = (who: Browser, name: unknown) => who.fetch("/api/account/name", { method: "PUT", body: { name } });
const change = (who: Browser, current: unknown, password: unknown = NEW) =>
  who.fetch("/api/account/password", { method: "PUT", body: { current, password } });
const remove = (who: Browser) => who.fetch("/api/account", { method: "DELETE", body: {} });
const quizzes = async (who: Browser) => ((await (await who.fetch("/api/quizzes")).json()) as { quizzes: QuizSummary[] }).quizzes;
const accounts = async (who: Browser) => ((await (await who.fetch("/api/users")).json()) as { accounts: AccountSummary[] }).accounts;

async function makeQuiz(who: Browser, title: string, shared = false) {
  const created = await who.fetch("/api/quizzes", { method: "POST", body: { title, description: "", questions: [] } });
  const { quiz } = (await created.json()) as { quiz: Quiz };
  if (shared) await who.fetch(`/api/quizzes/${quiz.id}/shared`, { method: "PUT", body: { shared: true } });
}

/** A browser logged in to an account with a password. */
async function withPassword(address = "10.0.0.90") {
  const who = browser(address);
  await who.fetch("/api/email/signup", { method: "POST", body: karin });
  await who.fetch("/api/email/code", { method: "POST", body: { code: mails.at(-1)!.code } });
  clock += MINUTE;
  return who;
}
const login = (address: string, password = karin.password) =>
  browser(address).fetch("/api/email/login", { method: "POST", body: { email: karin.email, password } });

test("every part of it is for somebody logged in", async () => {
  const nobody = browser();
  expect((await nobody.fetch("/api/account")).status).toBe(401);
  expect((await rename(nobody, "Eva")).status).toBe(401);
  expect((await change(nobody, "x")).status).toBe(401);
  expect((await remove(nobody)).status).toBe(401);
});

describe("the account's details", () => {
  test("say whether there is a password, and how many quizzes there are", async () => {
    const who = await withPassword();
    await makeQuiz(who, "A");
    await makeQuiz(who, "B", true);
    expect(await details(who)).toEqual({ name: "Karin", email: karin.email, isAdmin: false, hasPassword: true, quizCount: 2, sharedCount: 1 });
    const google = await as(maja);
    expect(await details(google)).toMatchObject({ name: "Maja", hasPassword: false, quizCount: 0, sharedCount: 0 });
    expect((await details(await as(admin))).isAdmin).toBe(true);
  });
});

describe("choosing a name", () => {
  test("shows at once in the bar, on shared quizzes and on the administrator's list", async () => {
    const who = await as(maja);
    await makeQuiz(who, "Delat", true);
    expect((await rename(who, "  Maja E.  ")).status).toBe(200);
    expect(await me(who)).toMatchObject({ name: "Maja E." });
    const other = await as({ ...admin, email: "eva@example.com", sub: "eva", name: "Eva L", given_name: "Eva" });
    expect((await quizzes(other)).map((quiz) => quiz.ownerName)).toEqual(["Maja E."]);
    const listed = (await accounts(await as(admin))).find((account) => account.email === maja.email);
    expect(listed).toMatchObject({ fullName: "Maja E.", name: "Maja E." });
  });

  test("stays when the person logs in with Google again", async () => {
    const who = await as(maja);
    await rename(who, "Maja E.");
    const again = await as(maja);
    expect(await me(again)).toMatchObject({ name: "Maja E." });
  });

  test("one who never chose is shown as before", async () => {
    const listed = (await accounts(await as(admin))).find((account) => account.email === admin.email);
    expect(listed).toMatchObject({ fullName: "Sam Berg", name: "Sam" });
  });

  test("is 1–30 characters, not counting spaces around it; somebody else may have the same", async () => {
    const who = await as(maja);
    for (const bad of ["", "   ", "x".repeat(31), 5, undefined]) expect(await errorOf(await rename(who, bad))).toBe("bad-request");
    expect(await me(who)).toMatchObject({ name: "Maja" });
    expect((await rename(who, ` ${"x".repeat(30)} `)).status).toBe(200);
    const other = await withPassword();
    expect((await rename(other, "x".repeat(30))).status).toBe(200);
  });
});

describe("changing the password", () => {
  test("logs out every other login, also those with Google, and keeps this one", async () => {
    const here = await withPassword();
    const elsewhere = browser("10.0.0.91");
    await elsewhere.fetch("/api/email/login", { method: "POST", body: { email: karin.email, password: karin.password } });
    const google = browser("10.0.0.92");
    await google.logIn({ email: karin.email, name: "Karin Holm", given_name: "Karin" });
    expect(await me(google)).not.toBeNull();

    expect((await change(here, karin.password)).status).toBe(200);
    expect(await me(here)).toMatchObject({ name: "Karin" });
    expect(await me(elsewhere)).toBeNull();
    expect(await me(google)).toBeNull();
    expect((await login("10.0.0.93", karin.password)).status).toBe(400);
    expect((await login("10.0.0.93", NEW)).status).toBe(200);
  });

  test("a wrong old password changes nothing", async () => {
    const here = await withPassword();
    const elsewhere = browser("10.0.0.91");
    await elsewhere.fetch("/api/email/login", { method: "POST", body: { email: karin.email, password: karin.password } });
    expect(await errorOf(await change(here, "fel-losen-1"))).toBe("password-wrong");
    expect(await me(elsewhere)).not.toBeNull();
    expect((await login("10.0.0.93", karin.password)).status).toBe(200);
  });

  test("a new one that is too short, or not text, is refused", async () => {
    const here = await withPassword();
    expect(await errorOf(await change(here, karin.password, "kort"))).toBe("bad-request");
    expect(await errorOf(await change(here, karin.password, 12345678))).toBe("bad-request");
    expect(await errorOf(await change(here, undefined))).toBe("bad-request");
    expect((await login("10.0.0.93", karin.password)).status).toBe(200);
  });

  test("an account with only Google has no password to change", async () => {
    const google = await as(maja);
    expect(await errorOf(await change(google, ""))).toBe("bad-request");
    expect(await errorOf(await change(google, "x", NEW))).toBe("bad-request");
  });

  test("only wrong passwords from one address count", async () => {
    const here = await withPassword("10.0.0.90");
    let current = karin.password;
    for (let i = 0; i < 5; i++) {
      expect((await change(here, current, `${NEW}${i}`)).status).toBe(200);
      current = `${NEW}${i}`;
    }
    for (let i = 0; i < 10; i++) expect(await errorOf(await change(here, "fel-losen-1"))).toBe("password-wrong");
    expect(await errorOf(await change(here, current))).toBe("rate-limited");
    clock += 5 * MINUTE;
    expect((await change(here, current)).status).toBe(200);
  });

  test("a login with Google does not forgive the wrong passwords, and they do not block Google", async () => {
    const here = await withPassword("10.0.0.90");
    for (let i = 0; i < 10; i++) await change(here, "fel-losen-1");
    const google = browser("10.0.0.90");
    expect((await google.logIn(maja)).headers.get("Location")).toMatch(/^\/quizzes/);
    expect(await errorOf(await change(here, karin.password))).toBe("rate-limited");
  });

  test("a new password that is too short, or an account without one, costs no attempt", async () => {
    const here = await withPassword("10.0.0.90");
    for (let i = 0; i < 12; i++) expect(await errorOf(await change(here, karin.password, "kort"))).toBe("bad-request");
    expect((await change(here, karin.password)).status).toBe(200);
  });

  test("the login page's wrong passwords count here too", async () => {
    const here = await withPassword("10.0.0.90");
    for (let i = 0; i < 10; i++) await login("10.0.0.90", "fel-losen-1");
    expect(await errorOf(await change(here, karin.password))).toBe("rate-limited");
  });
});

describe("deleting the account", () => {
  test("takes the quizzes, ends every login and the address can make a new, empty account", async () => {
    const here = await withPassword();
    await makeQuiz(here, "A", true);
    await makeQuiz(here, "B");
    const elsewhere = browser("10.0.0.91");
    await elsewhere.fetch("/api/email/login", { method: "POST", body: { email: karin.email, password: karin.password } });
    const other = await as(maja);
    expect((await quizzes(other)).map((quiz) => quiz.title)).toEqual(["A"]);

    const done = await remove(here);
    expect(done.status).toBe(200);
    expect(done.headers.getSetCookie().join()).toMatch(/kohaat_session=;.*Max-Age=0/);
    expect(await me(here)).toBeNull();
    expect(await me(elsewhere)).toBeNull();
    expect(await quizzes(other)).toEqual([]);
    expect((await login("10.0.0.93")).status).toBe(400);
    expect(await errorOf(await remove(here))).toBe("unauthorized");

    // The same person may make an account again, and it is empty.
    const again = await withPassword("10.0.0.94");
    expect(await details(again)).toMatchObject({ quizCount: 0, hasPassword: true });
  });

  test("the administrator's own account cannot be deleted, but others still can", async () => {
    const boss = await as(admin);
    expect(await errorOf(await remove(boss))).toBe("cannot-delete-self");
    expect(await me(boss)).not.toBeNull();
    const other = await as(maja);
    const id = (await me(other))!.id;
    expect((await boss.fetch(`/api/users/${id}`, { method: "DELETE" })).status).toBe(200);
  });
});
