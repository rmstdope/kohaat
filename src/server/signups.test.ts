/** What only shows when something else happens while a sign-up waits for its password hash. */
import { afterEach, beforeEach, expect, test } from "bun:test";
import type { Database } from "bun:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Accounts } from "./accounts";
import { openDatabase } from "./db";
import { SendLimit } from "./sendLimit";
import { Signups } from "./signups";

const karin = { name: "Karin", email: "karin.holm@example.com", password: "hemligt123" };

let dataDir: string;
let db: Database;
let accounts: Accounts;
let signups: Signups;
let token: string;

const googleLogin = () => accounts.signIn({ sub: "1", email: karin.email, fullName: "Karin Holm", firstName: "Karin" });

beforeEach(async () => {
  dataDir = mkdtempSync(join(tmpdir(), "kohaat-"));
  db = openDatabase(dataDir);
  accounts = new Accounts(db);
  const mailer = { sendCode: async () => {}, sendResetCode: async () => {}, sendNoAccount: async () => {} };
  signups = new Signups(db, accounts, mailer, Date.now, new SendLimit());
  token = await signups.start(karin, undefined, "here");
});

afterEach(() => {
  db.close();
  rmSync(dataDir, { recursive: true, force: true });
});

test("Google logs in while a sign-up is typed again within the minute", async () => {
  const again = signups.start(karin, token, "here");
  googleLogin();
  await expect(again).rejects.toMatchObject({ code: "mail-failed" });
});

test("Google logs in while the password of an unconfirmed login is checked", async () => {
  const resumed = signups.resume(karin.email, karin.password, undefined, "here");
  googleLogin();
  expect(await resumed).toBeUndefined();
});
