import { describe, expect, test } from "bun:test";
import type { QuizContent } from "../shared/quiz";
import { EXPIRY_MS, Game, type GameOptions, INTRO_MS, type JoinResult } from "./game";

const quiz: QuizContent = {
  title: "Familjequiz",
  questions: [
    { text: "Huvudstad i Sverige?", answers: ["Oslo", "Stockholm", "Köpenhamn"], correctIndex: 1, timeLimitSeconds: 20 },
    { text: "Är himlen blå?", answers: ["Ja", "Nej"], correctIndex: 0, timeLimitSeconds: 10 },
  ],
};

function newGame(content: QuizContent = quiz) {
  let next = 0;
  return new Game(content, { now: 0, createId: () => `id${++next}` });
}

function join(game: Game, nickname: string, now = 0) {
  const result = game.join(nickname, now);
  if (!result.ok) throw new Error(`join failed: ${result.error}`);
  return result;
}

/** Starts the game and moves past the intro, so answers are accepted from `now`. */
function startAnswering(game: Game, now: number) {
  expect(game.start(now).ok).toBe(true);
  game.tick(now + INTRO_MS);
  return now + INTRO_MS;
}

describe("shuffled answers", () => {
  // Always picking 0 turns [a, b, c] into [b, c, a] and [a, b] into [b, a].
  const first = () => 0;
  function shuffled() {
    let next = 0;
    return new Game(quiz, { now: 0, createId: () => `id${++next}`, shuffleWith: first });
  }

  test("answers come as written unless a game is shuffled", () => {
    const game = newGame();
    join(game, "Anna");
    startAnswering(game, 0);
    expect(game.hostView(INTRO_MS)).toMatchObject({ answers: ["Oslo", "Stockholm", "Köpenhamn"] });
  });

  test("host and player see the same order, and the right answer moves with its text", () => {
    const game = shuffled();
    const anna = join(game, "Anna");
    join(game, "Bo");
    const now = startAnswering(game, 0);
    const answers = ["Stockholm", "Köpenhamn", "Oslo"];
    expect(game.hostView(now)).toMatchObject({ answers });
    expect(game.playerView(anna.playerId, now)).toMatchObject({ answers });
    game.answer(anna.playerId, 0, now);
    game.tick(now + 20_000);
    expect(game.hostView(now)).toMatchObject({ correctIndex: 0, distribution: [1, 0, 0] });
    expect(game.playerView(anna.playerId, now)).toMatchObject({ correct: true, pointsEarned: 1000 });
  });

  test("every question is shuffled, and the quiz itself is left as written", () => {
    const game = shuffled();
    const anna = join(game, "Anna");
    let now = startAnswering(game, 0);
    game.answer(anna.playerId, 0, now);
    game.next(now);
    game.next(now);
    now += INTRO_MS;
    game.tick(now);
    expect(game.hostView(now)).toMatchObject({ answers: ["Nej", "Ja"] });
    expect(quiz.questions[0]!.answers).toEqual(["Oslo", "Stockholm", "Köpenhamn"]);
    expect(quiz.questions[1]).toMatchObject({ answers: ["Ja", "Nej"], correctIndex: 0 });
  });
});

