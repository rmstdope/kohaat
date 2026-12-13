export const MIN_ANSWERS = 2;
export const MAX_ANSWERS = 4;
export const TIME_LIMITS_SECONDS = [10, 20, 30, 60] as const;
export const DEFAULT_TIME_LIMIT_SECONDS = 20;

export interface Question {
  text: string;
  /** Identifier of an uploaded image, if the question has one. */
  imageId?: string;
  /** Between MIN_ANSWERS and MAX_ANSWERS answer texts. */
  answers: string[];
  correctIndex: number;
  timeLimitSeconds: number;
}

/** The part of a quiz a game needs; copied when the lobby opens. */
export interface QuizContent {
  title: string;
  questions: Question[];
}
