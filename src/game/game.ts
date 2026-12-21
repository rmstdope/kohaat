import { DEFAULT_GAME_SETTINGS } from "../shared/protocol";
import type { Question, QuizContent } from "../shared/quiz";
import type { HostView, PlayerView, QuestionView, Standing } from "../shared/views";

/** How long a question's text is shown alone before the answers appear. */
export const INTRO_MS = DEFAULT_GAME_SETTINGS.readingSeconds * 1000;
/** A game is discarded this long after the last command from host or players. */
export const EXPIRY_MS = 2 * 60 * 60 * 1000;
export const MAX_NICKNAME_LENGTH = 15;
export const MAX_POINTS = 1000;
export const MIN_POINTS = 500;
export const SCOREBOARD_SIZE = 5;
export const PODIUM_SIZE = 3;

export type GameError =
  | "wrong-phase"
  | "no-players"
  | "unknown-player"
  | "nickname-invalid"
  | "nickname-taken"
  | "game-over"
  | "invalid-answer"
  | "already-answered"
  | "too-late";

export type Result = { ok: true } | { ok: false; error: GameError };
export type JoinResult =
  /** The token is the player's secret for reconnecting; the id is public. */
  { ok: true; playerId: string; token: string } | { ok: false; error: GameError };

export interface GameOptions {
  now: number;
  /** Returns a new unguessable identifier on every call. */
  createId: () => string;
  /** How long a question's text is shown alone; defaults to INTRO_MS. */
  introMs?: number;
  /**
   * When given, each question's answers are put in a random order that holds
   * for the whole game. Returns an integer from 0 up to, not including, `bound`.
   */
  shuffleWith?: (bound: number) => number;
  /**
   * When given, only this many of the quiz's questions are played, drawn at
   * random and kept in the quiz's order. A count of at least the quiz's length
   * plays them all.
   */
  pick?: { count: number; randomInt: (bound: number) => number };
  /** When given, the questions are put in a random order; draws as `shuffleWith`. */
  shuffleQuestionsWith?: (bound: number) => number;
  /** When given, every question gets this answer time instead of its own. */
  answerSeconds?: number;
}

interface Player {
  id: string;
  token: string;
  nickname: string;
  connected: boolean;
  score: number;
  /** Tie-break: time spent on all questions so far; no answer costs the full limit. */
  totalAnswerMs: number;
}

interface QuestionResult {
  chosenIndex?: number;
  correct: boolean;
  points: number;
}

type Phase =
  | { name: "lobby" }
  | { name: "intro"; index: number; endsAt: number }
  | {
      name: "answering";
      index: number;
      startedAt: number;
      endsAt: number;
      answers: Map<string, { index: number; at: number }>;
    }
  | { name: "reveal"; index: number; results: Map<string, QuestionResult>; distribution: number[] }
  | { name: "scoreboard"; index: number }
  | { name: "podium" };

const ok: Result = { ok: true };
const fail = (error: GameError) => ({ ok: false as const, error });

/**
 * The rules of one game, with no I/O. Time never advances by itself: every
 * command carries the current time, and the caller schedules `tick` for
 * `nextDeadline()`. All times are milliseconds on the caller's clock.
 */
export class Game {
  private readonly quiz: QuizContent;
  private readonly createId: () => string;
  private readonly introMs: number;
  /** In join order, which is the final tie-break. */
  private readonly players: Player[] = [];
  private phase: Phase = { name: "lobby" };
  private lastActivityAt: number;

  constructor(quiz: QuizContent, options: GameOptions) {
    // Copied so later edits to the quiz cannot affect a game in progress.
    this.quiz = structuredClone(quiz);
    this.quiz.questions = questionsToPlay(this.quiz.questions, options);
    this.createId = options.createId;
    this.introMs = options.introMs ?? INTRO_MS;
    this.lastActivityAt = options.now;
  }

  // Players