describe("questions chosen for the game", () => {
  const three: QuizContent = {
    title: "Tre",
    questions: ["ett", "två", "tre"].map((text) => ({ text, answers: ["Ja", "Nej"], correctIndex: 0, timeLimitSeconds: 10 })),
  };
  const first = () => 0;

  function open(options: Partial<GameOptions>, content = three) {
    let next = 0;
    return new Game(content, { now: 0, createId: () => `id${++next}`, ...options });
  }

  /** Plays the game through and returns what was asked, with each question's position and count. */
  function asked(game: Game) {
    const anna = join(game, "Anna");
    let now = startAnswering(game, 0);
    const questions: string[] = [];
    for (;;) {
      const view = game.hostView(now);
      if (view.phase !== "answering") throw new Error(view.phase);
      questions.push(`${view.question.text} ${view.question.index + 1}/${view.question.count}`);
      game.answer(anna.playerId, 0, now);
      game.next(now);
      if (game.hostView(now).phase === "podium") return questions;
      game.next(now);
      now += INTRO_MS;
      game.tick(now);
    }
  }

  test("only as many questions as picked are played and counted, in the quiz's order", () => {
    const game = open({ pick: { count: 2, randomInt: first } });
    expect(game.hostView(0)).toMatchObject({ questionCount: 2 });
    // Picking 0 every time draws the second and third question, in that order.
    expect(asked(game)).toEqual(["två 1/2", "tre 2/2"]);
    expect(three.questions).toHaveLength(3);
  });

  test("which questions are picked follows the draw", () => {
    expect(asked(open({ pick: { count: 2, randomInt: (bound) => bound - 1 } }))).toEqual(["ett 1/2", "två 2/2"]);
  });

  test("a pick of as many as there are, or more, plays them all", () => {
    for (const count of [3, 10]) {
      expect(asked(open({ pick: { count, randomInt: first } }))).toEqual(["ett 1/3", "två 2/3", "tre 3/3"]);
    }
  });

  test("shuffled questions come in a new order and the quiz is left as written", () => {
    expect(asked(open({ shuffleQuestionsWith: first }))).toEqual(["två 1/3", "tre 2/3", "ett 3/3"]);
    expect(three.questions.map((question) => question.text)).toEqual(["ett", "två", "tre"]);
  });

  test("a picked selection can be shuffled too", () => {
    expect(asked(open({ pick: { count: 2, randomInt: first }, shuffleQuestionsWith: first }))).toEqual(["tre 1/2", "två 2/2"]);
  });

  test("one answer time for the game replaces each question's own, for the clock and the points", () => {
    const game = open({ answerSeconds: 60 }, quiz);
    const anna = join(game, "Anna");
    join(game, "Bo");
    const now = startAnswering(game, 0);
    expect(game.nextDeadline()).toBe(now + 60_000);
    expect(game.hostView(now)).toMatchObject({ question: { timeLimitSeconds: 60 } });
    // Halfway through 60 seconds; the quiz's own 20 would already have run out.
    expect(game.answer(anna.playerId, 1, now + 30_000).ok).toBe(true);
    game.tick(now + 60_000);
    expect(game.playerView(anna.playerId, now + 60_000)).toMatchObject({ pointsEarned: 750 });
    expect(quiz.questions[0]!.timeLimitSeconds).toBe(20);
  });
});

describe("lobby", () => {
  test("players join and appear in the host's lobby", () => {
    const game = newGame();
    const anna = join(game, "Anna");
    join(game, "Bo");
    const view = game.hostView(0);
    expect(view).toMatchObject({ phase: "lobby", quizTitle: "Familjequiz", questionCount: 2 });
    if (view.phase !== "lobby") throw new Error();
    expect(view.players).toEqual([
      { id: anna.playerId, nickname: "Anna", connected: true },
      { id: expect.any(String), nickname: "Bo", connected: true },
    ]);
  });

  test("nicknames are trimmed, limited to 15 characters and unique regardless of case", () => {
    const game = newGame();
    expect(game.join("  Anna   Banana ", 0)).toMatchObject({ ok: true });
    expect(game.playerView(join(game, "Bo").playerId, 0)?.nickname).toBe("Bo");
    expect(game.hostView(0)).toMatchObject({ players: [{ nickname: "Anna Banana" }, { nickname: "Bo" }] });
    expect(game.join("anna banana", 0)).toEqual({ ok: false, error: "nickname-taken" });
    expect(game.join("   ", 0)).toEqual({ ok: false, error: "nickname-invalid" });
    expect(game.join("x".repeat(16), 0)).toEqual({ ok: false, error: "nickname-invalid" });
  });

  test("a removed player is gone, cannot rejoin with the old token, and frees the nickname", () => {
    const game = newGame();
    const rude = join(game, "Rude");
    expect(game.kick(rude.playerId, 0).ok).toBe(true);
    expect(game.playerView(rude.playerId, 0)).toBeUndefined();
    expect(game.rejoin(rude.token, 0)).toBeUndefined();
    expect(game.hostView(0)).toMatchObject({ players: [] });
    expect(game.join("Rude", 0).ok).toBe(true);
  });

  test("the game cannot start without players", () => {
    const game = newGame();
    expect(game.start(0)).toEqual({ ok: false, error: "no-players" });
    join(game, "Anna");
    expect(game.start(0).ok).toBe(true);
    expect(game.start(0)).toEqual({ ok: false, error: "wrong-phase" });
  });
});

