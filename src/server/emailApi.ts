/** The part of the HTTP API for accounts with email and password, under /api/email/. */
import type { EmailLoginResponse, NewPasswordResponse, PendingReset, PendingSignup, User } from "../shared/api";
import { isEmail, isPassword, normalizeEmail, signupProblems } from "../shared/signup";
import type { Accounts } from "./accounts";
import { HttpError, json, readCookie, readJson } from "./http";
import { RateLimiter } from "./rateLimit";
import type { Resets } from "./resets";
import { SIGNUP_LIFETIME_MS, type Signups } from "./signups";

/** Holds which sign-up this browser is typing a code for. */
const SIGNUP_COOKIE = "kohaat_signup";
/** Holds which request for a new password this browser is on. */
const RESET_COOKIE = "kohaat_reset";
const EMAIL_PATH = "/api/email";
/** Askings for a code from one place, so that they cannot be used to keep the server busy. */
const CODE_REQUESTS = 30;
const CODE_WINDOW_MS = 60 * 60 * 1000;

export interface EmailApiContext {
  accounts: Accounts;
  signups: Signups;
  resets: Resets;
  now: () => number;
  /** The same limit as for logging in with Google, counted by itself. */
  loginLimiter: RateLimiter;
  cookie(request: Request, name: string, value: string, path: string, maxAgeSeconds: number): string;
  /** Logs the account in: the session cookie to set. */
  startSession(request: Request, user: User): string;
  /** The account's other logins have ended; this reaches its open shared screens. */
  logOutScreens(userId: number): void;
}

function text(body: Record<string, unknown>, key: string): string {
  const value = body[key];
  if (typeof value !== "string") throw new HttpError(400, "bad-request");
  return value;
}

export function createEmailApi(context: EmailApiContext) {
  const { accounts, signups, resets, now, loginLimiter, cookie, startSession, logOutScreens } = context;
  const codeLimiter = new RateLimiter(CODE_REQUESTS, CODE_WINDOW_MS);

  const token = (request: Request) => readCookie(request, SIGNUP_COOKIE);
  const signupCookie = (request: Request, value: string, maxAgeSeconds = SIGNUP_LIFETIME_MS / 1000) =>
    cookie(request, SIGNUP_COOKIE, value, EMAIL_PATH, maxAgeSeconds);
  const resetToken = (request: Request) => readCookie(request, RESET_COOKIE);
  const resetCookie = (request: Request, value: string, maxAgeSeconds = SIGNUP_LIFETIME_MS / 1000) =>
    cookie(request, RESET_COOKIE, value, EMAIL_PATH, maxAgeSeconds);

  function reply(body: unknown, cookies: string[]): Response {
    const response = json(body);
    for (const header of cookies) response.headers.append("Set-Cookie", header);
    return response;
  }

  async function login(request: Request, address: string): Promise<Response> {
    const body = await readJson(request);
    const email = normalizeEmail(text(body, "email"));
    const password = text(body, "password");
    // Counted before the password is looked at, so that guesses sent at once are counted too.
    if (!loginLimiter.attempt(address, now())) throw new HttpError(429, "rate-limited");

    const user = await accounts.checkPassword(email, password);
    if (user) {
      loginLimiter.forgive(address);
      return reply({ next: "quizzes" } satisfies EmailLoginResponse, [startSession(request, user)]);
    }
    const resumed = await signups.resume(email, password, token(request), address);
    if (!resumed) throw new HttpError(400, "login-failed");
    loginLimiter.forgive(address);
    const answer: EmailLoginResponse = { next: "code", email, unconfirmed: resumed.sent };
    return reply(answer, [signupCookie(request, resumed.token)]);
  }

  async function signup(request: Request, address: string): Promise<Response> {
    const body = await readJson(request);
    const input = { name: text(body, "name").trim(), email: normalizeEmail(text(body, "email")), password: text(body, "password") };
    if (Object.keys(signupProblems(input)).length > 0) throw new HttpError(400, "bad-request");
    if (!codeLimiter.attempt(address, now())) throw new HttpError(429, "too-many-codes");
    const started = await signups.start(input, token(request), address);
    return reply({}, [signupCookie(request, started)]);
  }

  async function code(request: Request): Promise<Response> {
    const typed = text(await readJson(request), "code");
    const { user, created } = signups.confirm(token(request), typed);
    return reply({ had: !created }, [signupCookie(request, "", 0), startSession(request, user)]);
  }

  async function askReset(request: Request, address: string): Promise<Response> {
    const email = normalizeEmail(text(await readJson(request), "email"));
    if (!isEmail(email)) throw new HttpError(400, "bad-request");
    if (!codeLimiter.attempt(address, now())) throw new HttpError(429, "too-many-codes");
    const started = await resets.start(email, resetToken(request), address);
    return reply({}, [resetCookie(request, started)]);
  }

  async function savePassword(request: Request): Promise<Response> {
    const password = text(await readJson(request), "password");
    if (!isPassword(password)) throw new HttpError(400, "bad-request");
    const { user, disconnected } = await resets.save(resetToken(request), password);
    logOutScreens(user.id);
    return reply({ disconnected } satisfies NewPasswordResponse, [resetCookie(request, "", 0), startSession(request, user)]);
  }

  /** Undefined when the request is not one of these. */
  return async (request: Request, address: string): Promise<Response | undefined> => {
    switch (`${request.method} ${new URL(request.url).pathname}`) {
      case "POST /api/email/login":
        return login(request, address);
      case "POST /api/email/signup":
        return signup(request, address);
      case "GET /api/email/signup": {
        const pending: PendingSignup | null = signups.pending(token(request)) ?? null;
        return json({ signup: pending });
      }
      case "POST /api/email/code":
        return code(request);
      case "POST /api/email/resend":
        await readJson(request);
        return json(await signups.resend(token(request), address));
      case "POST /api/email/reset":
        return askReset(request, address);
      case "GET /api/email/reset": {
        const pending: PendingReset | null = resets.pending(resetToken(request)) ?? null;
        return json({ reset: pending });
      }
      case "POST /api/email/reset/code":
        resets.confirm(resetToken(request), text(await readJson(request), "code"));
        return json({});
      case "POST /api/email/reset/resend":
        await readJson(request);
        return json(await resets.resend(resetToken(request), address));
      case "POST /api/email/reset/password":
        return savePassword(request);
      case "POST /api/email/reset/cancel":
        await readJson(request);
        resets.cancel(resetToken(request));
        return reply({}, [resetCookie(request, "", 0)]);
    }
    return undefined;
  };
}
