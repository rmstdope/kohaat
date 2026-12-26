export const MIN_ANSWERS = 2;
export const MAX_ANSWERS = 4;
export const TIME_LIMITS_SECONDS = [10, 20, 30, 60] as const;
export const DEFAULT_TIME_LIMIT_SECONDS = 20;
export const MAX_TITLE_LENGTH = 100;
export const MAX_DESCRIPTION_LENGTH = 500;
export const MAX_QUESTION_LENGTH = 300;
export const MAX_ANSWER_LENGTH = 100;
export const MAX_QUESTIONS = 100;
/** Images are scaled in the browser so their longest side is at most this. */
export const MAX_IMAGE_SIDE_PX = 1600;
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

const IMAGE_ID = /^[0-9a-f]{32}$/;
export const isImageId = (value: unknown): value is string => typeof value === "string" && IMAGE_ID.test(value);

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

/** What the editor saves. A quiz may be saved with no questions yet. */
export interface QuizInput extends QuizContent {
  description: string;
}

export interface Quiz extends QuizInput {
  id: number;
  ownerName: string | null;
  canEdit: boolean;
  updatedAt: string;
  /** Names the content: it is another one when anything but the sharing has changed. */
  version: string;
}

export interface QuizSummary {
  id: number;
  title: string;
  description: string;
  questionCount: number;
  ownerName: string | null;
  canEdit: boolean;
  updatedAt: string;
  shared: boolean;
  /** Whether the person asking created it. */
  own: boolean;
}

export const EXPORT_FORMAT = "kohaat-quiz";
export const EXPORT_VERSION = 1;

/** A quiz as a self-contained file: images travel inside it as base64 JPEG. */
export interface QuizExport {
  format: typeof EXPORT_FORMAT;
  version: typeof EXPORT_VERSION;
  title: string;
  description: string;
  questions: (Omit<Question, "imageId"> & { image?: string })[];
}

export type QuizProblem =
  | { field: "title" | "description" | "questions" }
  | { field: "text" | "answers" | "correct" | "timeLimit" | "image"; question: number };

export function newQuestion(): Question {
  return { text: "", answers: ["", ""], correctIndex: 0, timeLimitSeconds: DEFAULT_TIME_LIMIT_SECONDS };
}

/**
 * Checks untrusted input and returns a clean quiz, or the first problem found.
 * Used by the server on every save and by the editor to point at the problem.
 */
export function validateQuiz(input: unknown): { ok: true; quiz: QuizInput } | { ok: false; problem: QuizProblem } {
  const problem = (value: QuizProblem) => ({ ok: false as const, problem: value });
  if (typeof input !== "object" || input === null) return problem({ field: "title" });
  const raw = input as Record<string, unknown>;

  const title = typeof raw.title === "string" ? raw.title.trim() : "";
  if (title.length === 0 || title.length > MAX_TITLE_LENGTH) return problem({ field: "title" });

  const description = raw.description === undefined ? "" : raw.description;
  if (typeof description !== "string" || description.trim().length > MAX_DESCRIPTION_LENGTH) {
    return problem({ field: "description" });
  }

  if (!Array.isArray(raw.questions) || raw.questions.length > MAX_QUESTIONS) return problem({ field: "questions" });

  const questions: Question[] = [];
  for (const [question, value] of raw.questions.entries()) {
    if (typeof value !== "object" || value === null) return problem({ field: "text", question });
    const item = value as Record<string, unknown>;

    const text = typeof item.text === "string" ? item.text.trim() : "";
    if (text.length === 0 || text.length > MAX_QUESTION_LENGTH) return problem({ field: "text", question });

    if (!Array.isArray(item.answers) || item.answers.length < MIN_ANSWERS || item.answers.length > MAX_ANSWERS) {
      return problem({ field: "answers", question });
    }
    const answers: string[] = [];
    for (const answer of item.answers) {
      const cleaned = typeof answer === "string" ? answer.trim() : "";
      if (cleaned.length === 0 || cleaned.length > MAX_ANSWER_LENGTH) return problem({ field: "answers", question });
      answers.push(cleaned);
    }

    const correctIndex = item.correctIndex;
    if (typeof correctIndex !== "number" || !Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= answers.length) {
      return problem({ field: "correct", question });
    }

    const timeLimitSeconds = item.timeLimitSeconds;
    if (!TIME_LIMITS_SECONDS.includes(timeLimitSeconds as (typeof TIME_LIMITS_SECONDS)[number])) {
      return problem({ field: "timeLimit", question });
    }

    if (item.imageId !== undefined && !isImageId(item.imageId)) return problem({ field: "image", question });

    questions.push({
      text,
      answers,
      correctIndex,
      timeLimitSeconds: timeLimitSeconds as number,
      ...(item.imageId === undefined ? {} : { imageId: item.imageId as string }),
    });
  }

  return { ok: true, quiz: { title, description: description.trim(), questions } };
}