describe("question flow", () => {
  test("a question shows its text first, then the answers after the intro", () => {
    const game = newGame();
    const anna = join(game, "Anna");
    game.start(1000);

    const intro = game.hostView(2000);
    expect(intro).toEqual({
      phase: "intro",
      question: { index: 0, count: 2, text: "Huvudstad i Sverige?", timeLimitSeconds: 20 },
      remainingMs: INTRO_MS - 1000,
    });
    expect(game.playerView(anna.playerId, 2000)).toMatchObject({ phase: "intro" });
    expect(game.nextDeadline()).toBe(1000 + INTRO_MS);

    game.tick(1000 + INTRO_MS - 1);
    expect(game.hostView(0).phase).toBe("intro");
    game.tick(1000 + INTRO_MS);

    expect(game.hostView(1000 + INTRO_MS + 5000)).toMatchObject({
      phase: "answering",
      answers: ["Oslo", "Stockholm", "Köpenhamn"],
      remainingMs: 15_000,
      answeredCount: 0,
      playerCount: 1,
    });
    expect(game.nextDeadline()).toBe(1000 + INTRO_MS + 20_000);
  });

  test("the question closes when the time runs out", () => {
    const game = newGame();
    const anna = join(game, "Anna");
    const t = startAnswering(game, 0);
    game.tick(t + 19_999);
    expect(game.hostView(0).phase).toBe("answering");
    game.tick(t + 20_000);
    expect(game.hostView(0)).toMatchObject({
      phase: "reveal",
      correctIndex: 1,
      distribution: [0, 0, 0],
      next: "scoreboard",
    });
    expect(game.nextDeadline()).toBeUndefined();
    expect(game.playerView(anna.playerId, 0)).toMatchObject({ phase: "reveal", correct: false, pointsEarned: 0 });
  });

  test("the question closes early once every connected player has answered", () => {
    const game = newGame();
    const anna = join(game, "Anna");
    const bo = join(game, "Bo");
    const cia = join(game, "Cia");
    const t = startAnswering(game, 0);
    game.disconnect(cia.playerId, t);

    game.answer(anna.playerId, 1, t + 1000);
    expect(game.hostView(t + 1000)).toMatchObject({ phase: "answering", answeredCount: 1, playerCount: 3 });
    game.answer(bo.playerId, 0, t + 2000);
    expect(game.hostView(0)).toMatchObject({ phase: "reveal", distribution: [1, 1, 0] });
  });

  test("a player leaving closes the question if everyone still connected has answered", () => {
    const game = newGame();
    const anna = join(game, "Anna");
    const bo = join(game, "Bo");
    const t = startAnswering(game, 0);
    game.answer(anna.playerId, 1, t + 1000);
    game.disconnect(bo.playerId, t + 2000);
    expect(game.hostView(0).phase).toBe("reveal");
  });

  test("the host steps from reveal to scoreboard to the next question and finally the podium", () => {
    const game = newGame();
    const anna = join(game, "Anna");
    let t = startAnswering(game, 0);
    expect(game.next(t)).toEqual({ ok: false, error: "wrong-phase" });
    game.answer(anna.playerId, 1, t);

    expect(game.next(t).ok).toBe(true);
    expect(game.hostView(t)).toMatchObject({ phase: "scoreboard", question: { index: 0 } });
    expect(game.next(t).ok).toBe(true);
    expect(game.hostView(t)).toMatchObject({ phase: "intro", question: { index: 1, text: "Är himlen blå?" } });

    t += INTRO_MS;
    game.tick(t);
    game.answer(anna.playerId, 0, t);
    expect(game.hostView(t)).toMatchObject({ phase: "reveal", next: "podium" });

    // After the last question the scoreboard is skipped.
    expect(game.next(t).ok).toBe(true);
    expect(game.hostView(t)).toMatchObject({ phase: "podium", quizTitle: "Familjequiz", playerCount: 1 });
    expect(game.next(t)).toEqual({ ok: false, error: "wrong-phase" });
    expect(game.nextDeadline()).toBeUndefined();
  });
});

