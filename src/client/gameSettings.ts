import { ADVANCE_SECONDS, DEFAULT_GAME_SETTINGS, type GameSettings, READING_SECONDS } from "../shared/protocol";
import { TIME_LIMITS_SECONDS } from "../shared/quiz";
import { isThemeId } from "../shared/themes";

/**
 * What the creator has chosen on the page where a game is opened. The number of
 * questions is kept apart from whether only some are played, so that it survives
 * games with all of them and quizzes too short for it.
 */
export interface StartChoices extends Omit<GameSettings, "questionCount"> {
  someQuestions: boolean;
  /** The number to play when only some are; undefined until one has been used. */
  questionNumber: number | undefined;
}

/** What Antal frågor shows for a quiz of this length. */
export function questionChoice({ someQuestions, questionNumber }: StartChoices, quizLength: number): { some: boolean; number: number } {
  const tooShort = questionNumber !== undefined && questionNumber >= quizLength;
  return {
    some: someQuestions && quizLength > 1 && !tooShort,
    number: questionNumber !== undefined && !tooShort ? questionNumber : Math.floor(quizLength / 2),
  };
}

/** The choices after pressing Alla or Några. Några takes the number that is shown. */
export function chooseSome(choices: StartChoices, quizLength: number, some: boolean): StartChoices {
  const questionNumber = some ? questionChoice(choices, quizLength).number : choices.questionNumber;
  return { ...choices, someQuestions: some, questionNumber };
}

/** The choices after pressing − or +; undefined when the number is at that end. */
export function stepNumber(choices: StartChoices, quizLength: number, by: -1 | 1): StartChoices | undefined {
  const next = questionChoice(choices, quizLength).number + by;
  return next >= 1 && next < quizLength ? { ...choices, someQuestions: true, questionNumber: next } : undefined;
}

/** The settings to open a game with. */
export function gameSettings(choices: StartChoices, quizLength: number): GameSettings {
  const { someQuestions, questionNumber, ...settings } = choices;
  const { some, number } = questionChoice(choices, quizLength);
  return { ...settings, questionCount: some ? number : null };
}

const KEYS = {
  theme: "kohaat:theme",
  shuffleAnswers: "kohaat:shuffle",
  shuffleQuestions: "kohaat:shuffle-questions",
  someQuestions: "kohaat:some-questions",
  questionNumber: "kohaat:question-number",
  answerSeconds: "kohaat:answer-seconds",
  readingSeconds: "kohaat:reading-seconds",
  speedCounts: "kohaat:speed-counts",
  showScoreboard: "kohaat:scoreboard",
  advanceSeconds: "kohaat:advance-seconds",
} as const;

const defaults = (): StartChoices => {
  const { questionCount, ...settings } = DEFAULT_GAME_SETTINGS;
  return { ...settings, someQuestions: false, questionNumber: undefined };
};

const oneOf = (values: readonly number[], stored: string | null): number | undefined =>
  values.find((value) => String(value) === stored);

/** The choices of the last game opened in this browser, filled in for the next one. */
export const lastGameSettings = {
  get(): StartChoices {
    const fallback = defaults();
    try {
      const theme = localStorage.getItem(KEYS.theme);
      const number = Number(localStorage.getItem(KEYS.questionNumber));
      return {
        theme: isThemeId(theme) ? theme : fallback.theme,
        shuffleAnswers: localStorage.getItem(KEYS.shuffleAnswers) === "on",
        shuffleQuestions: localStorage.getItem(KEYS.shuffleQuestions) === "on",
        someQuestions: localStorage.getItem(KEYS.someQuestions) === "on",
        questionNumber: Number.isInteger(number) && number >= 1 ? number : undefined,
        answerSeconds: oneOf(TIME_LIMITS_SECONDS, localStorage.getItem(KEYS.answerSeconds)) ?? null,
        readingSeconds: oneOf(READING_SECONDS, localStorage.getItem(KEYS.readingSeconds)) ?? fallback.readingSeconds,
        // On unless turned off, also for someone who chose before these existed.
        speedCounts: localStorage.getItem(KEYS.speedCounts) !== "off",
        showScoreboard: localStorage.getItem(KEYS.showScoreboard) !== "off",
        advanceSeconds: oneOf(ADVANCE_SECONDS, localStorage.getItem(KEYS.advanceSeconds)) ?? null,
      };
    } catch {
      return fallback;
    }
  },
  set(choices: StartChoices) {
    try {
      const { theme, shuffleAnswers, shuffleQuestions, someQuestions, questionNumber, answerSeconds, readingSeconds } = choices;
      const { speedCounts, showScoreboard, advanceSeconds } = choices;
      const onOff = (on: boolean) => (on ? "on" : "off");
      localStorage.setItem(KEYS.theme, theme);
      localStorage.setItem(KEYS.shuffleAnswers, onOff(shuffleAnswers));
      localStorage.setItem(KEYS.shuffleQuestions, onOff(shuffleQuestions));
      localStorage.setItem(KEYS.someQuestions, onOff(someQuestions));
      // A number is only used by a game that plays some of the questions.
      if (someQuestions && questionNumber !== undefined) localStorage.setItem(KEYS.questionNumber, String(questionNumber));
      localStorage.setItem(KEYS.answerSeconds, answerSeconds === null ? "quiz" : String(answerSeconds));
      localStorage.setItem(KEYS.readingSeconds, String(readingSeconds));
      localStorage.setItem(KEYS.speedCounts, onOff(speedCounts));
      localStorage.setItem(KEYS.showScoreboard, onOff(showScoreboard));
      localStorage.setItem(KEYS.advanceSeconds, advanceSeconds === null ? "off" : String(advanceSeconds));
    } catch {
      // Storage is unavailable; the choices still apply to this game.
    }
  },
};