  join(nickname: string, now: number): JoinResult {
    this.touch(now);
    if (this.phase.name === "podium") return fail("game-over");
    const cleaned = nickname.trim().replace(/\s+/g, " ");
    if (cleaned.length === 0 || cleaned.length > MAX_NICKNAME_LENGTH) return fail("nickname-invalid");
    const key = cleaned.toLocaleLowerCase("sv");
    if (this.players.some((player) => player.nickname.toLocaleLowerCase("sv") === key)) {
      return fail("nickname-taken");
    }
    const player: Player = {
      id: this.createId(),
      token: this.createId(),
      nickname: cleaned,
      connected: true,
      score: 0,
      totalAnswerMs: 0,
    };
    this.players.push(player);
    return { ok: true, playerId: player.id, token: player.token };
  }

  /** Reconnects the player holding this token and returns their id. */
  rejoin(token: string, now: number): string | undefined {
    const player = this.players.find((candidate) => candidate.token === token);
    if (!player) return undefined;
    this.touch(now);
    player.connected = true;
    return player.id;
  }

  disconnect(playerId: string, now: number): void {
    const player = this.find(playerId);
    if (!player) return;
    this.touch(now);
    player.connected = false;
    this.closeIfEveryoneAnswered();
  }

  /** Removes a player for good; their token stops working. */
  kick(playerId: string, now: number): Result {
    const index = this.players.findIndex((player) => player.id === playerId);
    if (index === -1) return fail("unknown-player");
    this.touch(now);
    this.players.splice(index, 1);
    if (this.phase.name === "answering") this.phase.answers.delete(playerId);
    this.closeIfEveryoneAnswered();
    return ok;
  }

  // Host

  start(now: number): Result {
    if (this.phase.name !== "lobby") return fail("wrong-phase");
    if (this.players.length === 0) return fail("no-players");
    this.touch(now);
    this.phase = { name: "intro", index: 0, endsAt: now + this.introMs };
    return ok;
  }

  /** Reveal → scoreboard → next question; after the last reveal, the podium. */
  next(now: number): Result {
    const phase = this.phase;
    if (phase.name === "reveal") {
      this.touch(now);
      this.phase = this.isLast(phase.index) ? { name: "podium" } : { name: "scoreboard", index: phase.index };
      return ok;
    }
    if (phase.name === "scoreboard") {
      this.touch(now);
      this.phase = { name: "intro", index: phase.index + 1, endsAt: now + this.introMs };
      return ok;
    }
    return fail("wrong-phase");
  }

  // Answering

  answer(playerId: string, answerIndex: number, now: number): Result {
    const player = this.find(playerId);
    if (!player) return fail("unknown-player");
    this.touch(now);
    const phase = this.phase;
    if (phase.name !== "answering") return fail("wrong-phase");
    if (now > phase.endsAt) {
      // The caller's timer is late; the deadline holds regardless.
      this.closeQuestion();
      return fail("too-late");
    }
    const question = this.question(phase.index);
    if (!Number.isInteger(answerIndex) || answerIndex < 0 || answerIndex >= question.answers.length) {
      return fail("invalid-answer");
    }
    if (phase.answers.has(playerId)) return fail("already-answered");
    phase.answers.set(playerId, { index: answerIndex, at: now });
    this.closeIfEveryoneAnswered();
    return ok;
  }

  // Time

  /** When `tick` next needs to be called, if a timer is running. */
  nextDeadline(): number | undefined {
    return this.phase.name === "intro" || this.phase.name === "answering" ? this.phase.endsAt : undefined;
  }

  /** Applies whatever is due at `now`. Safe to call at any time, any number of times. */
  tick(now: number): void {
    const phase = this.phase;
    if (phase.name === "intro" && now >= phase.endsAt) {
      // The answer time starts when the answers are actually shown, so a late
      // timer shortens nobody's time.
      const limitMs = this.question(phase.index).timeLimitSeconds * 1000;
      this.phase = { name: "answering", index: phase.index, startedAt: now, endsAt: now + limitMs, answers: new Map() };
    } else if (phase.name === "answering" && now >= phase.endsAt) {
      this.closeQuestion();
    }
  }

