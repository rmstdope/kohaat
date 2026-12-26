/** The part of the HTTP API for a creator's own account, under /api/account. */
import { isPassword } from "../shared/signup";
import type { Accounts } from "./accounts";
import type { Connections } from "./connections";
import type { NewPasswordResponse, User } from "../shared/api";
import { HttpError, json, readJson } from "./http";
import type { RateLimiter } from "./rateLimit";

export interface AccountApiContext {
  accounts: Accounts;
  now: () => number;
  /** The one that counts wrong passwords on the login page. */
  loginLimiter: RateLimiter;
  requireUser(request: Request): User;
  sessionToken(request: Request): string | undefined;
  /** The cookie that ends the browser's session. */
  endCookie(request: Request): string;
  /** The account's other logins have ended; this reaches its open shared screens. */
  logOutScreens(userId: number): void;
  /** The account is gone; its game goes without a host. */
  logOutHost(userId: number): void;
  connections: Connections;
}

function text(body: Record<string, unknown>, key: string): string {
  const value = body[key];
  if (typeof value !== "string") throw new HttpError(400, "bad-request");
  return value;
}

/** Undefined when the request is not one of these. */
export function createAccountApi(context: AccountApiContext) {
  const { accounts, now, loginLimiter, requireUser, sessionToken, endCookie, logOutScreens, logOutHost, connections } = context;

  async function changePassword(request: Request, user: User, address: string): Promise<Response> {
    const body = await readJson(request);
    const current = text(body, "current");
    const password = text(body, "password");
    // What can be refused without looking at the password costs no attempt.
    if (!isPassword(password) || !accounts.details(user.id).hasPassword) throw new HttpError(400, "bad-request");
    // Counted before the password is looked at, so that guesses sent at once are counted too.
    if (!loginLimiter.attempt(address, now())) throw new HttpError(429, "rate-limited");
    const disconnected = await accounts.changePassword(user.id, current, password, sessionToken(request));
    loginLimiter.forgive(address);
    logOutScreens(user.id);
    return json({ disconnected } satisfies NewPasswordResponse);
  }

  return async (request: Request, address: string): Promise<Response | undefined> => {
    const { pathname } = new URL(request.url);
    const assistant = /^\/api\/account\/assistants\/(\d+)$/.exec(pathname);
    if (assistant && request.method === "DELETE") {
      // Done too when it was gone already, or is somebody else's: it cannot read this account.
      connections.disconnect(requireUser(request).id, Number(assistant[1]));
      return json({});
    }
    switch (`${request.method} ${pathname}`) {
      case "GET /api/account/assistants":
        return json({ assistants: connections.list(requireUser(request).id) });
      case "GET /api/account":
        return json(accounts.details(requireUser(request).id));
      case "PUT /api/account/name": {
        const user = requireUser(request);
        return json({ user: accounts.rename(user.id, text(await readJson(request), "name")) });
      }
      case "PUT /api/account/password":
        return changePassword(request, requireUser(request), address);
      case "DELETE /api/account": {
        const user = requireUser(request);
        if (user.isAdmin) throw new HttpError(400, "cannot-delete-self");
        accounts.delete(user.id);
        logOutHost(user.id);
        return json({}, { headers: { "Set-Cookie": endCookie(request) } });
      }
    }
    return undefined;
  };
}
