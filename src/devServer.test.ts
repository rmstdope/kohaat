import { afterAll, beforeAll, expect, test } from "bun:test";
import { Glob } from "bun";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer, type ProxyOptions, type ViteDevServer } from "vite";
import config from "../vite.config";

// Stands in for the server on 8080: whatever reaches it was proxied.
const backend = Bun.serve({ port: 0, fetch: () => new Response("from the server") });
const clientRoot = fileURLToPath(new URL("client/", import.meta.url));
// Its own cache, so the test does not delete the one a running dev server uses.
const cacheDir = mkdtempSync(join(tmpdir(), "kohaat-vite-"));
let vite: ViteDevServer;
let origin: string;

beforeAll(async () => {
  const proxy: Record<string, ProxyOptions> = {};
  for (const [path, options] of Object.entries(config.server?.proxy ?? {})) {
    const target = backend.url.origin;
    proxy[path] = typeof options === "string" ? { target } : { ...options, target };
  }
  vite = await createServer({
    ...config,
    configFile: false,
    cacheDir,
    root: clientRoot,
    logLevel: "silent",
    server: { ...config.server, proxy, port: 0 },
  });
  await vite.listen();
  const address = vite.httpServer?.address();
  if (!address || typeof address === "string") throw new Error("Vite is not listening");
  origin = `http://localhost:${address.port}`;
});

afterAll(async () => {
  await vite.close();
  await backend.stop(true);
  rmSync(cacheDir, { recursive: true, force: true });
});

test("every client file is served by Vite, not proxied to the server", async () => {
  const files = [...new Glob("**/*.{ts,tsx,css,html}").scanSync(clientRoot)].filter(
    (file) => !/\.test\.tsx?$/.test(file),
  );
  expect(files).toContain("api.ts");
  const failed: string[] = [];
  for (const file of files) {
    const response = await fetch(`${origin}/${file}`);
    const body = await response.text();
    if (!response.ok || body === "from the server") failed.push(`${response.status} /${file}`);
  }
  expect(failed).toEqual([]);
});

test.each(["/api/me", "/api/quizzes?x=1", "/healthz", "/release.json"])(
  "%s reaches the server",
  async (path) => {
    const response = await fetch(`${origin}${path}`);
    expect(await response.text()).toBe("from the server");
  },
);
