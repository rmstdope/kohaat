import { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Browser, type Person, admin, loggedIn, maja, testGoogle } from "../dev/signIn";
import type { AccountSummary, User } from "../shared/api";
import type { Quiz, QuizSummary } from "../shared/quiz";
import { SESSION_LIFETIME_MS } from "./accounts";
import { type App, startApp } from "./app";

const MINUTE = 60 * 1000;
let dataDir: string;
let app: App;
let clock: number;
let mails: { to: string; code: string }[];
let mailDown: boolean;
/** Something that happens while the next mail is being sent. */
let meanwhile: (() => Promise<unknown>) | undefined;

const start = () =>
  startApp({
    port: 0,
    dataDir,
    revision: "test",
    google: testGoogle,
    adminEmail: admin.email,
    now: () => clock,
    mailer: {
      sendResetCode: async () => {},
      sendNoAccount: async () => {},
      async sendCode(to, code) {
        if (mailDown) throw new Error("The mail service is down");
        mails.push({ to, code });
        const happens = meanwhile;
        meanwhile = undefined;
        await happens?.();
      },
    },
  });

beforeEach(async () => {
  dataDir = mkdtempSync(join(tmpdir(), "kohaat-"));
  clock = 1_700_000_000_000;
  mails = [];
  mailDown = false;
  meanwhile = undefined;
  app = await start();
});

afterEach(async () => {
  await app.stop();
  rmSync(dataDir, { recursive: true, force: true });
});

const karin = { name: "Karin", email: "karin.holm@example.com", password: "hemligt123" };

const browser = (address?: string) => new Browser(app.url, address);
const as = (person: Person) => loggedIn(app.url, person);
const post = (who: Browser, path: string, body: unknown = {}) => who.fetch(`/api/email/${path}`, { method: "POST", body });
const signUp = (who: Browser, input: Partial<typeof karin> = {}) => post(who, "signup", { ...karin, ...input });
const logIn = (who: Browser, email = karin.email, password = karin.password) => post(who, "login", { email, password });
const type = (who: Browser, code: string) => post(who, "code", { code });
const lastCode = () => mails.at(-1)!.code;
/** A code that is not the one sent. */
const wrongCode = () => (lastCode() === "000000" ? "111111" : "000000");
const errorOf = async (response: Response) => ((await response.json()) as { error?: string }).error;
const read = async <Body>(who: Browser, path: string) => (await (await who.fetch(path)).json()) as Body;
const me = async (who: Browser) => (await read<{ user: User | null }>(who, "/api/me")).user;
const accounts = async () => (await read<{ accounts: AccountSummary[] }>(await as(admin), "/api/users")).accounts;
const pending = async (who: Browser) => (await read<{ signup: { email: string } | null }>(who, "/api/email/signup")).signup;
const stored = () => {
  const db = new Database(join(dataDir, "kohaat.sqlite"), { readonly: true });
  const count = (db.query("SELECT COUNT(*) AS n FROM signups").get() as { n: number }).n;
  db.close();
  return count;
};

/** A new account made all the way, from a browser of its own. */
async function register(input: Partial<typeof karin> = {}) {
  const who = browser();
  await signUp(who, input);
  await type(who, lastCode());
  return who;
}

async function makeQuiz(who: Browser, title: string) {
  const created = await who.fetch("/api/quizzes", { method: "POST", body: { title, description: "", questions: [] } });
  return ((await created.json()) as { quiz: Quiz }).quiz.id;
}
const titles = async (who: Browser) => (await read<{ quizzes: QuizSummary[] }>(who, "/api/quizzes")).quizzes.map((quiz) => quiz.title);

