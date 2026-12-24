import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { scripts } from "../../package.json";

const path = (file: string) => fileURLToPath(new URL(file, import.meta.url));

/** The address the server says it is listening on. */
async function listeningOn(output: ReadableStream<Uint8Array>): Promise<string> {
  const decoder = new TextDecoder();
  let said = "";
  for await (const chunk of output) {
    said += decoder.decode(chunk, { stream: true });
    const url = /Kohaat listening on (\S+)/.exec(said)?.[1];
    if (url) return url;
  }
  throw new Error(`The server stopped without listening: ${said}`);
}

test("a server with no settings at all sends a login to the stand-in for Google", async () => {
  // An empty directory, so no settings file is found, and nothing from this process's environment.
  const dir = mkdtempSync(join(tmpdir(), "kohaat-local-"));
  const server = Bun.spawn([process.execPath, "--preload", path("localEnv.ts"), path("../server/main.ts")], {
    cwd: dir,
    env: { PORT: "0", DATA_DIR: dir },
    stdout: "pipe",
    stderr: "inherit",
  });
  try {
    const url = new URL(await listeningOn(server.stdout));
    url.hostname = "localhost";
    const response = await fetch(new URL("/api/auth/google", url), { redirect: "manual" });
    expect(response.headers.get("Location")).toStartWith("http://127.0.0.1:8790/auth?");
  } finally {
    server.kill();
    await server.exited;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the local commands load the local settings, and production does not", () => {
  expect(scripts["dev:server"]).toContain("--preload ./src/dev/localEnv.ts");
  expect(scripts["start:local"]).toContain("--preload ./src/dev/localEnv.ts");
  expect(scripts.start).not.toContain("localEnv");
});
