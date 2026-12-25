import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CLOSE_GAME_NOT_FOUND, CLOSE_LOGGED_OUT, type HostMessage, type PlayerMessage, type ThemeMessage } from "../shared/protocol";
import type { QuizInput } from "../shared/quiz";
import type { HostView, PlayerView } from "../shared/views";
import { Browser, admin, loggedIn, maja, testGoogle } from "../dev/signIn";
import { type App, type AppOptions, startApp } from "./app";

const start = (options: Partial<AppOptions> = {}) =>
  startApp({ port: 0, dataDir, revision: "test", google: testGoogle, adminEmail: admin.email, ...options });
const quiz: QuizInput = {
  title: "Djur",
  description: "",
  questions: [
    { text: "Vilket djur säger mu?", answers: ["Ko", "Gris"], correctIndex: 0, timeLimitSeconds: 10 },
    { text: "Vilket djur säger nöff?", answers: ["Ko", "Gris"], correctIndex: 1, timeLimitSeconds: 10 },
  ],
};

let dataDir: string;
let app: App;
let cookie: string;
let sockets: WebSocket[];

beforeEach(async () => {
  dataDir = mkdtempSync(join(tmpdir(), "kohaat-"));
  app = await start({ introMs: 20 });
  sockets = [];
  cookie = (await loggedIn(app.url, admin)).cookie;
});

afterEach(async () => {
  for (const socket of sockets) socket.close();
  await app.stop();
  rmSync(dataDir, { recursive: true, force: true });
});

