import type { MeResponse, User } from "../shared/api";
import type { Status } from "../shared/status";
import type { Accounts } from "./accounts";
import { SESSION_LIFETIME_MS } from "./accounts";
import { type GoogleConfig, authorizationUrl, challengeFor, exchangeCode } from "./google";
import { HttpError, errorResponse, isCrossSite, isHttps, json, readCookie, readJson, siteOrigin } from "./http";
import { ADVANCE_SECONDS, type CreatedGame, DEFAULT_GAME_SETTINGS, type GameInfo, type GameSettings, READING_SECONDS } from "../shared/protocol";
import { TIME_LIMITS_SECONDS } from "../shared/quiz";
import { isThemeId } from "../shared/themes";
import { createAccountApi } from "./accountApi";
import { createEmailApi } from "./emailApi";
import type { Connections } from "./connections";
import type { Games } from "./games";
import type { OAuth } from "./oauth";
import type { Quizzes } from "./quizzes";
import { RateLimiter } from "./rateLimit";
import type { Resets } from "./resets";
import type { Signups } from "./signups";

const SESSION_COOKIE = "kohaat_session";
/** Holds the state and PKCE verifier while the person is at Google. */
const GOOGLE_COOKIE = "kohaat_google";
const GOOGLE_PATH = "/api/auth";
const GOOGLE_SECONDS = 10 * 60;
const LOGIN_ATTEMPTS = 10;
const LOGIN_WINDOW_MS = 5 * 60 * 1000;
/** A quiz export embeds its images as base64, so imports are large. */
export const MAX_IMPORT_BYTES = 64 * 1024 * 1024;
/**
 * Guessing PINs is slowed down per address. Only wrong PINs count, so a whole
 * family joining and reconnecting from one network is never held back.
 */
const PIN_ATTEMPTS = 20;
const PIN_WINDOW_MS = 5 * 60 * 1000;

const secret = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");

/** Where Google is to send the person back: this same site. */
const redirectUri = (request: Request) => `${siteOrigin(request)}/api/auth/google/callback`;

function redirect(location: string, cookies: string[] = []): Response {
  const headers = new Headers({ Location: location, "Cache-Control": "no-store" });
  for (const cookie of cookies) headers.append("Set-Cookie", cookie);
  return new Response(null, { status: 302, headers });
}

const isOneOf = (values: readonly number[], value: unknown): value is number => typeof value === "number" && values.includes(value);

/** The settings a request asks for, with the defaults for those it leaves out; undefined if any is invalid. */
function gameSettings(body: Record<string, unknown>): GameSettings | undefined {
  const {
    theme = DEFAULT_GAME_SETTINGS.theme,
    shuffleAnswers = DEFAULT_GAME_SETTINGS.shuffleAnswers,
    shuffleQuestions = DEFAULT_GAME_SETTINGS.shuffleQuestions,
    questionCount = DEFAULT_GAME_SETTINGS.questionCount,
    answerSeconds = DEFAULT_GAME_SETTINGS.answerSeconds,
    readingSeconds = DEFAULT_GAME_SETTINGS.readingSeconds,
    speedCounts = DEFAULT_GAME_SETTINGS.speedCounts,
    showScoreboard = DEFAULT_GAME_SETTINGS.showScoreboard,
    advanceSeconds = DEFAULT_GAME_SETTINGS.advanceSeconds,
  } = body;
  if (!isThemeId(theme) || typeof shuffleAnswers !== "boolean" || typeof shuffleQuestions !== "boolean") return undefined;
  // More than the quiz has is allowed: it may have become shorter, and then all are played.
  if (questionCount !== null && !(typeof questionCount === "number" && Number.isInteger(questionCount) && questionCount >= 1)) return undefined;
  if (answerSeconds !== null && !isOneOf(TIME_LIMITS_SECONDS, answerSeconds)) return undefined;
  if (!isOneOf(READING_SECONDS, readingSeconds)) return undefined;
  if (typeof speedCounts !== "boolean" || typeof showScoreboard !== "boolean") return undefined;
  if (advanceSeconds !== null && !isOneOf(ADVANCE_SECONDS, advanceSeconds)) return undefined;
  return { theme, shuffleAnswers, shuffleQuestions, questionCount, answerSeconds, readingSeconds, speedCounts, showScoreboard, advanceSeconds };
}

export interface ApiContext {
  accounts: Accounts;
  quizzes: Quizzes;
  games: Games;
  connections: Connections;
  oauth: OAuth;
  status: Status;
  now: () => number;
  google?: GoogleConfig;
  contactEmail?: string;
  signups: Signups;
  resets: Resets;
  /** Whether a mail service is set up, so that an account can be made with email. */
  emailLogin: boolean;
}