describe("answering and scoring", () => {
  test("a correct answer scores 1000 instantly, falling linearly to 500 at the time limit", () => {
    const game = newGame();
    const instant = join(game, "Instant");
    const half = join(game, "Half");
    const last = join(game, "Last");
    const wrong = join(game, "Wrong");
    const t = startAnswering(game, 0);
    game.answer(instant.playerId, 1, t);
    game.answer(wrong.playerId, 0, t + 100);
    game.answer(half.playerId, 1, t + 10_000);
    game.answer(last.playerId, 1, t + 20_000);

    expect(game.playerView(instant.playerId, 0)).toMatchObject({ phase: "reveal", correct: true, pointsEarned: 1000, score: 1000, rank: 1 });
    expect(game.playerView(half.playerId, 0)).toMatchObject({ correct: true, pointsEarned: 750, rank: 2 });
    expect(game.playerView(last.playerId, 0)).toMatchObject({ correct: true, pointsEarned: 500, rank: 3 });
    expect(game.playerView(wrong.playerId, 0)).toMatchObject({ correct: false, pointsEarned: 0, chosenIndex: 0, rank: 4, playerCount: 4 });
  });

  test("only the first answer counts, and only while the question is open", () => {
    const game = newGame();
    const anna = join(game, "Anna");
    const bo = join(game, "Bo");
    game.start(0);
    expect(game.answer(anna.playerId, 1, 100)).toEqual({ ok: false, error: "wrong-phase" });
    const t = INTRO_MS;
    game.tick(t);

    expect(game.answer(anna.playerId, 3, t)).toEqual({ ok: false, error: "invalid-answer" });
    expect(game.answer(anna.playerId, 0, t).ok).toBe(true);
    expect(game.answer(anna.playerId, 1, t + 1)).toEqual({ ok: false, error: "already-answered" });
    expect(game.playerView(anna.playerId, t + 1)).toMatchObject({ phase: "answering", chosenIndex: 0 });

    // The timer callback may fire slightly late: an answer past the deadline is still refused.
    expect(game.answer(bo.playerId, 1, t + 20_001)).toEqual({ ok: false, error: "too-late" });
    expect(game.hostView(0).phase).toBe("reveal");
    expect(game.playerView(bo.playerId, 0)).toMatchObject({ correct: false, score: 0 });
    expect(game.answer("nobody", 0, t)).toEqual({ ok: false, error: "unknown-player" });
  });

  test("scores accumulate over questions", () => {
    const game = newGame();
    const anna = join(game, "Anna");
    let t = startAnswering(game, 0);
    game.answer(anna.playerId, 1, t + 10_000); // 750
    game.next(t);
    game.next(t);
    t += 50_000;
    game.tick(t + INTRO_MS);
    game.answer(anna.playerId, 0, t + INTRO_MS + 5000); // 10 s limit: 750
    expect(game.playerView(anna.playerId, 0)).toMatchObject({ pointsEarned: 750, score: 1500 });
  });
});

