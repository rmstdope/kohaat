import type { Database } from "bun:sqlite";
import { join, normalize } from "node:path";
import type { Status } from "../shared/status";
import { Accounts } from "./accounts";
import { MAX_IMPORT_BYTES, createApi } from "./api";
import { Connections } from "./connections";
import { openDatabase, recordStart } from "./db";
import { PIN_LENGTH } from "../shared/protocol";
import type { GoogleConfig } from "./google";
import { Games, type SocketData } from "./games";
import { clientAddress, isCrossSite } from "./http";
import type { Mailer } from "./mail";
import { createMcp } from "./mcp";
import { MCP_PATH, createOAuth } from "./oauth";
import { type PictureNet, createPictures } from "./pictures";
import { Quizzes } from "./quizzes";
import { Resets } from "./resets";
import { SendLimit } from "./sendLimit";
import { Signups } from "./signups";

export interface AppOptions {
  port: number;
  dataDir: string;
  /** Git revision baked into the image; published at /release.json. */
  revision: string;
  /** Directory with the built client, or undefined when Vite serves it in dev. */
  staticDir?: string;
  /** Logging in with Google; nobody can log in without it. */
  google?: GoogleConfig;
  /** Sends the codes; without it nobody can make an account with email. */
  mailer?: Mailer;
  /** The account with this address is the admin. */
  adminEmail?: string;
  /** How pictures at web addresses are reached; tests stand in for the web. */
  pictureNet?: PictureNet;
  /** Shown on the page about personal data. */
  contactEmail?: string;
  /** Clock in milliseconds; replaceable in tests. */
  now?: () => number;
  /** Overrides how long a question is shown before its answers; for tests. */
  introMs?: number;
  /** Overrides the draws behind shuffled answers; for tests. */
  randomInt?: (bound: number) => number;
}

export interface App {
  url: URL;
  stop(): Promise<void>;
}

const noStore = { "Cache-Control": "no-store" };
/** How often day-old sign-ups are deleted. */
const SWEEP_MS = 10 * 60 * 1000;

export async function startApp(options: AppOptions): Promise<App> {
  const db = openDatabase(options.dataDir);
  const status: Status = { revision: options.revision, starts: recordStart(db) };
  const accounts = new Accounts(db, options.adminEmail);
  const now = options.now ?? Date.now;
  const quizzes = new Quizzes(db, options.dataDir);
  quizzes.collectImages(now());
  const games = new Games({ now, introMs: options.introMs, randomInt: options.randomInt });
  const sendLimit = new SendLimit();
  const signups = new Signups(db, accounts, options.mailer, now, sendLimit);
  const resets = new Resets(accounts, options.mailer, now, sendLimit);
  const connections = new Connections(db, accounts, now);
  const oauth = createOAuth({ accounts, connections, now });
  const fetchPicture = createPictures(options.pictureNet, `Kohaat/${options.revision} (+https://kohaat.rmstdope.eu)`);
  const mcp = createMcp({ accounts, connections, quizzes, revision: options.revision, fetchPicture, now });
  signups.sweep();
  const sweeping = setInterval(() => {
    signups.sweep();
    resets.sweep();
  }, SWEEP_MS);
  const api = createApi({
    accounts,
    quizzes,
    games,
    connections,
    oauth,
    status,
    now,
    google: options.google,
    contactEmail: options.contactEmail,
    signups,
    resets,
    emailLogin: options.mailer !== undefined,
  });
  const pinPattern = new RegExp(`^\\d{${PIN_LENGTH}}$`);

  const server = Bun.serve<SocketData>({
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
      }
      const address = clientAddress(request, server.requestIP(request)?.address);
      if (pathname === "/ws") {
        const { searchParams } = new URL(request.url);
        const pin = searchParams.get("pin") ?? "";
        const role = searchParams.get("role");
        if (!pinPattern.test(pin) || (role !== "host" && role !== "player")) {
          return new Response("Bad request", { status: 400 });
        }
        // Browsers send Origin on WebSocket handshakes; another site's page is refused.
        if (isCrossSite(request)) return new Response("Forbidden", { status: 403 });
        let loggedOut = false;
        if (role === "host") {
          // Only the account that opened the game may run it.
          const user = api.currentUser(request);
          // A refused handshake gives the browser no reason, and it would try for ever.
          loggedOut = !user || games.hostGone(pin);
          if (!loggedOut && games.exists(pin) && !games.isHost(pin, user!.id)) return new Response("Forbidden", { status: 403 });
        } else if (!api.allowPin(address, pin)) {
          return new Response("Too many requests", { status: 429 });
        }
        // An unknown PIN is still upgraded, then closed with a code the client understands.
        return server.upgrade(request, { data: { pin, role, loggedOut } })
          ? undefined
          : new Response("Expected a WebSocket upgrade", { status: 426 });
      }
      if (pathname.startsWith("/api/")) return api.handle(request, address);
      if (pathname === MCP_PATH) {
        // An assistant may wait on another site's picture: longer than the usual ten seconds.
        server.timeout(request, 60);
        return mcp(request);
      }
      // Never the application itself: a program reading these expects an answer or none.
      if (pathname.startsWith("/oauth/") || pathname.startsWith("/.well-known/")) return oauth.handle(request);
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response("Method not allowed", { status: 405 });
      }
      const response = options.staticDir
        ? await serveStatic(options.staticDir, pathname)
        : new Response("Not found", { status: 404 });
      // Nobody may put the page that asks inside their own, to have it pressed unseen.
      if (pathname === "/connect" || pathname.startsWith("/connect/")) {
        response.headers.set("Content-Security-Policy", "frame-ancestors 'none'");
      }
      return response;
    },
    websocket: {
      open: (socket) => games.opened(socket),
      message: (socket, message) => games.received(socket, message),
      close: (socket) => games.closed(socket),
    },
  });

  return {
    url: server.url,
    async stop() {
      clearInterval(sweeping);
      games.stop();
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