  isExpired(now: number): boolean {
    return now - this.lastActivityAt > EXPIRY_MS;
  }

  // Views

  hostView(now: number): HostView {
    const phase = this.phase;
    switch (phase.name) {
      case "lobby":
        return {
          phase: "lobby",
          quizTitle: this.quiz.title,
          questionCount: this.quiz.questions.length,
          players: this.players.map(({ id, nickname, connected }) => ({ id, nickname, connected })),
        };
      case "intro":
        return { phase: "intro", question: this.questionView(phase.index), remainingMs: remaining(phase.endsAt, now) };
      case "answering":
        return {
          phase: "answering",
          question: this.questionView(phase.index),
          answers: [...this.question(phase.index).answers],
          remainingMs: remaining(phase.endsAt, now),
          answeredCount: phase.answers.size,
          playerCount: this.players.length,
        };
      case "reveal":
        return {
          phase: "reveal",
          question: this.questionView(phase.index),
          answers: [...this.question(phase.index).answers],
          correctIndex: this.question(phase.index).correctIndex,
          distribution: [...phase.distribution],
          isLastQuestion: this.isLast(phase.index),
        };
      case "scoreboard":
        return {
          phase: "scoreboard",
          question: this.questionView(phase.index),
          standings: this.standings().slice(0, SCOREBOARD_SIZE),
        };
      case "podium":
        return {
          phase: "podium",
          quizTitle: this.quiz.title,
          standings: this.standings().slice(0, PODIUM_SIZE),
          playerCount: this.players.length,
        };
    }
  }

  /** Undefined when the player does not exist, for example after being removed. */
  playerView(playerId: string, now: number): PlayerView | undefined {
    const player = this.find(playerId);
    if (!player) return undefined;
    const base = { nickname: player.nickname, score: player.score };
    const phase = this.phase;
    switch (phase.name) {
      case "lobby":
        return { ...base, phase: "lobby", quizTitle: this.quiz.title };
      case "intro":
        return { ...base, phase: "intro", question: this.questionView(phase.index), remainingMs: remaining(phase.endsAt, now) };
      case "answering":
        return {
          ...base,
          phase: "answering",
          question: this.questionView(phase.index),
          answers: [...this.question(phase.index).answers],
          remainingMs: remaining(phase.endsAt, now),
          chosenIndex: phase.answers.get(playerId)?.index,
        };
      case "reveal": {
        // A player who joined after the question closed has no result.
        const result = phase.results.get(playerId) ?? { correct: false, points: 0 };
        return {
          ...base,
          phase: "reveal",
          question: this.questionView(phase.index),
          answers: [...this.question(phase.index).answers],
          correctIndex: this.question(phase.index).correctIndex,
          chosenIndex: result.chosenIndex,
          correct: result.correct,
          pointsEarned: result.points,
          rank: this.rankOf(playerId),
          playerCount: this.players.length,
        };
      }
      case "scoreboard":
        return { ...base, phase: "scoreboard", rank: this.rankOf(playerId), playerCount: this.players.length };
      case "podium":
        return { ...base, phase: "podium", rank: this.rankOf(playerId), playerCount: this.players.length };
    }
  }

  // Internals

  private touch(now: number): void {
    this.lastActivityAt = Math.max(this.lastActivityAt, now);
  }

  private find(playerId: string): Player | undefined {
    return this.players.find((player) => player.id === playerId);
  }

  private question(index: number): Question {
    const question = this.quiz.questions[index];
    if (!question) throw new Error(`No question at index ${index}`);
    return question;
  }

