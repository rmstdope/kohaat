import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type App, startApp } from "./app";

const revision = "0123456789abcdef0123456789abcdef01234567";
let dataDir: string;
let app: App;

const start = () => startApp({ port: 0, dataDir, revision });

beforeEach(async () => {
  dataDir = mkdtempSync(join(tmpdir(), "kohaat-"));
  app = await start();
});

afterEach(async () => {
  await app.stop();
  rmSync(dataDir, { recursive: true, force: true });
});

test("healthz answers 200", async () => {
  const response = await fetch(new URL("/healthz", app.url));
  expect(response.status).toBe(200);
});

test("release.json publishes the revision without redirect or caching", async () => {
  const response = await fetch(new URL("/release.json", app.url), { redirect: "manual" });
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(await response.json()).toEqual({ revision });
});

test("the start counter survives a restart", async () => {
  const first = await (await fetch(new URL("/api/status", app.url))).json();
  expect(first).toEqual({ revision, starts: 1 });
  await app.stop();
  app = await start();
  const second = await (await fetch(new URL("/api/status", app.url))).json();
  expect(second).toEqual({ revision, starts: 2 });
});

test("the WebSocket echoes messages", async () => {
  const url = new URL("/ws", app.url);
  url.protocol = "ws:";
  const socket = new WebSocket(url);
  const reply = new Promise<string>((resolve, reject) => {
    socket.onmessage = (event) => resolve(String(event.data));
    socket.onerror = () => reject(new Error("WebSocket failed"));
  });
  socket.onopen = () => socket.send("ping");
  expect(await reply).toBe("ping");
  socket.close();
});

test("unknown API paths are 404, not the app shell", async () => {
  const response = await fetch(new URL("/api/nope", app.url));
  expect(response.status).toBe(404);
});
