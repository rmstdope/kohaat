import { DEFAULT_THEME, type ThemeId } from "./themes";
import type { HostView, PlayerView } from "./views";

/**
 * The WebSocket protocol of a live game. A client connects to
 * /ws?pin=<pin>&role=host or /ws?pin=<pin>&role=player and exchanges JSON
 * messages. The server answers every change with complete views, so a client
 * that reconnects needs nothing but its next view.
 */

export const PIN_LENGTH = 6;

/** How long, in seconds, a creator can have a question shown before its answers. */
export const READING_SECONDS = [2, 4, 6, 10] as const;

/** How long, in seconds, a creator can have the game wait before it moves on by itself. */
export const ADVANCE_SECONDS = [5, 10, 20] as const;

/** What the creator chooses when opening a game. It holds for that game only. */
export interface GameSettings {
  theme: ThemeId;
  /** Whether each question's answers get a new random order for the game. */
  shuffleAnswers: boolean;
  /** Whether the questions come in a random order instead of the quiz's. */
  shuffleQuestions: boolean;
  /** How many questions are played, drawn at random; null plays them all. */
  questionCount: number | null;
  /** The answer time of every question; null keeps each question's own. */
  answerSeconds: number | null;
  /** How long a question's text is shown alone. */
  readingSeconds: number;
  /** Whether a faster right answer gives more points and wins a tie. */
  speedCounts: boolean;
  /** Whether the standings are shown between questions. */
  showScoreboard: boolean;
  /** How long an answer and the scoreboard wait before moving on; null waits for the creator. */
  advanceSeconds: number | null;
}

/** How a game is played when nothing else is chosen. */
export const DEFAULT_GAME_SETTINGS: Readonly<GameSettings> = {
  theme: DEFAULT_THEME,
  shuffleAnswers: false,
  shuffleQuestions: false,
  questionCount: null,
  answerSeconds: null,
  readingSeconds: 4,
  speedCounts: true,
  showScoreboard: true,
  advanceSeconds: null,
};

export type GameErrorCode =
  | "wrong-phase"
  | "no-players"
  | "unknown-player"
  | "nickname-invalid"
  | "nickname-taken"
  | "game-over"
  | "invalid-answer"
  | "already-answered"
  | "too-late"
  /** The token of a rejoin is not valid for this game; the player must join anew. */
  | "unknown-token"
  | "bad-message";

export type PlayerCommand =
  | { type: "join"; nickname: string }
  | { type: "rejoin"; token: string }
  | { type: "answer"; index: number };

/**
 * The screen a command was given on, so that a press and a wait running out at
 * the same moment move the game one step, not two.
 */
export interface ScreenRef {
  phase: "reveal" | "scoreboard";
  /** The question's index. */
  index: number;
}

export type HostCommand =
  | { type: "start" }
  | { type: "next"; from: ScreenRef }
  /** Stops the wait on the screen shown. */
  | { type: "pause"; from: ScreenRef }
  | { type: "kick"; playerId: string };

/** Sent to every connection when it opens. */
export type ThemeMessage = { type: "theme"; theme: ThemeId };

export type PlayerMessage =
  /** Sent once after join or rejoin. The token is what a later rejoin needs. */
  | { type: "joined"; playerId: string; token: string }
  | { type: "view"; view: PlayerView }
  | ThemeMessage
  | { type: "error"; error: GameErrorCode }
  /** The host removed this player. */
  | { type: "removed" }
  /** The game no longer exists. */
  | { type: "closed" };

export type HostMessage =
  | { type: "view"; view: HostView }
  | ThemeMessage
  | { type: "error"; error: GameErrorCode }
  | { type: "closed" };

/** WebSocket close codes used when a connection is refused outright. */
export const CLOSE_GAME_NOT_FOUND = 4404;
export const CLOSE_NOT_ALLOWED = 4403;
/** The shared screen's account is gone: it has to log in again. */
export const CLOSE_LOGGED_OUT = 4401;

/** Response of POST /api/games. */
export interface CreatedGame {
  pin: string;
}

/** Response of GET /api/games/:pin, which a player's device calls before asking for a nickname. */
export interface GameInfo {
  quizTitle: string;
  /** Whether the caller is logged in as the account that opened the game. */
  isHost: boolean;
}
