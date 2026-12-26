import type { QuizProblem } from "../shared/quiz";
import { texts } from "./texts";

/** What is wrong with a quiz, in words: the editor's, and the same ones an AI assistant is told. */
export function describeProblem(problem: QuizProblem): string {
  const problems = texts.editor.problems;
  return "question" in problem ? problems[problem.field](problem.question + 1) : problems[problem.field];
}
