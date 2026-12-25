import { randomInt as cryptoRandomInt } from "node:crypto";
import type { ServerWebSocket } from "bun";
import { Game, type Result } from "../game/game";
import {
  CLOSE_GAME_NOT_FOUND,
  CLOSE_LOGGED_OUT,
  DEFAULT_GAME_SETTINGS,
  type GameErrorCode,
  type GameSettings,
  type HostCommand,
  type HostMessage,
  PIN_LENGTH,
  type PlayerCommand,
  type PlayerMessage,
  type ScreenRef,
} from "../shared/protocol";
import type { QuizContent } from "../shared/quiz";
import type { ThemeId } from "../shared/themes";

/** What the server remembers about one WebSocket connection. */
export interface SocketData {
  pin: string;
  role: "host" | "player";
  /** Set once a player connection has joined or rejoined. */
  playerId?: string;
  /** A shared screen with no login behind it any more: told so, and turned away. */
  loggedOut?: boolean;
}

export type GameSocket = ServerWebSocket<SocketData>;

interface Session {
  pin: string;
  quizTitle: string;
  /** Presentation only, so it lives here and not in the game rules. */
  theme: ThemeId;
  game: Game;
  /** Undefined once the host's account has been deleted. */
  hostUserId: number | undefined;
  hosts: Set<GameSocket>;
  /** Connections that have not joined yet, or belong to no player any more. */
  spectators: Set<GameSocket>;
  /** The one live connection per player. */
  players: Map<string, GameSocket>;
  timer?: ReturnType<typeof setTimeout>;
}

export interface GamesOptions {
  now: () => number;
  introMs?: number;
  /** Draws the random selections and orders; replaceable in tests. */
  randomInt?: (bound: number) => number;
}

const SWEEP_INTERVAL_MS = 60_000;
const createId = () => Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64url");

/** All games in progress. They live in memory only: a restart ends them. */
export class Games {
  private readonly sessions = new Map<string, Session>();
  private readonly sweeper: ReturnType<typeof setInterval>;

  constructor(private readonly options: GamesOptions) {
    this.sweeper = setInterval(() => this.sweep(), SWEEP_INTERVAL_MS);
  }

  /** Opens a lobby for a copy of the quiz and returns its PIN. */
  create(quiz: QuizContent, hostUserId: number, settings: Readonly<GameSettings> = DEFAULT_GAME_SETTINGS): string {
    let pin: string;
    do {
      pin = String(crypto.getRandomValues(new Uint32Array(1))[0]! % 10 ** PIN_LENGTH).padStart(PIN_LENGTH, "0");
    } while (this.sessions.has(pin));
    const { theme, shuffleAnswers, shuffleQuestions, questionCount, answerSeconds, readingSeconds } = settings;
    const { speedCounts, showScoreboard, advanceSeconds } = settings;
    const randomInt = this.options.randomInt ?? ((bound: number) => cryptoRandomInt(bound));
    const game = new Game(quiz, {
      now: this.options.now(),
      createId,
      introMs: this.options.introMs ?? readingSeconds * 1000,
      shuffleWith: shuffleAnswers ? randomInt : undefined,
      shuffleQuestionsWith: shuffleQuestions ? randomInt : undefined,
      pick: questionCount === null ? undefined : { count: questionCount, randomInt },
      answerSeconds: answerSeconds ?? undefined,
      speedCounts,
      showScoreboard,
      advanceSeconds: advanceSeconds ?? undefined,
    });
    this.sessions.set(pin, { pin, quizTitle: quiz.title, theme, game, hostUserId, hosts: new Set(), spectators: new Set(), players: new Map() });
    return pin;
  }

  exists(pin: string): boolean {
    return this.sessions.has(pin);
  }

  /** Whether the game's host has had their account deleted. */
  hostGone(pin: string): boolean {
    const session = this.sessions.get(pin);
    return session !== undefined && session.hostUserId === undefined;
  }

  quizTitle(pin: string): string | undefined {
    return this.sessions.get(pin)?.quizTitle;
  }

  isHost(pin: string, userId: number): boolean {
    return this.sessions.get(pin)?.hostUserId === userId;
  }

  /**
   * The account is gone. Its games go on for the players, but its shared screens
   * are turned away at their next command. The id is forgotten at once, since
   * the next account may be given the same one.
   */
  logOutHost(userId: number): void {
    for (const session of this.sessions.values()) {
      if (session.hostUserId === userId) session.hostUserId = undefined;
    }
  }

  /**
   * The account's logins have ended: its open shared screens are turned away at their next
   * command. The games stay the account's, to be taken up again by logging in.
   */
  logOutScreens(userId: number): void {
    for (const session of this.sessions.values()) {
      if (session.hostUserId !== userId) continue;
      for (const host of session.hosts) host.data.loggedOut = true;
    }
  }

  stop(): void {
    clearInterval(this.sweeper);
    for (const session of this.sessions.values()) clearTimeout(session.timer);
    this.sessions.clear();
  }

  // WebSocket events

  opened(socket: GameSocket): void {
    // The handshake is accepted only so that the reason reaches the browser.
    if (socket.data.loggedOut) {
      socket.close(CLOSE_LOGGED_OUT, "logged out");
      return;
    }
    const session = this.sessions.get(socket.data.pin);
    if (!session) {
      socket.close(CLOSE_GAME_NOT_FOUND, "game not found");
      return;
    }
    send(socket, { type: "theme", theme: session.theme });
    if (socket.data.role === "host") {
      session.hosts.add(socket);
      send(socket, { type: "view", view: session.game.hostView(this.options.now()) } satisfies HostMessage);
    } else {
      session.spectators.add(socket);
    }
  }

