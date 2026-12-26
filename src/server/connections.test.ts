import { afterEach, beforeEach, expect, test } from "bun:test";
import type { Database } from "bun:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Accounts } from "./accounts";
import { ACCESS_LIFETIME_MS, CODE_LIFETIME_MS, Connections, type Grant } from "./connections";
import { openDatabase } from "./db";
import { challengeFor } from "./google";

let dataDir: string;
let db: Database;
let accounts: Accounts;
let connections: Connections;
let now: number;
let userId: number;

const verifier = "a-verifier-that-is-long-enough-to-be-one-0123456789";
const grant = (): Grant => ({ userId, name: "ChatGPT", clientId: "client-1", redirectUri: "https://chatgpt.com/cb", challenge: challengeFor(verifier) });
const redeem = (code: string, change: Partial<{ clientId: string; redirectUri: string; verifier: string }> = {}) =>
  connections.redeem(code, { clientId: "client-1", redirectUri: "https://chatgpt.com/cb", verifier, ...change });
const connect = () => redeem(connections.issueCode(grant()))!;

beforeEach(() => {
  dataDir = mkdtempSync(join(tmpdir(), "kohaat-"));
  db = openDatabase(dataDir);
  accounts = new Accounts(db);
  now = Date.UTC(2026, 11, 26, 12);
  connections = new Connections(db, accounts, () => now);
  userId = accounts.signIn({ sub: "1", email: "karin@example.com", fullName: "Karin Ek", firstName: "Karin" }).user.id;
});

afterEach(() => {
  db.close();
  rmSync(dataDir, { recursive: true, force: true });
});

test("a code gives tokens once, and the connection is listed from then on", () => {
  const code = connections.issueCode(grant());
  expect(connections.list(userId)).toEqual([]);
  const tokens = redeem(code)!;
  expect(connections.list(userId)).toEqual([{ id: expect.any(Number), name: "ChatGPT", connectedAt: now, lastUsedAt: null }]);
  expect(connections.authenticate(tokens.access)).toMatchObject({ userId });
  expect(redeem(code)).toBeUndefined();
});

test("a code is refused to another client, another address, without its verifier, and when old", () => {
  expect(redeem(connections.issueCode(grant()), { clientId: "client-2" })).toBeUndefined();
  expect(redeem(connections.issueCode(grant()), { redirectUri: "https://evil.example/cb" })).toBeUndefined();
  expect(redeem(connections.issueCode(grant()), { verifier: "another-verifier-0123456789012345678901234" })).toBeUndefined();
  const code = connections.issueCode(grant());
  now += CODE_LIFETIME_MS;
  expect(redeem(code)).toBeUndefined();
  expect(connections.list(userId)).toEqual([]);
});

test("a code from before the account was deleted gives nothing", () => {
  const code = connections.issueCode(grant());
  accounts.delete(userId);
  expect(redeem(code)).toBeUndefined();
});

test("an access token lasts an hour, and the refresh token gives new ones with no end", () => {
  const first = connect();
  now += ACCESS_LIFETIME_MS;
  expect(connections.authenticate(first.access)).toBeUndefined();
  now += 400 * 24 * ACCESS_LIFETIME_MS;
  const second = connections.refresh(first.refresh, "client-1")!;
  expect(second.refresh).not.toBe(first.refresh);
  expect(connections.authenticate(second.access)).toMatchObject({ userId });
});

test("another client cannot use the refresh token", () => {
  expect(connections.refresh(connect().refresh, "client-2")).toBeUndefined();
  expect(connections.list(userId)).toHaveLength(1);
});

test("a replaced refresh token works again for a minute, and later ends the connection", () => {
  const first = connect();
  connections.refresh(first.refresh, "client-1");
  now += 30_000;
  const retried = connections.refresh(first.refresh, "client-1")!;
  expect(retried).toBeDefined();
  now += 61_000;
  expect(connections.refresh(first.refresh, "client-1")).toBeUndefined();
  expect(connections.list(userId)).toEqual([]);
  expect(connections.authenticate(retried.access)).toBeUndefined();
});

test("the newest connection is first, and using one says when", () => {
  const first = connect();
  now += 1000;
  const second = redeem(connections.issueCode({ ...grant(), name: null }))!;
  expect(connections.list(userId).map((c) => c.name)).toEqual([null, "ChatGPT"]);
  now += 1000;
  connections.used(connections.authenticate(first.access)!.connectionId);
  expect(connections.list(userId).map((c) => c.lastUsedAt)).toEqual([null, now]);
  expect(second.access).toBeDefined();
});

test("disconnecting ends it at once, and only one's own", () => {
  const tokens = connect();
  const [{ id }] = connections.list(userId) as [{ id: number }];
  connections.disconnect(userId + 1, id);
  expect(connections.list(userId)).toHaveLength(1);
  connections.disconnect(userId, id);
  expect(connections.list(userId)).toEqual([]);
  expect(connections.authenticate(tokens.access)).toBeUndefined();
  expect(connections.refresh(tokens.refresh, "client-1")).toBeUndefined();
});
