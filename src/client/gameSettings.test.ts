import { afterEach, beforeEach, expect, test } from "bun:test";
import { type StartChoices, chooseSome, gameSettings, lastGameSettings, questionChoice, stepNumber } from "./gameSettings";

const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
const stored = new Map<string, string>();

const useStorage = (storage: unknown) =>
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage });

beforeEach(() => {
  stored.clear();
  useStorage({
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
  });
});

afterEach(() => {
  if (original) Object.defineProperty(globalThis, "localStorage", original);
  else Reflect.deleteProperty(globalThis, "localStorage");
});

const defaults: StartChoices = {
  theme: "classic",
  shuffleAnswers: false,
  shuffleQuestions: false,
  someQuestions: false,
  questionNumber: undefined,
  answerSeconds: null,
  readingSeconds: 4,
  speedCounts: true,
  showScoreboard: true,
  advanceSeconds: null,
};

const changed: StartChoices = {
  theme: "neon",
  shuffleAnswers: true,
  shuffleQuestions: true,
  someQuestions: true,
  questionNumber: 7,
  answerSeconds: 60,
  readingSeconds: 10,
  speedCounts: false,
  showScoreboard: false,
  advanceSeconds: 20,
};

test("a creator who has never chosen gets today's way of playing", () => {
  expect(lastGameSettings.get()).toEqual(defaults);
});

test("the last choices are remembered", () => {
  lastGameSettings.set(changed);
  expect(lastGameSettings.get()).toEqual(changed);
  lastGameSettings.set(defaults);
  // All questions: the number last played is still known.
  expect(lastGameSettings.get()).toEqual({ ...defaults, questionNumber: 7 });
});

test("a theme remembered before there were other settings still counts", () => {
  stored.set("kohaat:theme", "neon");
  expect(lastGameSettings.get()).toEqual({ ...defaults, theme: "neon" });
});

test("stored values that are not on offer are ignored", () => {
  for (const [key, value] of [
    ["kohaat:theme", "nope"],
    ["kohaat:question-number", "0"],
    ["kohaat:answer-seconds", "15"],
    ["kohaat:reading-seconds", "3"],
    ["kohaat:advance-seconds", "7"],
  ] as const) {
    stored.set(key, value);
  }
  expect(lastGameSettings.get()).toEqual(defaults);
});

test("without storage the defaults apply and remembering is skipped", () => {
  const refuse = () => {
    throw new Error("denied");
  };
  useStorage({ getItem: refuse, setItem: refuse });
  expect(() => lastGameSettings.set(changed)).not.toThrow();
  expect(lastGameSettings.get()).toEqual(defaults);
});

const some = (questionNumber?: number): StartChoices => ({ ...defaults, someQuestions: true, questionNumber });

test("the number starts at half the quiz, rounded down", () => {
  expect(questionChoice(defaults, 12)).toEqual({ some: false, number: 6 });
  expect(questionChoice(defaults, 7)).toEqual({ some: false, number: 3 });
  expect(questionChoice(defaults, 2)).toEqual({ some: false, number: 1 });
});

test("the number last used is taken when the quiz has more questions than that", () => {
  expect(questionChoice(some(10), 11)).toEqual({ some: true, number: 10 });
  // Also when all questions were played since: choosing some starts there again.
  expect(questionChoice({ ...defaults, questionNumber: 10 }, 12)).toEqual({ some: false, number: 10 });
  expect(questionChoice({ ...defaults, questionNumber: 10 }, 8)).toEqual({ some: false, number: 4 });
});

test("a quiz too short for the remembered number is played whole, and the number is kept", () => {
  for (const length of [10, 8]) {
    expect(questionChoice(some(10), length).some).toBe(false);
    expect(gameSettings(some(10), length).questionCount).toBeNull();
  }
  lastGameSettings.set(some(10));
  lastGameSettings.set(lastGameSettings.get());
  expect(lastGameSettings.get()).toEqual(some(10));
});

test("a quiz with one question is always played whole", () => {
  expect(questionChoice(some(1), 1).some).toBe(false);
  expect(questionChoice(some(), 1).some).toBe(false);
});

test("choosing some takes the number shown, also when a longer one was remembered", () => {
  const chosen = chooseSome(some(10), 8, true);
  expect(questionChoice(chosen, 8)).toEqual({ some: true, number: 4 });
  expect(chosen.questionNumber).toBe(4);
});

test("choosing all leaves the remembered number alone", () => {
  expect(chooseSome(some(10), 8, false)).toEqual({ ...some(10), someQuestions: false });
});

test("the number steps by one and stops at one and one fewer than the quiz has", () => {
  expect(stepNumber(some(5), 12, 1)).toEqual(some(6));
  expect(stepNumber(some(5), 12, -1)).toEqual(some(4));
  expect(stepNumber(some(1), 12, -1)).toBeUndefined();
  expect(stepNumber(some(11), 12, 1)).toBeUndefined();
});

test("a game gets the settings the page shows", () => {
  expect(gameSettings(changed, 12)).toEqual({
    theme: "neon",
    shuffleAnswers: true,
    shuffleQuestions: true,
    questionCount: 7,
    answerSeconds: 60,
    readingSeconds: 10,
    speedCounts: false,
    showScoreboard: false,
    advanceSeconds: 20,
  });
  expect(gameSettings(defaults, 12).questionCount).toBeNull();
});