  received(socket: GameSocket, raw: string | Buffer): void {
    const session = this.sessions.get(socket.data.pin);
    if (!session) return;
    let command: unknown;
    try {
      command = JSON.parse(String(raw));
    } catch {
      command = undefined;
    }
    if (typeof command !== "object" || command === null) {
      sendError(socket, "bad-message");
      return;
    }
    if (socket.data.role === "host" && (socket.data.loggedOut || session.hostUserId === undefined)) socket.close(CLOSE_LOGGED_OUT, "logged out");
    else if (socket.data.role === "host") this.hostCommand(session, socket, command as HostCommand);
    else this.playerCommand(session, socket, command as PlayerCommand);
  }

  closed(socket: GameSocket): void {
    const session = this.sessions.get(socket.data.pin);
    if (!session) return;
    session.hosts.delete(socket);
    session.spectators.delete(socket);
    const { playerId } = socket.data;
    // A player who reconnected has a newer socket; only the current one counts.
    if (playerId !== undefined && session.players.get(playerId) === socket) {
      session.players.delete(playerId);
      session.game.disconnect(playerId, this.options.now());
      this.changed(session);
    }
  }

  // Commands

  private hostCommand(session: Session, socket: GameSocket, command: HostCommand): void {
    const now = this.options.now();
    let result: Result;
    switch (command.type) {
      case "start":
        result = session.game.start(now);
        break;
      case "next":
      case "pause": {
        const from = screenRef(command.from);
        if (!from) return sendError(socket, "bad-message");
        result = command.type === "next" ? session.game.next(now, from) : session.game.pause(from, now);
        break;
      }
      case "kick": {
        if (typeof command.playerId !== "string") return sendError(socket, "bad-message");
        result = session.game.kick(command.playerId, now);
        if (result.ok) {
          const removed = session.players.get(command.playerId);
          session.players.delete(command.playerId);
          if (removed) {
            removed.data.playerId = undefined;
            send(removed, { type: "removed" } satisfies PlayerMessage);
            removed.close(1000, "removed");
          }
        }
        break;
      }
      default:
        return sendError(socket, "bad-message");
    }
    if (!result.ok) return sendError(socket, result.error);
    this.changed(session);
  }

  private playerCommand(session: Session, socket: GameSocket, command: PlayerCommand): void {
    const now = this.options.now();
    switch (command.type) {
      case "join": {
        if (typeof command.nickname !== "string" || socket.data.playerId !== undefined) return sendError(socket, "bad-message");
        const result = session.game.join(command.nickname, now);
        if (!result.ok) return sendError(socket, result.error);
        this.attach(session, socket, result.playerId, result.token);
        break;
      }
      case "rejoin": {
        if (typeof command.token !== "string" || socket.data.playerId !== undefined) return sendError(socket, "bad-message");
        const playerId = session.game.rejoin(command.token, now);
        if (playerId === undefined) return sendError(socket, "unknown-token");
        this.attach(session, socket, playerId, command.token);
        break;
      }
      case "answer": {
        if (socket.data.playerId === undefined) return sendError(socket, "unknown-player");
        const result = session.game.answer(socket.data.playerId, command.index, now);
        // A refused answer can still have closed the question (the deadline had passed).
        if (!result.ok) sendError(socket, result.error);
        break;
      }
      default:
        return sendError(socket, "bad-message");
    }
    this.changed(session);
  }

  private attach(session: Session, socket: GameSocket, playerId: string, token: string): void {
    const previous = session.players.get(playerId);
    if (previous && previous !== socket) {
      // The same player on a new connection, for example after a network change.
      previous.data.playerId = undefined;
      previous.close(1000, "replaced");
    }
    session.spectators.delete(socket);
    session.players.set(playerId, socket);
    socket.data.playerId = playerId;
    send(socket, { type: "joined", playerId, token } satisfies PlayerMessage);
  }

  // State distribution and time

  /** Sends everyone their current view and re-arms the timer. */
  private changed(session: Session): void {
    const now = this.options.now();
    const hostMessage: HostMessage = { type: "view", view: session.game.hostView(now) };
    for (const host of session.hosts) send(host, hostMessage);
    for (const [playerId, socket] of session.players) {
      const view = session.game.playerView(playerId, now);
      if (view) send(socket, { type: "view", view } satisfies PlayerMessage);
    }

    clearTimeout(session.timer);
    const deadline = session.game.nextDeadline();
    if (deadline !== undefined) {
      session.timer = setTimeout(() => {
        session.game.tick(this.options.now());
        this.changed(session);
      }, Math.max(deadline - now, 0));
    }
  }

  private sweep(): void {
    const now = this.options.now();
    for (const session of this.sessions.values()) {
      if (!session.game.isExpired(now)) continue;
      clearTimeout(session.timer);
      this.sessions.delete(session.pin);
      for (const socket of [...session.hosts, ...session.spectators, ...session.players.values()]) {
        send(socket, { type: "closed" });
        socket.close(1000, "game closed");
      }
    }
  }
}

/** The screen a command names, or undefined when it names none properly. */
function screenRef(value: unknown): ScreenRef | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { phase, index } = value as Partial<Record<keyof ScreenRef, unknown>>;
  return (phase === "reveal" || phase === "scoreboard") && typeof index === "number" ? { phase, index } : undefined;
}

function send(socket: GameSocket, message: HostMessage | PlayerMessage): void {
  socket.send(JSON.stringify(message));
}

function sendError(socket: GameSocket, error: GameErrorCode): void {
  send(socket, { type: "error", error });
}