describe("standings", () => {
  test("the scoreboard shows the top five, the podium the top three", () => {
    const game = newGame();
    const players = ["A", "B", "C", "D", "E", "F"].map((name) => join(game, name));
    let t = startAnswering(game, 0);
    players.forEach((player, i) => game.answer(player.playerId, 1, t + i * 1000));
    game.next(t);

    const scoreboard = game.hostView(t);
    if (scoreboard.phase !== "scoreboard") throw new Error();
    expect(scoreboard.standings.map((s) => [s.rank, s.players[0]!.nickname, s.score])).toEqual([
      [1, "A", 1000],
      [2, "B", 975],
      [3, "C", 950],
      [4, "D", 925],
      [5, "E", 900],
    ]);
    expect(game.playerView(players[5]!.playerId, t)).toMatchObject({ phase: "scoreboard", rank: 6, playerCount: 6 });

    game.next(t);
    t += INTRO_MS + 100_000;
    game.tick(t);
    game.tick(t + 10_000);
    game.next(t);
    const podium = game.hostView(t);
    if (podium.phase !== "podium") throw new Error();
    expect(podium.standings.map((s) => s.players[0]!.nickname)).toEqual(["A", "B", "C"]);
    expect(game.playerView(players[0]!.playerId, t)).toMatchObject({ phase: "podium", rank: 1, playerCount: 6 });
  });

  test("equal scores are ordered by lower total answer time", () => {
    const game = newGame();
    const slow = join(game, "Slow");
    const fast = join(game, "Fast");
    const t = startAnswering(game, 0);
    // Both answer wrong: 0 points each, but Fast used less time.
    game.answer(slow.playerId, 0, t + 9000);
    game.answer(fast.playerId, 0, t + 3000);
    expect(game.playerView(fast.playerId, 0)).toMatchObject({ rank: 1 });
    expect(game.playerView(slow.playerId, 0)).toMatchObject({ rank: 2 });
  });

  test("not answering counts as using the whole time limit", () => {
    const game = newGame();
    const silent = join(game, "Silent");
    const wrong = join(game, "Wrong");
    const t = startAnswering(game, 0);
    game.answer(wrong.playerId, 0, t + 19_000);
    game.tick(t + 20_000);
    expect(game.playerView(wrong.playerId, 0)).toMatchObject({ rank: 1 });
    expect(game.playerView(silent.playerId, 0)).toMatchObject({ rank: 2 });
  });
});

describe("joining late and reconnecting", () => {
  test("a late joiner starts at zero and can answer the current question", () => {
    const game = newGame();
    const anna = join(game, "Anna");
    const t = startAnswering(game, 0);
    const late = join(game, "Late", t + 1000);
    expect(game.playerView(late.playerId, t + 1000)).toMatchObject({ phase: "answering", score: 0 });
    game.answer(anna.playerId, 1, t + 2000);
    expect(game.hostView(t + 2000).phase).toBe("answering");
    game.answer(late.playerId, 1, t + 10_000);
    expect(game.playerView(late.playerId, 0)).toMatchObject({ phase: "reveal", pointsEarned: 750 });
  });

  test("nobody can join once the podium is shown", () => {
    const game = newGame({ title: "Kort", questions: [quiz.questions[0]!] });
    join(game, "Anna");
    const t = startAnswering(game, 0);
    game.tick(t + 20_000);
    game.next(t + 20_000);
    expect(game.join("Late", t + 20_000)).toEqual({ ok: false, error: "game-over" });
  });

  test("a disconnected player keeps score and answer, and returns with the token", () => {
    const game = newGame();
    const anna = join(game, "Anna");
    join(game, "Bo");
    const t = startAnswering(game, 0);
    game.answer(anna.playerId, 1, t);
    game.disconnect(anna.playerId, t + 1000);
    expect(game.hostView(t + 1000)).toMatchObject({ answeredCount: 1, playerCount: 2 });

    expect(game.rejoin("wrong-token", t + 2000)).toBeUndefined();
    expect(game.rejoin(anna.token, t + 2000)).toBe(anna.playerId);
    expect(game.playerView(anna.playerId, t + 2000)).toMatchObject({ phase: "answering", chosenIndex: 1 });
    game.tick(t + 20_000);
    expect(game.playerView(anna.playerId, 0)).toMatchObject({ score: 1000 });
  });

  test("tokens are secrets distinct from player ids", () => {
    const game = newGame();
    const anna: Extract<JoinResult, { ok: true }> = join(game, "Anna");
    expect(anna.token).not.toBe(anna.playerId);
    expect(game.rejoin(anna.playerId, 0)).toBeUndefined();
  });
});

