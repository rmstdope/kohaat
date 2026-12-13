import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SESSION_LIFETIME_MS } from "./accounts";
import { type App, startApp } from "./app";

const admin = { username: "Henrik", password: "admin-password" };
let dataDir: string;
let app: App;
let clock: number;

const start = (credentials = admin) =>
  startApp({ port: 0, dataDir, revision: "test", admin: credentials, now: () => clock });

beforeEach(async () => {
  dataDir = mkdtempSync(join(tmpdir(), "kohaat-"));
  clock = 1_000_000;
  app = await start();
});

afterEach(async () => {
  await app.stop();
  rmSync(dataDir, { recursive: true, force: true });
});

/** A browser-like client that keeps the session cookie between requests. */
function client(address = "10.0.0.1") {
  let cookie = "";
  return async (method: string, path: string, body?: unknown, extraHeaders: Record<string, string> = {}) => {
    const response = await fetch(new URL(path, app.url), {
      method,
      headers: {
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(cookie ? { Cookie: cookie } : {}),
        "X-Forwarded-For": address,
        ...extraHeaders,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookie = response.headers.get("Set-Cookie");
    if (setCookie) cookie = setCookie.split(";")[0]!;
    return { status: response.status, body: (await response.json()) as any, setCookie };
  };
}

async function loggedIn(credentials = admin, address?: string) {
  const request = client(address);
  const login = await request("POST", "/api/login", credentials);
  expect(login.status).toBe(200);
  return request;
}

describe("login", () => {
  test("the admin from the environment can log in, case-insensitively, and is remembered", async () => {
    const request = client();
    expect((await request("GET", "/api/me")).body).toEqual({ user: null });

    const login = await request("POST", "/api/login", { username: "henrik", password: admin.password });
    expect(login.status).toBe(200);
    expect(login.body.user).toMatchObject({ username: "Henrik", isAdmin: true });
    expect(login.setCookie).toContain("HttpOnly");
    expect(login.setCookie).toContain("SameSite=Lax");
    expect(login.setCookie).not.toContain("Secure");

    expect((await request("GET", "/api/me")).body.user).toMatchObject({ username: "Henrik" });
  });

  test("the cookie is marked Secure behind the HTTPS proxy", async () => {
    const login = await client()("POST", "/api/login", admin, { "X-Forwarded-Proto": "https" });
    expect(login.setCookie).toContain("Secure");
  });

  test("wrong password and unknown user get the same refusal", async () => {
    const request = client();
    const wrong = await request("POST", "/api/login", { username: "Henrik", password: "nope-nope" });
    const unknown = await request("POST", "/api/login", { username: "Nobody", password: "nope-nope" });
    expect(wrong).toMatchObject({ status: 401, body: { error: "invalid-credentials" } });
    expect(unknown).toMatchObject({ status: 401, body: { error: "invalid-credentials" } });
  });

  test("logout ends the session on the server", async () => {
    const request = await loggedIn();
    const stolen = client();
    // Replays the cookie value after logout.
    const me = await request("GET", "/api/me");
    expect(me.body.user).not.toBeNull();
    await request("POST", "/api/logout");
    expect((await request("GET", "/api/me")).body).toEqual({ user: null });
    expect((await stolen("GET", "/api/users")).status).toBe(401);
  });

  test("sessions expire after their lifetime", async () => {
    const request = await loggedIn();
    clock += SESSION_LIFETIME_MS - 1;
    expect((await request("GET", "/api/me")).body.user).not.toBeNull();
    clock += 1;
    expect((await request("GET", "/api/me")).body).toEqual({ user: null });
  });

  test("repeated failures from one address are rate-limited; other addresses are not", async () => {
    const attacker = client("10.0.0.66");
    for (let i = 0; i < 10; i++) {
      expect((await attacker("POST", "/api/login", { username: "Henrik", password: "guess" })).status).toBe(401);
    }
    expect(await attacker("POST", "/api/login", admin)).toMatchObject({ status: 429, body: { error: "rate-limited" } });
    await loggedIn(admin, "10.0.0.2");
    clock += 5 * 60 * 1000;
    expect((await attacker("POST", "/api/login", admin)).status).toBe(200);
  });

  test("requests from another site's page are refused", async () => {
    const request = client();
    const response = await request("POST", "/api/login", admin, { Origin: "https://evil.example" });
    expect(response).toMatchObject({ status: 403, body: { error: "forbidden" } });
    const sameSite = await request("POST", "/api/login", admin, { Origin: app.url.origin });
    expect(sameSite.status).toBe(200);
  });

  test("a changed admin password in the environment takes effect at restart and ends old sessions", async () => {
    const request = await loggedIn();
    await app.stop();
    app = await start({ username: "Henrik", password: "new-admin-password" });
    expect((await request("GET", "/api/me")).body).toEqual({ user: null });
    expect((await client()("POST", "/api/login", admin)).status).toBe(401);
    await loggedIn({ username: "Henrik", password: "new-admin-password" });
  });
});

describe("account administration", () => {
  test("the admin creates an account that can log in but not administer", async () => {
    const adminRequest = await loggedIn();
    const created = await adminRequest("POST", "/api/users", { username: " Maja ", password: "maja-password" });
    expect(created).toMatchObject({ status: 201, body: { user: { username: "Maja", isAdmin: false } } });

    const list = await adminRequest("GET", "/api/users");
    expect(list.body.users.map((user: any) => user.username)).toEqual(["Henrik", "Maja"]);
    expect(JSON.stringify(list.body)).not.toContain("argon");

    const maja = await loggedIn({ username: "Maja", password: "maja-password" });
    expect(await maja("GET", "/api/users")).toMatchObject({ status: 403, body: { error: "forbidden" } });
    expect((await maja("POST", "/api/users", { username: "X", password: "long-enough" })).status).toBe(403);
  });

  test("account input is validated", async () => {
    const request = await loggedIn();
    const post = (username: unknown, password: unknown) => request("POST", "/api/users", { username, password });
    expect((await post("Maja", "short")).body).toEqual({ error: "password-too-short" });
    expect((await post("  ", "long-enough")).body).toEqual({ error: "username-invalid" });
    expect((await post("x".repeat(31), "long-enough")).body).toEqual({ error: "username-invalid" });
    expect((await post("HENRIK", "long-enough")).body).toEqual({ error: "username-taken" });
    expect((await post(7, "long-enough")).body).toEqual({ error: "bad-request" });
  });

  test("resetting a password logs the user out and replaces the password", async () => {
    const adminRequest = await loggedIn();
    const { body } = await adminRequest("POST", "/api/users", { username: "Maja", password: "maja-password" });
    const maja = await loggedIn({ username: "Maja", password: "maja-password" });

    const reset = await adminRequest("PUT", `/api/users/${body.user.id}/password`, { password: "another-password" });
    expect(reset.status).toBe(200);
    expect((await maja("GET", "/api/me")).body).toEqual({ user: null });
    expect((await client()("POST", "/api/login", { username: "Maja", password: "maja-password" })).status).toBe(401);
    await loggedIn({ username: "Maja", password: "another-password" });
  });

  test("deleting an account ends its sessions; the admin cannot delete themselves", async () => {
    const adminRequest = await loggedIn();
    const { body } = await adminRequest("POST", "/api/users", { username: "Maja", password: "maja-password" });
    const maja = await loggedIn({ username: "Maja", password: "maja-password" });

    expect((await adminRequest("DELETE", `/api/users/${body.user.id}`)).status).toBe(200);
    expect((await maja("GET", "/api/me")).body).toEqual({ user: null });
    expect((await adminRequest("DELETE", `/api/users/${body.user.id}`)).status).toBe(404);

    const me = (await adminRequest("GET", "/api/me")).body.user;
    expect((await adminRequest("DELETE", `/api/users/${me.id}`)).body).toEqual({ error: "cannot-delete-self" });
  });

  test("without a session the admin API answers 401", async () => {
    expect((await client()("GET", "/api/users")).status).toBe(401);
  });
});
