import type { ThemeId } from "./themes";
import type { HostView, PlayerView } from "./views";

/**
 * The WebSocket protocol of a live game. A client connects to
 * /ws?pin=<pin>&role=host or /ws?pin=<pin>&role=player and exchanges JSON
 * messages. The server answers every change with complete views, so a client
 * that reconnects needs nothing but its next view.
 */

export const PIN_LENGTH = 6;

/** What the creator chooses when opening a game. It holds for that game only. */
export interface GameSettings {
  theme: ThemeId;
  /** Whether each question's answers get a new random order for the game. */
  shuffleAnswers: boolean;
}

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

export type HostCommand =
  | { type: "start" }
  | { type: "next" }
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
