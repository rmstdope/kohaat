import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Browser, type Person, admin, loggedIn, maja, testGoogle } from "../dev/signIn";
import type { PendingReset, User } from "../shared/api";
import { Accounts } from "./accounts";
import { type App, startApp } from "./app";
import { openDatabase } from "./db";

const MINUTE = 60 * 1000;
let dataDir: string;
let app: App;
let clock: number;
/** `code` is undefined for the mail to an address without an account. */
let mails: { to: string; kind: "signup" | "reset" | "no-account"; code?: string }[];
let mailDown: boolean;

beforeEach(async () => {
  dataDir = mkdtempSync(join(tmpdir(), "kohaat-"));
  clock = 1_700_000_000_000;
  mails = [];
  mailDown = false;
  const send = (to: string, kind: (typeof mails)[number]["kind"], code?: string) => {
    if (mailDown) throw new Error("The mail service is down");
    mails.push({ to, kind, code });
  };
  app = await startApp({
    port: 0,
    dataDir,
    revision: "test",
    google: testGoogle,
    adminEmail: admin.email,
    now: () => clock,
    mailer: {
      sendCode: async (to, code) => send(to, "signup", code),
      sendResetCode: async (to, code) => send(to, "reset", code),
      sendNoAccount: async (to) => send(to, "no-account"),
    },
  });
});

afterEach(async () => {
  await app.stop();
  rmSync(dataDir, { recursive: true, force: true });
});

const karin = { name: "Karin", email: "karin.holm@example.com", password: "hemligt123" };
const nobody = "ingen@example.com";
const NEW = "nytt-losen-9";

const browser = (address?: string) => new Browser(app.url, address);
const as = (person: Person) => loggedIn(app.url, person);
const post = (who: Browser, path: string, body: unknown = {}) => who.fetch(`/api/email/${path}`, { method: "POST", body });
const ask = (who: Browser, email = karin.email) => post(who, "reset", { email });
const type = (who: Browser, code: string) => post(who, "reset/code", { code });
const save = (who: Browser, password = NEW) => post(who, "reset/password", { password });
const resend = (who: Browser) => post(who, "reset/resend");
const logIn = (email = karin.email, password = karin.password) => post(browser("10.0.0.50"), "login", { email, password });
const lastCode = () => mails.at(-1)!.code!;
const wrongCode = () => (mails.at(-1)?.code === "000000" ? "111111" : "000000");
const errorOf = async (response: Response) => ((await response.json()) as { error?: string }).error;
const me = async (who: Browser) => ((await (await who.fetch("/api/me")).json()) as { user: User | null }).user;
const pending = async (who: Browser) => ((await (await who.fetch("/api/email/reset")).json()) as { reset: PendingReset | null }).reset;

/** An account with a password, made from a browser of its own; its mails are forgotten. */
async function register() {
  const who = browser("10.0.0.90");
  await post(who, "signup", karin);
  await post(who, "code", { code: lastCode() });
  clock += MINUTE;
  mails = [];
  return who;
}

/** A browser that has typed the right code and is about to choose a password. */
async function proved() {
  const who = browser();
  await ask(who);
  await type(who, lastCode());
  return who;
}

