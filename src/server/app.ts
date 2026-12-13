import type { Database } from "bun:sqlite";
import { join, normalize } from "node:path";
import type { Credentials } from "../shared/api";
import type { Status } from "../shared/status";
import { Accounts } from "./accounts";
import { MAX_IMPORT_BYTES, createApi } from "./api";
import { openDatabase, recordStart } from "./db";
import { clientAddress } from "./http";
import { Quizzes } from "./quizzes";

export interface AppOptions {
  port: number;
  dataDir: string;
  /** Git revision baked into the image; published at /release.json. */
  revision: string;
  /** Directory with the built client, or undefined when Vite serves it in dev. */
  staticDir?: string;
  /** The admin account, created or updated at startup. */
  admin?: Credentials;
  /** Clock in milliseconds; replaceable in tests. */
  now?: () => number;
}

export interface App {
  url: URL;
  stop(): Promise<void>;
}

const noStore = { "Cache-Control": "no-store" };

export async function startApp(options: AppOptions): Promise<App> {
  const db = openDatabase(options.dataDir);
  const status: Status = { revision: options.revision, starts: recordStart(db) };
  const accounts = new Accounts(db);
  if (options.admin) await accounts.ensureAdmin(options.admin.username, options.admin.password);
  const now = options.now ?? Date.now;
  const quizzes = new Quizzes(db, options.dataDir);
  quizzes.collectImages(now());
  const api = createApi({ accounts, quizzes, status, now });

  const server = Bun.serve({
    port: options.port,
    hostname: "0.0.0.0",
    // Room for a quiz import with embedded images.
    maxRequestBodySize: MAX_IMPORT_BYTES + 1024 * 1024,
    async fetch(request, server) {
      const { pathname } = new URL(request.url);
      switch (pathname) {
        case "/healthz":
          return isHealthy(db)
            ? new Response("ok", { headers: noStore })
            : new Response("unhealthy", { status: 503, headers: noStore });
        case "/release.json":
          return Response.json({ revision: options.revision }, { headers: noStore });
        case "/ws":
          return server.upgrade(request)
            ? undefined
            : new Response("Expected a WebSocket upgrade", { status: 426 });
      }
      if (pathname.startsWith("/api/")) {
        return api(request, clientAddress(request, server.requestIP(request)?.address));
      }
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response("Method not allowed", { status: 405 });
      }
      return options.staticDir
        ? serveStatic(options.staticDir, pathname)
        : new Response("Not found", { status: 404 });
    },
    websocket: {
      // Skeleton behaviour: echo. Replaced by the game protocol in a later step.
      message(socket, message) {
        socket.send(message);
      },
    },
  });

  return {
    url: server.url,
    async stop() {
      await server.stop(true);
      db.close();
    },
  };
}

function isHealthy(db: Database): boolean {
  try {
    db.query("SELECT 1").get();
    return true;
  } catch {
    return false;
  }
}

async function serveStatic(staticDir: string, pathname: string): Promise<Response> {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  const path = normalize(join(staticDir, decoded));
  if (path.startsWith(staticDir + "/")) {
    const file = Bun.file(path);
    if (await file.exists()) {
      // Vite fingerprints everything under /assets, so those never change.
      const cache = decoded.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache";
      return new Response(file, { headers: { "Cache-Control": cache } });
    }
  }
  // Client-side routing: any other path gets the app shell.
  return new Response(Bun.file(join(staticDir, "index.html")), { headers: { "Cache-Control": "no-cache" } });
}