describe("expiry", () => {
  test("a game expires two hours after the last command, and ticks do not keep it alive", () => {
    const game = newGame();
    const anna = join(game, "Anna", 1000);
    expect(game.isExpired(1000 + EXPIRY_MS)).toBe(false);
    game.tick(1000 + EXPIRY_MS);
    expect(game.isExpired(1000 + EXPIRY_MS + 1)).toBe(true);
    game.disconnect(anna.playerId, 5000);
    expect(game.isExpired(1000 + EXPIRY_MS + 1)).toBe(false);
  });
});

/** A game with settings of its own, its players joined and the first question open. */
function playing(names: string[], options: Partial<GameOptions> = {}, content: QuizContent = quiz) {
  let next = 0;
  const game = new Game(content, { now: 0, createId: () => `id${++next}`, ...options });
  const players = names.map((name) => join(game, name).playerId);
  return { game, players, t: startAnswering(game, 0) };
}

const lines = (game: Game, t: number) => {
  const view = game.hostView(t);
  if (view.phase !== "scoreboard" && view.phase !== "podium") throw new Error(view.phase);
  return view.standings.map((line) => [line.rank, line.players.map((player) => player.nickname).join(", "), line.score]);
};

describe("speed does not count", () => {
  test("every right answer gives 1000 points, however long it took", () => {
    const { game, players, t } = playing(["Fast", "Slow", "Wrong"], { speedCounts: false });
    game.answer(players[0]!, 1, t);
    game.answer(players[2]!, 0, t);
    game.answer(players[1]!, 1, t + 20_000);
    expect(game.playerView(players[0]!, t)).toMatchObject({ pointsEarned: 1000 });
    expect(game.playerView(players[1]!, t)).toMatchObject({ pointsEarned: 1000 });
    expect(game.playerView(players[2]!, t)).toMatchObject({ pointsEarned: 0 });
  });

  test("players on the same points share the place, on one line, and the next place is skipped", () => {
    const { game, players, t } = playing(["Elsa", "Astrid", "Olle"], { speedCounts: false });
    game.answer(players[1]!, 0, t);
    game.answer(players[2]!, 1, t + 1000);
    game.answer(players[0]!, 1, t + 9000);
    expect(game.playerView(players[0]!, t)).toMatchObject({ rank: 1, shared: true });
    expect(game.playerView(players[2]!, t)).toMatchObject({ rank: 1, shared: true });
    expect(game.playerView(players[1]!, t)).toMatchObject({ rank: 3, shared: false });
    game.next(t);
    expect(lines(game, t)).toEqual([
      [1, "Elsa, Olle", 1000],
      [3, "Astrid", 0],
    ]);
    expect(game.playerView(players[0]!, t)).toMatchObject({ phase: "scoreboard", rank: 1, shared: true });
  });

  test("the winners are places 1 to 3, however many lines that is", () => {
    const content = { ...quiz, questions: [quiz.questions[0]!] };
    const { game, players, t } = playing(["A", "B", "C", "D"], { speedCounts: false }, content);
    for (const player of players.slice(0, 3)) game.answer(player, 1, t);
    game.answer(players[3]!, 0, t);
    game.next(t);
    expect(lines(game, t)).toEqual([[1, "A, B, C", 1000]]);
    expect(game.playerView(players[3]!, t)).toMatchObject({ phase: "podium", rank: 4, shared: false });
  });

  test("the scoreboard shows the five best lines, with everyone on them named", () => {
    const content = { ...quiz, questions: Array.from({ length: 8 }, () => quiz.questions[1]!) };
    const names = ["A", "B", "C", "D", "E", "F", "G", "H"];
    /** How many of the five questions each player answers right. */
    const right = [5, 5, 4, 3, 3, 2, 1, 0];
    const { game, players, t } = playing(names, { speedCounts: false, introMs: 0 }, content);
    for (let question = 0; question < 5; question++) {
      game.tick(t);
      players.forEach((player, i) => game.answer(player, question < right[i]! ? 0 : 1, t));
      game.next(t);
      if (question < 4) game.next(t);
    }
    expect(lines(game, t)).toEqual([
      [1, "A, B", 5000],
      [3, "C", 4000],
      [4, "D, E", 3000],
      [6, "F", 2000],
      [7, "G", 1000],
    ]);
  });
});