describe("signing up", () => {
  test("sends a code, and there is no account until it has been typed", async () => {
    const who = browser();
    expect((await signUp(who, { email: " Karin.Holm@Example.com " })).status).toBe(200);
    expect(mails).toEqual([{ to: karin.email, code: expect.stringMatching(/^\d{6}$/) }]);
    expect(await pending(who)).toEqual(expect.objectContaining({ email: karin.email, name: "Karin" }));
    expect(await me(who)).toBeNull();
    expect((await accounts()).map((account) => account.email)).toEqual([admin.email]);
  });

  test("a right code makes the account and logs in; it may be pasted with a space", async () => {
    const who = browser();
    await signUp(who);
    const done = await type(who, ` ${lastCode().slice(0, 3)} ${lastCode().slice(3)} `);
    expect(await done.json()).toEqual({ had: false });
    expect(await me(who)).toMatchObject({ name: "Karin", isAdmin: false });
    expect(await pending(who)).toBeNull();
    expect(await accounts()).toContainEqual(expect.objectContaining({ fullName: "Karin", email: karin.email, quizCount: 0 }));
  });

  test("the address alone does not let a code be typed: the browser that asked for it must", async () => {
    await signUp(browser());
    expect(await errorOf(await type(browser(), lastCode()))).toBe("signup-gone");
  });

  test("a stranger's sign-up with your address cannot be confirmed from your page", async () => {
    const mine = browser();
    await signUp(mine);
    clock += MINUTE;
    await signUp(browser("10.0.0.66"), { password: "angripare1" });
    expect(await errorOf(await type(mine, lastCode()))).toBe("code-wrong");
    expect(await me(mine)).toBeNull();
  });

  test("what the form would refuse, the server refuses too", async () => {
    for (const input of [{ name: " " }, { email: "a@b.se,c@d.se" }, { password: "1234567" }]) {
      expect(await errorOf(await signUp(browser(), input))).toBe("bad-request");
    }
    expect(mails).toEqual([]);
  });

  test("a mail that could not be sent says so, keeps nothing and does not count", async () => {
    mailDown = true;
    const who = browser();
    expect(await errorOf(await signUp(who))).toBe("mail-failed");
    expect(stored()).toBe(0);
    mailDown = false;
    expect((await signUp(who)).status).toBe(200);
  });
});

describe("the code", () => {
  test("works for 30 minutes", async () => {
    const who = browser();
    await signUp(who);
    clock += 30 * MINUTE - 1;
    expect((await type(who, lastCode())).status).toBe(200);

    const late = browser();
    await signUp(late, { email: "sen@example.com" });
    clock += 30 * MINUTE;
    expect(await errorOf(await type(late, lastCode()))).toBe("code-expired");
  });

  test("stops working after five wrong tries, until a new one is asked for", async () => {
    const who = browser();
    await signUp(who);
    for (let i = 0; i < 4; i++) expect(await errorOf(await type(who, wrongCode()))).toBe("code-wrong");
    expect(await errorOf(await type(who, wrongCode()))).toBe("code-locked");
    expect(await errorOf(await type(who, lastCode()))).toBe("code-locked");
    clock += MINUTE;
    expect(await (await post(who, "resend")).json()).toEqual({ sent: true, waitMs: MINUTE });
    expect((await type(who, lastCode())).status).toBe(200);
  });

  test("a locked code is replaced at once, without waiting out the minute", async () => {
    const who = browser();
    await signUp(who);
    for (let i = 0; i < 5; i++) await type(who, wrongCode());
    expect(await (await post(who, "resend")).json()).toEqual({ sent: true, waitMs: MINUTE });
    expect(mails).toHaveLength(2);
    expect((await type(who, lastCode())).status).toBe(200);
  });

  test("locked codes are still held to five an hour", async () => {
    const who = browser();
    await signUp(who);
    for (let sent = 1; sent < 5; sent++) {
      for (let i = 0; i < 5; i++) await type(who, wrongCode());
      expect((await post(who, "resend")).status).toBe(200);
    }
    for (let i = 0; i < 5; i++) await type(who, wrongCode());
    expect(await errorOf(await post(who, "resend"))).toBe("too-many-codes");
  });

  test("a new one replaces the older one; within a minute none is sent", async () => {
    const who = browser();
    await signUp(who);
    const first = lastCode();
    clock += MINUTE - 1;
    expect(await (await post(who, "resend")).json()).toEqual({ sent: false, waitMs: 1 });
    expect(mails).toHaveLength(1);
    clock += 1;
    expect(await (await post(who, "resend")).json()).toEqual({ sent: true, waitMs: MINUTE });
    if (first !== lastCode()) expect(await errorOf(await type(who, first))).toBe("code-expired");
    expect((await type(who, lastCode())).status).toBe(200);
  });

  test("signing up again within a minute keeps the code, with what was typed now", async () => {
    const who = browser();
    await signUp(who);
    await signUp(who, { name: "Kajsa" });
    expect(mails).toHaveLength(1);
    await type(who, lastCode());
    expect(await me(who)).toMatchObject({ name: "Kajsa" });
  });

  test("changing the address sends a code to the new one and ends the earlier sign-up", async () => {
    const who = browser();
    await signUp(who, { email: "fel@example.com" });
    await signUp(who);
    expect(mails.map((mail) => mail.to)).toEqual(["fel@example.com", karin.email]);
    expect(stored()).toBe(1);
  });

  test("five codes an hour to one address", async () => {
    const who = browser();
    await signUp(who);
    for (let i = 0; i < 4; i++) {
      clock += MINUTE;
      expect((await post(who, "resend")).status).toBe(200);
    }
    clock += MINUTE;
    expect(await errorOf(await post(who, "resend"))).toBe("too-many-codes");
    expect(await errorOf(await signUp(browser("10.0.0.2")))).toBe("too-many-codes");
    clock += 60 * MINUTE;
    expect((await post(who, "resend")).status).toBe(200);
  });

  test("twenty an hour from one place", async () => {
    for (let i = 0; i < 20; i++) expect((await signUp(browser(), { email: `${i}@example.com` })).status).toBe(200);
    expect(await errorOf(await signUp(browser(), { email: "21@example.com" }))).toBe("too-many-codes");
    expect((await signUp(browser("10.0.0.2"), { email: "21@example.com" })).status).toBe(200);
  });

  test("an unfinished sign-up is deleted after a day", async () => {
    const who = browser();
    await signUp(who);
    clock += 24 * 60 * MINUTE;
    expect(await pending(who)).toBeNull();
    expect(await errorOf(await type(who, lastCode()))).toBe("signup-gone");
    await app.stop();
    app = await start();
    expect(stored()).toBe(0);
  });
});