describe("asking for a new password", () => {
  test("answers the same with and without an account; only the mail differs", async () => {
    await register();
    const known = browser();
    const unknown = browser();
    const first = await ask(known, " Karin.Holm@Example.com ");
    const second = await ask(unknown, nobody);
    expect([first.status, second.status]).toEqual([200, 200]);
    expect(await first.json()).toEqual(await second.json());
    expect(mails).toEqual([
      { to: karin.email, kind: "reset", code: expect.stringMatching(/^\d{6}$/) },
      { to: nobody, kind: "no-account", code: undefined },
    ]);
    expect(await pending(known)).toEqual({ email: karin.email, stage: "code" });
    expect(await pending(unknown)).toEqual({ email: nobody, stage: "code" });
  });

  test("a sign-up nobody finished is no account", async () => {
    await post(browser(), "signup", karin);
    clock += MINUTE;
    await ask(browser());
    expect(mails.at(-1)!.kind).toBe("no-account");
  });

  test("an address that is none is refused", async () => {
    expect(await errorOf(await ask(browser(), "eva.lind"))).toBe("bad-request");
    expect(mails).toEqual([]);
  });

  test("again within a minute sends nothing, and the code already sent works", async () => {
    await register();
    await ask(browser());
    const who = browser();
    clock += MINUTE - 1;
    expect((await ask(who)).status).toBe(200);
    expect(mails).toHaveLength(1);
    expect((await type(who, lastCode())).status).toBe(200);
  });

  test.each([
    [karin.email, 4], // The sign-up's code was the first this hour to that address.
    [nobody, 5],
  ])("five codes an hour, with or without an account: %s", async (email, allowed) => {
    await register();
    const who = browser();
    for (let sent = 0; sent < allowed; sent++) {
      expect((await ask(who, email)).status).toBe(200);
      clock += MINUTE;
    }
    expect(await errorOf(await ask(who, email))).toBe("too-many-codes");
    expect(await errorOf(await resend(who))).toBe("too-many-codes");
  });

  test("a code for signing up just sent holds this one back, and says the mail did not go", async () => {
    await post(browser(), "signup", karin);
    expect(await errorOf(await ask(browser()))).toBe("mail-failed");
    expect(mails).toHaveLength(1);
  });

  test.each([karin.email, nobody])("a mail that could not be sent says so and does not count, for %s", async (email) => {
    await register();
    mailDown = true;
    expect(await errorOf(await ask(browser(), email))).toBe("mail-failed");
    mailDown = false;
    expect((await ask(browser(), email)).status).toBe(200);
    expect(mails).toHaveLength(1);
  });

  test("one place cannot ask without end", async () => {
    const who = browser();
    for (let i = 0; i < 30; i++) await ask(who, nobody);
    expect(await errorOf(await ask(who, nobody))).toBe("too-many-codes");
  });
});

describe("the code", () => {
  test.each([karin.email, nobody])("five wrong tries lock it, for %s", async (email) => {
    await register();
    const who = browser();
    await ask(who, email);
    for (let i = 0; i < 4; i++) expect(await errorOf(await type(who, wrongCode()))).toBe("code-wrong");
    expect(await errorOf(await type(who, wrongCode()))).toBe("code-locked");
    // A locked one is replaced at once.
    expect(await (await resend(who)).json()).toEqual({ sent: true, waitMs: MINUTE });
  });

  test("wrong tries are counted for the address, not for each browser", async () => {
    await register();
    const first = browser();
    await ask(first);
    const code = lastCode();
    for (let i = 0; i < 5; i++) {
      const who = browser();
      await ask(who);
      await type(who, wrongCode());
    }
    expect(await errorOf(await type(first, code))).toBe("code-locked");
  });

  test.each([karin.email, nobody])("works for 30 minutes, for %s", async (email) => {
    await register();
    const who = browser();
    await ask(who, email);
    clock += 30 * MINUTE;
    expect(await errorOf(await type(who, wrongCode()))).toBe("code-expired");
  });

  test("may be pasted with a space", async () => {
    await register();
    const who = browser();
    await ask(who);
    expect((await type(who, `${lastCode().slice(0, 3)} ${lastCode().slice(3)}`)).status).toBe(200);
    expect(await pending(who)).toEqual({ email: karin.email, stage: "password" });
    expect(await me(who)).toBeNull();
  });

  test("a new one stops the older one; within a minute none is sent", async () => {
    await register();
    const who = browser();
    await ask(who);
    const first = lastCode();
    expect(await (await resend(who)).json()).toEqual({ sent: false, waitMs: MINUTE });
    clock += MINUTE;
    expect(await (await resend(who)).json()).toEqual({ sent: true, waitMs: MINUTE });
    if (first !== lastCode()) expect(await errorOf(await type(who, first))).toBe("code-expired");
    expect((await type(who, lastCode())).status).toBe(200);
  });

  test("cannot be used twice, and asking again then sends a new one at once", async () => {
    await register();
    const who = await proved();
    const used = lastCode();
    expect(await errorOf(await type(who, used))).toBe("code-expired");
    const other = browser();
    await ask(other);
    expect(mails).toHaveLength(2);
    if (used !== lastCode()) expect(await errorOf(await type(other, used))).toBe("code-expired");
  });

  test("the browser that asked is the one that types it", async () => {
    await register();
    await ask(browser());
    expect(await errorOf(await type(browser(), lastCode()))).toBe("reset-gone");
  });
});