describe("without the scoreboard", () => {
  test("the answer leads straight to the next question, and the last one to the winners", () => {
    const { game, t } = playing(["Anna"], { showScoreboard: false });
    game.tick(t + 20_000);
    expect(game.hostView(t)).toMatchObject({ phase: "reveal", next: "question" });
    expect(game.next(t).ok).toBe(true);
    expect(game.hostView(t)).toMatchObject({ phase: "intro", question: { index: 1 } });
    game.tick(t + INTRO_MS);
    game.tick(t + INTRO_MS + 10_000);
    expect(game.hostView(t)).toMatchObject({ phase: "reveal", next: "podium" });
    game.next(t);
    expect(game.hostView(t).phase).toBe("podium");
  });

  test("a phone shows no place until the game is over", () => {
    const { game, players, t } = playing(["Anna"], { showScoreboard: false }, { ...quiz, questions: [quiz.questions[0]!] });
    game.answer(players[0]!, 1, t);
    const reveal = game.playerView(players[0]!, t)!;
    expect(reveal).toMatchObject({ phase: "reveal", pointsEarned: 1000, score: 1000 });
    expect("rank" in reveal).toBe(false);
    game.next(t);
    expect(game.playerView(players[0]!, t)).toMatchObject({ phase: "podium", rank: 1, shared: false });
  });

  test("with it the answer leads to the scoreboard", () => {
    const { game, t } = playing(["Anna"]);
    game.tick(t + 20_000);
    expect(game.hostView(t)).toMatchObject({ phase: "reveal", next: "scoreboard" });
  });
});

describe("moving on by itself", () => {
  /** Plays up to the first answer being shown. */
  function revealed(options: Partial<GameOptions> = { advanceSeconds: 5 }) {
    const started = playing(["Anna"], options);
    started.game.answer(started.players[0]!, 1, started.t);
    return started;
  }
  const waitOf = (game: Game, t: number) => {
    const view = game.hostView(t);
    return view.phase === "reveal" || view.phase === "scoreboard" ? view.waitSeconds : undefined;
  };

  test("the answer and the scoreboard each say how long to wait, and the phones nothing", () => {
    const { game, players, t } = revealed();
    expect(waitOf(game, t)).toBe(5);
    expect(JSON.stringify(game.playerView(players[0]!, t))).not.toContain("waitSeconds");
    game.next(t, { phase: "reveal", index: 0 });
    expect(waitOf(game, t)).toBe(5);
  });

  test("nothing waits unless chosen", () => {
    const { game, t } = revealed({});
    expect(waitOf(game, t)).toBeUndefined();
  });

  test("pausing stops this screen's wait only", () => {
    const { game, t } = revealed();
    expect(game.pause({ phase: "reveal", index: 0 }, t).ok).toBe(true);
    expect(game.hostView(t)).toMatchObject({ phase: "reveal" });
    expect(waitOf(game, t)).toBeUndefined();
    game.next(t, { phase: "reveal", index: 0 });
    expect(waitOf(game, t)).toBe(5);
  });

  test("a press meant for a screen that has gone moves nothing", () => {
    const { game, t } = revealed();
    expect(game.next(t, { phase: "reveal", index: 0 }).ok).toBe(true);
    expect(game.next(t, { phase: "reveal", index: 0 })).toEqual({ ok: false, error: "wrong-phase" });
    expect(game.pause({ phase: "reveal", index: 0 }, t).ok).toBe(false);
    expect(game.hostView(t).phase).toBe("scoreboard");
    expect(waitOf(game, t)).toBe(5);
    expect(game.next(t, { phase: "scoreboard", index: 1 }).ok).toBe(false);
  });

  test("only the answer and the scoreboard can be paused", () => {
    const { game, t } = playing(["Anna"], { advanceSeconds: 5 });
    expect(game.pause({ phase: "reveal", index: 0 }, t).ok).toBe(false);
  });
});
