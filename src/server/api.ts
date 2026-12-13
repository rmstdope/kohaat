import type { User } from "../shared/api";
import type { Status } from "../shared/status";
import type { Accounts } from "./accounts";
import { SESSION_LIFETIME_MS } from "./accounts";
import { HttpError, errorResponse, isCrossSite, json, readCookie, readJson, requireString } from "./http";
import { RateLimiter } from "./rateLimit";

const SESSION_COOKIE = "kohaat_session";
const LOGIN_ATTEMPTS = 10;
const LOGIN_WINDOW_MS = 5 * 60 * 1000;

export interface ApiContext {
  accounts: Accounts;
  status: Status;
  now: () => number;
}

export type ApiHandler = (request: Request, address: string) => Promise<Response>;

/** Everything under /api/. */
export function createApi(context: ApiContext): ApiHandler {
  const { accounts, now } = context;
  const loginLimiter = new RateLimiter(LOGIN_ATTEMPTS, LOGIN_WINDOW_MS);

  const sessionToken = (request: Request) => readCookie(request, SESSION_COOKIE);

  const currentUser = (request: Request): User | undefined => {
    const token = sessionToken(request);
    return token ? accounts.userForSession(token, now()) : undefined;
  };

  const requireUser = (request: Request): User => {
    const user = currentUser(request);
    if (!user) throw new HttpError(401, "unauthorized");
    return user;
  };

  const requireAdmin = (request: Request): User => {
    const user = requireUser(request);
    if (!user.isAdmin) throw new HttpError(403, "forbidden");
    return user;
  };

  const sessionCookie = (request: Request, value: string, maxAgeSeconds: number) => {
    // Caddy terminates TLS; plain HTTP only happens in local development.
    const secure = request.headers.get("X-Forwarded-Proto") === "https" ? "; Secure" : "";
    return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure}`;
  };

  async function route(request: Request, address: string): Promise<Response> {
    const { pathname } = new URL(request.url);
    const method = request.method;
    if (method !== "GET" && method !== "HEAD" && isCrossSite(request)) throw new HttpError(403, "forbidden");
    const action = `${method} ${pathname}`;

    switch (action) {
      case "GET /api/status":
        return json(context.status);

      case "GET /api/me":
        return json({ user: currentUser(request) ?? null });

      case "POST /api/login": {
        if (!loginLimiter.attempt(address, now())) throw new HttpError(429, "rate-limited");
        const body = await readJson(request);
        const user = await accounts.verify(requireString(body, "username"), requireString(body, "password"));
        if (!user) throw new HttpError(401, "invalid-credentials");
        loginLimiter.reset(address);
        const token = accounts.createSession(user.id, now());
        return json({ user }, { headers: { "Set-Cookie": sessionCookie(request, token, SESSION_LIFETIME_MS / 1000) } });
      }

      case "POST /api/logout": {
        const token = sessionToken(request);
        if (token) accounts.endSession(token);
        return json({}, { headers: { "Set-Cookie": sessionCookie(request, "", 0) } });
      }

      case "GET /api/users":
        requireAdmin(request);
        return json({ users: accounts.list() });

      case "POST /api/users": {
        requireAdmin(request);
        const body = await readJson(request);
        const user = await accounts.create(requireString(body, "username"), requireString(body, "password"));
        return json({ user }, { status: 201 });
      }
    }

    const userMatch = /^\/api\/users\/(\d+)(\/password)?$/.exec(pathname);
    if (userMatch) {
      const admin = requireAdmin(request);
      const userId = Number(userMatch[1]);
      if (method === "PUT" && userMatch[2]) {
        const body = await readJson(request);
        await accounts.setPassword(userId, requireString(body, "password"));
        return json({});
      }
      if (method === "DELETE" && !userMatch[2]) {
        if (userId === admin.id) throw new HttpError(400, "cannot-delete-self");
        accounts.delete(userId);
        return json({});
      }
    }

    throw new HttpError(404, "not-found");
  }

  return async (request, address) => {
    try {
      return await route(request, address);
    } catch (error) {
      if (error instanceof HttpError) return errorResponse(error);
      console.error(error);
      return new Response("Internal server error", { status: 500 });
    }
  };
}