describe("the new password", () => {
  test("replaces the old one, logs in and ends every other login", async () => {
    const first = await register();
    const google = await as({ email: karin.email, name: "Karin Holm" });
    const who = await proved();
    // Nothing has changed until it is saved.
    expect((await logIn()).status).toBe(200);
    const stillIn = browser("10.0.0.51");
    await post(stillIn, "login", { email: karin.email, password: karin.password });

    const saved = await save(who);
    expect(saved.status).toBe(200);
    // No assistant was connected to this account.
    expect(await saved.json()).toEqual({ disconnected: false });
    expect(await me(who)).toMatchObject({ name: "Karin" });
    for (const other of [first, google, stillIn]) expect((await other.fetch("/api/quizzes")).status).toBe(401);
    expect(await errorOf(await logIn())).toBe("login-failed");
    expect((await logIn(karin.email, NEW)).status).toBe(200);
    expect(await pending(who)).toBeNull();
  });

  test("gives somebody who has only used Google a password, and Google still works", async () => {
    const google = await as(maja);
    const id = (await me(google))!.id;
    const who = browser();
    await ask(who, maja.email);
    expect(mails.at(-1)!.kind).toBe("reset");
    await type(who, lastCode());
    await save(who);
    expect(await me(who)).toMatchObject({ id });
    expect((await logIn(maja.email, NEW)).status).toBe(200);
    expect(await me(await as(maja))).toMatchObject({ id });
  });

  test("is at least 8 characters, and needs the code first", async () => {
    await register();
    const who = browser();
    await ask(who);
    expect(await errorOf(await save(who))).toBe("reset-gone");
    await type(who, lastCode());
    expect(await errorOf(await save(who, "1234567"))).toBe("bad-request");
    expect((await save(who)).status).toBe(200);
    expect(await errorOf(await save(who, "en-gang-till"))).toBe("reset-gone");
  });

  test("has to be saved within 30 minutes of the code", async () => {
    await register();
    const who = await proved();
    clock += 30 * MINUTE;
    expect(await pending(who)).toEqual({ email: karin.email, stage: "late" });
    expect(await errorOf(await save(who))).toBe("reset-late");
    expect((await logIn()).status).toBe(200);
  });

  test("going back gives it up: a new code is needed", async () => {
    await register();
    const who = await proved();
    await post(who, "reset/cancel");
    expect(await pending(who)).toBeNull();
    expect(await errorOf(await save(who))).toBe("reset-gone");
    await ask(who);
    expect(mails).toHaveLength(2);
  });

  test("never makes an account for one deleted meanwhile", async () => {
    await register();
    const who = await proved();
    const boss = await as(admin);
    await boss.fetch(`/api/users/${(await me(await as({ email: karin.email, name: "Karin" })))!.id}`, { method: "DELETE" });
    expect(await errorOf(await save(who))).toBe("reset-gone");
    expect(await errorOf(await logIn(karin.email, NEW))).toBe("login-failed");
  });

  test("a login with the old password still being checked does not outlast it", async () => {
    await register();
    const db = openDatabase(dataDir);
    const accounts = new Accounts(db);
    const hash = await Bun.password.hash(NEW);
    // The reset is saved while the old password is being compared.
    const login = accounts.checkPassword(karin.email, karin.password);
    accounts.resetPassword(karin.email, hash);
    const user = await login;
    db.close();
    expect(user).toBeUndefined();
  });

  test("a reset long ago does not tell, through the limits, that there is an account", async () => {
    await register();
    await save(await proved());
    clock += 5 * 60 * MINUTE;
    await post(browser(), "signup", karin);
    expect(await errorOf(await ask(browser()))).toBe("mail-failed");
  });

  test("throws away a sign-up waiting for the same address", async () => {
    await register();
    const stranger = browser("10.0.0.66");
    await post(stranger, "signup", { ...karin, password: "angripare1" });
    clock += MINUTE;
    const who = await proved();
    await save(who);
    expect(await errorOf(await post(stranger, "code", { code: "000000" }))).toBe("signup-gone");
  });
});