function api(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  return fetch(new URL(path, app.url), {
    method,
    headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...(cookie ? { Cookie: cookie } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function createGame(content: QuizInput = quiz): Promise<string> {
  const created = (await (await api("POST", "/api/quizzes", content)).json()) as { quiz: { id: number } };
  const game = await api("POST", "/api/games", { quizId: created.quiz.id });
  expect(game.status).toBe(201);
  return ((await game.json()) as { pin: string }).pin;
}

/** A WebSocket whose messages can be awaited one condition at a time. */
function connect<Message extends { type: string }>(pin: string, role: "host" | "player", headers: Record<string, string> = {}) {
  const url = new URL(`/ws?pin=${pin}&role=${role}`, app.url);
  url.protocol = "ws:";
  // Bun's WebSocket accepts request headers, which a browser sends as cookies.
  const socket = new WebSocket(url, { headers } as unknown as string[]);
  sockets.push(socket);
  const received: Message[] = [];
  let waiting: (() => void) | undefined;
  const closed = new Promise<CloseEvent>((resolve) => (socket.onclose = resolve));
  socket.onmessage = (event) => {
    received.push(JSON.parse(String(event.data)) as Message);
    waiting?.();
  };
  const opened = new Promise<void>((resolve) => (socket.onopen = () => resolve()));

  return {
    closed,
    close: () => socket.close(),
    async send(command: unknown) {
      await opened;
      socket.send(JSON.stringify(command));
    },
    /** Resolves with the first message, old or new, that matches; consumes everything up to it. */
    async next<Found extends Message>(matches: (message: Message) => message is Found): Promise<Found> {
      const deadline = Date.now() + 3000;
      for (;;) {
        const index = received.findIndex(matches);
        if (index !== -1) return received.splice(0, index + 1).at(-1) as Found;
        if (Date.now() > deadline) throw new Error(`No matching message; got ${JSON.stringify(received)}`);
        await new Promise<void>((resolve) => {
          waiting = resolve;
          setTimeout(resolve, 100);
        });
      }
    },
  };
}

const host = (pin: string) => {
  const socket = connect<HostMessage>(pin, "host", { Cookie: cookie });
  const view = <Phase extends HostView["phase"]>(phase: Phase, also: (view: Extract<HostView, { phase: Phase }>) => boolean = () => true) =>
    socket
      .next((message): message is Extract<HostMessage, { type: "view" }> =>
        message.type === "view" && message.view.phase === phase && also(message.view as Extract<HostView, { phase: Phase }>),
      )
      .then((message) => message.view as Extract<HostView, { phase: Phase }>);
  return { ...socket, view };
};

const player = (pin: string) => {
  const socket = connect<PlayerMessage>(pin, "player");
  const view = <Phase extends PlayerView["phase"]>(phase: Phase) =>
    socket
      .next((message): message is Extract<PlayerMessage, { type: "view" }> => message.type === "view" && message.view.phase === phase)
      .then((message) => message.view as Extract<PlayerView, { phase: Phase }>);
  const joined = () => socket.next((message): message is Extract<PlayerMessage, { type: "joined" }> => message.type === "joined");
  const error = () => socket.next((message): message is Extract<PlayerMessage, { type: "error" }> => message.type === "error");
  return { ...socket, view, joined, error };
};

test("a whole game: lobby, two questions, podium", async () => {
  const pin = await createGame();
  expect(pin).toMatch(/^\d{6}$/);
  const screen = host(pin);
  expect(await screen.view("lobby")).toMatchObject({ quizTitle: "Djur", questionCount: 2, players: [] });

  const anna = player(pin);
  const bo = player(pin);
  await anna.send({ type: "join", nickname: "Anna" });
  await anna.joined();
  await bo.send({ type: "join", nickname: "Bo" });
  await bo.joined();
  expect(await anna.view("lobby")).toMatchObject({ nickname: "Anna", quizTitle: "Djur" });
  await screen.view("lobby", (view) => view.players.length === 2);

  await screen.send({ type: "start" });
  expect(await screen.view("intro")).toMatchObject({ question: { index: 0, text: "Vilket djur säger mu?" } });
  // The intro ends by the server's own timer.
  expect(await anna.view("answering")).toMatchObject({ answers: ["Ko", "Gris"] });

  await anna.send({ type: "answer", index: 0 });
  await screen.view("answering", (view) => view.answeredCount === 1);
  await bo.send({ type: "answer", index: 1 });

  expect(await screen.view("reveal")).toMatchObject({ correctIndex: 0, distribution: [1, 1], next: "scoreboard" });
  const annaResult = await anna.view("reveal");
  expect(annaResult).toMatchObject({ correct: true, rank: 1, playerCount: 2 });
  expect(annaResult.pointsEarned).toBeGreaterThan(900);
  expect(await bo.view("reveal")).toMatchObject({ correct: false, pointsEarned: 0, rank: 2 });

  await screen.send({ type: "next", from: { phase: "reveal", index: 0 } });
  expect((await screen.view("scoreboard")).standings.map((standing) => standing.players[0]!.nickname)).toEqual(["Anna", "Bo"]);
  await screen.send({ type: "next", from: { phase: "scoreboard", index: 0 } });
  await anna.view("answering");
  await anna.send({ type: "answer", index: 1 });
  await bo.send({ type: "answer", index: 1 });
  expect(await screen.view("reveal")).toMatchObject({ next: "podium" });

  await screen.send({ type: "next", from: { phase: "reveal", index: 1 } });
  const podium = await screen.view("podium");
  expect(podium.standings.map((standing) => standing.players[0]!.nickname)).toEqual(["Anna", "Bo"]);
  expect(await bo.view("podium")).toMatchObject({ rank: 2, playerCount: 2 });
});

const isTheme = (message: HostMessage | PlayerMessage): message is ThemeMessage => message.type === "theme";

async function openGame(settings: Record<string, unknown>) {
  const created = (await (await api("POST", "/api/quizzes", quiz)).json()) as { quiz: { id: number } };
  return api("POST", "/api/games", { quizId: created.quiz.id, ...settings });
}

test("the theme a game is opened with reaches every screen and cannot be changed", async () => {
  const { pin } = (await (await openGame({ theme: "neon" })).json()) as { pin: string };
  const screen = host(pin);
  expect((await screen.next(isTheme)).theme).toBe("neon");
  // Still choosing a name: has not joined.
  const undecided = player(pin);
  expect((await undecided.next(isTheme)).theme).toBe("neon");

  await screen.send({ type: "theme", theme: "classic" });
  expect((await screen.next((message): message is Extract<HostMessage, { type: "error" }> => message.type === "error")).error).toBe("bad-message");
  expect((await player(pin).next(isTheme)).theme).toBe("neon");
});

test("a game opened without settings is classic with the answers as written", async () => {
  const { pin } = (await (await openGame({})).json()) as { pin: string };
  const screen = host(pin);
  expect((await screen.next(isTheme)).theme).toBe("classic");
  const anna = player(pin);
  await anna.send({ type: "join", nickname: "Anna" });
  await anna.joined();
  await screen.send({ type: "start" });
  expect(await anna.view("answering")).toMatchObject({ answers: ["Ko", "Gris"], question: { count: 2, timeLimitSeconds: 10 } });
});

test("unknown settings are refused", async () => {
  expect((await openGame({ theme: "nope" })).status).toBe(400);
  expect((await openGame({ shuffleAnswers: "yes" })).status).toBe(400);
  expect((await openGame({ shuffleQuestions: "yes" })).status).toBe(400);
  for (const questionCount of [0, 1.5, "1"]) expect((await openGame({ questionCount })).status).toBe(400);
  for (const answerSeconds of [15, "10", 0]) expect((await openGame({ answerSeconds })).status).toBe(400);
  for (const readingSeconds of [3, "4", null]) expect((await openGame({ readingSeconds })).status).toBe(400);
  expect((await openGame({ speedCounts: "no" })).status).toBe(400);
  expect((await openGame({ showScoreboard: 0 })).status).toBe(400);
  for (const advanceSeconds of [0, 4, "5"]) expect((await openGame({ advanceSeconds })).status).toBe(400);
});

/** Restarts the server with its own reading times and every random draw 0. */
async function restartForSettings() {
  await app.stop();
  app = await start({ randomInt: () => 0 });
  cookie = (await loggedIn(app.url, admin)).cookie;
}

async function startedGame(settings: Record<string, unknown>) {
  const { pin } = (await (await openGame(settings)).json()) as { pin: string };
  const screen = host(pin);
  const anna = player(pin);
  await anna.send({ type: "join", nickname: "Anna" });
  await anna.joined();
  await screen.send({ type: "start" });
  return screen;
}

test("a game is played with the chosen question order, number, answer time and reading time", async () => {
  await restartForSettings();
  const screen = await startedGame({ shuffleQuestions: true, questionCount: 1, answerSeconds: 60, readingSeconds: 2 });
  const intro = await screen.view("intro");
  expect(intro.question).toMatchObject({ text: "Vilket djur säger nöff?", index: 0, count: 1, timeLimitSeconds: 60 });
  expect(intro.remainingMs).toBeGreaterThan(1000);
  expect(intro.remainingMs).toBeLessThanOrEqual(2000);
});

test("shuffled questions without a limit are all played in a new order", async () => {
  await restartForSettings();
  const screen = await startedGame({ shuffleQuestions: true, questionCount: null, answerSeconds: null });
  const intro = await screen.view("intro");
  expect(intro.question).toMatchObject({ text: "Vilket djur säger nöff?", count: 2, timeLimitSeconds: 10 });
  expect(intro.remainingMs).toBeGreaterThan(3000);
});

test("a shuffled game has one answer order on the host, the phones and after a reconnect", async () => {
  // Every draw is 0, which swaps the two answers of each question.
  await app.stop();
  app = await start({ introMs: 20, randomInt: () => 0 });
  cookie = (await loggedIn(app.url, admin)).cookie;

  const { pin } = (await (await openGame({ shuffleAnswers: true })).json()) as { pin: string };
  const screen = host(pin);
  const anna = player(pin);
  const bo = player(pin);
  await anna.send({ type: "join", nickname: "Anna" });
  const { token } = await anna.joined();
  await bo.send({ type: "join", nickname: "Bo" });
  await bo.joined();
  await screen.send({ type: "start" });
  expect(await screen.view("answering")).toMatchObject({ answers: ["Gris", "Ko"] });
  expect(await anna.view("answering")).toMatchObject({ answers: ["Gris", "Ko"] });

  anna.close();
  await anna.closed;
  const again = player(pin);
  await again.send({ type: "rejoin", token });
  expect(await again.view("answering")).toMatchObject({ answers: ["Gris", "Ko"] });
});

test("a game is played with the chosen scoring and pace, and a pause survives a reload", async () => {
  const pin = ((await (await openGame({ speedCounts: false, showScoreboard: false, advanceSeconds: 5 })).json()) as { pin: string }).pin;
  const screen = host(pin);
  const anna = player(pin);
  await anna.send({ type: "join", nickname: "Anna" });
  await anna.joined();
  await screen.send({ type: "start" });
  await anna.view("answering");
  await anna.send({ type: "answer", index: 0 });
  expect(await screen.view("reveal")).toMatchObject({ next: "question", waitSeconds: 5 });
  const result = await anna.view("reveal");
  expect(result).toMatchObject({ pointsEarned: 1000 });
  expect("rank" in result).toBe(false);

  await screen.send({ type: "pause", from: { phase: "reveal", index: 0 } });
  await screen.view("reveal", (view) => view.waitSeconds === undefined);
  screen.close();
  await screen.closed;
  const again = host(pin);
  expect((await again.view("reveal")).waitSeconds).toBeUndefined();

  const refused = () => again.next((message): message is Extract<HostMessage, { type: "error" }> => message.type === "error");
  for (const from of [undefined, null, { phase: "lobby", index: 0 }, { phase: "reveal", index: "0" }]) {
    await again.send({ type: "next", from });
    expect((await refused()).error).toBe("bad-message");
  }
  await again.send({ type: "next", from: { phase: "reveal", index: 0 } });
  expect(await again.view("intro")).toMatchObject({ question: { index: 1 } });
  await again.send({ type: "next", from: { phase: "reveal", index: 0 } });
  expect((await refused()).error).toBe("wrong-phase");
});

test("a player who loses the connection rejoins with the token and keeps the score", async () => {
  const pin = await createGame();
  const screen = host(pin);
  const anna = player(pin);
  await anna.send({ type: "join", nickname: "Anna" });
  const { token } = await anna.joined();
  await screen.send({ type: "start" });
  await anna.view("answering");
  await anna.send({ type: "answer", index: 0 });
  const before = await anna.view("reveal");

  anna.close();
  await anna.closed;
  await screen.send({ type: "next", from: { phase: "reveal", index: 0 } });
  await screen.view("scoreboard");

  const again = player(pin);
  await again.send({ type: "rejoin", token });
  expect((await again.joined()).token).toBe(token);
  expect(await again.view("scoreboard")).toMatchObject({ nickname: "Anna", score: before.score, rank: 1 });
});

test("the host screen reconnects into the current state", async () => {
  const pin = await createGame();
  const screen = host(pin);
  const anna = player(pin);
  await anna.send({ type: "join", nickname: "Anna" });
  await screen.view("lobby", (view) => view.players.length === 1);
  await screen.send({ type: "start" });
  await anna.view("answering");
  screen.close();
  await screen.closed;

  const again = host(pin);
  expect(await again.view("answering")).toMatchObject({ answeredCount: 0, playerCount: 1 });
});

test("the lobby shows a dropped player as disconnected", async () => {
  const pin = await createGame();
  const screen = host(pin);
  const anna = player(pin);
  await anna.send({ type: "join", nickname: "Anna" });
  await screen.view("lobby", (view) => view.players[0]?.connected === true);
  anna.close();
  await screen.view("lobby", (view) => view.players[0]?.connected === false);
});

test("a removed player is told, disconnected, and cannot come back with the token", async () => {
  const pin = await createGame();
  const screen = host(pin);
  const rude = player(pin);
  await rude.send({ type: "join", nickname: "Rude" });
  const { playerId, token } = await rude.joined();
  await screen.view("lobby", (view) => view.players.length === 1);

  await screen.send({ type: "kick", playerId });
  await rude.next((message): message is Extract<PlayerMessage, { type: "removed" }> => message.type === "removed");
  await rude.closed;
  await screen.view("lobby", (view) => view.players.length === 0);

  const again = player(pin);
  await again.send({ type: "rejoin", token });
  expect((await again.error()).error).toBe("unknown-token");
});

test("join problems are reported and the connection stays usable", async () => {
  const pin = await createGame();
  const anna = player(pin);
  await anna.send({ type: "join", nickname: "Anna" });
  await anna.joined();
  const bo = player(pin);
  await bo.send({ type: "join", nickname: "anna" });
  expect((await bo.error()).error).toBe("nickname-taken");
  await bo.send({ type: "answer", index: 0 });
  expect((await bo.error()).error).toBe("unknown-player");
  await bo.send("not an object");
  expect((await bo.error()).error).toBe("bad-message");
  await bo.send({ type: "join", nickname: "Bo" });
  await bo.joined();
});

test("a deleted account's shared screen is logged out at its next action; the players stay", async () => {
  const bossCookie = cookie;
  cookie = (await loggedIn(app.url, maja)).cookie;
  const pin = await createGame();
  const screen = host(pin);
  const anna = player(pin);
  await anna.send({ type: "join", nickname: "Anna" });
  await anna.joined();
  const id = ((await (await api("GET", "/api/me")).json()) as { user: { id: number } }).user.id;

  cookie = bossCookie;
  expect((await api("DELETE", `/api/users/${id}`)).status).toBe(200);
  await screen.send({ type: "start" });
  expect((await screen.closed).code).toBe(CLOSE_LOGGED_OUT);
  expect((await screen.view("lobby", (view) => view.players.length === 1)).phase).toBe("lobby");

  // SQLite hands out the same id again; the new account does not get the old one's game.
  cookie = (await loggedIn(app.url, maja)).cookie;
  expect(await (await api("GET", `/api/games/${pin}`)).json()).toMatchObject({ isHost: false });
});

test("a deleted account's shared screen that lost its connection is told so when it returns", async () => {
  const bossCookie = cookie;
  const majaCookie = (await loggedIn(app.url, maja)).cookie;
  cookie = majaCookie;
  const pin = await createGame();
  const id = ((await (await api("GET", "/api/me")).json()) as { user: { id: number } }).user.id;
  cookie = bossCookie;
  await api("DELETE", `/api/users/${id}`);

  expect((await connect<HostMessage>(pin, "host", { Cookie: majaCookie }).closed).code).toBe(CLOSE_LOGGED_OUT);
  // Also when the same person has already logged in again, as a new account.
  const again = (await loggedIn(app.url, maja)).cookie;
  expect((await connect<HostMessage>(pin, "host", { Cookie: again }).closed).code).toBe(CLOSE_LOGGED_OUT);
});

test("players cannot send host commands", async () => {
  const pin = await createGame();
  const screen = host(pin);
  const anna = player(pin);
  await anna.send({ type: "join", nickname: "Anna" });
  await anna.joined();
  await anna.send({ type: "start" });
  expect((await anna.error()).error).toBe("bad-message");
  expect((await screen.view("lobby", (view) => view.players.length === 1)).phase).toBe("lobby");
});

test("only the account that opened the game can connect as host", async () => {
  const pin = await createGame();
  const majaCookie = (await loggedIn(app.url, maja)).cookie;

  for (const headers of [{}, { Cookie: majaCookie }] as Record<string, string>[]) {
    const intruder = connect<HostMessage>(pin, "host", headers);
    // The upgrade is refused, so the socket closes without ever opening.
    expect((await intruder.closed).code).not.toBe(1000);
  }
});

test("an unknown PIN closes the connection with a dedicated code, and the lookup answers 404", async () => {
  const stranger = connect<PlayerMessage>("000000", "player");
  expect((await stranger.closed).code).toBe(CLOSE_GAME_NOT_FOUND);
  expect((await api("GET", "/api/games/000000")).status).toBe(404);
  // A shared screen too, for example after a deploy has ended its game.
  expect((await connect<HostMessage>("000000", "host", { Cookie: cookie }).closed).code).toBe(CLOSE_GAME_NOT_FOUND);

  const pin = await createGame();
  const found = await fetch(new URL(`/api/games/${pin}`, app.url));
  expect(await found.json()).toEqual({ quizTitle: "Djur", isHost: false });
  expect(await (await api("GET", `/api/games/${pin}`)).json()).toEqual({ quizTitle: "Djur", isHost: true });
});

test("wrong PINs are rate-limited per address; right ones are free until then", async () => {
  const pin = await createGame();
  const from = (address: string, code: string) => api("GET", `/api/games/${code}`, undefined, { "X-Forwarded-For": address });

  // Any number of lookups and connections with the right PIN.
  for (let i = 0; i < 30; i++) expect((await from("10.9.9.9", pin)).status).toBe(200);

  for (let i = 0; i < 20; i++) expect((await from("10.9.9.9", "000000")).status).toBe(404);
  // Once guessing is detected, even the right PIN is refused, so nothing can be probed.
  expect((await from("10.9.9.9", "000000")).status).toBe(429);
  expect((await from("10.9.9.9", pin)).status).toBe(429);
  const socket = connect<PlayerMessage>(pin, "player", { "X-Forwarded-For": "10.9.9.9" });
  expect((await socket.closed).code).not.toBe(1000);

  expect((await from("10.9.9.10", pin)).status).toBe(200);
});

test("a WebSocket from another site's page is refused", async () => {
  const pin = await createGame();
  const foreign = connect<HostMessage>(pin, "host", { Cookie: cookie, Origin: "https://evil.example" });
  expect((await foreign.closed).code).not.toBe(1000);
});

test("a game needs a quiz with questions, and a login", async () => {
  const empty = (await (await api("POST", "/api/quizzes", { ...quiz, questions: [] })).json()) as { quiz: { id: number } };
  const refused = await api("POST", "/api/games", { quizId: empty.quiz.id });
  expect(refused.status).toBe(400);
  expect(await refused.json()).toEqual({ error: "quiz-empty" });
  expect((await api("POST", "/api/games", { quizId: 999 })).status).toBe(404);
  cookie = "";
  expect((await api("POST", "/api/games", { quizId: empty.quiz.id })).status).toBe(401);
});

test("editing or deleting the quiz does not affect a game already opened", async () => {
  const pin = await createGame();
  const quizzes = (await (await api("GET", "/api/quizzes")).json()) as { quizzes: { id: number }[] };
  await api("DELETE", `/api/quizzes/${quizzes.quizzes[0]!.id}`);
  const screen = host(pin);
  const anna = player(pin);
  await anna.send({ type: "join", nickname: "Anna" });
  await anna.joined();
  await screen.send({ type: "start" });
  expect(await anna.view("answering")).toMatchObject({ question: { text: "Vilket djur säger mu?" } });
});

test("after a new password the old shared screen is logged out at its next action, and the game can be taken up again", async () => {
  await app.stop();
  let code = "";
  app = await start({
    mailer: { sendCode: async () => {}, sendResetCode: async (_to, sent) => void (code = sent), sendNoAccount: async () => {} },
  });
  cookie = (await loggedIn(app.url, maja)).cookie;
  const oldCookie = cookie;
  const pin = await createGame();
  const screen = host(pin);
  await screen.view("lobby");

  const phone = new Browser(app.url);
  const post = (path: string, body: unknown) => phone.fetch(`/api/email/reset${path}`, { method: "POST", body });
  await post("", { email: maja.email });
  await post("/code", { code });
  expect((await post("/password", { password: "nytt-losen-9" })).status).toBe(200);

  await screen.send({ type: "start" });
  expect((await screen.closed).code).toBe(CLOSE_LOGGED_OUT);
  expect((await connect<HostMessage>(pin, "host", { Cookie: oldCookie }).closed).code).toBe(CLOSE_LOGGED_OUT);

  cookie = phone.cookie;
  expect(await (await api("GET", `/api/games/${pin}`)).json()).toMatchObject({ isHost: true });
});
