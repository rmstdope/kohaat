/** The rules of the page with all quizzes: where a row stands and what its sharing allows. */

import type { QuizSummary } from "../shared/quiz";
import { texts } from "./texts";

export type Group = "mine" | "others" | "private";

export type Row = QuizSummary & {
  group: Group;
  /** A change of sharing is under way; `shared` already shows what was chosen. */
  pending: boolean;
};

const groupOf = (quiz: QuizSummary): Group => (quiz.own ? "mine" : quiz.shared ? "others" : "private");

/**
 * The rows for a freshly read list. A row already on screen stays in its group
 * until the page is opened again, and keeps a change that is still under way.
 */
export function placeRows(previous: Row[] | undefined, fetched: QuizSummary[]): Row[] {
  return fetched.map((quiz) => {
    const known = previous?.find((row) => row.id === quiz.id);
    return {
      ...quiz,
      shared: known?.pending ? known.shared : quiz.shared,
      group: known?.group ?? groupOf(quiz),
      pending: known?.pending ?? false,
    };
  });
}

/** Whoever may change a quiz may choose its sharing, except where the choice could only be "shared by its creator". */
export function hasChoice(row: Row): boolean {
  return row.canEdit && (row.own || row.ownerName === null || row.shared || row.pending);
}

/** Only the creator can share a quiz again, so the admin is asked before stopping it. */
export function asksFirst(row: Row, shared: boolean): boolean {
  return !shared && !row.own && row.ownerName !== null;
}

export function sharingLine(row: Row, shared: boolean, isAdmin: boolean): string {
  const lines = texts.quizzes;
  if (shared) return lines.nowShared(row.title);
  if (!isAdmin) return lines.nowPrivate(row.title);
  return row.own || row.ownerName === null ? lines.nowOnlyYours(row.title) : lines.nowOnlyTheirs(row.ownerName, row.title);
}

/** What is said on arriving: with a new account, one there already was, or a new password. */
export function arrivalLine(params: URLSearchParams, name: string): string | undefined {
  if (params.has("new-password")) {
    return params.get("new-password") === "disconnected" ? texts.quizzes.newPasswordDisconnected : texts.quizzes.newPassword;
  }
  if (params.has("had-account")) return texts.quizzes.hadAccount(name);
  return params.has("welcome") ? texts.quizzes.welcome(name) : undefined;
}
