import type { Database } from "bun:sqlite";
import { join, normalize } from "node:path";
import type { Status } from "../shared/status";
import { openDatabase, recordStart } from "./db";

export interface AppOptions {
  port: number;
  dataDir: string;
  /** Git revision baked into the image; published at /release.json. */
  revision: string;
  /** Directory with the built client, or undefined when Vite serves it in dev. */
  staticDir?: string;
}

export interface App {
  url: URL;
  stop(): Promise<void>;
}

const noStore = { "Cache-Control": "no-store" };

export function startApp(options: AppOptions): App {
  const db = openDatabase(options.dataDir);
  const status: Status = { revision: options.revision, starts: recordStart(db) };

  const server = Bun.serve({
    port: options.port,
    hostname: "0.0.0.0",
    async fetch(request, server) {
      const { pathname } = new URL(request.url);
      switch (pathname) {
        case "/healthz":
          return isHealthy(db)
            ? new Response("ok", { headers: noStore })
            : new Response("unhealthy", { status: 503, headers: noStore });
        case "/release.json":
          return Response.json({ revision: options.revision }, { headers: noStore });
        case "/api/status":
          return Response.json(status, { headers: noStore });
        case "/ws":
          return server.upgrade(request)
            ? undefined
            : new Response("Expected a WebSocket upgrade", { status: 426 });
      }
      if (pathname.startsWith("/api/")) return new Response("Not found", { status: 404 });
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