export interface Api {
  /** Answers everything under /api/. */
  handle(request: Request, address: string): Promise<Response>;
  /** The logged-in user of a request, from its session cookie. */
  currentUser(request: Request): User | undefined;
  /**
   * Whether the address may try to reach the game with this PIN. A wrong PIN
   * is recorded; after too many, every PIN is refused for a while.
   */
  allowPin(address: string, pin: string): boolean;
}

export function createApi(context: ApiContext): Api {
  const { accounts, quizzes, games, now, google } = context;
  const pinLimiter = new RateLimiter(PIN_ATTEMPTS, PIN_WINDOW_MS);
  const allowPin = (address: string, pin: string) => {
    if (pinLimiter.exceeded(address, now())) return false;
    if (!games.exists(pin)) pinLimiter.attempt(address, now());
    return true;
  };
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

  const cookie = (request: Request, name: string, value: string, path: string, maxAgeSeconds: number) => {
    const secure = isHttps(request) ? "; Secure" : "";
    return `${name}=${value}; Path=${path}; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure}`;
  };
  const sessionCookie = (request: Request, value: string, maxAgeSeconds: number) =>
    cookie(request, SESSION_COOKIE, value, "/", maxAgeSeconds);
  const startSession = (request: Request, user: User) =>
    sessionCookie(request, accounts.createSession(user.id, now()), SESSION_LIFETIME_MS / 1000);
  /** Wrong passwords, on the login page and on the page for the account; Google's limit is its own. */
  const passwordLimiter = new RateLimiter(LOGIN_ATTEMPTS, LOGIN_WINDOW_MS);
  const account = createAccountApi({
    accounts,
    now,
    loginLimiter: passwordLimiter,
    requireUser,
    sessionToken,
    endCookie: (request) => sessionCookie(request, "", 0),
    logOutScreens: (userId) => games.logOutScreens(userId),
    logOutHost: (userId) => games.logOutHost(userId),
    connections: context.connections,
  });
  const email = createEmailApi({
    accounts,
    signups: context.signups,
    resets: context.resets,
    logOutScreens: (userId) => games.logOutScreens(userId),
    now,
    loginLimiter: passwordLimiter,
    cookie,
    startSession,
  });

  /** The button on the login page: off to Google, which sends the person to the callback. */
  function startGoogle(request: Request, address: string): Response {
    if (loginLimiter.exceeded(address, now())) return redirect("/login?error=rate-limited");
    if (!google) return redirect("/login?error=google");
    const state = secret();
    const verifier = secret();
    const url = authorizationUrl(google, { redirectUri: redirectUri(request), state, challenge: challengeFor(verifier) });
    return redirect(url, [cookie(request, GOOGLE_COOKIE, `${state}.${verifier}`, GOOGLE_PATH, GOOGLE_SECONDS)]);
  }

  async function returnFromGoogle(request: Request, address: string): Promise<Response> {
    const params = new URL(request.url).searchParams;
    const [state, verifier] = readCookie(request, GOOGLE_COOKIE)?.split(".") ?? [];
    const done = cookie(request, GOOGLE_COOKIE, "", GOOGLE_PATH, 0);
    // The person changed their mind at Google: nothing went wrong, so nothing is said.
    if (params.get("error") === "access_denied") return redirect("/login", [done]);
    if (!loginLimiter.attempt(address, now())) return redirect("/login?error=rate-limited", [done]);

    const code = params.get("code");
    if (!google || !code || !state || !verifier || params.get("state") !== state) return redirect("/login?error=google", [done]);
    let profile;
    try {
      profile = await exchangeCode(google, { code, verifier, redirectUri: redirectUri(request), now: now() });
    } catch (error) {
      console.error(error);
      return redirect("/login?error=google", [done]);
    }
    loginLimiter.reset(address);
    const { user, created } = accounts.signIn(profile);
    return redirect(created ? "/quizzes?welcome" : "/quizzes", [done, startSession(request, user)]);
  }

  async function route(request: Request, address: string): Promise<Response> {
    const { pathname } = new URL(request.url);
    const method = request.method;
    if (method !== "GET" && method !== "HEAD" && isCrossSite(request)) throw new HttpError(403, "forbidden");
    const action = `${method} ${pathname}`;

    switch (action) {
      case "GET /api/status":
        return json(context.status);

      case "GET /api/me":
        return json({ user: currentUser(request) ?? null, emailLogin: context.emailLogin } satisfies MeResponse);

      case "GET /api/auth/google":
        return startGoogle(request, address);

      case "GET /api/auth/google/callback":
        return returnFromGoogle(request, address);

      case "GET /api/contact":
        return json({ email: context.contactEmail ?? null });

      case "POST /api/logout": {
        const token = sessionToken(request);
        if (token) accounts.endSession(token);
        return json({}, { headers: { "Set-Cookie": sessionCookie(request, "", 0) } });
      }

      case "GET /api/users":
        requireAdmin(request);
        return json({ accounts: accounts.list() });

      case "GET /api/quizzes":
        return json({ quizzes: quizzes.list(requireUser(request)) });

      case "POST /api/quizzes": {
        const user = requireUser(request);
        return json({ quiz: quizzes.create(await readJson(request), user) }, { status: 201 });
      }

      case "POST /api/quizzes/import": {
        const user = requireUser(request);
        return json({ quiz: await quizzes.import(await readJson(request, MAX_IMPORT_BYTES), user) }, { status: 201 });
      }

      case "POST /api/games": {
        const user = requireUser(request);
        const body = await readJson(request);
        const { quizId } = body;
        const settings = gameSettings(body);
        if (typeof quizId !== "number" || !settings) throw new HttpError(400, "bad-request");
        const quiz = quizzes.get(quizId, user);
        if (quiz.questions.length === 0) throw new HttpError(400, "quiz-empty");
        const created: CreatedGame = { pin: games.create(quiz, user.id, settings) };
        return json(created, { status: 201 });
      }

      case "POST /api/images": {
        requireUser(request);
        return json({ imageId: await quizzes.saveImage(await request.bytes()) }, { status: 201 });
      }
    }

    const connectResponse = await context.oauth.page(request, currentUser(request));
    if (connectResponse) return connectResponse;
    const emailResponse = await email(request, address);
    if (emailResponse) return emailResponse;
    const accountResponse = await account(request, address);
    if (accountResponse) return accountResponse;

    const gameMatch = /^\/api\/games\/(\d+)$/.exec(pathname);
    if (gameMatch && method === "GET") {
      if (!allowPin(address, gameMatch[1]!)) throw new HttpError(429, "rate-limited");
      const quizTitle = games.quizTitle(gameMatch[1]!);
      if (quizTitle === undefined) throw new HttpError(404, "game-not-found");
      const user = currentUser(request);
      const info: GameInfo = { quizTitle, isHost: user !== undefined && games.isHost(gameMatch[1]!, user.id) };
      return json(info);
    }

    const imageMatch = /^\/api\/images\/([^/]+)$/.exec(pathname);
    if (imageMatch && method === "GET") {
      // Public: players see question images without an account. Ids are unguessable.
      const image = await quizzes.image(imageMatch[1]!);
      if (!image) throw new HttpError(404, "not-found");
      return new Response(image, {
        headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=31536000, immutable" },
      });
    }

    const sharedMatch = /^\/api\/quizzes\/(\d+)\/shared$/.exec(pathname);
    if (sharedMatch && method === "PUT") {
      const user = requireUser(request);
      const { shared } = await readJson(request);
      if (typeof shared !== "boolean") throw new HttpError(400, "bad-request");
      quizzes.setShared(Number(sharedMatch[1]), shared, user);
      return json({});
    }

    const quizMatch = /^\/api\/quizzes\/(\d+)(\/export)?$/.exec(pathname);
    if (quizMatch) {
      const user = requireUser(request);
      const quizId = Number(quizMatch[1]);
      if (quizMatch[2]) {
        if (method === "GET") return json(await quizzes.export(quizId, user));
      } else if (method === "GET") {
        return json({ quiz: quizzes.get(quizId, user) });
      } else if (method === "PUT") {
        const body = await readJson(request);
        const seen = typeof body.version === "string" ? body.version : undefined;
        return json({ quiz: quizzes.update(quizId, body, user, seen) });
      } else if (method === "DELETE") {
        quizzes.delete(quizId, user);
        return json({});
      }
    }

    const userMatch = /^\/api\/users\/(\d+)$/.exec(pathname);
    if (userMatch && method === "DELETE") {
      const admin = requireAdmin(request);
      const userId = Number(userMatch[1]);
      if (userId === admin.id) throw new HttpError(400, "cannot-delete-self");
      accounts.delete(userId);
      games.logOutHost(userId);
      return json({});
    }

    throw new HttpError(404, "not-found");
  }

  return {
    currentUser,
    allowPin,
    async handle(request, address) {
      try {
        return await route(request, address);
      } catch (error) {
        if (error instanceof HttpError) return errorResponse(error);
        console.error(error);
        return new Response("Internal server error", { status: 500 });
      }
    },
  };
}