  private questionView(index: number): QuestionView {
    const { text, imageId, timeLimitSeconds } = this.question(index);
    return {
      index,
      count: this.quiz.questions.length,
      text,
      timeLimitSeconds,
      ...(imageId === undefined ? {} : { imageId }),
    };
  }

  private isLast(index: number): boolean {
    return index === this.quiz.questions.length - 1;
  }

  /** Nobody is kept waiting for the timer once all connected players have answered. */
  private closeIfEveryoneAnswered(): void {
    const phase = this.phase;
    if (phase.name !== "answering") return;
    const connected = this.players.filter((player) => player.connected);
    if (connected.length > 0 && connected.every((player) => phase.answers.has(player.id))) {
      this.closeQuestion();
    }
  }

  private closeQuestion(): void {
    const phase = this.phase;
    if (phase.name !== "answering") return;
    const question = this.question(phase.index);
    const limitMs = phase.endsAt - phase.startedAt;
    const results = new Map<string, QuestionResult>();
    const distribution = question.answers.map(() => 0);

    for (const player of this.players) {
      const answer = phase.answers.get(player.id);
      if (!answer) {
        player.totalAnswerMs += limitMs;
        results.set(player.id, { correct: false, points: 0 });
        continue;
      }
      const elapsedMs = Math.min(Math.max(answer.at - phase.startedAt, 0), limitMs);
      const correct = answer.index === question.correctIndex;
      const points = correct ? Math.round(MAX_POINTS - (MAX_POINTS - MIN_POINTS) * (elapsedMs / limitMs)) : 0;
      player.score += points;
      player.totalAnswerMs += elapsedMs;
      distribution[answer.index]! += 1;
      results.set(player.id, { chosenIndex: answer.index, correct, points });
    }
    this.phase = { name: "reveal", index: phase.index, results, distribution };
  }

  private standings(): Standing[] {
    // Array.prototype.sort is stable, so join order settles what remains equal.
    return [...this.players]
      .sort((a, b) => b.score - a.score || a.totalAnswerMs - b.totalAnswerMs)
      .map((player, index) => ({
        playerId: player.id,
        nickname: player.nickname,
        score: player.score,
        rank: index + 1,
      }));
  }

  private rankOf(playerId: string): number {
    return this.standings().find((standing) => standing.playerId === playerId)?.rank ?? this.players.length;
  }
}

/** The questions of one game, as its options ask for them. */
function questionsToPlay(written: Question[], { pick, shuffleQuestionsWith, shuffleWith, answerSeconds }: GameOptions): Question[] {
  let questions = written;
  if (pick && pick.count < questions.length) {
    const drawn = new Set(shuffled(questions, pick.randomInt).slice(0, pick.count));
    questions = questions.filter((question) => drawn.has(question));
  }
  if (shuffleQuestionsWith) questions = shuffled(questions, shuffleQuestionsWith);
  if (shuffleWith) questions = questions.map((question) => shuffleAnswers(question, shuffleWith));
  if (answerSeconds !== undefined) questions = questions.map((question) => ({ ...question, timeLimitSeconds: answerSeconds }));
  return questions;
}

/** A copy in random order (Fisher–Yates). */
function shuffled<Item>(items: readonly Item[], randomInt: (bound: number) => number): Item[] {
  const order = [...items];
  for (let last = order.length - 1; last > 0; last--) {
    const other = randomInt(last + 1);
    [order[last], order[other]] = [order[other]!, order[last]!];
  }
  return order;
}

/** The same question with its answers reordered. */
function shuffleAnswers(question: Question, randomInt: (bound: number) => number): Question {
  const order = shuffled(
    question.answers.map((answer, index) => ({ answer, correct: index === question.correctIndex })),
    randomInt,
  );
  return {
    ...question,
    answers: order.map((entry) => entry.answer),
    correctIndex: order.findIndex((entry) => entry.correct),
  };
}

function remaining(endsAt: number, now: number): number {
  return Math.max(endsAt - now, 0);
}