describe("logging in", () => {
  test("with the address and password of a confirmed account, for 30 days", async () => {
    await register();
    const who = browser();
    expect(await (await logIn(who, "Karin.Holm@example.com")).json()).toEqual({ next: "quizzes" });
    expect(await me(who)).toMatchObject({ name: "Karin" });
    clock += SESSION_LIFETIME_MS - 1;
    expect(await me(who)).not.toBeNull();
    clock += 1;
    expect(await me(who)).toBeNull();
  });

  test("says the same for no account, a wrong password and a Google account", async () => {
    await register();
    await as(maja);
    expect(await errorOf(await logIn(browser(), "ingen@example.com"))).toBe("login-failed");
    expect(await errorOf(await logIn(browser(), karin.email, "fel-fel-fel"))).toBe("login-failed");
    expect(await errorOf(await logIn(browser(), maja.email))).toBe("login-failed");
  });

  test("before the code has been typed sends a new code and leads to it", async () => {
    await signUp(browser());
    clock += MINUTE;
    const who = browser();
    expect(await (await logIn(who)).json()).toEqual({ next: "code", email: karin.email, unconfirmed: true });
    expect(mails).toHaveLength(2);
    expect((await type(who, lastCode())).status).toBe(200);
  });

  test("within a minute of a code sends none, and that code still works", async () => {
    const first = browser();
    await signUp(first);
    const who = browser();
    expect(await (await logIn(who)).json()).toEqual({ next: "code", email: karin.email, unconfirmed: false });
    expect(mails).toHaveLength(1);
    expect(await pending(first)).not.toBeNull();
    expect((await type(who, lastCode())).status).toBe(200);
  });

  test("an unconfirmed login says when the mail could not be sent", async () => {
    await signUp(browser());
    clock += MINUTE;
    mailDown = true;
    expect(await errorOf(await logIn(browser()))).toBe("mail-failed");
  });

  test("ten wrong tries from one place are enough; right ones do not count", async () => {
    await register();
    for (let i = 0; i < 12; i++) expect((await logIn(browser("10.0.0.9"))).status).toBe(200);
    for (let i = 0; i < 10; i++) expect(await errorOf(await logIn(browser("10.0.0.9"), karin.email, "fel-fel-fel"))).toBe("login-failed");
    expect(await errorOf(await logIn(browser("10.0.0.9")))).toBe("rate-limited");
    expect((await logIn(browser("10.0.0.2"))).status).toBe(200);
  });
});

describe("a Google login while the code is on its way", () => {
  /** The next mail waits here, and Google logs the address in meanwhile. */
  const googleLogin = () => as({ email: karin.email, name: "Karin Holm" });

  test("throws away a sign-up that is just being made", async () => {
    meanwhile = googleLogin;
    const who = browser();
    expect(await errorOf(await signUp(who))).toBe("mail-failed");
    expect(stored()).toBe(0);
  });

  test("leaves nothing to log in to, or to send a new code for", async () => {
    const first = browser();
    await signUp(first);
    clock += MINUTE;
    meanwhile = googleLogin;
    expect(await errorOf(await logIn(browser()))).toBe("login-failed");
    expect(stored()).toBe(0);

    await signUp(first, { email: "en.till@example.com" });
    clock += MINUTE;
    meanwhile = () => as({ email: "en.till@example.com", name: "En Till" });
    expect(await errorOf(await post(first, "resend"))).toBe("signup-gone");
  });
});

describe("one person, one account", () => {
  test("signing up with the address of a Google account logs in to it, name and quizzes as before", async () => {
    const google = await as(maja);
    await makeQuiz(google, "Djur");
    const who = browser();
    await signUp(who, { name: "Någon annan", email: maja.email });
    expect((await logIn(browser(), maja.email)).status).toBe(200); // to the code page, not in
    expect(await (await type(who, lastCode())).json()).toEqual({ had: true });
    expect(await me(who)).toMatchObject({ id: (await me(google))!.id, name: "Maja" });
    expect(await titles(who)).toEqual(["Djur"]);
    expect(await (await logIn(browser(), maja.email)).json()).toEqual({ next: "quizzes" });
    expect(await accounts()).toHaveLength(2);
  });

  test("signing up again replaces the password, but only once the code is typed", async () => {
    await register();
    clock += MINUTE;
    const who = browser();
    await signUp(who, { password: "nytt-lösen" });
    expect((await logIn(browser())).status).toBe(200);
    expect(await (await type(who, lastCode())).json()).toEqual({ had: true });
    expect(await errorOf(await logIn(browser()))).toBe("login-failed");
    expect((await logIn(browser(), karin.email, "nytt-lösen")).status).toBe(200);
  });

  test("Google with the address of an email account is the same account, under its chosen name", async () => {
    const email = await register({ name: "Kajsa" });
    await makeQuiz(email, "Djur");
    const google = browser();
    const back = await google.logIn({ email: "Karin.Holm@example.com", name: "Karin Holm", given_name: "Karin" });
    expect(back.headers.get("Location")).toBe("/quizzes");
    expect(await me(google)).toMatchObject({ id: (await me(email))!.id, name: "Kajsa" });
    expect(await titles(google)).toEqual(["Djur"]);
    expect((await logIn(browser())).status).toBe(200);
    expect(await accounts()).toHaveLength(2);
  });

  test("Google throws an unfinished sign-up away, password and code", async () => {
    const who = browser();
    await signUp(who);
    await as({ email: karin.email, name: "Karin Holm" });
    expect(await errorOf(await type(who, lastCode()))).toBe("signup-gone");
    expect(await errorOf(await logIn(browser()))).toBe("login-failed");
  });

  test("the administrator's address makes the administrator, whichever way", async () => {
    const who = await register({ name: "Sam", email: admin.email });
    expect(await me(who)).toMatchObject({ isAdmin: true });
    const google = await as(admin);
    expect(await me(google)).toMatchObject({ id: (await me(who))!.id, isAdmin: true });
  });

  test("a deleted account can be made again, empty", async () => {
    const who = await register();
    await makeQuiz(who, "Djur");
    const boss = await as(admin);
    await boss.fetch(`/api/users/${(await me(who))!.id}`, { method: "DELETE" });
    expect(await errorOf(await logIn(browser()))).toBe("login-failed");
    clock += MINUTE;
    expect(await titles(await register())).toEqual([]);
  });
});

test("/api/me says whether an account can be made with email", async () => {
  expect(await read<object>(browser(), "/api/me")).toEqual({ user: null, emailLogin: true });
  await app.stop();
  app = await startApp({ port: 0, dataDir, revision: "test" });
  expect(await read<object>(browser(), "/api/me")).toEqual({ user: null, emailLogin: false });
});
